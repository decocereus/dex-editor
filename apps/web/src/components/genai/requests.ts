/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * The prompt box's settings as a request and back: what a config
 * asks a model for (`toRequest`), what a request puts on the canvas
 * (`outputOf`), and what settings a past request was made with (`toConfig`).
 */

import { fileRef } from "@/lib/jobs";
import { studioModel } from "@diffusionstudio/dapi";
import { ASPECT_RATIO_DIMENSIONS, DEFAULT_RESOLUTION, defaultModelOption, durationsAt, modelOption } from "./config";

import type { AssetLibrary } from "@diffusionstudio/assets";
import type { StudioModelId, StudioRequest, StudioResolution } from "@diffusionstudio/dapi";
import type { GenerationOutput } from "@/engine/generate";
import type { AspectRatio, PromptMode } from "./config";
import type { GenerationConfig } from "./types";

const TITLES = {
  IMAGE: "Image generation failed",
  VIDEO: "Video generation failed",
} as const;

/** The default box of a picture or a clip: its aspect ratio at 1080p. */
const DEFAULT_SIZE = ASPECT_RATIO_DIMENSIONS["16:9"]!;

/**
 * What a request puts on the canvas, read off the request itself, so a past
 * job (`job.request`) is placed the way the prompt that made it was.
 * Undefined for a tool's, which lands on what it was made from.
 */
export function outputOf(request: { model: StudioModelId; count?: number; aspectRatio?: string }): GenerationOutput | undefined {
  const { kind, from } = studioModel(request.model);
  if (from !== "prompt") return undefined;

  return {
    kind,
    count: request.count ?? 1,
    size: ASPECT_RATIO_DIMENSIONS[request.aspectRatio ?? ""] ?? DEFAULT_SIZE,
    title: kind === "image" ? TITLES.IMAGE : TITLES.VIDEO,
  };
}

/** The library assets `ids` name, as a request names them; ids no longer in the library are dropped. */
function refs(library: AssetLibrary, ids: (string | undefined)[]): ({ path: string } | undefined)[] {
  return ids.map((id) => {
    const asset = id ? library.get(id) : undefined;
    return asset && fileRef(library, asset);
  });
}

/** `value` when `allowed` has it, else `fallback` when it has that, else its first; undefined without `allowed`. */
function pick<T>(value: T | undefined, allowed: readonly T[] | undefined, fallback?: T): T | undefined {
  if (!allowed?.length) return undefined;
  if (value !== undefined && allowed.includes(value)) return value;
  if (fallback !== undefined && allowed.includes(fallback)) return fallback;
  return allowed[0];
}

/** `seconds` as a whole second within `range`; its default when unset. */
function fitToRange(seconds: number | undefined, range: { min: number; max: number; default: number }): number {
  if (seconds === undefined) return range.default;
  return Math.max(range.min, Math.min(range.max, Math.round(seconds)));
}

/**
 * `config` within what its model takes (see `ModelOption`): a setting the
 * model allows is kept, one it allows other values of falls back to a
 * default, and one it doesn't take is dropped. Every config the prompt box
 * holds has been through here, so its requests are within the model's bounds.
 * The resolution is fitted first: it may narrow the durations (Veo's 1080p).
 */
export function fitToModel(config: GenerationConfig): GenerationConfig {
  const option = modelOption(config.model) ?? defaultModelOption(config.mode);
  const frame = (frame: "start" | "end", id: string | undefined) => (option.frames?.includes(frame) ? id : undefined);
  const resolution = pick(config.resolution, option.resolutions, DEFAULT_RESOLUTION[option.mode]);
  return {
    mode: option.mode,
    model: option.id,
    prompt: config.prompt,
    aspectRatio: pick(config.aspectRatio, option.aspectRatios, "16:9"),
    count: pick(config.count, option.counts, 1),
    duration: option.durationRange
      ? fitToRange(config.duration, option.durationRange)
      : pick(config.duration, durationsAt(option, resolution), 6),
    resolution,
    voice: pick(config.voice, option.voices?.map((voice) => voice.value)),
    imageRefIds: option.references ? config.imageRefIds?.slice(0, option.references) : undefined,
    startFrameImageId: frame("start", config.startFrameImageId),
    endFrameImageId: frame("end", config.endFrameImageId),
  };
}

/** The prompt box in `mode`, set up for the mode's first model. */
export function createDefaultConfig(mode: PromptMode, prompt = ""): GenerationConfig {
  return fitToModel({ mode, model: defaultModelOption(mode).id, prompt });
}

/** The request `config` makes. Settings the config leaves unset are left out. */
export function toRequest(library: AssetLibrary, config: GenerationConfig): StudioRequest {
  const { model, prompt, aspectRatio, count, duration, resolution } = config;
  const [startFrame, endFrame, ...images] = refs(library, [
    config.startFrameImageId,
    config.endFrameImageId,
    ...(config.imageRefIds ?? []),
  ]);
  const referenced = images.filter((ref) => ref !== undefined);
  const request = {
    model,
    prompt,
    aspectRatio,
    count,
    duration,
    resolution,
    startFrame,
    endFrame: startFrame && endFrame,
    images: referenced.length ? referenced : undefined,
  };
  return Object.fromEntries(Object.entries(request).filter(([, value]) => value !== undefined)) as StudioRequest;
}

/**
 * The prompt box set the way `request` was made — what "Reuse" opens it with.
 * Inputs are left out: the request names them by file, not by library
 * asset. Undefined for a request the prompt box does not make (a tool).
 */
export function toConfig(request: StudioRequest): GenerationConfig | undefined {
  const option = modelOption(request.model);
  if (!option || request.prompt === undefined) return undefined;
  return fitToModel({
    mode: option.mode,
    model: option.id,
    prompt: request.prompt,
    aspectRatio: request.aspectRatio as AspectRatio | undefined,
    count: request.count,
    duration: request.duration,
    resolution: request.resolution as StudioResolution | undefined,
  });
}
