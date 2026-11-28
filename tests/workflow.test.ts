import { strict as assert } from "node:assert"
import { after, before, beforeEach, test } from "node:test"
import { initializeApp, deleteApp } from "firebase-admin/app"
import { getFirestore, Timestamp } from "firebase-admin/firestore"
import { executeWorkflow } from "../functions/src/workflow"

const skip = !process.env.FIRESTORE_EMULATOR_HOST && "Firestore-Emulator fehlt"
const app = initializeApp({ projectId: "demo-linq-workflow" }, "workflow-tests")
const db = getFirestore(app)
const run = (uid: string, data: Record<string, unknown>) => executeWorkflow(db, uid, data)
const acceptBooking = { action: "respondToBooking", bookingId: "b1", decision: "accepted", priceInCent: 9000 }
const acceptOffer = { action: "decideOffer", orderId: "o1", providerId: "anna", decision: "accepted" }

before(() => {
  if (!skip) assert.match(process.env.FIRESTORE_EMULATOR_HOST!, /^(127\.0\.0\.1|localhost):\d+$/)
})
after(async () => { await db.terminate(); await deleteApp(app) })
beforeEach(async () => {
  if (skip) return
  for (const collection of await db.listCollections()) await db.recursiveDelete(collection)
  const batch = db.batch()
  for (const [uid, role] of [["kim", "customer"], ["lea", "customer"], ["anna", "provider"], ["ben", "provider"], ["cem", "provider"]]) {
    batch.set(db.doc(`users/${uid}`), { role, firstName: uid, email: `${uid}@example.com`, phone: "0221" })
  }
  batch.set(db.doc("bookings/b1"), {
    status: "requested", providerId: "anna", customerId: "kim", serviceTitle: "Umzug",
    message: "Bitte helfen", pricing: { type: "fixed" }, place: { address: "Privat 1", city: "Köln" },
  })
  batch.set(db.doc("orders/o1"), {
    status: "open", customerId: "kim", title: "Umzug", description: "Zwei Zimmer",
    offerCount: 2, place: { address: "Köln", city: "Köln" }, timeWindow: { start: Timestamp.now() },
    photos: [{ url: "/demo/moving.jpg", path: "" }],
  })
  batch.set(db.doc("orders/o1/private/address"), { address: "Privat 1" })
  for (const uid of ["anna", "ben"]) batch.set(db.doc(`orders/o1/offers/${uid}`), {
    orderId: "o1", providerId: uid, status: "pending", priceInCent: 12000, message: "Gerne",
  })
  await batch.commit()
})

test("workflow rejects invalid commands before accessing Firestore", async () => {
  for (const input of [null, [], {}, { action: ["cancelOrder"], orderId: "o1" },
    { action: "cancelOrder", orderId: "../x" }, { ...acceptBooking, priceInCent: 1.5 },
    { ...acceptBooking, decision: ["accepted"] }]) {
    await assert.rejects(executeWorkflow(db, "anna", input), { code: "invalid-argument" })
  }
})

test("booking acceptance is atomic and concurrent retries create exactly one job", { skip }, async () => {
  const ids = await Promise.all([run("anna", acceptBooking), run("anna", acceptBooking)])
  assert.equal(ids[0], ids[1])
  assert.equal((await db.collection("jobs").get()).size, 1)
  const booking = (await db.doc("bookings/b1").get()).data()!
  const job = (await db.doc(`jobs/${ids[0]}`).get()).data()!
  assert.equal(booking.jobId, ids[0])
  assert.equal(booking.status, "accepted")
  assert.equal(job.priceInCent, 9000)
  assert.equal(job.customerContact.email, "kim@example.com")
  await assert.rejects(run("anna", { ...acceptBooking, priceInCent: 100 }), { code: "failed-precondition" })
})

test("authorization and invalid prices leave the booking untouched", { skip }, async () => {
  await assert.rejects(run("ben", acceptBooking), { code: "permission-denied" })
  await assert.rejects(run("kim", acceptBooking), { code: "permission-denied" })
  for (const priceInCent of [0, -1, 100000001, "9000", null]) {
    await assert.rejects(run("anna", { ...acceptBooking, priceInCent }), { code: "invalid-argument" })
  }
  assert.equal((await db.doc("bookings/b1").get()).data()!.status, "requested")
  assert.equal((await db.collection("jobs").get()).size, 0)
})

