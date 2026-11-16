"use client"

import { useState } from "react"
import { JobStatus, type Job } from "@/lib/types/job"
import type { UserRole } from "@/lib/types/user"
import { useUpdateJobStatus } from "@/lib/hooks/useJobs"
import { canChangeJobStatus, getNextJobStatus } from "@/lib/utils/jobStatus"
import ConfirmationModal from "@/components/ConfirmationModal"

const STEP = {
  [JobStatus.inProgress]: { button: "Starten", title: "Job starten?", text: "Der Job wechselt auf In Arbeit." },
  [JobStatus.completed]: { button: "Abschließen", title: "Job abschließen?", text: "Der Job wird als erledigt markiert." },
  [JobStatus.cancelled]: {
    button: "Stornieren",
    title: "Job stornieren?",
    text: "Das lässt sich nicht rückgängig machen. Sag deinem Gegenüber am besten kurz Bescheid.",
  },
} as const

type Step = keyof typeof STEP

/** The status buttons for a job; `role` decides which appear. Renders nothing when there is nothing to do. */
export default function JobActions({ job, role, size = "sm" }: { job: Job; role: UserRole; size?: "sm" | "md" }) {
  const { updateJobStatus, loading, error } = useUpdateJobStatus()
  const [confirm, setConfirm] = useState<Step | null>(null)

  const next = getNextJobStatus(job.status)
  const steps = [
    canChangeJobStatus(job.status, JobStatus.cancelled, role) && JobStatus.cancelled,
    role === "provider" && next,
  ].filter(Boolean) as Step[]

  if (steps.length === 0) return null

  async function run() {
    if (confirm && (await updateJobStatus(job.id, confirm))) setConfirm(null)
  }

  return (
    <>
      {error && (
        <p role="alert" className="notice notice-error mt-4">
          {error}
        </p>
      )}

      <div className="mt-5 flex items-center justify-end gap-2">
        {steps.map((step) => (
          <button
            key={step}
            type="button"
            disabled={loading}
            onClick={() => setConfirm(step)}
            className={`btn ${size === "sm" ? "btn-sm" : ""} ${step === JobStatus.cancelled ? "btn-danger" : "btn-primary"}`}
          >
            {STEP[step].button}
          </button>
        ))}
      </div>

      <ConfirmationModal
        open={confirm !== null}
        title={confirm ? STEP[confirm].title : ""}
        description={confirm ? STEP[confirm].text : ""}
        confirmLabel={confirm ? `Ja, ${STEP[confirm].button.toLowerCase()}` : ""}
        destructive={confirm === JobStatus.cancelled}
        loading={loading}
        onCancel={() => setConfirm(null)}
        onConfirm={run}
      />
    </>
  )
}
