/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { useCommand } from "@/context/commands";
import { useTransforms } from "@/components/genai/use-transforms";
import { TransformBar } from "./transform-bar";

/** Upscaling on Sume, for a clip the Mac is too slow for. Paid, so it always goes through the bar, which shows the price. */
export function UpscaleTopazCommand() {
  const { targets, price } = useTransforms();

  useCommand({
    id: "upscale-topaz",
    title: "Upscale to 4K with Topaz",
    group: "Media",
    icon: "arrow-scale",
    keywords: ["resolution", "enhance", "sharpen", "sume"],
    available: () => targets("upscaleTopaz").length > 0,
    usd: () => price("upscaleTopaz"),
    bar: () => <TransformBar type="upscaleTopaz" verb="Upscale to 4K" empty="Select a video to upscale" />,
  });

  return null;
}
