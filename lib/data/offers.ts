"use client"

import { runWorkflow } from "@/lib/firebase/workflow"
import { OfferStatus } from "@/lib/types/offer"

export const MAX_OFFER_MESSAGE = 500

export async function createOffer(orderId: string, priceInCent: number, message: string) {
  await runWorkflow({ action: "createOffer", orderId, priceInCent, message })
}

export async function withdrawOffer(orderId: string) {
  await runWorkflow({ action: "withdrawOffer", orderId })
}

export async function decideOffer(
  orderId: string,
  providerId: string,
  decision: OfferStatus.accepted | OfferStatus.declined,
) {
  return runWorkflow({ action: "decideOffer", orderId, providerId, decision })
}
