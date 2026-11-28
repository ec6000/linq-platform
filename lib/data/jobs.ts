"use client"

import { runWorkflow } from "@/lib/firebase/workflow"
import { JobStatus } from "@/lib/types/job"

export async function changeJobStatus(jobId: string, status: JobStatus) {
  await runWorkflow({ action: "changeJobStatus", jobId, status })
}
