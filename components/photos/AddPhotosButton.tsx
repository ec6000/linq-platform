"use client"

import { useId } from "react"
import { ImagePlus } from "lucide-react"

interface AddPhotosButtonProps {
  onFiles: (files: File[]) => void
  /** How many more pictures fit; the button disappears at zero. */
  remaining: number
  disabled?: boolean
  label?: string
  busyLabel?: string
  busy?: boolean
}

/**
 * A file picker dressed as a button. On phones `accept="image/*"` offers the
 * camera as well as the library.
 */
export default function AddPhotosButton({
  onFiles,
  remaining,
  disabled,
  label = "Fotos hinzufügen",
  busyLabel = "Wird hochgeladen…",
  busy,
}: AddPhotosButtonProps) {
  const id = useId()
  if (remaining <= 0) return null

  return (
    <label
      htmlFor={id}
      aria-disabled={disabled || busy}
      className="btn btn-outline btn-sm cursor-pointer aria-disabled:pointer-events-none aria-disabled:opacity-55"
    >
      <ImagePlus size={15} strokeWidth={1.9} aria-hidden />
      {busy ? busyLabel : label}
      <input
        id={id}
        type="file"
        accept="image/*"
        multiple
        disabled={disabled || busy}
        className="sr-only"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []).slice(0, remaining)
          event.target.value = ""
          if (files.length > 0) onFiles(files)
        }}
      />
    </label>
  )
}
