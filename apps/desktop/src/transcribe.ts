/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Speech to text on this machine, with Homebrew's whisper.cpp: nothing is
// uploaded and nothing is billed.

import { app } from "electron";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseSpeech, toTranscript } from "./transcript";

import type { TranscriptSegment } from "@diffusionstudio/dapi";

const BIN_DIRS = ["/opt/homebrew/bin", "/usr/local/bin"];
const WHISPER = { file: "ggml-large-v3-turbo-q5_0.bin", url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/" };
const VAD = { file: "ggml-silero-v5.1.2.bin", url: "https://huggingface.co/ggml-org/whisper-vad/resolve/main/" };

// Word alignment, which flash attention would turn off.
const ALIGN = ["-nfa", "-dtw", "large.v3.turbo"];

function binary(name: string): string {
  const path = BIN_DIRS.map((dir) => join(dir, name)).find((candidate) => existsSync(candidate));
  if (!path) throw new Error(`Local transcription needs ${name}: run \`brew install whisper.cpp\`.`);
  return path;
}

function model({ file, url }: typeof WHISPER): string {
  const path = join(app.getPath("userData"), "models", file);
  if (!existsSync(path)) throw new Error(`Local transcription needs a model: run \`curl -fL --create-dirs -o "${path}" ${url}${file}\`.`);
  return path;
}

function run(path: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(path, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) reject(new Error(`${path} failed: ${stderr.trim().split("\n").slice(-3).join("\n") || error.message}`));
      else resolve(stdout);
    });
  });
}

/** The speech in `wav` (16 kHz mono PCM), with word times in seconds; empty when there is none. */
export async function transcribeWav(wav: Uint8Array): Promise<TranscriptSegment[]> {
  const whisper = binary("whisper-cli");
  const detector = binary("whisper-vad-speech-segments");
  const whisperModel = model(WHISPER);
  const vadModel = model(VAD);

  const dir = await mkdtemp(join(tmpdir(), "dex-transcribe-"));
  try {
    const audio = join(dir, "audio.wav");
    await writeFile(audio, wav);
    const speech = parseSpeech(await run(detector, ["-f", audio, "-vm", vadModel, "-np"]));
    if (speech.length === 0) return [];
    const output = join(dir, "transcript");
    await run(whisper, ["-m", whisperModel, "-f", audio, "-l", "auto", "-ojf", "-of", output, "-np", ...ALIGN]);
    return toTranscript(await readFile(`${output}.json`, "latin1"), speech);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
