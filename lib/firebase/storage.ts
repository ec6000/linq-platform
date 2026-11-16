import { connectStorageEmulator, getStorage } from "firebase/storage"
import { app } from "@/lib/firebase/firebase"

/**
 * Kept apart from firebase.ts so only the pages that handle photos load the
 * Storage SDK.
 */
export const storage = getStorage(app)

if (process.env.NEXT_PUBLIC_FIREBASE_EMULATOR === "true") {
  connectStorageEmulator(storage, "127.0.0.1", 9199)
}
