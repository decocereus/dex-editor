/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Generation jobs: what makes a file starts one, which the main process runs
 * (apps/desktop/src/studio) and this polls until it ends.
 */

import { MAIN_CHANNELS } from "@desktop/main-channels";
import { STUDIO_JOB_PREFIX } from "@diffusionstudio/dapi";
import { isUrlSource } from "@diffusionstudio/assets";
import { mainBridge } from "./ipc";

import type { Asset, AssetLibrary } from "@diffusionstudio/assets";
import type { StudioEstimate, StudioFile, StudioJob, StudioRequest } from "@diffusionstudio/dapi";

/** How often a running job is asked for its state. */
const POLL_INTERVAL = 1000;

/** How many polls in a row may fail before the job is given up on. */
const MAX_FAILURES = 5;

export const isTerminal = (job: StudioJob): boolean =>
  job.status === "succeeded" || job.status === "failed" || job.status === "canceled";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export const newJobId = (): string => `${STUDIO_JOB_PREFIX}${crypto.randomUUID()}`;

export const getJob = (id: string): Promise<StudioJob> => mainBridge.call(MAIN_CHANNELS.STUDIO_GET, { id });

export const cancelJob = (id: string): Promise<StudioJob> => mainBridge.call(MAIN_CHANNELS.STUDIO_CANCEL, { id });

export const estimateJob = (request: StudioRequest): Promise<StudioEstimate> =>
  mainBridge.call(MAIN_CHANNELS.STUDIO_ESTIMATE, { request });

/** Says a job's files have been taken, so they are not brought back when the project is next opened. */
export const claimJob = (id: string): Promise<void> => mainBridge.call(MAIN_CHANNELS.STUDIO_CLAIM, { id });

export const unclaimedJobs = (projectDir: string): Promise<StudioJob[]> =>
  mainBridge.call(MAIN_CHANNELS.STUDIO_UNCLAIMED, { projectDir });

export type StartOptions = {
  /** The price the user was shown: a paid job that costs more does not start. */
  maxUsd?: number;
  /** Started by an agent: the user is asked before anything is paid. */
  agent?: boolean;
  projectDir?: string;
};

export const startJob = (id: string, request: StudioRequest, options: StartOptions): Promise<StudioJob> =>
  mainBridge.call(MAIN_CHANNELS.STUDIO_START, { id, request, ...options });

/**
 * Starts a job for `request` and follows it to its end. `onUpdate` hears
 * every state the job is seen in, the first one included. Resolves with the
 * job as it ended, failed and canceled jobs included, which say why in
 * `error`; rejects only when the job could not be started or followed.
 */
export async function runJob(request: StudioRequest, options: StartOptions, onUpdate: (job: StudioJob) => void): Promise<StudioJob> {
  return followJob(await startJob(newJobId(), request, options), onUpdate);
}

/** Follows a job to its end. */
export async function followJob(job: StudioJob, onUpdate: (job: StudioJob) => void): Promise<StudioJob> {
  onUpdate(job);
  let failures = 0;
  while (!isTerminal(job)) {
    await sleep(POLL_INTERVAL);
    try {
      job = await getJob(job.id);
      failures = 0;
      onUpdate(job);
    } catch (error) {
      if (++failures >= MAX_FAILURES) {
        throw error;
      }
    }
  }
  return job;
}

/** Why a job did not succeed, in a sentence for the user. */
export function jobFailure(job: StudioJob): string {
  if (job.status === "canceled") return "The generation was canceled.";
  return job.error?.message || "The generation failed.";
}

/** The file a request names a library asset by: where it is on this machine. */
export function fileRef(library: AssetLibrary, asset: Asset): { path: string } {
  if (isUrlSource(asset.source) || !library.fs.absolute) {
    throw new Error("This file is on the web. Add it to the project first.");
  }
  return { path: library.fs.absolute(asset.source) };
}

/** Takes one file a job made into the library, noting the job it came from. */
export async function storeFile(library: AssetLibrary, job: StudioJob, file: StudioFile): Promise<Asset> {
  const asset = await library.store(await library.fs.file(file.path), { name: file.filename });
  return library.update(asset, { job: job.id });
}
