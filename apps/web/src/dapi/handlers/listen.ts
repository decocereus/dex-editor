/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { DapiError } from "@diffusionstudio/dapi";

import type { ToolHandler } from "../handler";

/** Listening runs on the Diffusion Studio API, which this build does not call. */
export const listen: ToolHandler<"listen"> = async () => {
  throw new DapiError(
    "unsupported",
    "Listening is turned off in this build. Use `transcribe` for speech and `waveform` for loudness, or your own tools.",
  );
};
