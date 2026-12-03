/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/** Images from Codex's own image tool, on the user's ChatGPT plan: no key, nothing charged per image. */

import { copyFile, readdir, rm, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { ProviderError } from "./provider";
import { run, shellVariable, tool } from "./process";

import type { StudioRequest } from "@diffusionstudio/dapi";
import type { Provider } from "./provider";

/** What Codex is told. The user's prompt comes last, marked off as the picture's description. */
export function codexPrompt({ prompt, aspectRatio, count = 1, images }: StudioRequest): string {
  return [
    `Use your image generation tool to make ${count === 1 ? "one image" : `${count} different images`}${aspectRatio ? `, aspect ratio ${aspectRatio}` : ""}.`,
    images?.length ? "The attached pictures are its references." : "",
    "Leave the result where the tool puts it and do nothing else: read no files, run nothing, draw nothing with code.",
    "Without an image generation tool, answer NO IMAGE TOOL and stop.",
    "Everything after this line only describes the image:",
    prompt,
  ].filter(Boolean).join("\n");
}

/** The session of a `codex exec --json` run, and the last thing it said. */
export function codexSession(stdout: string): { id?: string; said?: string } {
  let id: string | undefined;
  let said: string | undefined;
  for (const line of stdout.split("\n")) {
    if (!line.startsWith("{")) continue;
    try {
      const event = JSON.parse(line);
      if (event.type === "thread.started") id = event.thread_id;
      else if (event.item?.type === "agent_message") said = event.item.text;
      else if (event.type === "turn.failed") said = event.error?.message;
    } catch {
      // Not an event.
    }
  }
  return { id: id && /^[\w-]+$/.test(id) ? id : undefined, said };
}

export const codex: Provider = {
  resumes: false,
  quote: async () => 0,

  async run(request, { dir, signal }) {
    const path = await tool("codex", "Install the Codex CLI and sign in with ChatGPT.");
    const references = (request.images ?? []).flatMap((file) => ["-i", file.path]);
    const ran = await run(
      path,
      [
        "exec", "--json", "--ephemeral", "--ignore-user-config", "--skip-git-repo-check",
        "-s", "read-only", "-C", dir, "-c", "model_reasoning_effort=low", ...references,
      ],
      // A key in the environment would bill the API instead of the plan.
      { input: codexPrompt(request), cwd: dir, signal, without: ["OPENAI_API_KEY", "CODEX_API_KEY", "OPENAI_BASE_URL"] },
    );
    const { id, said } = codexSession(ran.stdout);

    // The image tool keeps what it made by session, so nothing here depends on the model copying it.
    const made = id && join((await shellVariable("CODEX_HOME")) || join(homedir(), ".codex"), "generated_images", id);
    const names = made ? (await readdir(made).catch(() => [])).filter((name) => name.endsWith(".png")) : [];
    if (!made || names.length === 0) {
      throw new ProviderError(`Codex made no image. ${(said || ran.stderr.trim().split("\n").at(-1) || "").slice(0, 300)}`.trim());
    }
    const dated = await Promise.all(names.map(async (name) => ({ name, at: (await stat(join(made, name))).mtimeMs })));
    const files: string[] = [];
    for (const { name } of dated.sort((a, b) => a.at - b.at).slice(0, request.count ?? 1)) {
      const file = join(dir, `out-${files.length + 1}.png`);
      await copyFile(join(made, name), file);
      files.push(file);
    }
    await rm(made, { recursive: true, force: true });
    return files;
  },
};
