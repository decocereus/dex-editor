/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { describe, expect, it } from "vitest";
import { parseSpeech, toTranscript } from "./transcript";

const token = (text: string, aligned: number, from = 0, to = 0) => ({ text: Buffer.from(text).toString("latin1"), offsets: { from, to }, t_dtw: aligned });
const json = (...segments: ReturnType<typeof token>[][]) => JSON.stringify({ transcription: segments.map((tokens) => ({ tokens })) });

describe("parseSpeech", () => {
  it("reads hundredths of a second", () => {
    expect(parseSpeech("Detected 1 speech segments:\nSpeech segment 0: start = 51.00, end = 96.00\n")).toEqual([{ start: 0.51, end: 0.96 }]);
  });
});

describe("toTranscript", () => {
  it("joins tokens into words, and gives punctuation no say in their time", () => {
    const text = json([token("[_BEG_]", -1), token(" fac", 120), token("eless", 140), token(",", 190)]);
    expect(toTranscript(text, [{ start: 1, end: 1.5 }])).toEqual([{ text: "faceless,", words: [{ text: "faceless,", start: 1, end: 1.5 }] }]);
  });

  it("runs each word from the end of the last, inside continuous speech", () => {
    const text = json([token(" one", 90), token(" two", 140), token(" three", 200)]);
    expect(toTranscript(text, [{ start: 0.5, end: 2.2 }])[0]!.words).toEqual([
      { text: "one", start: 0.5, end: 1 },
      { text: "two", start: 1, end: 1.5 },
      { text: "three", start: 1.5, end: 2.2 },
    ]);
  });

  it("takes the edges at a pause from the detector, not the offsets", () => {
    const text = json([token(" garden", 538, 5100, 5160), token(" 12", 618, 5380, 6160)]);
    expect(toTranscript(text, [{ start: 5.09, end: 5.53 }, { start: 5.92, end: 6.4 }])[0]!.words).toEqual([
      { text: "garden", start: 5.09, end: 5.53 },
      { text: "12", start: 5.92, end: 6.4 },
    ]);
  });

  it("falls back to the offsets where there is no alignment", () => {
    expect(toTranscript(json([token(" hi", -1, 200, 400)]), [{ start: 0.25, end: 0.5 }])[0]!.words).toEqual([{ text: "hi", start: 0.25, end: 0.5 }]);
  });

  it("drops text invented over silence, and keeps a quiet word inside speech", () => {
    const text = json([token(" loud", 40), token(" quiet", 90, 600, 800)], [token(" Thank", 950), token(" you.", 990)]);
    expect(toTranscript(text, [{ start: 0, end: 0.5 }]).map((segment) => segment.text)).toEqual(["loud quiet"]);
  });

  it("puts characters split across tokens back together", () => {
    const bytes = Buffer.from(" नमस्ते").toString("latin1");
    const split = JSON.stringify({ transcription: [{ tokens: [
      { text: bytes.slice(0, 5), offsets: { from: 0, to: 100 }, t_dtw: 10 },
      { text: bytes.slice(5), offsets: { from: 100, to: 400 }, t_dtw: 40 },
    ] }] });
    expect(toTranscript(split, [{ start: 0, end: 1 }])[0]!.text).toBe("नमस्ते");
  });
});
