/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// How the selection was generated and what it cost. A generated asset keeps
// the id of the job it came from (`Asset.job`); the job is the account
// of the run — what it was asked, which "Rerun" and "Reuse" work from, and
// what it cost.

import { createMemo, createResource } from "solid-js";
import { getJob } from "@/lib/jobs";
import { isStudioJobId } from "@diffusionstudio/dapi";
import { useMediaSelection } from "./selection";
import { toConfig } from "./requests";

import type { StudioJob } from "@diffusionstudio/dapi";
import type { GenerationConfig } from "./types";

export function useGenerationRecords() {
  const { media } = useMediaSelection();

  const jobIds = createMemo(
    () => [...new Set(media().map((entry) => entry.asset?.job).filter((id) => id !== undefined && isStudioJobId(id)))] as string[],
    undefined,
    { equals: (a, b) => a.length === b.length && a.every((id, index) => id === b[index]) },
  );

  const [jobs] = createResource(jobIds, async (ids): Promise<StudioJob[]> => {
    const settled = await Promise.allSettled(ids.map((id) => getJob(id)));
    return settled.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
  }, { initialValue: [] });

  const isGenerated = createMemo(() => jobIds().length > 0);
  const totalUsd = createMemo(() => jobs().reduce((sum, job) => sum + job.usd, 0));

  /** The job behind the first generated asset of the selection, once it is fetched. */
  const firstJob = (): StudioJob | undefined => jobs()[0];

  /** The prompt box's settings for that job, when the prompt box makes such requests. */
  const firstConfig = (): GenerationConfig | undefined => {
    const job = firstJob();
    return job ? toConfig(job.request) : undefined;
  };

  return { isGenerated, totalUsd, firstJob, firstConfig };
}
