import { readFileSync } from "node:fs"
import { after, before, beforeEach, test } from "node:test"
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing"
import firebase from "firebase/compat/app"
import "firebase/compat/firestore"

/**
 * Runs firestore.rules against the emulator. Skipped without one, so
 * `pnpm test` stays offline; `pnpm test:rules` starts the emulator and runs it.
 */
const skip = !process.env.FIRESTORE_EMULATOR_HOST && "FIRESTORE_EMULATOR_HOST ist nicht gesetzt"

type Db = firebase.firestore.Firestore
const { FieldValue } = firebase.firestore
const now = FieldValue.serverTimestamp()

firebase.firestore.setLogLevel("silent")

let env: RulesTestEnvironment
const as = (uid: string) => env.authenticatedContext(uid).firestore() as unknown as Db

const service = {
  providerId: "anna",
  providerName: "Anna",
  title: "Umzugshilfe",
  description: "Zwei Helfer",
  status: "active",
  pricing: { type: "hourly" },
  minPriceInCent: 3000,
  maxPriceInCent: 4000,
}

const order = {
  customerId: "kim",
  customerName: "Kim",
  title: "Umzug Sülz",
  description: "2 Zimmer, 3. OG",
  status: "open",
  budgetInCent: 30000,
  place: { address: "Köln Sülz", city: "Köln Sülz" },
  categoryId: "moving",
  categoryName: "Umzug",
  subcategoryId: "umzugshilfe",
  offerCount: 0,
}

const offer = (providerId: string, priceInCent: number) => ({
  orderId: "o1",
  orderTitle: order.title,
  providerId,
  providerName: providerId,
  priceInCent,
  message: "",
  status: "pending",
})

before(async () => {
  if (skip) return
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST!.split(":")
  env = await initializeTestEnvironment({
    projectId: "demo-linq-rules",
    firestore: { rules: readFileSync("firestore.rules", "utf8"), host, port: Number(port) },
  })
})

after(async () => {
  if (!skip) await env.cleanup()
})

beforeEach(async () => {
  if (skip) return
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore()
    await db.doc("users/kim").set({ role: "customer", email: "kim@x.de", phone: "1" })
    await db.doc("users/lea").set({ role: "customer", email: "lea@x.de", phone: "2" })
    for (const provider of ["anna", "ben", "cem", "dirk"]) await db.doc(`users/${provider}`).set({ role: "provider" })
    await db.doc("services/s1").set(service)
    await db.doc("orders/o1").set({ ...order, offerCount: 3 })
    await db.doc("orders/o1/private/address").set({ address: "Zülpicher Str. 1" })
    await db.doc("orders/o1/offers/anna").set(offer("anna", 28000))
    await db.doc("orders/o1/offers/ben").set(offer("ben", 31000))
    await db.doc("orders/o1/offers/cem").set(offer("cem", 33000))
  })
})

/** A legacy browser transaction must now be rejected, even if internally consistent. */
function accept(db: Db, winner: string, rivals: string[], job: Record<string, unknown> = {}) {
  return db.runTransaction(async (tx) => {
    const orderRef = db.doc("orders/o1")
    const won = (await tx.get(db.doc(`orders/o1/offers/${winner}`))).data()!
    for (const rival of rivals) await tx.get(db.doc(`orders/o1/offers/${rival}`))
    tx.set(db.doc("jobs/j1"), {
      sourceType: "order",
      sourceId: "o1",
      customerId: "kim",
      providerId: winner,
      priceInCent: won.priceInCent,
      status: "scheduled",
      ...job,
    })
    tx.update(db.doc(`orders/o1/offers/${winner}`), { status: "accepted", decidedAt: now, updatedAt: now })
    for (const rival of rivals) {
      tx.update(db.doc(`orders/o1/offers/${rival}`), { status: "declined", decidedAt: now, updatedAt: now })
    }
    tx.update(orderRef, {
      status: "assigned",
      assignedProviderId: winner,
      assignedProviderName: winner,
      jobId: "j1",
      assignedAt: now,
      offerCount: 0,
      updatedAt: now,
    })
  })
}

test("the exact address stays with the customer", { skip }, async () => {
  await assertSucceeds(as("kim").doc("orders/o1/private/address").get())
  await assertFails(as("anna").doc("orders/o1/private/address").get())
  await assertSucceeds(as("anna").doc("orders/o1").get())
})

