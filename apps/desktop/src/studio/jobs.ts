/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * The jobs of the models in `STUDIO_MODELS`, each a directory under `root`
 * with its record (`job.json`) and files. Records outlast the app: "Rerun" and
 * an asset's details read them, and a paid job the app quit on is taken up
 * again when it starts.
 */

import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join } from "node:path";
import { isPaid, isStudioJobId, studioModel } from "@diffusionstudio/dapi";
import { ProviderError } from "./provider";

import type { StudioEstimate, StudioFile, StudioJob, StudioProvider, StudioRequest } from "@diffusionstudio/dapi";
import type { Provider } from "./provider";

export type StudioStart = {
  /** The job's id, made by the caller so it can cancel a start that is still asking. */
  id: string;
  request: StudioRequest;
  /** The price the user was shown; a paid job over it does not start. */
  maxUsd?: number;
  /** Started by an agent: the user is asked before anything is paid. */
  agent?: boolean;
  /** The project the files are for. */
  projectDir?: string;
};

type JobRecord = {
  job: StudioJob;
  maxUsd: number;
  projectDir?: string;
  /** Whether a project or a tool has taken the files. */
  claimed: boolean;
  state: unknown;
};

type Entry = { record: JobRecord; controller: AbortController; since: number };

export type StudioDeps = {
  root: string;
  providers: Record<StudioProvider, Provider>;
  /** Asks the user whether an agent may spend `usd`. */
  confirm(request: StudioRequest, usd: number, signal: AbortSignal): Promise<boolean>;
  now?(): number;
};

/** A price a hair over the one shown is rounding, not a rise. */
const CENT = 0.005;

const MIME: Record<string, string> = {
  ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
};

