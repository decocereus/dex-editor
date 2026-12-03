/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { studioModel } from "@diffusionstudio/dapi";

import type { StudioAspectRatio, StudioModelId, StudioResolution } from "@diffusionstudio/dapi";

export type PromptMode = "IMAGE" | "VIDEO" | "VOICE" | "AUDIO";

/** What an aspect ratio is worth in pixels, at 1080p. */
export const ASPECT_RATIO_DIMENSIONS: Record<string, { width: number; height: number }> = {
  "16:9": { width: 1920, height: 1080 },
  "9:16": { width: 1080, height: 1920 },
  "1:1": { width: 1080, height: 1080 },
  "4:3": { width: 1440, height: 1080 },
  "3:4": { width: 1080, height: 1440 },
};

export const PROMPT_INPUT_MODE_OPTIONS: { value: PromptMode; label: string; icon: string }[] = [
  { value: "IMAGE", label: "Image", icon: "image" },
  { value: "VIDEO", label: "Video", icon: "film-video-export" },
];

/** The aspect ratios the prompt box offers; a model may take fewer. */
export type AspectRatio = StudioAspectRatio;

export const ASPECT_RATIO_OPTIONS: { value: AspectRatio; label: string; triggerLabel: string; icon: string }[] = [
  { value: "16:9", label: "16:9 \u00B7 Wide", triggerLabel: "16:9", icon: "aspect-ratio-16-9" },
  { value: "9:16", label: "9:16 \u00B7 Vertical", triggerLabel: "9:16", icon: "aspect-ratio-9-16" },
  { value: "1:1", label: "1:1 \u00B7 Square", triggerLabel: "1:1", icon: "aspect-ratio-1-1" },
  { value: "4:3", label: "4:3 \u00B7 Classic", triggerLabel: "4:3", icon: "aspect-ratio-4-3" },
  { value: "3:4", label: "3:4 \u00B7 Tall", triggerLabel: "3:4", icon: "aspect-ratio-3-4" },
];

/** Output resolutions, highest first; a model offers some of them. */
export const RESOLUTION_OPTIONS: { value: StudioResolution; label: string }[] = [
  { value: "4K", label: "4K" },
  { value: "2K", label: "2K" },
  { value: "1K", label: "1K" },
  { value: "1080p", label: "1080p" },
  { value: "720p", label: "720p" },
  { value: "480p", label: "480p" },
];

/** The resolution a mode's models start at, when they offer it. */
export const DEFAULT_RESOLUTION: Partial<Record<PromptMode, StudioResolution>> = { IMAGE: "1K", VIDEO: "720p" };

/** A voice the prompt box offers, with a sample to preview it by. */
export type VoiceOption = { value: string; label: string; thumbnail: string; description: string; previewUrl: string };

const voiceThumbnail = (n: number) => new URL(`../../assets/images/voice-thumbnails/${n % 18}.png`, import.meta.url).href;

