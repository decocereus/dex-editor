/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { createEffect, createSignal, onCleanup, type Accessor } from "solid-js";
import { createStore } from "solid-js/store";
import { isPaid } from "@diffusionstudio/dapi";
import { estimateJob } from "@/lib/jobs";

import type { StudioRequest } from "@diffusionstudio/dapi";

/** Prices by request, for the session: the pickers ask for the same few over and over. */
const [prices, setPrices] = createStore<Record<string, number>>({});
const pending = new Map<string, Promise<number>>();

/** A request as it is priced on screen: by its settings, before a prompt is typed and not again on every key. */
const priced = (request: StudioRequest): StudioRequest => (request.prompt === undefined ? request : { ...request, prompt: "-" });

function ask(key: string, request: StudioRequest): Promise<number> {
  let asked = pending.get(key);
  if (!asked) {
    asked = estimateJob(request).then(({ usd }) => usd).finally(() => pending.delete(key));
    pending.set(key, asked);
  }
  return asked;
}

/**
 * What `request` costs, in dollars: 0 for a free model, undefined until it has
 * been priced and when it can't be. Reactive: the first read asks, and the
 * price fills in when it is back. One that failed is asked again on a later read.
 */
export function priceOf(request: StudioRequest): number | undefined {
  if (!isPaid(request.model)) return 0;
  const key = JSON.stringify(priced(request));
  const usd = prices[key];
  if (usd === undefined && !pending.has(key)) {
    void ask(key, priced(request)).then((price) => setPrices(key, price), () => {});
  }
  return usd;
}

/**
 * What `request` costs with its prompt, and whether that is the price on
 * screen. A price that is not goes on screen, to be agreed to.
 */
export async function settlePrice(request: StudioRequest): Promise<{ usd: number; shown: boolean }> {
  if (!isPaid(request.model)) return { usd: 0, shown: true };
  const key = JSON.stringify(priced(request));
  const { usd } = await estimateJob(request);
  const shown = prices[key] !== undefined && usd <= prices[key] + 0.005;
  if (!shown) setPrices(key, usd);
  return { usd, shown };
}

export const formatUsd = (usd: number): string => `$${usd.toFixed(usd > 0 && usd < 0.1 ? 3 : 2)}`;

/** A price the way a tooltip states it: "This will cost $0.45". */
export const formatCost = (usd: number): string => (usd > 0 ? `This will cost ${formatUsd(usd)}` : "No charge");

/** `value`, once it has held still for `ms`: typing is not priced per key. */
export function useDebounced<T>(value: Accessor<T>, ms = 300): Accessor<T> {
  const [settled, setSettled] = createSignal(value());
  createEffect(() => {
    const next = value();
    const timer = setTimeout(() => setSettled(() => next), ms);
    onCleanup(() => clearTimeout(timer));
  });
  return settled;
}
