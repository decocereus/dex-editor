/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { MAIN_CHANNELS } from "@desktop/main-channels";
import { mainBridge } from "@/lib/ipc";
import { sha256 } from "@/lib/uploads";
import { requireAssetType, resolveAsset } from "../lib/assets";
import { audioWav } from "../lib/audio";

import type { TranscriptSegment } from "@diffusionstudio/dapi";
import type { ToolHandler } from "../handler";

/** Transcripts by the sha256 of the audio, for this app session: asking again returns at once. */
const transcripts = new Map<string, Promise<TranscriptSegment[]>>();

/** The asset's audio, transcribed on this machine; the main process writes the transcript to its file. */
export const transcribe: ToolHandler<"transcribe"> = async ({ path }, ctx) => {
  const asset = await resolveAsset(ctx, path);
  requireAssetType(asset, ["AUDIO", "VIDEO"], "a video or audio asset");

  const wav = await audioWav(asset);
  const key = await sha256(new Blob([wav as Uint8Array<ArrayBuffer>]));
  let transcript = transcripts.get(key);
  if (!transcript) {
    transcript = mainBridge.call(MAIN_CHANNELS.TRANSCRIBE, { wav });
    transcripts.set(key, transcript);
    transcript.catch(() => transcripts.delete(key));
  }

  const segments = await transcript;
  if (!segments.some((segment) => segment.words.length > 0)) {
    throw new Error("No speech detected: the audio does not appear to contain recognizable speech.");
  }
  return { segments };
};
