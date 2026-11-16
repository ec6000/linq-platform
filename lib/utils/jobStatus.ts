import { JobStatus, type Job } from "@/lib/types/job"
import type { UserRole } from "@/lib/types/user"

/** The two photo lists on a job: the customer's, and the provider's result. */
export type JobPhotoKind = "photos" | "resultPhotos"

/**
 * First the customer shows what needs doing, then the provider shows what was
 * done. The customer's pictures close when work starts; the provider's open then
 * and stay open after completion, because the last picture is often taken after
 * pressing "done". firestore.rules and storage.rules enforce the same table.
 */
export function canEditJobPhotos(
  job: Pick<Job, "status" | "customerId" | "providerId">,
  uid: string,
  kind: JobPhotoKind,
) {
  if (kind === "photos") return job.customerId === uid && job.status === JobStatus.scheduled
  return job.providerId === uid && (job.status === JobStatus.inProgress || job.status === JobStatus.completed)
}

/** The one step a job can take forward, or null if it is finished. */
export function getNextJobStatus(status: JobStatus): JobStatus | null {
  if (status === JobStatus.scheduled) return JobStatus.inProgress
  if (status === JobStatus.inProgress) return JobStatus.completed
  return null
}

export function isTerminalJobStatus(status: JobStatus) {
  return status === JobStatus.completed || status === JobStatus.cancelled
}

/**
 * Jobs move forward one step at a time and never back. The provider drives
 * them; the customer can only call a job off before work has started.
 * firestore.rules enforces the same table.
 */
export function canChangeJobStatus(current: JobStatus, next: JobStatus, role: UserRole = "provider") {
  if (isTerminalJobStatus(current)) return false
  if (role === "customer") return current === JobStatus.scheduled && next === JobStatus.cancelled
  return next === JobStatus.cancelled || getNextJobStatus(current) === next
}