test("a customer publishes an order with its private address in one batch", { skip }, async () => {
  const db = as("lea")
  const batch = db.batch()
  batch.set(db.doc("orders/o2"), { ...order, customerId: "lea" })
  batch.set(db.doc("orders/o2/private/address"), { address: "Venloer Str. 2" })
  await assertSucceeds(batch.commit())

  const forged = db.batch()
  forged.set(db.doc("orders/o3"), { ...order, customerId: "lea", status: "assigned" })
  await assertFails(forged.commit())
})

test("offer creation and counter changes require Cloud Functions", { skip }, async () => {
  const db = as("dirk")
  await assertFails(
    db.runTransaction(async (tx) => {
      tx.set(db.doc("orders/o1/offers/dirk"), offer("dirk", 25000))
      tx.update(db.doc("orders/o1"), { offerCount: FieldValue.increment(1), updatedAt: now })
    }),
  )
  // A counter bump with no offer behind it is refused.
  await assertFails(as("dirk").doc("orders/o1").update({ offerCount: 10 }))
  // Bidding twice is impossible: the offer ID is the provider's UID.
  await assertFails(
    db.runTransaction(async (tx) => {
      tx.set(db.doc("orders/o1/offers/dirk"), offer("dirk", 1))
      tx.update(db.doc("orders/o1"), { offerCount: FieldValue.increment(1), updatedAt: now })
    }),
  )
})

test("even a consistent client acceptance is forbidden", { skip }, async () => {
  await assertFails(accept(as("kim"), "anna", ["ben", "cem"]))
})

test("a job cannot be forged around the accept transaction", { skip }, async () => {
  // A price the provider never offered.
  await assertFails(accept(as("kim"), "anna", ["ben", "cem"], { priceInCent: 100 }))
  // A job on its own, without the order pointing at it.
  await assertFails(
    as("kim").doc("jobs/j9").set({
      sourceType: "order",
      sourceId: "o1",
      customerId: "kim",
      providerId: "anna",
      priceInCent: 28000,
      status: "scheduled",
    }),
  )
  // Someone else's order.
  await assertFails(accept(as("lea"), "anna", ["ben", "cem"]))
})

test("an order can be edited only until the first offer arrives", { skip }, async () => {
  const lea = as("lea")
  const batch = lea.batch()
  batch.set(lea.doc("orders/o2"), { ...order, customerId: "lea" })
  batch.set(lea.doc("orders/o2/private/address"), { address: "Venloer Str. 2" })
  await batch.commit()

  await assertSucceeds(lea.doc("orders/o2").update({ title: "Umzug Ehrenfeld", updatedAt: now }))
  // o1 already has three offers that answer the order as it was written.
  await assertFails(as("kim").doc("orders/o1").update({ title: "Doch vier Zimmer", updatedAt: now }))
  await assertFails(as("kim").doc("orders/o1").update({ budgetInCent: 100, updatedAt: now }))
})

test("a customer cannot jump their order's status", { skip }, async () => {
  await assertFails(as("kim").doc("orders/o1").update({ status: "completed" }))
  await assertFails(as("kim").doc("orders/o1").update({ assignedProviderId: "anna" }))
  await assertFails(as("kim").doc("orders/o1").update({ status: "cancelled", cancelledAt: now, updatedAt: now }))
})

test("a booking copies its service but only the server can accept it", { skip }, async () => {
  const booking = {
    serviceId: "s1",
    serviceTitle: service.title,
    customerId: "kim",
    providerId: "anna",
    pricing: service.pricing,
    message: "Samstag?",
    status: "requested",
  }
  await assertFails(as("kim").doc("bookings/b0").set({ ...booking, providerId: "ben" }))
  await assertFails(as("kim").doc("bookings/b0").set({ ...booking, serviceTitle: "Gratis" }))
  await assertSucceeds(as("kim").doc("bookings/b1").set(booking))

  const anna = as("anna")
  await assertFails(
    anna.runTransaction(async (tx) => {
      tx.set(anna.doc("jobs/j2"), {
        sourceType: "booking",
        sourceId: "b1",
        customerId: "kim",
        providerId: "anna",
        priceInCent: 12000,
        status: "scheduled",
      })
      tx.update(anna.doc("bookings/b1"), {
        status: "accepted",
        priceInCent: 12000,
        jobId: "j2",
        acceptedAt: now,
        updatedAt: now,
      })
    }),
  )
})