test("competing offer acceptances select one winner and close every rival", { skip }, async () => {
  const results = await Promise.allSettled([
    run("kim", acceptOffer), run("kim", { ...acceptOffer, providerId: "ben" }),
  ])
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1)
  const order = (await db.doc("orders/o1").get()).data()!
  assert.equal(order.offerCount, 0)
  assert.equal(order.status, "assigned")
  assert.equal((await db.collection("jobs").get()).size, 1)
  const job = (await db.doc(`jobs/${order.jobId}`).get()).data()!
  assert.equal(job.place.address, "Privat 1")
  assert.deepEqual(job.photos, [{ url: "/demo/moving.jpg", path: "" }])
  assert.equal(job.providerId, order.assignedProviderId)
  const offers = (await db.collection("orders/o1/offers").get()).docs.map((doc) => doc.data().status).sort()
  assert.deepEqual(offers, ["accepted", "declined"])
  assert.equal(await run("kim", { ...acceptOffer, providerId: order.assignedProviderId }), order.jobId)
})

test("concurrent new offers cannot remain pending after an acceptance", { skip }, async () => {
  await Promise.allSettled([
    run("kim", acceptOffer),
    run("cem", { action: "createOffer", orderId: "o1", priceInCent: 11000, message: "Auch gerne" }),
  ])
  const order = (await db.doc("orders/o1").get()).data()!
  assert.equal(order.status, "assigned")
  assert.equal(order.offerCount, 0)
  assert.equal((await db.collection("orders/o1/offers").where("status", "==", "pending").get()).size, 0)
})

test("offer creation, withdrawal and cancellation keep the counter coherent", { skip }, async () => {
  const create = { action: "createOffer", orderId: "o1", priceInCent: 8000, message: "Gerne" }
  await Promise.all([run("cem", create), run("cem", create)])
  assert.equal((await db.doc("orders/o1").get()).data()!.offerCount, 3)
  await run("cem", { action: "withdrawOffer", orderId: "o1" })
  await run("cem", { action: "withdrawOffer", orderId: "o1" })
  assert.equal((await db.doc("orders/o1").get()).data()!.offerCount, 2)
  await assert.rejects(run("lea", { action: "cancelOrder", orderId: "o1" }), { code: "permission-denied" })
  await run("kim", { action: "cancelOrder", orderId: "o1" })
  assert.equal((await db.doc("orders/o1").get()).data()!.offerCount, 0)
  assert.equal((await db.collection("orders/o1/offers").where("status", "==", "pending").get()).size, 0)
})

test("job transitions check roles and update the linked order atomically", { skip }, async () => {
  const jobId = await run("kim", acceptOffer)
  const command = { action: "changeJobStatus", jobId, status: "inProgress" }
  await assert.rejects(run("kim", command), { code: "permission-denied" })
  await assert.rejects(run("ben", command), { code: "permission-denied" })
  await assert.rejects(run("anna", { ...command, status: "completed" }), { code: "failed-precondition" })
  await run("anna", command)
  await run("anna", command)
  assert.equal((await db.doc("orders/o1").get()).data()!.status, "inProgress")
  await assert.rejects(run("kim", { ...command, status: "cancelled" }), { code: "failed-precondition" })
  await run("anna", { ...command, status: "completed" })
  assert.equal((await db.doc("orders/o1").get()).data()!.status, "completed")
  assert.equal((await db.doc(`jobs/${jobId}`).get()).data()!.status, "completed")
  await assert.rejects(run("anna", command), { code: "failed-precondition" })
})

test("missing private address cannot create a partially assigned order", { skip }, async () => {
  await db.doc("orders/o1/private/address").delete()
  await assert.rejects(run("kim", acceptOffer), { code: "failed-precondition" })
  assert.equal((await db.doc("orders/o1").get()).data()!.status, "open")
  assert.equal((await db.collection("jobs").get()).size, 0)
})
