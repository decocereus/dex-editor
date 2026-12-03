# Models

Every model [`generate`](./tools/generate.md) runs, and the fields each takes. A request is `model` plus these fields; one a model cannot take is answered with what to fix.

| Kind | Models | Runs on | Cost |
| --- | --- | --- | --- |
| [Image](#image) | `codex-image` | the user's ChatGPT plan, through Codex | no charge per image |
| [Image](#image) | `flux-2-klein`, `gpt-image-2.5-sunburst`, `nano-banana-2.1`, `nano-banana-pro`, `flux-3-image`, `flux-2-pro`, `seedream-5.0-pro` | the user's Sume account | paid |
| [Video](#video) | `wan-3.0`, `seedance-2.5`, `kling-3-pro`, `kling-o3-pro`, `minimax-h3`, `minimax-h3-max`, `flux-3-video`, `grok-imagine-video-1.5`, `veo-3.1`, `veo-3.1-fast` | the user's Sume account | paid |
| [Tools](#tools) | `mac-upscale-image`, `mac-upscale-video`, `mac-remove-background` | this Mac | free |
| [Tools](#tools) | `topaz-video` | the user's Sume account | paid |
| [Local](#local) | `sam-2.1` | the app | free |

Paid models are charged in dollars; `estimate` gives the price. The app asks the user before an agent's paid job starts. Files a paid model takes are uploaded to Sume, where anyone with the link can open them. No model makes voices, music or sound effects.

## Image

| Field | Type | Description |
| --- | --- | --- |
| `prompt` | `string`, required | what to make, or how to change the reference images |
| `images` | `{ path }[]` | reference images, or images to edit; up to the model's limit below |
| `aspectRatio` | `string` | `16:9`, `9:16`, `1:1`, `4:3` or `3:4` |
| `resolution` | `string` | from the model's row; higher costs more |
| `count` | `integer` | images to make, 1–4 (default 1); each is its own file and is charged |

| Model | References | Resolutions |
| --- | --- | --- |
| `codex-image` | 5 | — |
| `flux-2-klein` | 4 | 1K, 2K |
| `gpt-image-2.5-sunburst` | 16 | 1K, 2K, 4K |
| `nano-banana-2.1` | 14 | 1K, 2K, 4K |
| `nano-banana-pro` | 14 | 1K, 2K, 4K |
| `flux-3-image` | 10 | 1K, 2K, 4K |
| `flux-2-pro` | 8 | 1K, 2K |
| `seedream-5.0-pro` | 10 | 1K, 2K |

## Video

| Field | Type | Description |
| --- | --- | --- |
| `prompt` | `string`, required | the shot: subject, action, camera, sound |
| `startFrame` | `{ path }` | an image the clip starts on; the clip takes its proportions |
| `endFrame` | `{ path }` | an image the clip ends on, with a `startFrame`; only models with *end* in their row |
| `duration` | `integer` | seconds, from the model's row |
| `aspectRatio` | `string` | from the model's row |
| `resolution` | `string` | from the model's row; higher costs more |

| Model | Frames | Durations (s) | Aspect ratios | Resolutions |
| --- | --- | --- | --- | --- |
| `wan-3.0` | start | 2–30 | all | 480p, 720p, 1080p |
| `seedance-2.5` | start, end | 4–30 | all | 480p, 720p, 1080p |
| `kling-3-pro` | start, end | 3–15 | 16:9, 9:16, 1:1 | 720p, 1080p, 4K |
| `kling-o3-pro` | start, end | 3–15 | 16:9, 9:16, 1:1 | 720p, 1080p, 4K |
| `minimax-h3` | start, end | 5–15 | all | 720p, 2K, 4K |
| `minimax-h3-max` | start, end | 5–15 | all | 480p, 720p, 1080p |
| `flux-3-video` | start, end | 5–20 | all | 720p, 1080p |
| `grok-imagine-video-1.5` | start | 1–15 | all | 480p, 720p, 1080p |
| `veo-3.1` | — | 4, 6, 8 | 16:9, 9:16 | 720p, 1080p |
| `veo-3.1-fast` | — | 4, 6, 8 | 16:9, 9:16 | 720p, 1080p |

*All* is 16:9, 9:16, 1:1, 4:3 and 3:4. Durations given as a range take any whole second in it.

## Tools

Each takes one file and returns one.

| Model | Fields | Returns |
| --- | --- | --- |
| `mac-upscale-image` | `image`: `{ path }`, required | a PNG 4× the size, up to 8192 px (Real-ESRGAN) |
| `mac-upscale-video` | `video`: `{ path }`, required; up to 1920×1080, not HDR | a MOV up to 4× the size and 4K, its sound kept. Slow: about 10 minutes for 30 s of 720p |
| `mac-remove-background` | `image`: `{ path }`, required | a PNG of the subject on a transparent background |
| `topaz-video` | `video`: `{ path }`, required, 2–60 s; `resolution`: `1080p` or `4K` | the video upscaled on Sume |

## Local

These run in the app, on this machine's GPU: free. A job is polled like any other with [`job`](./tools/job.md), with two fields of its own — `progress` (0..1 through its current `phase`) and `details` (what the model found) — and lasts only as long as the app: a job id is gone once the app restarts. The first use of a model downloads it.

| Model | | Makes | Fields |
| --- | --- | --- | --- |
| `sam-2.1` | SAM 2.1 — segments an object in a video and tracks it through the footage; `size` tiny (default), small, base-plus or large | a mask file (`.mask`) for a [`<mask src>`](./jsx/masks.md#mask-files) | [segment.md](./tools/segment.md) |