export const ELEVENLABS_VOICE_OPTIONS: VoiceOption[] = [
  {
    value: "CwhRBWXzGAHq8TQ4Fs17",
    label: "Roger",
    thumbnail: new URL("@/assets/images/voice-thumbnails/0.png", import.meta.url).href,
    description: "Laid-back, casual, resonant.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/premade/voices/CwhRBWXzGAHq8TQ4Fs17/58ee3ff5-f6f2-4628-93b8-e38eb31806b0.mp3",
  },
  {
    value: "EXAVITQu4vr4xnSDxMaL",
    label: "Sarah",
    thumbnail: new URL("@/assets/images/voice-thumbnails/1.png", import.meta.url).href,
    description: "Mature, reassuring, confident.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/premade/voices/EXAVITQu4vr4xnSDxMaL/01a3e33c-6e99-4ee7-8543-ff2216a32186.mp3",
  },
  {
    value: "FGY2WhTYpPnrIDTdsKH5",
    label: "Laura",
    thumbnail: new URL("@/assets/images/voice-thumbnails/2.png", import.meta.url).href,
    description: "Enthusiast, quirky attitude.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/premade/voices/FGY2WhTYpPnrIDTdsKH5/67341759-ad08-41a5-be6e-de12fe448618.mp3",
  },
  {
    value: "IKne3meq5aSn9XLyUdCD",
    label: "Charlie",
    thumbnail: new URL("@/assets/images/voice-thumbnails/3.png", import.meta.url).href,
    description: "Deep, confident, energetic.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/premade/voices/IKne3meq5aSn9XLyUdCD/102de6f2-22ed-43e0-a1f1-111fa75c5481.mp3",
  },
  {
    value: "JBFqnCBsd6RMkjVDRZzb",
    label: "George",
    thumbnail: new URL("@/assets/images/voice-thumbnails/4.png", import.meta.url).href,
    description: "Warm, captivating storyteller.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/premade/voices/JBFqnCBsd6RMkjVDRZzb/e6206d1a-0721-4787-aafb-06a6e705cac5.mp3",
  },
  {
    value: "N2lVS1w4EtoT3dr4eOWO",
    label: "Callum",
    thumbnail: new URL("@/assets/images/voice-thumbnails/5.png", import.meta.url).href,
    description: "Husky trickster.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/premade/voices/N2lVS1w4EtoT3dr4eOWO/ac833bd8-ffda-4938-9ebc-b0f99ca25481.mp3",
  },
  {
    value: "SAz9YHcvj6GT2YYXdXww",
    label: "River",
    thumbnail: new URL("@/assets/images/voice-thumbnails/6.png", import.meta.url).href,
    description: "Relaxed, neutral, informative.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/premade/voices/SAz9YHcvj6GT2YYXdXww/e6c95f0b-2227-491a-b3d7-2249240decb7.mp3",
  },
  {
    value: "SOYHLrjzK2X1ezoPC6cr",
    label: "Harry",
    thumbnail: new URL("@/assets/images/voice-thumbnails/7.png", import.meta.url).href,
    description: "Fierce warrior.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/premade/voices/SOYHLrjzK2X1ezoPC6cr/86d178f6-f4b6-4e0e-85be-3de19f490794.mp3",
  },
  {
    value: "TX3LPaxmHKxFdv7VOQHJ",
    label: "Liam",
    thumbnail: new URL("@/assets/images/voice-thumbnails/8.png", import.meta.url).href,
    description: "Energetic, social media creator.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/premade/voices/TX3LPaxmHKxFdv7VOQHJ/63148076-6363-42db-aea8-31424308b92c.mp3",
  },
  {
    value: "Xb7hH8MSUJpSbSDYk0k2",
    label: "Alice",
    thumbnail: new URL("@/assets/images/voice-thumbnails/9.png", import.meta.url).href,
    description: "Clear, engaging educator.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/premade/voices/Xb7hH8MSUJpSbSDYk0k2/d10f7534-11f6-41fe-a012-2de1e482d336.mp3",
  },
  {
    value: "XrExE9yKIg1WjnnlVkGX",
    label: "Matilda",
    thumbnail: new URL("@/assets/images/voice-thumbnails/10.png", import.meta.url).href,
    description: "Knowledgeable, professional.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/premade/voices/XrExE9yKIg1WjnnlVkGX/b930e18d-6b4d-466e-bab2-0ae97c6d8535.mp3",
  },
  {
    value: "bIHbv24MWmeRgasZH58o",
    label: "Will",
    thumbnail: new URL("@/assets/images/voice-thumbnails/11.png", import.meta.url).href,
    description: "Relaxed optimist.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/premade/voices/bIHbv24MWmeRgasZH58o/8caf8f3d-ad29-4980-af41-53f20c72d7a4.mp3",
  },
  {
    value: "cgSgspJ2msm6clMCkdW9",
    label: "Jessica",
    thumbnail: new URL("@/assets/images/voice-thumbnails/12.png", import.meta.url).href,
    description: "Playful, bright, warm.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/premade/voices/cgSgspJ2msm6clMCkdW9/56a97bf8-b69b-448f-846c-c3a11683d45a.mp3",
  },
  {
    value: "cjVigY5qzO86Huf0OWal",
    label: "Eric",
    thumbnail: new URL("@/assets/images/voice-thumbnails/13.png", import.meta.url).href,
    description: "Smooth, trustworthy.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/premade/voices/cjVigY5qzO86Huf0OWal/d098fda0-6456-4030-b3d8-63aa048c9070.mp3",
  },
  {
    value: "hpp4J3VqNfWAUOO0d1Us",
    label: "Bella",
    thumbnail: new URL("@/assets/images/voice-thumbnails/14.png", import.meta.url).href,
    description: "Professional, bright, warm.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/premade/voices/hpp4J3VqNfWAUOO0d1Us/dab0f5ba-3aa4-48a8-9fad-f138fea1126d.mp3",
  },
  {
    value: "iP95p4xoKVk53GoZ742B",
    label: "Chris",
    thumbnail: new URL("@/assets/images/voice-thumbnails/15.png", import.meta.url).href,
    description: "Charming, down-to-earth.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/premade/voices/iP95p4xoKVk53GoZ742B/3f4bde72-cc48-40dd-829f-57fbf906f4d7.mp3",
  },
  {
    value: "nPczCjzI2devNBz1zQrb",
    label: "Brian",
    thumbnail: new URL("@/assets/images/voice-thumbnails/16.png", import.meta.url).href,
    description: "Deep, resonant, comforting.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/premade/voices/nPczCjzI2devNBz1zQrb/2dd3e72c-4fd3-42f1-93ea-abc5d4e5aa1d.mp3",
  },
  {
    value: "onwK4e9ZLuTAKqWW03F9",
    label: "Daniel",
    thumbnail: new URL("@/assets/images/voice-thumbnails/17.png", import.meta.url).href,
    description: "Steady broadcaster.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/premade/voices/onwK4e9ZLuTAKqWW03F9/7eee0236-1a72-4b86-b303-5dcadc007ba9.mp3",
  },
  {
    value: "pFZP5JQG7iQjIQuC4Bku",
    label: "Lily",
    thumbnail: new URL("@/assets/images/voice-thumbnails/0.png", import.meta.url).href,
    description: "Velvety actress.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/premade/voices/pFZP5JQG7iQjIQuC4Bku/89b68b35-b3dd-4348-a84a-a3c13a3c2b30.mp3",
  },
  {
    value: "pNInz6obpgDQGcFmaJgB",
    label: "Adam",
    thumbnail: new URL("@/assets/images/voice-thumbnails/1.png", import.meta.url).href,
    description: "Dominant, firm.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/premade/voices/pNInz6obpgDQGcFmaJgB/d6905d7a-dd26-4187-bfff-1bd3a5ea7cac.mp3",
  },
  {
    value: "pqHfZKP75CvOlQylNhV4",
    label: "Bill",
    thumbnail: new URL("@/assets/images/voice-thumbnails/2.png", import.meta.url).href,
    description: "Wise, mature, balanced.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/premade/voices/pqHfZKP75CvOlQylNhV4/d782b3ff-84ba-4029-848c-acf01285524d.mp3",
  },
  {
    value: "wBXNqKUATyqu0RtYt25i",
    label: "Adam",
    thumbnail: new URL("@/assets/images/voice-thumbnails/3.png", import.meta.url).href,
    description: "Natural, versatile narrator.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/database/workspace/1b0aef06ad1848988df4847a8d377baf/voices/wBXNqKUATyqu0RtYt25i/92f83238-5f85-4793-ba6b-dc2cdc482735.mp3",
  },
  {
    value: "YtJ0uNlI0V9EhriZURew",
    label: "Lyle",
    thumbnail: new URL("@/assets/images/voice-thumbnails/4.png", import.meta.url).href,
    description: "Smooth, laid-back storyteller.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/a6rzPVLi6gZYAP7IeBh5vjiIy2m2/voices/j7glXIoxefnytpNmZKtl/6dda088e-7fbd-44b0-a26b-60cf4618dbf6.mp3",
  },
];

