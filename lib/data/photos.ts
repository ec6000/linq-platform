"use client"

import { doc, getDoc, runTransaction, serverTimestamp } from "firebase/firestore"
import { deleteObject, getDownloadURL, ref, uploadBytes } from "firebase/storage"
import { db } from "@/lib/firebase/firebase"
import { storage } from "@/lib/firebase/storage"
import { requireAppUser } from "@/lib/firebase/currentUser"
import { MAX_PHOTOS, MAX_PHOTO_BYTES, type Photo } from "@/lib/types/common"
import type { Job } from "@/lib/types/job"
import { canEditJobPhotos, type JobPhotoKind } from "@/lib/utils/jobStatus"
import { newId } from "@/lib/utils/validation"

const MAX_EDGE = 1600
const QUALITY = 0.82

/**
 * Shrinks a camera photo to at most 1600 px on its long edge and re-encodes it
 * as JPEG. Re-encoding also drops the EXIF block, and with it the GPS position
 * a phone writes into every picture — the address stays private.
 */
export async function compressImage(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new Error(`„${file.name}“ ist kein Bild.`)

  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" })
  } catch {
    throw new Error(`„${file.name}“ lässt sich nicht öffnen. Bitte JPG, PNG oder WebP verwenden.`)
  }

  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement("canvas")
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const context = canvas.getContext("2d")
  if (!context) throw new Error("Dein Browser kann keine Bilder verarbeiten.")
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", QUALITY))
  if (!blob) throw new Error(`„${file.name}“ konnte nicht verarbeitet werden.`)
  if (blob.size > MAX_PHOTO_BYTES) throw new Error(`„${file.name}“ ist zu groß.`)
  return blob
}

function uploadError(error: unknown) {
  const code = (error as { code?: string })?.code ?? ""
  if (code === "storage/unauthorized") return new Error("Du darfst hier gerade keine Fotos hochladen.")
  if (code === "storage/quota-exceeded") return new Error("Der Speicher ist voll. Bitte später erneut versuchen.")
  if (code.startsWith("storage/")) return new Error("Fotos konnten nicht hochgeladen werden. Bitte später erneut versuchen.")
  return error instanceof Error ? error : new Error("Fotos konnten nicht hochgeladen werden.")
}

/** Removes the files behind photos. Pictures without a Storage path (seed data) are skipped. */
export async function deletePhotoFiles(photos: Photo[]) {
  await Promise.allSettled(photos.filter((photo) => photo.path).map((photo) => deleteObject(ref(storage, photo.path))))
}

/** Uploads one after another; if any fails, the ones already up are removed again. */
export async function uploadPhotos(folder: string, files: File[]): Promise<Photo[]> {
  const uploaded: Photo[] = []
  try {
    for (const file of files) {
      const blob = await compressImage(file)
      const path = `${folder}/${newId()}.jpg`
      const fileRef = ref(storage, path)
      await uploadBytes(fileRef, blob, { contentType: "image/jpeg" })
      uploaded.push({ url: await getDownloadURL(fileRef), path })
    }
    return uploaded
  } catch (error) {
    await deletePhotoFiles(uploaded)
    throw uploadError(error)
  }
}

/** `orders/{customerId}/{orderId}/…` — readable by every provider browsing the board. */
export function orderPhotoFolder(customerId: string, orderId: string) {
  return `orders/${customerId}/${orderId}`
}

/** `jobs/{jobId}/customer|result/…` — readable only by the two people on the job. */
function jobPhotoFolder(jobId: string, kind: JobPhotoKind) {
  return `jobs/${jobId}/${kind === "photos" ? "customer" : "result"}`
}

async function readJob(jobId: string) {
  const snapshot = await getDoc(doc(db, "jobs", jobId))
  if (!snapshot.exists()) throw new Error("Job nicht gefunden.")
  return snapshot.data() as Job
}

export async function addJobPhotos(jobId: string, kind: JobPhotoKind, files: File[]) {
  const user = await requireAppUser()
  if (files.length === 0) return

  const job = await readJob(jobId)
  if (!canEditJobPhotos(job, user.uid, kind)) throw new Error("Du kannst hier gerade keine Fotos hinzufügen.")
  if ((job[kind]?.length ?? 0) + files.length > MAX_PHOTOS) {
    throw new Error(`Höchstens ${MAX_PHOTOS} Fotos pro Bereich.`)
  }

  const uploaded = await uploadPhotos(jobPhotoFolder(jobId, kind), files)
  try {
    await runTransaction(db, async (transaction) => {
      const ref = doc(db, "jobs", jobId)
      const current = (await transaction.get(ref)).data() as Job | undefined
      if (!current || !canEditJobPhotos(current, user.uid, kind)) {
        throw new Error("Der Job hat sich geändert. Bitte neu laden.")
      }
      const next = [...(current[kind] ?? []), ...uploaded]
      if (next.length > MAX_PHOTOS) throw new Error(`Höchstens ${MAX_PHOTOS} Fotos pro Bereich.`)
      transaction.update(ref, { [kind]: next, updatedAt: serverTimestamp() })
    })
  } catch (error) {
    await deletePhotoFiles(uploaded)
    throw error
  }
}

export async function removeJobPhoto(jobId: string, kind: JobPhotoKind, photo: Photo) {
  const user = await requireAppUser()

  await runTransaction(db, async (transaction) => {
    const ref = doc(db, "jobs", jobId)
    const current = (await transaction.get(ref)).data() as Job | undefined
    if (!current || !canEditJobPhotos(current, user.uid, kind)) {
      throw new Error("Du kannst dieses Foto gerade nicht entfernen.")
    }
    const next = (current[kind] ?? []).filter((entry) => entry.url !== photo.url)
    transaction.update(ref, { [kind]: next, updatedAt: serverTimestamp() })
  })

  // Pictures taken over from the order still belong to the order; only the job's own files go.
  if (photo.path.startsWith(`jobs/${jobId}/`)) await deletePhotoFiles([photo])
}
