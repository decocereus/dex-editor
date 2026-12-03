/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * The generative models the editor runs without a Diffusion Studio account:
 *
 * - `sume`: the user's own Sume account, through the `sume` CLI. Paid, in dollars.
 * - `codex`: the user's ChatGPT plan, through the `codex` CLI. No charge per run.
 * - `mac`: this machine's own models. Free.
 *
 * The desktop's main process runs them (apps/desktop/src/studio); the prompt
 * box, the tools and `generate` read what each takes from here.
 */

import { z } from "zod";
import { FileRef, requestFields } from "../local/fields";

export type StudioProvider = "sume" | "codex" | "mac";

export type StudioAspectRatio = "16:9" | "9:16" | "1:1" | "4:3" | "3:4";
export type StudioResolution = "4K" | "2K" | "1K" | "1080p" | "720p" | "480p";

type SumeModel = {
  id: string;
  /** Sume's name for a resolution, where it has another. */
  resolutions?: Partial<Record<StudioResolution, string>>;
  /** Fields every request carries. */
  fields?: Record<string, unknown>;
};

export type StudioModel = {
  /** What it makes. */
  kind: "image" | "video";
  provider: StudioProvider;
  /** Made from a prompt, or from a file (a tool). */
  from: "prompt" | "image" | "video";
  aspectRatios?: readonly StudioAspectRatio[];
  resolutions?: readonly StudioResolution[];
  /** Resolutions only some durations allow, with those durations. */
  resolutionDurations?: Partial<Record<StudioResolution, readonly number[]>>;
  /** Seconds. */
  durations?: readonly number[];
  /** How many files a request may ask for. */
  maxCount?: number;
  /** How many reference images it takes. */
  references?: number;
  /** The frames a video can start or end on. */
  frames?: readonly ("start" | "end")[];
  /** Seconds a run usually takes. */
  eta: number;
  sume?: SumeModel;
};

const ratios = ["16:9", "9:16", "1:1", "4:3", "3:4"] as const;
const span = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const both = ["start", "end"] as const;

const image = { kind: "image", provider: "sume", from: "prompt", aspectRatios: ratios, maxCount: 4, eta: 30 } as const;
const video = { kind: "video", provider: "sume", from: "prompt", eta: 150 } as const;

export const STUDIO_MODELS = {
  "codex-image": { kind: "image", provider: "codex", from: "prompt", aspectRatios: ratios, maxCount: 4, references: 5, eta: 60 },

  "flux-2-klein": { ...image, references: 4, resolutions: ["1K", "2K"], sume: { id: "flux-2-klein-9b" } },
  // Left to itself the model picks its dearest quality, $0.21 an image at 1K.
  "gpt-image-2.5-sunburst": { ...image, references: 16, resolutions: ["1K", "2K", "4K"], eta: 60, sume: { id: "gpt-image-2.5-sunburst", fields: { quality: "high" } } },
  "nano-banana-2.1": { ...image, references: 14, resolutions: ["1K", "2K", "4K"], sume: { id: "nano-banana-2.1" } },
  "nano-banana-pro": { ...image, references: 14, resolutions: ["1K", "2K", "4K"], sume: { id: "nano-banana-pro" } },
  "flux-3-image": { ...image, references: 10, resolutions: ["1K", "2K", "4K"], sume: { id: "flux-3-image" } },
  "flux-2-pro": { ...image, references: 8, resolutions: ["1K", "2K"], sume: { id: "flux-2-pro" } },
  "seedream-5.0-pro": { ...image, references: 10, resolutions: ["1K", "2K"], sume: { id: "seedream-5-pro" } },

  "seedance-2.5": { ...video, aspectRatios: ratios, resolutions: ["480p", "720p", "1080p"], durations: span(4, 30), frames: both, sume: { id: "seedance-2.5" } },
  "wan-3.0": { ...video, aspectRatios: ratios, resolutions: ["480p", "720p", "1080p"], durations: span(2, 30), frames: ["start"], sume: { id: "wan-3.0" } },
  "kling-3-pro": { ...video, aspectRatios: ["16:9", "9:16", "1:1"], resolutions: ["720p", "1080p", "4K"], durations: span(3, 15), frames: both, sume: { id: "kling-3", fields: { generate_audio: true } } },
  "kling-o3-pro": { ...video, aspectRatios: ["16:9", "9:16", "1:1"], resolutions: ["720p", "1080p", "4K"], durations: span(3, 15), frames: both, sume: { id: "kling-3-omni", fields: { generate_audio: true } } },
  "minimax-h3": { ...video, aspectRatios: ratios, resolutions: ["720p", "2K", "4K"], durations: span(5, 15), frames: both, sume: { id: "minimax-h3", resolutions: { "720p": "768p" } } },
  "minimax-h3-max": { ...video, aspectRatios: ratios, resolutions: ["480p", "720p", "1080p"], durations: span(5, 15), frames: both, sume: { id: "minimax-h3-max", resolutions: { "720p": "768p" } } },
  "flux-3-video": { ...video, aspectRatios: ratios, resolutions: ["720p", "1080p"], durations: span(5, 20), frames: both, sume: { id: "flux-3-video" } },
  "grok-imagine-video-1.5": { ...video, aspectRatios: ratios, resolutions: ["480p", "720p", "1080p"], durations: span(1, 15), frames: ["start"], sume: { id: "grok-imagine-video-1.5" } },
  "veo-3.1": { ...video, aspectRatios: ["16:9", "9:16"], resolutions: ["720p", "1080p"], durations: [4, 6, 8], sume: { id: "veo-3.1", fields: { generate_audio: true } } },
  "veo-3.1-fast": { ...video, aspectRatios: ["16:9", "9:16"], resolutions: ["720p", "1080p"], durations: [4, 6, 8], sume: { id: "veo-3.1-fast", fields: { generate_audio: true } } },

  "mac-upscale-image": { kind: "image", provider: "mac", from: "image", eta: 8 },
  "mac-upscale-video": { kind: "video", provider: "mac", from: "video", eta: 300 },
  "mac-remove-background": { kind: "image", provider: "mac", from: "image", eta: 3 },
  "topaz-video": { kind: "video", provider: "sume", from: "video", resolutions: ["1080p", "4K"], eta: 180, sume: { id: "topaz-video" } },
} as const satisfies Record<string, StudioModel>;