/** Gemini's prebuilt voices, with the samples Google AI Studio plays. */
export const GEMINI_VOICE_OPTIONS: VoiceOption[] = (
  [
    ["Zephyr", "Bright, light, sunny."],
    ["Puck", "Upbeat, cheeky, energetic."],
    ["Charon", "Informative, measured newsreader."],
    ["Kore", "Firm, confident, composed."],
    ["Fenrir", "Excitable, animated, eager."],
    ["Leda", "Youthful, fresh, expressive."],
    ["Orus", "Firm, grounded, decisive."],
    ["Aoede", "Breezy, airy, carefree."],
    ["Callirrhoe", "Easy-going, relaxed, warm."],
    ["Autonoe", "Bright, clear, upbeat narrator."],
    ["Enceladus", "Breathy, hushed, intimate."],
    ["Iapetus", "Clear, crisp, articulate."],
    ["Umbriel", "Easy-going, friendly, laid-back."],
    ["Algieba", "Smooth, deep, velvety."],
    ["Despina", "Smooth, soft, polished."],
    ["Erinome", "Clear, precise, poised."],
    ["Algenib", "Gravelly, deep, rugged."],
    ["Rasalgethi", "Informative, professional presenter."],
    ["Laomedeia", "Upbeat, cheerful, animated."],
    ["Achernar", "Soft, gentle, soothing."],
    ["Alnilam", "Firm, strong, authoritative."],
    ["Schedar", "Even, steady, balanced."],
    ["Gacrux", "Mature, seasoned, assured."],
    ["Pulcherrima", "Forward, bold, direct."],
    ["Achird", "Friendly, approachable, kind."],
    ["Zubenelgenubi", "Casual, conversational, chill."],
    ["Vindemiatrix", "Gentle, calm, reassuring."],
    ["Sadachbia", "Lively, spirited, dynamic."],
    ["Sadaltager", "Knowledgeable, thoughtful educator."],
    ["Sulafat", "Warm, caring, inviting."],
  ] as const
).map(([name, description], i) => ({
  value: name,
  label: name,
  thumbnail: voiceThumbnail(i),
  description,
  previewUrl: `https://www.gstatic.com/aistudio/voices/samples/${name}.wav`,
}));

