/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/** What runs a model's jobs. The job itself (its record, its price, its files' names) is ./jobs'. */

import type { StudioRequest } from "@diffusionstudio/dapi";

export type ProviderRun = {
  /** An empty directory of the job's own, for its files. */
  dir: string;
  signal: AbortSignal;
  /** The most the job may cost, in dollars. */
  maxUsd: number;
  /** What was saved about the run before the app last quit; null on a first run. */
  saved: unknown;
  /** Keeps what a later run needs to take up this one. */
  save(state: unknown): Promise<void>;
  report(progress: number): void;
};

export interface Provider {
  /** Dollars the request costs. */
  quote(request: StudioRequest): Promise<number>;
  /** Makes the request's files in `dir`, and returns their paths in order. */
  run(request: StudioRequest, run: ProviderRun): Promise<string[]>;
  /** Asks for a run under way to be given up; throws when it cannot be. */
  cancel?(saved: unknown): Promise<void>;
  /** Whether a run cut short by the app quitting can be taken up again. */
  resumes: boolean;
}

/** A failure of the model or its service, in words for the user. */
export class ProviderError extends Error {
  /** Whether the run may still be charged, its end unknown. */
  readonly unsettled: boolean;

  constructor(message: string, { unsettled = false } = {}) {
    super(message);
    this.unsettled = unsettled;
  }
}