export type StudioModelId = keyof typeof STUDIO_MODELS;

export const STUDIO_MODEL_IDS = Object.keys(STUDIO_MODELS) as [StudioModelId, ...StudioModelId[]];

export const isStudioModel = (model: string): model is StudioModelId => Object.hasOwn(STUDIO_MODELS, model);

export const studioModel = (id: StudioModelId): StudioModel => STUDIO_MODELS[id];

/** Whether a run of `id` costs money. */
export const isPaid = (id: StudioModelId): boolean => studioModel(id).provider === "sume";

export const STUDIO_JOB_PREFIX = "studio-";

export const isStudioJobId = (id: string): boolean => id.startsWith(STUDIO_JOB_PREFIX);

/** The fields of every model's request; `studioRequest` holds each model to its own. */
const fields = z.strictObject({
  ...requestFields,
  model: z.enum(STUDIO_MODEL_IDS),
  prompt: z.string().trim().min(1).max(20_000).optional(),
  aspectRatio: z.string().optional(),
  resolution: z.string().optional(),
  duration: z.number().optional(),
  count: z.number().int().min(1).optional(),
  images: z.array(FileRef).optional(),
  startFrame: FileRef.optional(),
  endFrame: FileRef.optional(),
  image: FileRef.optional(),
  video: FileRef.optional(),
});

export const STUDIO_FIELDS = Object.keys(fields.shape).filter((key) => key !== "model" && !(key in requestFields));

/** A request, checked against what its model takes. File paths in it are as the caller gave them. */
export const studioRequest = fields.transform(({ output: _output, maxUsd: _maxUsd, estimate: _estimate, ...request }, ctx) => {
  const model = studioModel(request.model);
  const fail = (field: string, message: string) => ctx.addIssue({ code: "custom", path: [field], message });
  const oneOf = (field: "aspectRatio" | "resolution" | "duration", allowed: readonly (string | number)[] | undefined) => {
    const value = request[field];
    if (value === undefined) return;
    if (!allowed) fail(field, `${request.model} takes no ${field}.`);
    else if (!allowed.includes(value)) fail(field, `${request.model} takes ${field} ${allowed.join(", ")} (got ${value}).`);
  };
  oneOf("aspectRatio", model.aspectRatios);
  oneOf("resolution", model.resolutions);
  oneOf("duration", model.durations);

  if (model.from === "prompt" && !request.prompt) fail("prompt", `${request.model} needs a prompt.`);
  if (model.from !== "prompt" && request.prompt) fail("prompt", `${request.model} takes no prompt.`);
  for (const media of ["image", "video"] as const) {
    if (model.from === media && !request[media]) fail(media, `${request.model} needs ${media}: { "path": … }.`);
    if (model.from !== media && request[media]) fail(media, `${request.model} takes no ${media}.`);
  }
  if ((request.count ?? 1) > (model.maxCount ?? 1)) fail("count", `${request.model} makes at most ${model.maxCount ?? 1} at a time.`);
  if ((request.images?.length ?? 0) > (model.references ?? 0)) fail("images", `${request.model} takes at most ${model.references ?? 0} reference images.`);
  if (request.startFrame && !model.frames?.includes("start")) fail("startFrame", `${request.model} cannot start on a given frame.`);
  if (request.endFrame && !model.frames?.includes("end")) fail("endFrame", `${request.model} cannot end on a given frame.`);
  if (request.endFrame && !request.startFrame) fail("endFrame", "An end frame needs a start frame.");
  return request;
});

export type StudioRequest = z.output<typeof studioRequest>;

/** A file a job made, on this machine. */
export type StudioFile = { path: string; filename: string; mimeType: string; size: number };

export type StudioJob = {
  id: string;
  model: StudioModelId;
  request: StudioRequest;
  status: "queued" | "running" | "succeeded" | "failed" | "canceled";
  phase: "queued" | "running" | "finalizing" | null;
  /** 0..1, for a model that reports it. */
  progress: number | null;
  /** Dollars the job costs: 0 for a free model. */
  usd: number;
  etaSeconds: number;
  etaRemainingSeconds: number | null;
  name: string | null;
  assets: StudioFile[];
  error: { code: "INVALID_INPUT" | "PROVIDER_ERROR" | "CANCELED" | "INTERNAL"; message: string } | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  expiresAt: null;
};

export type StudioEstimate = { usd: number; etaSeconds: number };