/**
 * A model the prompt box makes requests with, and the settings it takes: a
 * setting the model declares is offered (within the values given), one it
 * leaves out is neither offered nor sent. The settings are the API's request
 * fields, so a config becomes a request without knowing the model (see
 * `requests.ts`).
 */
export interface ModelOption {
  id: StudioModelId;
  mode: PromptMode;
  name: string;
  icon: string;
  description: string;
  /** Empty for a model that takes its proportions from the start frame. */
  aspectRatios?: readonly AspectRatio[];
  /** Images per generation. */
  counts?: number[];
  /** Seconds. */
  durations?: readonly number[];
  /** Output resolutions; a single one when the model offers no choice. */
  resolutions?: readonly StudioResolution[];
  /** Resolutions only some durations allow, with those durations. */
  resolutionDurations?: Partial<Record<StudioResolution, readonly number[]>>;
  /**
   * Seconds, for a model taking any whole second within a range instead of
   * `durations`. The presets are the lengths offered before a custom one; the
   * default is the model's when a request leaves the length out.
   */
  durationRange?: { min: number; max: number; default: number; presets: number[] };
  voices?: VoiceOption[];
  /** How many reference images the model takes. */
  references?: number;
  /** The frames a video can be made to start or end on. */
  frames?: readonly ("start" | "end")[];
}

