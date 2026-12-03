/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Upscaling, taking a background out: tools run over the
// media the selected nodes show on top. The result is laid over that paint,
// which is hidden rather than removed (see `transform`).

import { useWorld } from "@diffusionstudio/koota-solid";
import { Generating, PaintType } from "@diffusionstudio/runtime";
import { transform } from "@/engine/generate";
import { useMediaSelection } from "./selection";
import { useLibrary } from "@/engine/library";
import { fileRef } from "@/lib/jobs";
import { priceOf } from "./use-estimate";

import type { StudioRequest } from "@diffusionstudio/dapi";
import type { NodeMedia } from "@/engine/generate";
import type { SelectedMedia } from "./selection";
import type { TransformType } from "./types";

interface Tool {
  /** What a failure is reported under. */
  title: string;
  /** Whether the tool can be run over media of `type`. */
  takes(type: NodeMedia["type"]): boolean;
  /** The request over `input`, a file of media of `type`. */
  request(type: NodeMedia["type"], input: { path: string }): StudioRequest;
}

const TOOLS: Record<TransformType, Tool> = {
  upscale: {
    title: "Upscale failed",
    takes: () => true,
    request: (type, input) =>
      type === PaintType.VIDEO ? { model: "mac-upscale-video", video: input } : { model: "mac-upscale-image", image: input },
  },
  upscaleTopaz: {
    title: "Upscale failed",
    takes: (type) => type === PaintType.VIDEO,
    request: (_type, video) => ({ model: "topaz-video", video, resolution: "4K" }),
  },
  removeBackground: {
    title: "Background removal failed",
    takes: (type) => type === PaintType.IMAGE,
    request: (_type, image) => ({ model: "mac-remove-background", image }),
  },
};

export function useTransforms() {
  const world = useWorld();
  const library = useLibrary();
  const { media } = useMediaSelection();

  /** The selected media `type` is run over: what it applies to and is not generating already. */
  const targets = (type: TransformType) =>
    media().filter((entry) => TOOLS[type].takes(entry.type) && !entry.node.has(Generating));

  /** What running `type` over `entry` costs, in dollars; undefined while that isn't known. */
  const priceOver = (type: TransformType, { type: kind, asset }: SelectedMedia): number | undefined => {
    const lib = library();
    if (!lib || !asset) return undefined;
    try {
      return priceOf(TOOLS[type].request(kind, fileRef(lib, asset)));
    } catch {
      // A file on the web: running it says so.
      return undefined;
    }
  };

  /** Runs `type` over every selected node it applies to that is not generating already. */
  const run = (type: TransformType): void => {
    const tool = TOOLS[type];
    for (const entry of targets(type)) {
      void transform(world, entry, tool.title, (input) => tool.request(entry.type, input), priceOver(type, entry));
    }
  };

  /** What `run(type)` costs, in dollars, a job per node; undefined while any of it isn't known. */
  const price = (type: TransformType): number | undefined => {
    const prices = targets(type).map((entry) => priceOver(type, entry));
    if (!prices.length || prices.some((usd) => usd === undefined)) return undefined;
    return prices.reduce<number>((sum, usd) => sum + usd!, 0);
  };

  return { targets, run, price };
}
