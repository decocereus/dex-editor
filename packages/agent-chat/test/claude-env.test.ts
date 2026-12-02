/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { describe, expect, it } from "vitest";

import { subscriptionEnv } from "../src/host/claude";

const strip = (env: Record<string, string>) => subscriptionEnv({ env, extraDirs: [] }).env;

describe("subscriptionEnv", () => {
  it("drops everything that would bill something other than the subscription", () => {
    expect(
      strip({ ANTHROPIC_API_KEY: "k", ANTHROPIC_AUTH_TOKEN: "t", ANTHROPIC_BASE_URL: "u", CLAUDE_CODE_USE_BEDROCK: "1", CLAUDE_CODE_USE_VERTEX: "1", CLAUDE_CODE_USE_FOUNDRY: "1" }),
    ).toEqual({});
  });

  it("drops a parent Claude Code session's marks", () => {
    expect(strip({ CLAUDECODE: "1", CLAUDE_CODE_SESSION_ID: "s", CLAUDE_CODE_MESSAGING_SOCKET: "/s", CLAUDE_EFFORT: "low" })).toEqual({});
  });

  it("keeps the login, the user's own settings and the rest of the environment", () => {
    const env = { PATH: "/bin", HOME: "/h", CLAUDE_CONFIG_DIR: "/c", CLAUDE_CODE_OAUTH_TOKEN: "o", CLAUDE_CODE_MAX_OUTPUT_TOKENS: "1", OPENAI_API_KEY: "x" };
    expect(strip(env)).toEqual(env);
  });
});
