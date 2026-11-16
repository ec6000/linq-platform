"use client"

import Image from "next/image"
import { useEffect, useRef, useState } from "react"
import { ChevronLeft, ChevronRight, Trash2, X } from "lucide-react"
import type { Photo } from "@/lib/types/common"

interface PhotoGalleryProps {
  photos: Photo[]
  /** What the pictures show, for screen readers, e.g. "Fotos vom Kunden". */
  label: string
  /** Shows a remove button on every picture. */
  onRemove?: (photo: Photo) => void
  /** URL of the picture currently being removed. */
  removing?: string | null
}

/** Thumbnails; a click opens the picture large, with arrow keys to step through. */
export default function PhotoGallery({ photos, label, onRemove, removing }: PhotoGalleryProps) {
  const [openIndex, setOpenIndex] = useState<number | null>(null)
  const open = openIndex !== null && photos[openIndex] ? openIndex : null

  return (
    <>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-label={label}>
        {photos.map((photo, index) => (
          <li
            key={photo.url}
            className="group relative aspect-[4/3] overflow-hidden rounded-md border border-secondary bg-muted"
          >
            <button
              type="button"
              onClick={() => setOpenIndex(index)}
              className="absolute inset-0 cursor-zoom-in"
              aria-label={`Foto ${index + 1} von ${photos.length} vergrößern`}
            >
              <Image
                src={photo.url}
                alt=""
                fill
                unoptimized
                sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
                className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              />
            </button>
            {onRemove && (
              <button
                type="button"
                disabled={removing === photo.url}
                onClick={() => onRemove(photo)}
                className="absolute right-1.5 top-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-background/90 text-text/65 shadow-sm transition-colors hover:text-error disabled:opacity-50"
                aria-label={`Foto ${index + 1} entfernen`}
              >
                <Trash2 size={14} strokeWidth={2} aria-hidden />
              </button>
            )}
          </li>
        ))}
      </ul>

      {open !== null && (
        <Lightbox photos={photos} index={open} onIndex={setOpenIndex} onClose={() => setOpenIndex(null)} />
      )}
    </>
  )
}

function Lightbox({
  photos,
  index,
  onIndex,
  onClose,
}: {
  photos: Photo[]
  index: number
  onIndex: (index: number) => void
  onClose: () => void
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const several = photos.length > 1
  const step = (delta: number) => onIndex((index + delta + photos.length) % photos.length)

  useEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])

  return (
    <dialog
      ref={dialogRef}
      aria-label={`Foto ${index + 1} von ${photos.length}`}
      className="fixed inset-0 m-0 h-full max-h-none w-full max-w-none bg-transparent p-0 backdrop:bg-primary-deep/85 backdrop:backdrop-blur-sm"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onKeyDown={(event) => {
        if (!several) return
        if (event.key === "ArrowRight") step(1)
        if (event.key === "ArrowLeft") step(-1)
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="pointer-events-none relative flex h-full w-full items-center justify-center p-4 sm:p-12">
        <Image
          key={photos[index].url}
          src={photos[index].url}
          alt={`Foto ${index + 1} von ${photos.length}`}
          width={1600}
          height={1200}
          unoptimized
          className="pointer-events-auto h-auto max-h-full w-auto max-w-full rounded-md object-contain shadow-2xl"
        />
      </div>

      <button
        type="button"
        onClick={onClose}
        className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-full bg-background/90 text-text shadow"
        aria-label="Schließen"
      >
        <X size={18} strokeWidth={2} aria-hidden />
      </button>

      {several && (
        <>
          <button
            type="button"
            onClick={() => step(-1)}
            className="absolute left-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-background/90 text-text shadow"
            aria-label="Vorheriges Foto"
          >
            <ChevronLeft size={20} strokeWidth={2} aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => step(1)}
            className="absolute right-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-background/90 text-text shadow"
            aria-label="Nächstes Foto"
          >
            <ChevronRight size={20} strokeWidth={2} aria-hidden />
          </button>
          <p className="num absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-background/90 px-3 py-1 text-[12.5px] font-medium text-text shadow">
            {index + 1} / {photos.length}
          </p>
        </>
      )}
    </dialog>
  )
}
