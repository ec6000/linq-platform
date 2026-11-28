import { FieldValue, Timestamp, type Firestore, type DocumentData, type Transaction } from "firebase-admin/firestore"
import { HttpsError } from "firebase-functions/v2/https"

function fail(message: string): never {
  throw new HttpsError("failed-precondition", message)
}
function id(value: unknown): string {
  if (typeof value !== "string" || !value || value.length > 200 || value.includes("/") || /^\.+$/.test(value)) {
    throw new HttpsError("invalid-argument", "Ungültige Dokument-ID.")
  }
  return value
}
function money(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0 || value > 100000000) {
    throw new HttpsError("invalid-argument", "Bitte einen gültigen Preis über 0 € angeben.")
  }
  return value
}
function message(value: unknown, max = 500): string {
  if (value === undefined) return ""
  if (typeof value !== "string" || value.trim().length > max) {
    throw new HttpsError("invalid-argument", "Der Kommentar ist ungültig oder zu lang.")
  }
  return value.trim()
}
const stamp = () => FieldValue.serverTimestamp()
const clean = (data: DocumentData) => Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined))
const contact = (user: DocumentData) => ({ email: user.email ?? "", phone: user.phone ?? "" })
const name = (user: DocumentData) => [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email || ""
function owns(actual: unknown, uid: string) {
  if (actual !== uid) throw new HttpsError("permission-denied", "Dafür fehlt die Berechtigung.")
}
async function profile(db: Firestore, tx: Transaction, uid: string, role?: string) {
  const user = (await tx.get(db.doc(`users/${uid}`))).data()
  if (!user || !["customer", "provider"].includes(user.role) || (role && user.role !== role)) {
    throw new HttpsError("permission-denied", "Dafür fehlt die Berechtigung.")
  }
  return user
}

/** No caller-supplied job, contacts, owner IDs, counters or timestamps are trusted. */
export async function executeWorkflow(db: Firestore, uid: string, input: unknown): Promise<string | null> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new HttpsError("invalid-argument", "Ungültiger Auftrag.")
  }
  const data = input as Record<string, unknown>
  const action = data.action

  if (action === "respondToBooking" || action === "cancelBooking") {
    const bookingId = id(data.bookingId)
    const decision = action === "cancelBooking" ? "cancelled" : data.decision
    if ((decision !== "accepted" && decision !== "declined" && decision !== "cancelled") ||
        (action === "respondToBooking" && decision === "cancelled")) {
      throw new HttpsError("invalid-argument", "Ungültige Entscheidung.")
    }
    const price = decision === "accepted" ? money(data.priceInCent) : undefined
    const declineMessage = message(data.message)
    return db.runTransaction(async (tx) => {
      const user = await profile(db, tx, uid, action === "cancelBooking" ? "customer" : "provider")
      const ref = db.doc(`bookings/${bookingId}`)
      const booking = (await tx.get(ref)).data()
      if (!booking) fail("Anfrage nicht gefunden.")
      owns(action === "cancelBooking" ? booking.customerId : booking.providerId, uid)
      // A retried successful command returns its original result, including after the job has progressed.
      if (booking.status === decision) {
        if (decision === "accepted" && booking.priceInCent !== price) fail("Ein anderer Preis wurde bereits vereinbart.")
        return booking.jobId ?? null
      }
      if (booking.status !== "requested") fail("Die Anfrage wurde bereits beantwortet.")
      if (decision !== "accepted") {
        tx.update(ref, { status: decision, updatedAt: stamp(),
          ...(decision === "declined" ? { declineMessage, declinedAt: stamp() } : { cancelledAt: stamp() }) })
        return null
      }
      if (booking.customerId === uid) fail("Eigene Anfragen können nicht angenommen werden.")
      const customer = await profile(db, tx, id(booking.customerId), "customer")
      const jobRef = db.collection("jobs").doc()
      tx.create(jobRef, clean({
        sourceType: "booking", sourceId: bookingId,
        customerId: booking.customerId, customerName: name(customer), customerContact: contact(customer),
        providerId: uid, providerName: name(user), providerContact: contact(user),
        title: booking.serviceTitle, description: booking.message,
        categoryId: booking.categoryId, categoryName: booking.categoryName,
        pricing: booking.pricing, priceInCent: price, place: booking.place,
        photos: booking.photos ?? [], scheduledAt: Timestamp.now(), dateText: booking.requestedDateText,
        status: "scheduled", createdAt: stamp(), updatedAt: stamp(),
      }))
      tx.update(ref, { status: "accepted", priceInCent: price, jobId: jobRef.id, acceptedAt: stamp(), updatedAt: stamp() })
      return jobRef.id
    })
  }

  if (typeof action === "string" && ["createOffer", "withdrawOffer", "decideOffer", "cancelOrder"].includes(action)) {
    const orderId = id(data.orderId)
    const providerAction = action === "createOffer" || action === "withdrawOffer"
    const providerId = action === "decideOffer" ? id(data.providerId) : uid
    const decision = data.decision
    if (action === "decideOffer" && decision !== "accepted" && decision !== "declined") {
      throw new HttpsError("invalid-argument", "Ungültige Entscheidung.")
    }
    const price = action === "createOffer" ? money(data.priceInCent) : undefined
    const comment = message(data.message)
    return db.runTransaction(async (tx) => {
      const user = await profile(db, tx, uid, providerAction ? "provider" : "customer")
      const orderRef = db.doc(`orders/${orderId}`)
      const order = (await tx.get(orderRef)).data()
      if (!order) fail("Auftrag nicht gefunden.")
      if (!providerAction) owns(order.customerId, uid)
      else if (order.customerId === uid) fail("Eigene Aufträge können nicht angeboten werden.")
      const offerRef = orderRef.collection("offers").doc(providerId)
      const offer = action === "cancelOrder" ? undefined : (await tx.get(offerRef)).data()

      if (action === "decideOffer" && offer?.status === decision) {
        if (decision === "accepted" && order.assignedProviderId !== providerId) fail("Auftrag bereits vergeben.")
        return decision === "accepted" ? order.jobId : null
      }
      if (action === "cancelOrder" && order.status === "cancelled") return null
      if (order.status !== "open") fail("Der Auftrag ist bereits entschieden.")
      if (action === "createOffer") {
        if (offer) {
          if (offer.status === "pending" && offer.priceInCent === price && offer.message === comment) return null
          fail("Du hast bereits ein Angebot für diesen Auftrag abgegeben.")
        }
        // Bounded fan-out keeps acceptance and cancellation atomic, including rival decisions.
        if (order.offerCount >= 400) fail("Dieser Auftrag hat bereits zu viele offene Angebote.")
        tx.create(offerRef, {
          orderId, orderTitle: order.title, providerId: uid, providerName: name(user), providerContact: contact(user),
          priceInCent: price, message: comment, status: "pending", createdAt: stamp(), updatedAt: stamp(),
        })
        tx.update(orderRef, { offerCount: FieldValue.increment(1), updatedAt: stamp() })
        return null
      }
      if (action === "withdrawOffer") {
        if (!offer) return null
        owns(offer.providerId, uid)
        if (offer.status !== "pending") fail("Nur offene Angebote können zurückgezogen werden.")
        tx.delete(offerRef)
        tx.update(orderRef, { offerCount: Math.max(0, order.offerCount - 1), updatedAt: stamp() })
        return null
      }
      if (action === "decideOffer") {
        if (!offer || offer.status !== "pending") fail("Angebot nicht mehr verfügbar.")
        owns(offer.providerId, providerId)
        if (decision === "declined") {
          tx.update(offerRef, { status: "declined", decidedAt: stamp(), updatedAt: stamp() })
          tx.update(orderRef, { offerCount: Math.max(0, order.offerCount - 1), updatedAt: stamp() })
          return null
        }
      }
      // Unlike the browser SDK, Admin can read this query INSIDE the transaction.
      const pending = await tx.get(orderRef.collection("offers").where("status", "==", "pending"))
      if (pending.size > 400) fail("Zu viele offene Angebote; bitte den Support kontaktieren.")
      if (action === "cancelOrder") {
        for (const rival of pending.docs) tx.update(rival.ref, { status: "declined", decidedAt: stamp(), updatedAt: stamp() })
        tx.update(orderRef, { status: "cancelled", offerCount: 0, cancelledAt: stamp(), updatedAt: stamp() })
        return null
      }
      if (!offer) fail("Angebot nicht gefunden.")
      const address = (await tx.get(orderRef.collection("private").doc("address"))).data()
      if (!address) fail("Die genaue Auftragsadresse fehlt.")
      const provider = await profile(db, tx, providerId, "provider")
      const jobRef = db.collection("jobs").doc()
      tx.create(jobRef, clean({
        sourceType: "order", sourceId: orderId,
        customerId: uid, customerName: name(user), customerContact: contact(user),
        providerId, providerName: name(provider), providerContact: contact(provider),
        title: order.title, description: order.description,
        categoryId: order.categoryId, categoryName: order.categoryName,
        subcategoryId: order.subcategoryId, subcategoryName: order.subcategoryName,
        pricing: { type: "fixed" }, priceInCent: money(offer.priceInCent),
        place: { ...order.place, ...address }, photos: order.photos ?? [],
        scheduledAt: order.timeWindow.start, status: "scheduled", createdAt: stamp(), updatedAt: stamp(),
      }))
      for (const rival of pending.docs) tx.update(rival.ref, {
        status: rival.id === providerId ? "accepted" : "declined", decidedAt: stamp(), updatedAt: stamp(),
      })
      tx.update(orderRef, {
        status: "assigned", assignedProviderId: providerId, assignedProviderName: name(provider),
        jobId: jobRef.id, offerCount: 0, assignedAt: stamp(), updatedAt: stamp(),
      })
      return jobRef.id
    })
  }

  if (action === "changeJobStatus") {
    const jobId = id(data.jobId)
    const status = data.status
    if (status !== "inProgress" && status !== "completed" && status !== "cancelled") {
      throw new HttpsError("invalid-argument", "Ungültiger Jobstatus.")
    }
    return db.runTransaction(async (tx) => {
      const user = await profile(db, tx, uid)
      const ref = db.doc(`jobs/${jobId}`)
      const job = (await tx.get(ref)).data()
      if (!job) fail("Job nicht gefunden.")
      const provider = job.providerId === uid && user.role === "provider"
      if (!provider) {
        owns(job.customerId, uid)
        if (user.role !== "customer" || status !== "cancelled") {
          throw new HttpsError("permission-denied", "Nur der Anbieter kann den Job starten und abschließen.")
        }
      }
      if (job.status === status) return null
      const allowed = provider
        ? (job.status === "scheduled" && ["inProgress", "cancelled"].includes(status)) ||
          (job.status === "inProgress" && ["completed", "cancelled"].includes(status))
        : job.status === "scheduled" && status === "cancelled"
      if (!allowed) fail("Der Jobstatus hat sich geändert. Bitte erneut prüfen.")
      const orderRef = job.sourceType === "order" ? db.doc(`orders/${id(job.sourceId)}`) : null
      if (orderRef) {
        const order = (await tx.get(orderRef)).data()
        if (order?.jobId !== jobId || order.assignedProviderId !== job.providerId || order.customerId !== job.customerId) {
          fail("Job und Auftrag sind nicht korrekt verknüpft.")
        }
      }
      const field = { inProgress: "startedAt", completed: "completedAt", cancelled: "cancelledAt" }[status]
      const change = { status, [field]: stamp(), updatedAt: stamp() }
      tx.update(ref, change)
      if (orderRef) tx.update(orderRef, change)
      return null
    })
  }
  throw new HttpsError("invalid-argument", "Unbekannte Aktion.")
}
