/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { studioRequest } from "@diffusionstudio/dapi";
import { codexPrompt, codexSession } from "./codex";
import { confirmSpend } from "./confirm";
import { Studio, nameOf } from "./jobs";
import { ProviderError } from "./provider";
import { sumeCommand } from "./sume";

import type { StudioRequest } from "@diffusionstudio/dapi";
import type { Provider, ProviderRun } from "./provider";

const parse = (request: unknown): StudioRequest => studioRequest.parse(request);
const problems = (request: unknown) => studioRequest.safeParse(request).error?.issues.map((issue) => issue.path[0]);

describe("a request", () => {
  it("is held to what its model takes", () => {
    expect(problems({ model: "wan-3.0", prompt: "a", duration: 31 })).toEqual(["duration"]);
    expect(problems({ model: "wan-3.0", prompt: "a", resolution: "4K" })).toEqual(["resolution"]);
    expect(problems({ model: "veo-3.1", prompt: "a", startFrame: { path: "/a.png" } })).toEqual(["startFrame"]);
    expect(problems({ model: "seedance-2.5", prompt: "a", endFrame: { path: "/a.png" } })).toEqual(["endFrame"]);
    expect(problems({ model: "wan-3.0" })).toEqual(["prompt"]);
    expect(problems({ model: "mac-upscale-image", video: { path: "/a.mp4" } })).toEqual(["image", "video"]);
    expect(problems({ model: "codex-image", prompt: "a", count: 5 })).toEqual(["count"]);
    expect(problems({ model: "wan-3.0", prompt: "a", extra: 1 })).toEqual([undefined]);
  });
});

describe("sume", () => {
  it("is sent its own names, and files as flags", () => {
    expect(sumeCommand(parse({ model: "minimax-h3-max", prompt: "a", resolution: "720p", duration: 5, aspectRatio: "16:9" }))).toEqual({
      model: "minimax-h3-max",
      flags: [],
      body: { prompt: "a", resolution: "768p", duration: 5, aspect_ratio: "16:9" },
    });
    const clip = { model: "kling-3-pro", prompt: "a", aspectRatio: "16:9", startFrame: { path: "/s.png" }, endFrame: { path: "/e.png" } };
    expect(sumeCommand(parse(clip))).toEqual({
      model: "kling-3",
      flags: ["--image", "/s.png", "--end-image", "/e.png"],
      body: { prompt: "a", generate_audio: true },
    });
    expect(sumeCommand(parse({ model: "gpt-image-2.5-sunburst", prompt: "a", count: 2 })).body).toEqual({ prompt: "a", quality: "high", num_images: 2 });
  });
});

describe("names", () => {
  it("come from the prompt, or the file a tool ran over", () => {
    expect(nameOf(parse({ model: "wan-3.0", prompt: "A paper boat, drifting: ../../etc" }))).toBe("a-paper-boat-drifting-etc");
    expect(nameOf(parse({ model: "codex-image", prompt: "शहर" }))).toBe("generation");
    expect(nameOf(parse({ model: "mac-upscale-video", video: { path: "/x/My clip.mp4" } }))).toBe("My clip-upscaled");
  });

  it("codex is asked for as many pictures as were asked for", () => {
    expect(codexPrompt(parse({ model: "codex-image", prompt: "a fox", count: 2 }))).toContain("2 different images");
  });

  it("codex says which session its pictures are in", () => {
    const out = [
      '{"type":"thread.started","thread_id":"01a-b"}',
      "noise",
      '{"type":"item.completed","item":{"type":"agent_message","text":"Done."}}',
    ].join("\n");
    expect(codexSession(out)).toEqual({ id: "01a-b", said: "Done." });
    expect(codexSession('{"type":"thread.started","thread_id":"../x"}').id).toBeUndefined();
  });
});

describe("the spending popup", () => {
  const request = parse({ model: "wan-3.0", prompt: "a boat" });
  const ask = async (...answers: [response: number, checkboxChecked: boolean][]) => {
    const details: string[] = [];
    const agreed = await confirmSpend(
      async (options) => {
        details.push(options.detail!);
        expect(options).toMatchObject({ defaultId: 0, cancelId: 0, checkboxChecked: false });
        expect(options.buttons).toEqual(["Don't generate", "Spend $0.45"]);
        const [response, checkboxChecked] = answers.shift()!;
        return { response, checkboxChecked };
      },
      request,
      0.45,
      new AbortController().signal,
    );
    return { agreed, details };
  };

  it("takes the box and the button", async () => {
    expect((await ask([1, true])).agreed).toBe(true);
    expect((await ask([0, true])).agreed).toBe(false);
    expect((await ask([0, false])).agreed).toBe(false);
  });

  it("asks again when only the button was pressed", async () => {
    const { agreed, details } = await ask([1, false], [0, false]);
    expect(agreed).toBe(false);
    expect(details[1]).toContain("Tick the box first");
    expect((await ask([1, false], [1, true])).agreed).toBe(true);
  });

  it("is a no once the job is canceled", async () => {
    const controller = new AbortController();
    const show = async () => {
      controller.abort();
      return { response: 1, checkboxChecked: true };
    };
    expect(await confirmSpend(show, request, 0.45, controller.signal)).toBe(false);
  });
});

