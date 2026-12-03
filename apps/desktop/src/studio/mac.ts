/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/** The tools that run on this Mac: Apple's video upscaler and subject mask, and Real-ESRGAN for images. */

import { app } from "electron";
import { existsSync } from "node:fs";
import { extname, join } from "node:path";
import { ProviderError } from "./provider";
import { run, tool } from "./process";

import type { Provider, ProviderRun } from "./provider";

/** Real-ESRGAN makes four times the size; from a longer side than this it would pass 8K. */
const MAX_IMAGE_INPUT = 2048;
/** Containers AVFoundation does not open. */
const FOREIGN = /^\.(webm|mkv|avi|flv|wmv|ogv)$/i;

const ESRGAN_URL = "https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesrgan-ncnn-vulkan-20220424-macos.zip";

function helper(): string {
  const path = join(__dirname, "dex-media");
  if (!existsSync(path)) throw new ProviderError("This build has no media helper: build it on an Apple silicon Mac with Xcode 26.");
  return path;
}

/** Real-ESRGAN and its models: it would look for them from the current directory. */
function esrgan(): { program: string; models: string } {
  const dir = join(app.getPath("userData"), "tools", "realesrgan");
  const path = join(dir, "realesrgan-ncnn-vulkan");
  if (!existsSync(path)) throw new ProviderError(`Upscaling images needs Real-ESRGAN: unzip ${ESRGAN_URL} into "${dir}".`);
  return { program: path, models: join(dir, "models") };
}

async function checked(path: string, args: string[], { signal, report }: ProviderRun): Promise<void> {
  const ran = await run(path, args, {
    signal,
    onLine: (line) => {
      const fraction = /^progress ([\d.]+)$/.exec(line)?.[1];
      const percent = /^([\d.]+)%$/.exec(line)?.[1];
      if (fraction) report(Number(fraction));
      else if (percent) report(Number(percent) / 100);
    },
  });
  if (ran.code !== 0) throw new ProviderError(ran.stderr.trim().split("\n").at(-1) || `${path} failed (${ran.code}).`);
}

/** The GPU takes one job at a time. */
let queue: Promise<unknown> = Promise.resolve();

export const mac: Provider = {
  resumes: false,
  quote: async () => 0,

  run(request, job) {
    const work = queue.then(async () => {
      job.signal.throwIfAborted();
      if (request.model === "mac-remove-background") {
        const out = join(job.dir, "out.png");
        await checked(helper(), ["remove-background", request.image!.path, out], job);
        return [out];
      }
      if (request.model === "mac-upscale-image") {
        const upright = join(job.dir, "in.png");
        const out = join(job.dir, "out.png");
        const { program, models } = esrgan();
        await checked(helper(), ["to-png", request.image!.path, upright, String(MAX_IMAGE_INPUT)], job);
        await checked(program, ["-i", upright, "-o", out, "-m", models, "-n", "realesrgan-x4plus"], job);
        if (!existsSync(out)) throw new ProviderError("Real-ESRGAN made no image.");
        return [out];
      }
      let source = request.video!.path;
      if (FOREIGN.test(extname(source))) {
        const ffmpeg = await tool("ffmpeg", "Run `brew install ffmpeg` to upscale clips of this kind.");
        const readable = join(job.dir, "in.mov");
        await checked(ffmpeg, ["-v", "error", "-y", "-i", source, "-c:v", "libx264", "-crf", "12", "-pix_fmt", "yuv420p", "-c:a", "aac", readable], job);
        source = readable;
      }
      const out = join(job.dir, "out.mov");
      await checked(helper(), ["upscale-video", source, out], job);
      return [out];
    });
    queue = work.catch(() => {});
    return work;
  },
};
