"use client"

import Image from "next/image"
import { useEffect, useMemo } from "react"
import { X } from "lucide-react"
import { MAX_PHOTOS, type Photo } from "@/lib/types/common"
import AddPhotosButton from "@/components/photos/AddPhotosButton"

interface PhotoPickerProps {
  /** Pictures already uploaded with an earlier save. */
  photos: Photo[]
  /** Pictures chosen in this form, uploaded on submit. */
  files: File[]
  onPhotosChange: (photos: Photo[]) => void
  onFilesChange: (files: File[]) => void
  disabled?: boolean
  hint?: string
}

/** Form field for pictures that are only uploaded when the form is saved. */
export default function PhotoPicker({ photos, files, onPhotosChange, onFilesChange, disabled, hint }: PhotoPickerProps) {
  const previews = useMemo(() => files.map((file) => ({ file, url: URL.createObjectURL(file) })), [files])
  useEffect(() => () => previews.forEach((preview) => URL.revokeObjectURL(preview.url)), [previews])

  const items = [
    ...photos.map((photo) => ({ key: photo.url, url: photo.url, remove: () => onPhotosChange(photos.filter((entry) => entry !== photo)) })),
    ...previews.map((preview) => ({
      key: preview.url,
      url: preview.url,
      remove: () => onFilesChange(files.filter((file) => file !== preview.file)),
    })),
  ]

  return (
    <div>
      <span className="field-label">Fotos (optional)</span>
      {items.length > 0 && (
        <ul className="mb-3 grid grid-cols-3 gap-2.5 sm:grid-cols-4">
          {items.map((item, index) => (
            <li key={item.key} className="relative aspect-square overflow-hidden rounded-md border border-secondary bg-muted">
              <Image src={item.url} alt="" fill unoptimized sizes="160px" className="object-cover" />
              <button
                type="button"
                disabled={disabled}
                onClick={item.remove}
                className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-background/90 text-text/70 shadow-sm hover:text-error"
                aria-label={`Foto ${index + 1} entfernen`}
              >
                <X size={14} strokeWidth={2.2} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <AddPhotosButton
        remaining={MAX_PHOTOS - items.length}
        disabled={disabled}
        onFiles={(added) => onFilesChange([...files, ...added])}
      />
      <p className="field-hint mt-1.5">
        {hint ?? `Bis zu ${MAX_PHOTOS} Bilder. Standortdaten im Bild werden vor dem Hochladen entfernt.`}
      </p>
    </div>
  )
}
