/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/** Running the user's own command line tools for a job: found on their PATH, stopped with the job or the app. */

import { spawn } from "node:child_process";
import { hydrateEnv, which } from "@diffusionstudio/agent-chat/host/env";

import type { HostEnv } from "@diffusionstudio/agent-chat/host/env";

let host: Promise<HostEnv> | undefined;

/** Where `name` is on the user's PATH; throws with `install` when it is nowhere. */
export async function tool(name: string, install: string): Promise<string> {
  const path = which(name, await (host ??= hydrateEnv()));
  if (!path) throw new Error(`\`${name}\` was not found on this Mac. ${install}`);
  return path;
}

/** A variable of the user's own shell, which an app opened from the Finder does not get. */
export async function shellVariable(name: string): Promise<string | undefined> {
  return (await (host ??= hydrateEnv())).env[name];
}

export type Ran = { code: number; stdout: string; stderr: string };

export type RunOptions = {
  input?: string;
  cwd?: string;
  signal?: AbortSignal;
  /** Variables the child does not get. */
  without?: string[];
  /** Hears every line of stdout and stderr as it comes. */
  onLine?(line: string): void;
};

const running = new Set<number>();
let stopping = false;

function kill(pid: number): void {
  try {
    process.kill(-pid, "SIGTERM");
  } catch {
    // Ended by itself.
  }
}

/** Stops everything still running, for when the app quits. What was stopped never answers: it did not fail. */
export function stopAll(): void {
  stopping = true;
  for (const pid of running) kill(pid);
}

export async function run(path: string, args: string[], { input, cwd, signal, without = [], onLine }: RunOptions = {}): Promise<Ran> {
  const env = { ...(await (host ??= hydrateEnv())).env };
  for (const name of without) delete env[name];
  signal?.throwIfAborted();

  return new Promise((resolve, reject) => {
    // A group of its own, so that what the tool spawned stops with it.
    const child = spawn(path, args, { cwd, env, detached: true, stdio: ["pipe", "pipe", "pipe"] });
    const { pid } = child;
    if (pid !== undefined) running.add(pid);
    const stop = () => pid !== undefined && kill(pid);
    signal?.addEventListener("abort", stop, { once: true });

    const text = { stdout: "", stderr: "" };
    for (const stream of ["stdout", "stderr"] as const) {
      let rest = "";
      child[stream].setEncoding("utf8").on("data", (chunk: string) => {
        text[stream] += chunk;
        const lines = (rest + chunk).split(/[\r\n]+/);
        rest = lines.pop()!;
        if (onLine) lines.forEach((line) => line && onLine(line));
      });
    }
    const done = () => {
      if (pid !== undefined) running.delete(pid);
      signal?.removeEventListener("abort", stop);
    };
    child.on("error", (error) => {
      done();
      reject(error);
    });
    child.on("close", (code) => {
      done();
      if (stopping) return;
      if (signal?.aborted) reject(signal.reason);
      else resolve({ code: code ?? -1, ...text });
    });
    child.stdin.on("error", () => {});
    child.stdin.end(input ?? "");
  });
}
