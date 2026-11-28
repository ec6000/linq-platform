"use client"

import { httpsCallable } from "firebase/functions"
import { functions } from "@/lib/firebase/firebase"

type Command =
  | { action: "respondToBooking"; bookingId: string; decision: "accepted" | "declined"; priceInCent?: number; message?: string }
  | { action: "cancelBooking"; bookingId: string }
  | { action: "createOffer"; orderId: string; priceInCent: number; message: string }
  | { action: "withdrawOffer"; orderId: string }
  | { action: "decideOffer"; orderId: string; providerId: string; decision: "accepted" | "declined" }
  | { action: "cancelOrder"; orderId: string }
  | { action: "changeJobStatus"; jobId: string; status: string }

const invoke = httpsCallable<Command, string | null>(functions, "workflow")

export async function runWorkflow(command: Command) {
  return (await invoke(command)).data
}
