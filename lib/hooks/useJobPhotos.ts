"use client"

import { useState } from "react"
import { addJobPhotos, removeJobPhoto } from "@/lib/data/photos"
import type { JobPhotoKind } from "@/lib/utils/jobStatus"
import type { Photo } from "@/lib/types/common"

/**
 * Adding and removing pictures on one of a job's two photo lists. Separate from
 * useJobs so the overview does not load the Storage SDK.
 */
export function useJobPhotos(jobId: string, kind: JobPhotoKind) {
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function run(key: string, action: () => Promise<void>, fallback: string) {
    setBusy(key)
    setError(null)
    try {
      await action()
    } catch (err) {
      console.error(err)
      setError(err instanceof Error ? err.message : fallback)
    } finally {
      setBusy(null)
    }
  }

  const UPLOAD = "\u0000upload"
  return {
    add: (files: File[]) => run(UPLOAD, () => addJobPhotos(jobId, kind, files), "Fotos konnten nicht hochgeladen werden."),
    remove: (photo: Photo) => run(photo.url, () => removeJobPhoto(jobId, kind, photo), "Foto konnte nicht entfernt werden."),
    uploading: busy === UPLOAD,
    removing: busy !== null && busy !== UPLOAD ? busy : null,
    error,
  }
}
