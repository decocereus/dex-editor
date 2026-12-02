/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// What whisper.cpp prints, as a timed transcript. A word's time is not the
// token offsets, which drift by half a second, but the aligned point
// (`t_dtw`), which sits just before the word's end: a word runs from where the
// last one ended to its own. The voice detector's speech intervals, on the
// same timeline, give the edges at a pause and drop what Whisper hears in
// silence ("Thank you."). Whisper's own `--vad` is not used: it cuts the
// silence out before transcribing, and its times count from what is left.

import type { TranscriptSegment, TranscriptWord } from "@diffusionstudio/dapi";

export type Interval = { start: number; end: number };

type WhisperToken = { text: string; offsets: { from: number; to: number }; t_dtw?: number };
type WhisperJson = { transcription: { tokens?: WhisperToken[] }[] };

/** "Speech segment 0: start = 51.00, end = 96.00", in hundredths of a second. */
export function parseSpeech(output: string): Interval[] {
  return [...output.matchAll(/start = ([\d.]+), end = ([\d.]+)/g)].map((match) => ({
    start: Number(match[1]) / 100,
    end: Number(match[2]) / 100,
  }));
}

// A token can be part of a character, so the file is not valid UTF-8 token by
// token: it is read as bytes and decoded once a word's tokens are joined.
const decode = (bytes: string): string => Buffer.from(bytes, "latin1").toString("utf8").trim();

/** How far before a word's end its aligned point sits, measured against speech with known times. */
const ALIGN_LEAD = 0.1;

/** How far outside a speech interval an aligned point may fall and still belong to it. */
const SLACK = 0.1;

/** `point`: when the word is nearly over, null where the alignment has none. */
type Heard = { text: string; from: number; to: number; point: number | null };

const PUNCTUATION = /^[!-/:-@[-`{-~]+$/;

/** Tokens joined into words: a leading space starts one, punctuation joins the last and has no say in its time. */
function toWords(tokens: WhisperToken[]): Heard[] {
  const words: Heard[] = [];
  for (const { text, offsets, t_dtw: aligned } of tokens) {
    if (/^\[_/.test(text) || !text) continue;
    const time = { from: offsets.from / 1000, to: offsets.to / 1000, point: aligned !== undefined && aligned >= 0 ? aligned / 100 : null };
    const last = words.at(-1);
    if (last && !text.startsWith(" ")) {
      last.text += text;
      if (!PUNCTUATION.test(text)) Object.assign(last, { to: time.to, point: time.point });
    } else {
      words.push({ text, ...time });
    }
  }
  return words.map((word) => ({ ...word, text: decode(word.text) })).filter((word) => word.text);
}

/** The speech interval a word is in: the one around its aligned point, else the one it overlaps most. */
function speechOf(word: Heard, speech: Interval[]): Interval | null {
  const { point } = word;
  if (point !== null) return speech.find(({ start, end }) => point >= start - SLACK && point <= end + SLACK) ?? null;
  const overlap = ({ start, end }: Interval) => Math.min(word.to, end) - Math.max(word.from, start);
  const best = speech.reduce<Interval | null>((most, interval) => (!most || overlap(interval) > overlap(most) ? interval : most), null);
  return best && overlap(best) > 0 ? best : null;
}

/** whisper-cli's `--output-json-full` file, read as latin1, against the speech intervals. */
export function toTranscript(json: string, speech: Interval[]): TranscriptSegment[] {
  const { transcription } = JSON.parse(json) as WhisperJson;
  // Invented text has no speech under any of its segment. One quiet word the
  // detector missed inside a real sentence is kept.
  const segments = transcription
    .map(({ tokens = [] }) => toWords(tokens).map((word) => ({ word, interval: speechOf(word, speech) })))
    .filter((heard) => heard.some(({ interval }) => interval));

  const all = segments.flat();
  const timed = new Map<Heard, TranscriptWord>();
  let cursor = 0;
  all.forEach(({ word, interval }, index) => {
    const next = all[index + 1];
    const lastInInterval = interval !== null && next?.interval !== interval;
    let start = word.point === null ? word.from : cursor;
    let end = word.point === null ? word.to : word.point + ALIGN_LEAD;
    if (interval) {
      start = Math.max(start, interval.start);
      end = lastInInterval ? interval.end : Math.min(end, interval.end);
    } else {
      start = Math.max(start, word.from);
    }
    start = Math.max(start, cursor);
    end = Math.max(end, start);
    cursor = end;
    timed.set(word, { text: word.text, start: round(start), end: round(end) });
  });

  return segments.map((heard) => {
    const words = heard.map(({ word }) => timed.get(word)!);
    return { text: words.map((word) => word.text).join(" "), words };
  });
}

const round = (seconds: number): number => Math.round(seconds * 1000) / 1000;