describe("jobs", () => {
  let root: string;
  let quoted: number;
  let work: (request: StudioRequest, run: ProviderRun) => Promise<string[]>;
  const confirm = vi.fn(async () => true);

  const write = async ({ dir }: ProviderRun) => {
    await writeFile(join(dir, "raw.mp4"), "video");
    return [join(dir, "raw.mp4")];
  };
  const provider = (resumes: boolean): Provider => ({ resumes, quote: async () => quoted, run: (request, run) => work(request, run) });
  const studio = () => new Studio({ root, confirm, providers: { sume: provider(true), codex: provider(false), mac: provider(false) } });
  const paid = parse({ model: "wan-3.0", prompt: "a boat" });
  const ended = async (from: Studio, id: string) => {
    await vi.waitFor(async () => expect((await from.get(id)).completedAt).not.toBeNull());
    return from.get(id);
  };

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "studio-"));
    quoted = 0.45;
    work = (_request, run) => write(run);
    confirm.mockReset().mockResolvedValue(true);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  it("runs and keeps the files and the record", async () => {
    const jobs = studio();
    expect((await jobs.start({ id: "studio-1", request: paid, maxUsd: 0.45 })).usd).toBe(0.45);
    const job = await ended(jobs, "studio-1");
    expect(job).toMatchObject({ status: "succeeded", usd: 0.45, assets: [{ filename: "a-boat.mp4", mimeType: "video/mp4", size: 5 }] });
    expect(await studio().get("studio-1")).toMatchObject({ status: "succeeded", request: paid });
  });

  it("never starts a paid job over the price shown, or with none shown", async () => {
    work = vi.fn(work);
    await expect(studio().start({ id: "studio-1", request: paid, maxUsd: 0.4 })).rejects.toThrow("over the $0.40");
    await expect(studio().start({ id: "studio-1", request: paid })).rejects.toThrow("price was not known");
    expect(work).not.toHaveBeenCalled();
  });

  it("asks before an agent spends, and takes no for an answer", async () => {
    work = vi.fn(work);
    confirm.mockResolvedValue(false);
    await expect(studio().start({ id: "studio-1", request: paid, agent: true })).rejects.toThrow("declined");
    expect(work).not.toHaveBeenCalled();
    confirm.mockResolvedValue(true);
    const jobs = studio();
    await jobs.start({ id: "studio-2", request: paid, agent: true });
    await ended(jobs, "studio-2");
    expect(confirm).toHaveBeenCalledTimes(2);
  });

  it("does not ask about a free model", async () => {
    quoted = 0;
    const jobs = studio();
    await jobs.start({ id: "studio-1", request: parse({ model: "codex-image", prompt: "a" }), agent: true });
    await ended(jobs, "studio-1");
    expect(confirm).not.toHaveBeenCalled();
  });

  it("starts a job once, however often it is asked for", async () => {
    work = vi.fn(work);
    const jobs = studio();
    await jobs.start({ id: "studio-1", request: paid, maxUsd: 1 });
    await jobs.start({ id: "studio-1", request: paid, maxUsd: 1 });
    await ended(jobs, "studio-1");
    expect(work).toHaveBeenCalledTimes(1);
  });

  it("takes up a paid job the app quit on, with what was saved about it, and offers its files until they are taken", async () => {
    work = async (_request, run) => {
      await run.save({ key: "k", jobId: "job_1" });
      return new Promise(() => {});
    };
    await studio().start({ id: "studio-1", request: paid, maxUsd: 1, projectDir: "/p" });
    await vi.waitFor(async () => expect(await readFile(join(root, "studio-1", "job.json"), "utf8")).toContain("job_1"));

    let saved: unknown;
    work = (_request, run) => {
      saved = run.saved;
      return write(run);
    };
    const next = studio();
    await next.resume();
    expect(await ended(next, "studio-1")).toMatchObject({ status: "succeeded" });
    expect(saved).toEqual({ key: "k", jobId: "job_1" });
    expect(await next.unclaimed("/p")).toHaveLength(1);
    expect(await next.unclaimed("/other")).toHaveLength(0);
    await next.claim("studio-1");
    expect(await next.unclaimed("/p")).toHaveLength(0);
  });

  it("fails a free job the app quit on", async () => {
    quoted = 0;
    work = () => new Promise(() => {});
    await studio().start({ id: "studio-1", request: parse({ model: "codex-image", prompt: "a" }) });
    await vi.waitFor(async () => expect(await readFile(join(root, "studio-1", "job.json"), "utf8")).toContain('"running"'));
    const next = studio();
    await next.resume();
    expect(await next.get("studio-1")).toMatchObject({ status: "failed" });
  });

  it("charges nothing for a failure, unless its end is unknown", async () => {
    const jobs = studio();
    work = () => Promise.reject(new ProviderError("refused"));
    await jobs.start({ id: "studio-1", request: paid, maxUsd: 1 });
    expect(await ended(jobs, "studio-1")).toMatchObject({ status: "failed", usd: 0, error: { code: "PROVIDER_ERROR", message: "refused" } });
    work = () => Promise.reject(new ProviderError("lost", { unsettled: true }));
    await jobs.start({ id: "studio-2", request: paid, maxUsd: 1 });
    expect(await ended(jobs, "studio-2")).toMatchObject({ status: "failed", usd: 0.45 });
  });

  it("stops a job that is canceled", async () => {
    let signal!: AbortSignal;
    work = (_request, run) => {
      signal = run.signal;
      return new Promise(() => {});
    };
    const jobs = studio();
    await jobs.start({ id: "studio-1", request: paid, maxUsd: 1 });
    await vi.waitFor(() => expect(signal).toBeDefined());
    expect(await jobs.cancel("studio-1")).toMatchObject({ status: "canceled", usd: 0 });
    expect(signal.aborted).toBe(true);
  });

  it("keeps to its own directory", async () => {
    await expect(studio().get("studio-../../x")).rejects.toThrow("No job");
    await expect(studio().get("../x")).rejects.toThrow("No job");
  });
});
