/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Sume, through its CLI: the user's own account and key, which stay in the
 * CLI's config. A job is submitted first and waited for after, its id kept in
 * between, so a run the app quit on is waited for again and never paid twice.
 */

import { readdir } from "node:fs/promises";
import { extname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { studioModel } from "@diffusionstudio/dapi";
import { ProviderError } from "./provider";
import { run, tool } from "./process";

import type { StudioRequest } from "@diffusionstudio/dapi";
import type { Provider, ProviderRun } from "./provider";
import type { Ran } from "./process";

const INSTALL = "Install it from https://docs.sume.com/public-api and run `sume auth login`.";
/** How often a wait that lost its connection is taken up again. */
const WAIT_ATTEMPTS = 20;
const TIMED_OUT = 6;
const MEDIA = /^\.(mp4|mov|webm|png|jpe?g|webp)$/i;

type Saved = { key: string; jobId?: string };

/** The CLI's arguments for `request`: the model, its files as flags, and the rest as the JSON body. */
export function sumeCommand(request: StudioRequest): { model: string; flags: string[]; body: Record<string, unknown> } {
  const { sume, from } = studioModel(request.model);
  if (!sume) throw new Error(`${request.model} does not run on Sume.`);
  const { prompt, aspectRatio, resolution, duration, count } = request;
  const named = resolution && (sume.resolutions as Record<string, string> | undefined)?.[resolution];
  const body = {
    ...sume.fields,
    prompt,
    // A clip that starts on a picture keeps the picture's proportions.
    aspect_ratio: request.startFrame ? undefined : aspectRatio,
    resolution: named ?? resolution,
    duration,
    num_images: studioModel(request.model).kind === "image" ? count : undefined,
  };
  const flags: string[] = [];
  for (const file of request.images ?? []) flags.push("--image", file.path);
  if (request.startFrame) flags.push("--image", request.startFrame.path);
  if (request.endFrame) flags.push("--end-image", request.endFrame.path);
  if (from === "video" && request.video) flags.push("--video", request.video.path);
  return { model: sume.id, flags, body: Object.fromEntries(Object.entries(body).filter(([, value]) => value !== undefined)) };
}

/** The JSON the CLI printed: on stdout, or on stderr when it failed. */
function parsed({ stdout, stderr }: Ran): any {
  for (const text of [stdout, stderr]) {
    const start = text.indexOf("{");
    if (start < 0) continue;
    try {
      return JSON.parse(text.slice(start));
    } catch {
      // Not JSON: the other one, or none.
    }
  }
  return undefined;
}

function failure(ran: Ran): ProviderError {
  const error = parsed(ran)?.error;
  const message = error?.message ?? ran.stderr.trim().split("\n").at(-1) ?? "";
  if (ran.code === 3) return new ProviderError("Sume did not accept the saved key. Run `sume auth login`.");
  return new ProviderError(`Sume: ${[message || `exit ${ran.code}`, error?.hint].filter(Boolean).join(" ")}`);
}

const cli = async (args: string[], options?: Parameters<typeof run>[2]) => run(await tool("sume", INSTALL), args, options);

/** Seconds of a clip, rounded up as Sume bills it. */
async function clipSeconds(path: string): Promise<number> {
  const probe = await run(await tool("ffprobe", "Run `brew install ffmpeg`."), ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path]);
  const seconds = Math.ceil(Number(probe.stdout.trim()));
  if (!(seconds > 0)) throw new ProviderError("The clip's length could not be read.");
  return seconds;
}

/** The command for `request`, with the length of the clip it is made from. */
async function command(request: StudioRequest): Promise<ReturnType<typeof sumeCommand>> {
  const made = sumeCommand(request);
  if (request.video) made.body.duration = await clipSeconds(request.video.path);
  return made;
}

async function wait(jobId: string, { dir, signal }: ProviderRun): Promise<string[]> {
  for (let attempt = 1; ; attempt++) {
    const ran = await cli(["jobs", "wait", jobId, "-o", `${dir}/`, "--json", "--quiet", "--timeout", "60m"], { signal });
    if (ran.code === 0) break;
    const worthRetrying = ran.code === 1 || ran.code === TIMED_OUT || ran.code === 8;
    if (!worthRetrying) throw failure(ran);
    if (attempt === WAIT_ATTEMPTS) {
      throw new ProviderError(`Lost touch with Sume. The job may still finish: \`sume jobs wait ${jobId}\` fetches it without paying again.`, { unsettled: true });
    }
    await sleep(Math.min(60, 3 * attempt) * 1000, undefined, { signal });
  }
  const files = (await readdir(dir)).filter((name) => MEDIA.test(extname(name))).sort();
  return files.map((name) => join(dir, name));
}

export const sume: Provider = {
  resumes: true,

  async quote(request) {
    const { model, flags, body } = await command(request);
    const price = (answer: any): number | undefined => {
      const usd = Number(answer?.estimate?.usd);
      return answer?.estimate && Number.isFinite(usd) ? usd : undefined;
    };
    const ran = await cli(["run", model, "--input", "-", ...flags, "--dry-run", "--json"], { input: JSON.stringify(body) });
    if (ran.code !== 0) throw failure(ran);
    const usd = price(parsed(ran));
    if (usd !== undefined) return usd;

    // A clip on this machine is not priced before it is uploaded, though its
    // length is all that counts: priced by that, off the model's rate card.
    if (request.video) {
      const { prompt: _prompt, ...settings } = body;
      const estimate = await cli(
        ["estimate", model, "--input", "-", "--video", "https://media.sume.com/clip.mp4", "--json"],
        { input: JSON.stringify(settings) },
      );
      const rated = Number(parsed(estimate)?.usd);
      if (estimate.code === 0 && Number.isFinite(rated)) return rated;
      throw failure(estimate);
    }
    throw new ProviderError("Sume gave no price for these settings.");
  },

  async run(request, job) {
    const saved = (job.saved ?? { key: crypto.randomUUID() }) as Saved;
    if (saved.jobId) return wait(saved.jobId, job);

    const { model, flags, body } = await command(request);
    // The key goes down first: a submit cut short is sent again under it, and
    // Sume answers with the job the first one started.
    await job.save(saved);
    const ran = await cli(
      ["run", model, "--input", "-", ...flags, "--no-wait", "--json", "--max-usd", String(job.maxUsd), "--idempotency-key", saved.key],
      { input: JSON.stringify(body), signal: job.signal },
    );
    if (ran.code !== 0) throw failure(ran);
    const jobId = /job_[0-9a-f-]{8,}/.exec(ran.stdout)?.[0];
    if (!jobId) throw new ProviderError("Sume took the job but named no id. `sume jobs list` shows it.", { unsettled: true });
    await job.save({ ...saved, jobId });
    return wait(jobId, job);
  },

  async cancel(saved) {
    if (!saved) return;
    const { jobId } = saved as Saved;
    if (!jobId) throw new ProviderError("The job is just being submitted. Try again in a moment.");
    const ran = await cli(["jobs", "cancel", jobId, "--json"]);
    if (ran.code !== 0) throw failure(ran);
  },
};
