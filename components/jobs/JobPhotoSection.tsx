"use client"

import { MAX_PHOTOS } from "@/lib/types/common"
import type { Job } from "@/lib/types/job"
import { useJobPhotos } from "@/lib/hooks/useJobPhotos"
import { canEditJobPhotos, type JobPhotoKind } from "@/lib/utils/jobStatus"
import PhotoGallery from "@/components/photos/PhotoGallery"
import AddPhotosButton from "@/components/photos/AddPhotosButton"

interface JobPhotoSectionProps {
  job: Job
  uid: string
  kind: JobPhotoKind
  title: string
  /** Shown when the list is empty, to whoever cannot add to it right now. */
  emptyText: string
  /** Shown to whoever can add to it. */
  hint: string
}

/** One of the job's two photo lists, with upload and remove for whoever owns it right now. */
export default function JobPhotoSection({ job, uid, kind, title, emptyText, hint }: JobPhotoSectionProps) {
  const photos = job[kind] ?? []
  const editable = canEditJobPhotos(job, uid, kind)
  const { add, remove, uploading, removing, error } = useJobPhotos(job.id, kind)

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[11.5px] font-semibold uppercase tracking-[0.12em] text-text/40">
          {title}
          {photos.length > 0 && <span className="num ml-2 text-text/30">{photos.length}</span>}
        </h2>
        {editable && (
          <AddPhotosButton remaining={MAX_PHOTOS - photos.length} busy={uploading} onFiles={(files) => void add(files)} />
        )}
      </div>

      {editable && <p className="mt-1.5 text-[13px] text-text/50">{hint}</p>}

      {error && (
        <p role="alert" className="notice notice-error mt-3">
          {error}
        </p>
      )}

      <div className="mt-3">
        {photos.length > 0 ? (
          <PhotoGallery
            photos={photos}
            label={title}
            onRemove={editable ? (photo) => void remove(photo) : undefined}
            removing={removing}
          />
        ) : (
          !editable && <p className="card-sunken px-4 py-5 text-center text-[13.5px] text-text/45">{emptyText}</p>
        )}
      </div>
    </section>
  )
}