/** A short file stem: the prompt's first words, or what was done to which file. */
export function nameOf(request: StudioRequest): string {
  const source = request.image?.path ?? request.video?.path;
  if (source) {
    const stem = basename(source, extname(source));
    return `${stem}${request.model === "mac-remove-background" ? "-cutout" : "-upscaled"}`;
  }
  const words = (request.prompt ?? "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, " ").trim().split(" ");
  let name = "";
  for (const word of words.slice(0, 7)) {
    if (name.length + word.length > 48) break;
    name += (name && "-") + word;
  }
  return name || "generation";
}

export class Studio {
  private readonly entries = new Map<string, Entry>();
  /** Starts that are pricing or asking, by the id the job will have. */
  private readonly starting = new Map<string, AbortController>();

  private readonly deps: StudioDeps;

  constructor(deps: StudioDeps) {
    this.deps = deps;
  }

  private provider(request: StudioRequest): Provider {
    return this.deps.providers[studioModel(request.model).provider];
  }

  private dir(id: string): string {
    if (!isStudioJobId(id) || !/^[\w-]+$/.test(id)) throw new Error(`No job ${id}.`);
    return join(this.deps.root, id);
  }

  async estimate(request: StudioRequest): Promise<StudioEstimate> {
    return { usd: await this.provider(request).quote(request), etaSeconds: studioModel(request.model).eta };
  }

  async start({ id, request, maxUsd, agent, projectDir }: StudioStart): Promise<StudioJob> {
    const dir = this.dir(id);
    const existing = await this.find(id);
    if (existing) return this.view(existing);
    if (this.starting.has(id)) throw new Error(`Job ${id} is starting already.`);

    const controller = new AbortController();
    this.starting.set(id, controller);
    try {
      const usd = await this.provider(request).quote(request);
      controller.signal.throwIfAborted();
      if (isPaid(request.model)) {
        if (maxUsd === undefined && !agent) throw new Error("The price was not known yet. Try again in a moment.");
        if (maxUsd !== undefined && usd > maxUsd + CENT) {
          throw new Error(`This costs $${usd.toFixed(2)}, over the $${maxUsd.toFixed(2)} agreed to. Nothing was started.`);
        }
        if (agent && !(await this.deps.confirm(request, usd, controller.signal))) {
          throw new Error("The user declined this paid generation. Nothing was started or charged; do not ask again unless they bring it up.");
        }
        controller.signal.throwIfAborted();
      }

      const record: JobRecord = {
        job: {
          id,
          model: request.model,
          request,
          status: "queued",
          phase: "queued",
          progress: null,
          usd,
          etaSeconds: studioModel(request.model).eta,
          etaRemainingSeconds: null,
          name: nameOf(request),
          assets: [],
          error: null,
          createdAt: this.time(),
          startedAt: null,
          completedAt: null,
          expiresAt: null,
        },
        maxUsd: usd + CENT,
        projectDir,
        claimed: false,
        state: null,
      };
      await mkdir(dir, { recursive: true });
      const entry = { record, controller: new AbortController(), since: 0 };
      this.entries.set(id, entry);
      await this.save(record);
      void this.execute(entry);
      return this.view(entry);
    } finally {
      this.starting.delete(id);
    }
  }

  async get(id: string): Promise<StudioJob> {
    return this.view(await this.require(id));
  }

  /** Gives a job up; a paid one its provider cannot stop runs on, and says so. */
  async cancel(id: string): Promise<StudioJob> {
    const starting = this.starting.get(id);
    if (starting) {
      starting.abort(new Error("Canceled."));
      throw new Error("Canceled.");
    }
    const entry = await this.require(id);
    if (ended(entry.record.job)) return this.view(entry);
    await this.provider(entry.record.job.request).cancel?.(entry.record.state);
    if (!ended(entry.record.job)) {
      await this.end(entry, "canceled", { code: "CANCELED", message: "Canceled." });
      entry.controller.abort(new Error("Canceled."));
    }
    return this.view(entry);
  }

  /** Notes that the files have been taken, so they are not offered again. */
  async claim(id: string): Promise<void> {
    const { record } = await this.require(id);
    record.claimed = true;
    await this.save(record);
  }

  /** Takes up the paid jobs the app quit on; the rest of what was running has failed. */
  async resume(): Promise<void> {
    for (const name of await readdir(this.deps.root).catch(() => [])) {
      if (!isStudioJobId(name)) continue;
      const entry = await this.find(name);
      if (!entry || ended(entry.record.job) || this.starting.has(name) || entry.since) continue;
      if (this.provider(entry.record.job.request).resumes) void this.execute(entry);
      else await this.end(entry, "failed", { code: "INTERNAL", message: "The app quit before this finished." });
    }
  }

  /** Jobs for `projectDir` that no one took the files of: the app quit while they ran. */
  async unclaimed(projectDir: string): Promise<StudioJob[]> {
    const jobs: StudioJob[] = [];
    for (const { record } of this.entries.values()) {
      if (record.projectDir === projectDir && !record.claimed && isPaid(record.job.model) && record.job.status !== "failed" && record.job.status !== "canceled") {
        jobs.push(record.job);
      }
    }
    return jobs;
  }

  private async execute(entry: Entry): Promise<void> {
    const { record, controller } = entry;
    const { job } = record;
    const files = join(this.dir(job.id), "files");
    entry.since = this.now();
    try {
      await rm(files, { recursive: true, force: true });
      await mkdir(files, { recursive: true });
      Object.assign(job, { status: "running", phase: "running", startedAt: job.startedAt ?? this.time() });
      await this.save(record);
      const made = await this.provider(job.request).run(job.request, {
        dir: files,
        signal: controller.signal,
        maxUsd: record.maxUsd,
        saved: record.state,
        save: async (state) => {
          record.state = state;
          await this.save(record);
        },
        report: (progress) => void (job.progress = Math.min(1, Math.max(0, progress))),
      });
      if (made.length === 0) throw new ProviderError("The model returned nothing.");
      const assets = await Promise.all(made.map((path, i) => this.file(path, job.name!, made.length > 1 ? i + 1 : 0)));
      if (ended(job)) return;
      job.assets = assets;
      await this.end(entry, "succeeded", null);
    } catch (error) {
      if (ended(job)) return;
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[studio] ${job.model} ${job.id}: ${message}`);
      const known = error instanceof ProviderError;
      await this.end(entry, "failed", { code: known ? "PROVIDER_ERROR" : "INTERNAL", message }, known && error.unsettled);
    }
  }

  /** A made file under its readable name. */
  private async file(path: string, name: string, index: number): Promise<StudioFile> {
    const extension = extname(path).toLowerCase();
    const filename = `${name}${index ? `-${index}` : ""}${extension}`;
    const target = join(dirname(path), filename);
    if (target !== path) await rename(path, target);
    return { path: target, filename, mimeType: MIME[extension] ?? "application/octet-stream", size: (await stat(target)).size };
  }

  private async end(entry: Entry, status: "succeeded" | "failed" | "canceled", error: StudioJob["error"], charged = status === "succeeded"): Promise<void> {
    const { job } = entry.record;
    Object.assign(job, { status, error, phase: null, completedAt: this.time(), progress: status === "succeeded" ? 1 : job.progress });
    // Sume refunds a job that fails or is canceled.
    if (!charged) job.usd = 0;
    await this.save(entry.record);
  }

  private view(entry: Entry): StudioJob {
    const { job } = entry.record;
    if (ended(job) || !entry.since) return { ...job };
    const elapsed = (this.now() - entry.since) / 1000;
    const remaining = job.progress ? (elapsed / job.progress) * (1 - job.progress) : job.etaSeconds - elapsed;
    return { ...job, etaRemainingSeconds: remaining > 0 ? Math.round(remaining) : null };
  }

  private async require(id: string): Promise<Entry> {
    const entry = await this.find(id);
    if (!entry) throw new Error(`No job ${id}.`);
    return entry;
  }

  private async find(id: string): Promise<Entry | undefined> {
    const known = this.entries.get(id);
    if (known) return known;
    const text = await readFile(join(this.dir(id), "job.json"), "utf8").catch(() => undefined);
    if (text === undefined) return undefined;
    // Asked for twice at once, the first one read stands.
    const raced = this.entries.get(id);
    if (raced) return raced;
    const entry = { record: JSON.parse(text) as JobRecord, controller: new AbortController(), since: 0 };
    this.entries.set(id, entry);
    return entry;
  }

  private saving: Promise<unknown> = Promise.resolve();

  /** Writes a record whole or not at all, one at a time. */
  private save(record: JobRecord): Promise<void> {
    const path = join(this.dir(record.job.id), "job.json");
    const text = JSON.stringify(record, null, 2);
    const saved = this.saving.then(async () => {
      await writeFile(`${path}.tmp`, text);
      await rename(`${path}.tmp`, path);
    });
    this.saving = saved.catch(() => {});
    return saved;
  }

  private now(): number {
    return this.deps.now?.() ?? Date.now();
  }

  private time(): string {
    return new Date(this.now()).toISOString();
  }
}

function ended(job: StudioJob): boolean {
  return job.status === "succeeded" || job.status === "failed" || job.status === "canceled";
}
