/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/** Asking the user before an agent spends their money. */

import type { StudioRequest } from "@diffusionstudio/dapi";
import type { MessageBoxOptions, MessageBoxReturnValue } from "electron";

const PROMPT_SHOWN = 280;

function describe({ prompt, model, duration, resolution, aspectRatio, count }: StudioRequest): string {
  const settings = [duration && `${duration}s`, resolution, aspectRatio, count && count > 1 && `${count} images`].filter(Boolean).join(", ");
  const text = prompt && prompt.length > PROMPT_SHOWN ? `${prompt.slice(0, PROMPT_SHOWN)}…` : prompt;
  return [`${model}${settings ? `: ${settings}` : ""}`, text, "Paid from your Sume account."].filter(Boolean).join("\n\n");
}

/**
 * Whether the user agrees to spend `usd`. The popup can open while they are
 * typing, so it takes two separate acts, the box and the button: no one key
 * or click agrees to a price. The button alone asks again.
 */
export async function confirmSpend(
  show: (options: MessageBoxOptions) => Promise<MessageBoxReturnValue>,
  request: StudioRequest,
  usd: number,
  signal: AbortSignal,
): Promise<boolean> {
  const price = `$${usd.toFixed(2)}`;
  let hint = "";
  for (;;) {
    const { response, checkboxChecked } = await show({
      type: "question",
      message: `An agent wants to spend ${price}`,
      detail: describe(request) + hint,
      checkboxLabel: "Yes, charge my Sume account",
      checkboxChecked: false,
      buttons: ["Don't generate", `Spend ${price}`],
      defaultId: 0,
      cancelId: 0,
      signal,
    });
    if (signal.aborted || response !== 1) return false;
    if (checkboxChecked) return true;
    hint = "\n\nTick the box first. Nothing has been charged.";
  }
}