/** A model as the prompt box offers it: how it is shown, over what it takes (see `STUDIO_MODELS`). */
function offer(id: StudioModelId, name: string, icon: string, description: string): ModelOption {
  const { kind, aspectRatios, resolutions, resolutionDurations, durations, maxCount, references, frames } = studioModel(id);
  return {
    id,
    mode: kind === "image" ? "IMAGE" : "VIDEO",
    name,
    icon,
    description,
    aspectRatios,
    resolutions,
    resolutionDurations,
    durations,
    references,
    frames,
    counts: maxCount ? Array.from({ length: maxCount }, (_, i) => i + 1) : undefined,
  };
}

/** Most relevant first, per mode: the order the model menu lists them in. */
export const MODEL_OPTIONS: ModelOption[] = [
  offer("codex-image", "GPT Image (your ChatGPT plan)", "large-openai", "No charge per image, made by Codex."),
  offer("flux-2-klein", "FLUX.2 Klein", "large-bfl", "Low budget, high quality, fast."),
  offer("gpt-image-2.5-sunburst", "GPT Image 2.5 Sunburst", "large-openai", "Precise detail, strong text, true edits."),
  offer("nano-banana-2.1", "Nano Banana 2.1", "large-google", "Google's newest, sharper edits at Flash cost."),
  offer("flux-3-image", "FLUX.3 Image", "large-bfl", "BFL's flagship, sharp up to 4K."),
  offer("nano-banana-pro", "Nano Banana Pro", "large-google", "Pro control, readable text, ultra consistent."),
  offer("seedream-5.0-pro", "Seedream 5.0 Pro", "large-bytedance", "Lifelike scenes, precise multi image edits."),
  offer("flux-2-pro", "FLUX.2 Pro", "large-bfl", "Frontier quality, consistent references."),
  offer("wan-3.0", "Wan 3.0", "large-wan", "Expressive motion, clips up to 30s."),
  offer("veo-3.1", "Veo 3.1", "large-google", "Realistic physics, complex scenes. Text only."),
  offer("flux-3-video", "FLUX.3 Video", "large-bfl", "Sharp detail with native audio."),
  offer("seedance-2.5", "Seedance 2.5", "large-bytedance", "Rich motion, lip-synced audio, up to 30s."),
  offer("veo-3.1-fast", "Veo 3.1 Fast", "large-google", "Same Veo engine, lower cost. Text only."),
  offer("kling-o3-pro", "Kling 3.0 Omni", "large-kling", "Multi-modal reasoning, strong scenes."),
  offer("minimax-h3", "MiniMax H3", "large-minimax", "Up to 4K with built-in audio."),
  offer("minimax-h3-max", "MiniMax H3 Max", "large-minimax", "Faster, cheaper H3 with native audio."),
  offer("kling-3-pro", "Kling 3.0 Pro", "large-kling", "Cinematic motion with built-in audio."),
  offer("grok-imagine-video-1.5", "Grok Imagine Video 1.5", "large-grok", "Quick clips from text or a frame."),
];

/** The model each mode starts with: the cheap one, not the most relevant. Nothing makes voices or audio yet. */
const DEFAULT_MODELS: Partial<Record<PromptMode, StudioModelId>> = {
  IMAGE: "codex-image",
  VIDEO: "wan-3.0",
};

/** The models the prompt box offers in `mode`. */
export const modelOptions = (mode: PromptMode) => MODEL_OPTIONS.filter((option) => option.mode === mode);

/** The model the prompt box starts `mode` with. */
export const defaultModelOption = (mode: PromptMode) => modelOption(DEFAULT_MODELS[mode] ?? "codex-image")!;

/** The prompt box's option for `id`; undefined for a model it doesn't make requests with (tools, text). */
export const modelOption = (id: string) => MODEL_OPTIONS.find((option) => option.id === id);

/** The durations `option` takes at `resolution`: fewer for a resolution only some durations allow. */
export const durationsAt = (option: ModelOption, resolution: StudioResolution | undefined) =>
  (resolution && option.resolutionDurations?.[resolution]) || option.durations;
