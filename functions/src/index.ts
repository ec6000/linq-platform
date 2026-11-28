import { initializeApp } from "firebase-admin/app"
import { getFirestore } from "firebase-admin/firestore"
import { onCall, HttpsError } from "firebase-functions/v2/https"
import { executeWorkflow } from "./workflow"

initializeApp()

// The callable verifies the Firebase ID token. Ownership and roles are checked
// again against live documents inside every transaction.
export const workflow = onCall({ region: "europe-west3", maxInstances: 10 }, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Bitte melde dich an.")
  return executeWorkflow(getFirestore(), request.auth.uid, request.data)
})
