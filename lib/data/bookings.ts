"use client"

import { doc, runTransaction, serverTimestamp } from "firebase/firestore"
import { db } from "@/lib/firebase/firebase"
import { requireAppUser } from "@/lib/firebase/currentUser"
import { contactOf } from "@/lib/utils/auth"
import { assertMoney, newId, withoutUndefined } from "@/lib/utils/validation"
import { BookingStatus } from "@/lib/types/booking"
import { ServiceStatus } from "@/lib/types/service"
import { runWorkflow } from "@/lib/firebase/workflow"
import type { Place } from "@/lib/types/common"

export interface BookingInput {
  serviceId: string
  message: string
  requestedDateText: string
  /** Where the work should happen; falls back to the service's own place. */
  place?: Partial<Place>
  /** The customer's counter-offer. Absent means "price on request". */
  priceInCent?: number
}

/**
 * Creates a booking from a live service.
 *
 * Every snapshot field is copied from the service document inside the
 * transaction rather than trusted from the client, so a customer cannot book a
 * service at a price or provider of their choosing.
 */
export async function createBooking(input: BookingInput) {
  const user = await requireAppUser("customer")
  if (input.priceInCent !== undefined) assertMoney(input.priceInCent)
  if (!input.message.trim()) throw new Error("Bitte beschreibe kurz, was du brauchst.")

  return runTransaction(db, async (transaction) => {
    const service = (await transaction.get(doc(db, "services", input.serviceId))).data()
    if (!service || service.status !== ServiceStatus.active) {
      throw new Error("Dieser Service ist nicht mehr verfügbar.")
    }
    if (service.providerId === user.uid) throw new Error("Eigene Services kann man nicht buchen.")

    const id = newId()
    transaction.set(
      doc(db, "bookings", id),
      withoutUndefined({
        serviceId: input.serviceId,
        serviceTitle: service.title,
        customerId: user.uid,
        customerName: user.displayName,
        customerContact: contactOf(user),
        providerId: service.providerId,
        providerName: service.providerName,
        categoryId: service.categoryId,
        categoryName: service.categoryName,
        pricing: service.pricing,
        priceInCent: input.priceInCent,
        message: input.message.trim(),
        requestedDateText: input.requestedDateText.trim(),
        place: {
          geo: input.place?.geo ?? service.place.geo,
          address: input.place?.address?.trim() || service.place.address,
          city: input.place?.city?.trim() || service.place.city,
        },
        status: BookingStatus.requested,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    )
    return id
  })
}

/** The server owns the decision and creates the linked job atomically. */
export async function respondToBooking(
  bookingId: string,
  decision: BookingStatus.accepted | BookingStatus.declined,
  { priceInCent, message = "" }: { priceInCent?: number; message?: string } = {},
) {
  return runWorkflow({ action: "respondToBooking", bookingId, decision, priceInCent, message })
}

export async function cancelBooking(bookingId: string) {
  await runWorkflow({ action: "cancelBooking", bookingId })
}
