"use client"

import { useParams } from "next/navigation"
import JobDetailPage from "@/components/jobs/JobDetailPage"
import { parseDocumentId } from "@/lib/utils/validation"

/** Shared by both roles; the rules decide who may read the job. */
export default function JobPage() {
  const params = useParams<{ jobId: string }>()
  return <JobDetailPage jobId={parseDocumentId(params.jobId)} />
}