test("job status changes require Cloud Functions for both roles", { skip }, async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await context.firestore().doc("jobs/j3").set({ customerId: "kim", providerId: "anna", status: "scheduled" })
  })
  await assertFails(as("kim").doc("jobs/j3").update({ status: "completed" }))
  await assertFails(as("anna").doc("jobs/j3").update({ status: "completed" }))
  await assertFails(as("anna").doc("jobs/j3").update({ status: "inProgress", startedAt: now }))
  await assertFails(as("kim").doc("jobs/j3").update({ status: "cancelled" }))
  await assertFails(as("anna").doc("jobs/j3").update({ status: "completed", completedAt: now }))
})

test("first the customer adds photos, then the provider adds the result", { skip }, async () => {
  const photo = (name: string) => ({ url: `https://example.com/${name}.jpg`, path: `jobs/j4/${name}.jpg` })
  await env.withSecurityRulesDisabled(async (context) => {
    await context.firestore().doc("jobs/j4").set({ customerId: "kim", providerId: "anna", status: "scheduled" })
  })

  // Scheduled: only the customer's list is open, and only to the customer.
  await assertSucceeds(as("kim").doc("jobs/j4").update({ photos: [photo("a")], updatedAt: now }))
  await assertFails(as("anna").doc("jobs/j4").update({ photos: [photo("x")], updatedAt: now }))
  await assertFails(as("anna").doc("jobs/j4").update({ resultPhotos: [photo("r")], updatedAt: now }))
  await assertFails(as("kim").doc("jobs/j4").update({ photos: Array.from({ length: 9 }, (_, i) => photo(`p${i}`)), updatedAt: now }))
  // Photos never ride along with another change.
  await assertFails(as("kim").doc("jobs/j4").update({ photos: [], status: "cancelled" }))

  // Under way: the customer's list closes, the provider's opens.
  await env.withSecurityRulesDisabled(async (context) => {
    await context.firestore().doc("jobs/j4").update({ status: "inProgress", startedAt: now })
  })
  await assertFails(as("kim").doc("jobs/j4").update({ photos: [photo("b")], updatedAt: now }))
  await assertSucceeds(as("anna").doc("jobs/j4").update({ resultPhotos: [photo("r")], updatedAt: now }))
  await assertFails(as("kim").doc("jobs/j4").update({ resultPhotos: [], updatedAt: now }))

  // Done: the provider can still add the last picture.
  await env.withSecurityRulesDisabled(async (context) => {
    await context.firestore().doc("jobs/j4").update({ status: "completed", completedAt: now })
  })
  await assertSucceeds(as("anna").doc("jobs/j4").update({ resultPhotos: [photo("r"), photo("s")], updatedAt: now }))
})

test("an order carries at most eight photos", { skip }, async () => {
  const photos = (count: number) => Array.from({ length: count }, (_, i) => ({ url: `https://example.com/${i}.jpg`, path: "" }))
  const kim = as("kim")
  await assertFails(kim.doc("orders/o9").set({ ...order, photos: photos(9) }))
  await assertSucceeds(kim.doc("orders/o9").set({ ...order, photos: photos(8) }))
  await assertSucceeds(kim.doc("orders/o9").update({ photos: photos(2), updatedAt: now }))
})

test("providers list their own offers across orders, and only those", { skip }, async () => {
  const anna = as("anna")
  await assertSucceeds(anna.collectionGroup("offers").where("providerId", "==", "anna").get())
  await assertFails(anna.collectionGroup("offers").get())
})

test("the role chosen at sign-up is final", { skip }, async () => {
  await assertFails(as("kim").doc("users/kim").update({ role: "provider" }))
  await assertSucceeds(as("kim").doc("users/kim").update({ phone: "0221" }))
})

test("clients cannot decline offers, withdraw offers, or modify an address after bidding", { skip }, async () => {
  await assertFails(as("kim").doc("orders/o1/offers/anna").update({ status: "declined", decidedAt: now, updatedAt: now }))
  await assertFails(as("anna").doc("orders/o1/offers/anna").delete())
  await assertFails(as("kim").doc("orders/o1/private/address").update({ address: "Andere Straße" }))
})

test("clients cannot decline or cancel a booking directly", { skip }, async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await context.firestore().doc("bookings/b2").set({ customerId: "kim", providerId: "anna", status: "requested" })
  })
  await assertFails(as("anna").doc("bookings/b2").update({ status: "declined", declinedAt: now, updatedAt: now }))
  await assertFails(as("kim").doc("bookings/b2").update({ status: "cancelled", cancelledAt: now, updatedAt: now }))
})
