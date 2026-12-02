/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/** Speech to text on this machine: the audio goes to main, which runs whisper.cpp. Nothing is uploaded. */

import { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Output, WavOutputFormat } from "mediabunny";
import { DapiError } from "@diffusionstudio/dapi";
import { MAIN_CHANNELS } from "@desktop/main-channels";
import { mainBridge } from "@/lib/ipc";
import { sha256 } from "@/lib/uploads";

import type { TranscriptSegment } from "@diffusionstudio/dapi";

/** Transcripts by the sha256 of the audio, for this app session: asking again returns at once. */
const transcripts = new Map<string, Promise<TranscriptSegment[]>>();

/** The media's sound as 16 kHz mono PCM, which is what the transcriber reads. */
async function toWav(media: Blob): Promise<Uint8Array<ArrayBuffer>> {
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(media) });
  try {
    const target = new BufferTarget();
    const conversion = await Conversion.init({
      input,
      output: new Output({ format: new WavOutputFormat(), target }),
      tracks: "primary",
      video: { discard: true },
      audio: { codec: "pcm-s16", numberOfChannels: 1, sampleRate: 16_000 },
      showWarnings: false,
    });
    if (!conversion.isValid) {
      throw new DapiError("wrong-kind", `Could not read the audio (${conversion.discardedTracks.map((t) => t.reason).join(", ") || "no audio track"}).`);
    }
    await conversion.execute();
    return new Uint8Array(target.buffer!);
  } finally {
    input.dispose();
  }
}

/** The speech in an audio or video file, with word times in seconds; throws when there is none. */
export async function transcribeMedia(media: Blob): Promise<TranscriptSegment[]> {
  const wav = await toWav(media);
  const key = await sha256(new Blob([wav]));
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
  return segments;
}
