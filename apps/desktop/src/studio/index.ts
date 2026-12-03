/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/** The app's studio: its jobs under the user data directory, its providers, and the question before an agent spends money. */

import { app, dialog } from "electron";
import { join } from "node:path";
import { studioRequest } from "@diffusionstudio/dapi";
import { MAIN_CHANNELS } from "../main-channels";
import { codex } from "./codex";
import { confirmSpend } from "./confirm";
import { Studio } from "./jobs";
import { mac } from "./mac";
import { stopAll } from "./process";
import { sume } from "./sume";

import type { BrowserWindow } from "electron";
import type { mainBridge } from "../main-manager";

export function startStudio(bridge: typeof mainBridge, window: () => BrowserWindow | null): void {
  const studio = new Studio({
    root: join(app.getPath("userData"), "generations"),
    providers: { sume, codex, mac },
    confirm(request, usd, signal) {
      const owner = window();
      return confirmSpend((options) => (owner ? dialog.showMessageBox(owner, options) : dialog.showMessageBox(options)), request, usd, signal);
    },
  });

  bridge.handle(MAIN_CHANNELS.STUDIO_START, ({ request, ...start }) => studio.start({ ...start, request: studioRequest.parse(request) }));
  bridge.handle(MAIN_CHANNELS.STUDIO_ESTIMATE, ({ request }) => studio.estimate(studioRequest.parse(request)));
  bridge.handle(MAIN_CHANNELS.STUDIO_GET, ({ id }) => studio.get(id));
  bridge.handle(MAIN_CHANNELS.STUDIO_CANCEL, ({ id }) => studio.cancel(id));
  bridge.handle(MAIN_CHANNELS.STUDIO_CLAIM, ({ id }) => studio.claim(id));
  bridge.handle(MAIN_CHANNELS.STUDIO_UNCLAIMED, ({ projectDir }) => studio.unclaimed(projectDir));

  app.on("will-quit", stopAll);
  void studio.resume().catch((error) => console.error("[studio] resume failed:", error));
}
