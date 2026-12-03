# generate

Start a job on a generative model and return it at once, with its estimated run time and its price in dollars. Free models run on the user's ChatGPT plan (`codex-image`), on this Mac (the `mac-` tools) or in the app ([`sam-2.1`](./segment.md)); the rest are paid from the user's Sume account, and the app asks the user before one starts. [models.md](../models.md) lists them all.

| | |
| --- | --- |
| MCP tool | `generate` |
| CLI | `diffusion generate <model> [fields] [options]` |
| CLI aliases | `diffusion gen` |

## Input

The input is the model's request — `model` plus that model's fields — with two fields of the tool's own. Every model and the fields it takes are listed in [models.md](../models.md).

| Field | Type | CLI | Description |
| --- | --- | --- | --- |
| `model` | `string`, required | `<model>` | the model to run, one of the ids in [models.md](../models.md) |
| *the model's fields* | | `[fields]`, `-p, --prompt <text>` | `prompt`, `images`, `aspectRatio`, `duration`, … as the model takes them. On the CLI one JSON object; `--prompt` sets `prompt` without JSON quoting |
| `output` | `string` | `-o, --output <path>` | file the result is saved as: a library path like `b-roll/fox.png` (needs an open project) or an absolute path; its extension is corrected to what the model made, several files are numbered (`fox-1.png`, `fox-2.png`), and a file already there is replaced (default: the library's root under the model's name for it with a project open, its files under `assets/`; else a fresh directory under the system temp dir). On the CLI a path starting with `.` resolves against the working directory. |
| `maxUsd` | `number` | `--max-usd <n>` | refuse to start the job if it costs more dollars than this |
| `estimate` | `boolean` | `--estimate` | don't start the job: answer with only its `usd` and `etaSeconds`, spending nothing (see [Estimating](#estimating)) |

A request a model cannot run is answered with what to fix (`invalid-input`). Read the model's entry in [models.md](../models.md) rather than guessing.

## Files

Where a field takes a file (`images`, `startFrame`, `endFrame`, `image`, `video`), put a `{ "path": … }` object: an absolute path (with or without an open project), or a library path like `b-roll/clip.mp4` (needs an open project). A file on the web has to be added to the project first. A paid model's files are uploaded to Sume; a free model reads them in place.

```json
{
  "model": "nano-banana-pro",
  "prompt": "The fox from the first image in the snowy forest of the second, golden hour",
  "images": [{ "path": "/Users/me/refs/fox.png" }, { "path": "b-roll/forest.jpg" }],
  "aspectRatio": "16:9",
  "resolution": "2K"
}
```

```bash
diffusion generate codex-image --prompt "A red fox at dawn, misty meadow, telephoto"
diffusion generate nano-banana-pro --prompt "The fox in the forest" '{"images":[{"path":"./fox.png"},{"path":"./forest.jpg"}],"aspectRatio":"16:9"}'
diffusion generate wan-3.0 --prompt "The fox turns and runs into the trees" '{"startFrame":{"path":"./fox.png"},"duration":6}' -o ./fox-run.mp4
diffusion generate mac-remove-background '{"image":{"path":"./fox.png"}}'
```

## Estimating

With `estimate`, the request is priced instead of run: no job starts, nothing is spent, and the answer is the job's price and run time alone. Ask before a job whose price matters — a long video, a large `count`, a tool priced by its input's length — or to compare models for the same request.

```bash
diffusion generate veo-3.1-fast --prompt "The fox turns and runs into the trees" '{"duration":8}' --estimate
# prints { "usd": …, "etaSeconds": … }
```

`output` and `maxUsd` are ignored. A free model costs `0`.

## Where the files go

`output` names the file the result is saved as, chosen when the job starts:

- **The extension is the model's.** What a model makes decides the type, so an extension that does not match is replaced and a missing one is added: `fox.jpg` becomes `fox.png` when the model made a PNG, `clips/run` becomes `clips/run.mp4`. Read the returned `path`, not the one you asked for.
- **Several files are numbered.** A job that makes more than one (an image `count` above 1) saves `fox-1.png`, `fox-2.png`, …; a single file is saved at the path itself.
- **A library path** (`b-roll/fox.png`, needs an open project) puts the file into the project's library, under `assets/`, named by `src` like any other asset, and notes the job it came from, as the app's own generations do. A file the project made already at that path is replaced, and everything naming it shows the new one; a file linked from elsewhere on disk is never written over, and the result gets a free name next to it instead.
- **An absolute path** saves the file there, replacing a file already there.
- **Left out**, the file goes into the open project's library at its root under the model's name for it (`red-fox-at-dawn.png`, numbered if taken), or where a local model files its own (`sam-2.1`: `masks/<video>/Tracking <n>.mask`); with no project open, into a fresh directory of the job's own under the system temp dir, as [`transcribe`](./transcribe.md) and the other inspection tools do.

The files are saved by the first [`job`](./job.md) call that sees the job succeed (a local model's library files as soon as it does); later calls return the same paths. A file that went into the library records the job in `assets.yml` (its `job` field), so what made it can be looked up later.

## Output

With `estimate`, `{ usd, etaSeconds }` and nothing else. Otherwise, the job as it is when the call returns, and the same shape [`job`](./job.md) returns.

```ts
{
  id: string;                         // for `job`
  status: string;                     // queued, running → succeeded, failed or canceled; stop polling once it has ended
  etaSeconds: number;                 // estimated seconds the model runs for
  etaRemainingSeconds: number | null; // estimated seconds left while running
  usd: number;                        // dollars, 0 for a free model; refunded if the job fails
  error: { code: string; message: string } | null;  // why it failed or was canceled
  progress?: number | null;           // a local model's job: 0..1 through its current `phase`
  details?: object;                   // a local model's job: what it found, model by model (see models.md)
  assets: Array<{                     // the files it made, empty until it succeeds
    path: string;                     // absolute path of the saved file
    src?: string;                     // its library path, for `src`, when it went into the library
    // …and filename, mimeType, size
  }>;
}
```

## Errors

- The user declined a paid job: nothing was started. Do not ask again.
- `invalid-input` — the model cannot run the request; the message names the field and what it takes.
- `no-project` — `output` or a file is a library path and no project is open.
- `not-found` — a `{ path }` names no file.
- The job costs more than `maxUsd`, or Sume refused it (no balance, no key): the message says so.
