/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { z } from "zod";
import { getLibrary } from "@diffusionstudio/runtime";
import { AssetLibrary } from "@diffusionstudio/assets";
import { DapiError, generatedPath, isLocalJobId, isLocalModel, isStudioJobId, studioRequest } from "@diffusionstudio/dapi";

import { cancelJob, claimJob, estimateJob, fileRef, getJob, newJobId, startJob } from "@/lib/jobs";
import { createProjectFS } from "@/projects/fs";
import { resolveAsset } from "../lib/assets";
import { destination, storeAt } from "../lib/outputs";
import { localJob, startLocalJob } from "../local/jobs";

import type { Asset } from "@diffusionstudio/assets";
import type { GenerationResult, StudioJob } from "@diffusionstudio/dapi";
import type { ToolContext, ToolHandler } from "../handler";
import type { Destination } from "../lib/outputs";

/**
 * Starts a job: in the app, for a model that runs here (see ../local), else in
 * the main process (apps/desktop/src/studio), which asks the user before a
 * paid one. Both answer with a job of one shape, and `job` polls both.
 */
export const generate: ToolHandler<"generate"> = async (args, ctx) => {
  if (isLocalModel(args.model)) {
    return startLocalJob(args, destination(args.output, ctx.session()), ctx);
  }

  const { output, maxUsd, estimate, ...fields } = args;
  const parsed = studioRequest.safeParse(await withFiles(fields, ctx));
  if (!parsed.success) throw new DapiError("invalid-input", z.prettifyError(parsed.error));
  const request = parsed.data;

  if (estimate) return estimateJob(request);

  const session = ctx.session();
  const target = destination(output, session);
  const id = newJobId();
  // The caller going away takes the question with it; a job that has started runs on.
  const abort = () => void cancelJob(id).catch(() => {});
  ctx.signal.addEventListener("abort", abort, { once: true });
  try {
    ctx.signal.throwIfAborted();
    destinations.set(id, target);
    const job = await startJob(id, request, {
      maxUsd,
      agent: true,
      projectDir: target.kind === "library" ? session!.project.dir() : undefined,
    });
    return await present(job, ctx);
  } finally {
    ctx.signal.removeEventListener("abort", abort);
  }
};

export const job: ToolHandler<"job"> = async ({ id, cancel }, ctx) => {
  if (isLocalJobId(id)) {
    return localJob(id, cancel ?? false);
  }
  if (!isStudioJobId(id)) {
    throw new DapiError("not-found", `No job ${id}.`);
  }
  return present(await (cancel ? cancelJob(id) : getJob(id)), ctx);
};

// ── Requests ─────────────────────────────────────────────────

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  return typeof value === "object" && value !== null && !Array.isArray(value);
};

/** The request with every `{ path }` as the absolute path of the file it names; the rest untouched. */
async function withFiles(value: unknown, ctx: ToolContext): Promise<unknown> {
  if (Array.isArray(value)) return Promise.all(value.map((item) => withFiles(item, ctx)));
  if (!isPlainObject(value)) return value;
  if (typeof value.path === "string" && Object.keys(value).length === 1) {
    const world = ctx.session()?.world;
    const library = world ? getLibrary(world) : new AssetLibrary(createProjectFS(""));
    try {
      return fileRef(library, await resolveAsset(ctx, value.path));
    } catch (error) {
      throw error instanceof DapiError ? error : new DapiError("invalid-input", `${value.path}: ${error instanceof Error ? error.message : error}`);
    }
  }
  const entries = await Promise.all(Object.entries(value).map(async ([key, item]) => [key, await withFiles(item, ctx)] as const));
  return Object.fromEntries(entries);
}

// ── Where the files go ───────────────────────────────────────

/** Where each job started here saves its files; a job started elsewhere (the prompt box, before a reload) gets the default. */
const destinations = new Map<string, Destination>();

/** Library saves in flight or done, by job id: the first poll that sees a job succeed saves it, the rest wait for that. */
const saves = new Map<string, Promise<Asset[]>>();

/**
 * The job, its files saved into the library when that is where they go; files
 * bound for disk are named where they are (`from`), for the server to copy. A
 * library destination with no project open any more falls back to the temp dir.
 */
async function present(job: StudioJob, ctx: ToolContext): Promise<GenerationResult> {
  const session = ctx.session();
  let target = destinations.get(job.id) ?? destination(undefined, session);
  if (target.kind === "library" && !session) target = { kind: "disk", path: null };
  if (job.status !== "succeeded" || target.kind === "disk") {
    if (job.status === "succeeded") void claimJob(job.id);
    return {
      job: { ...job, assets: job.assets.map(({ path, ...file }) => ({ ...file, from: path })) },
      saveTo: target.kind === "disk" ? target.path : null,
    };
  }

  const library = getLibrary(session!.world);
  let saved = saves.get(job.id);
  if (!saved) {
    saved = saveToLibrary(library, job, target.path);
    saved.then(() => claimJob(job.id)).catch(() => saves.delete(job.id));
    saves.set(job.id, saved);
  }
  const assets = await saved;
  const dir = session!.project.dir();
  return {
    job: {
      ...job,
      assets: job.assets.map((file, i) => ({ ...file, path: `${dir}/${assets[i]!.source}`, src: assets[i]!.path })),
    },
    saveTo: null,
  };
}

/**
 * Takes each file into the library, noting the job it came from, as the
 * prompt box does. Files the library already holds from this job (saved by
 * the prompt box, or before a reload) are not taken in again.
 */
async function saveToLibrary(library: AssetLibrary, job: StudioJob, output: string | null): Promise<Asset[]> {
  // Newest first; the files were stored in order.
  const existing = library.list().filter((asset) => asset.job === job.id).reverse();
  if (existing.length >= job.assets.length) return existing;

  const assets: Asset[] = [];
  for (const [i, file] of job.assets.entries()) {
    const path = output === null ? file.filename : generatedPath(output, file.filename, i, job.assets.length);
    const asset = await storeAt(library, path, await library.fs.file(file.path));
    assets.push(library.update(asset, { job: job.id }));
  }
  return assets;
}
