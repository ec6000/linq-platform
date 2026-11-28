"use client"

import { useCallback, useEffect, useState } from "react"
import {
  onSnapshot,
  queryEqual,
  type DocumentData,
  type DocumentReference,
  type Query,
  type QueryDocumentSnapshot,
} from "firebase/firestore"
import { useAuth } from "@/components/auth/AuthProvider"

const EMPTY_DATA: never[] = []
// Small in-memory cache for navigation. Never persisted or shared between accounts.
const cache: Array<{ uid: string; source: Query<DocumentData>; decode: unknown; data: unknown[] }> = []

/**
 * Live list from a query. The query must be memoized by the caller.
 * Switching accounts hides the previous account's data immediately.
 */
export function useFirestoreQuery<T>(
  source: Query<DocumentData> | null,
  decode: (doc: QueryDocumentSnapshot) => T,
  message: string,
) {
  const { user } = useAuth()
  const uid = user?.uid ?? ""
  const [revision, setRevision] = useState(0)
  const [state, setState] = useState<{
    source: typeof source
    uid: string
    revision: number
    data: T[]
    error: string | null
  } | null>(null)

  useEffect(() => {
    if (!source) return
    const discardCached = () => {
      const index = cache.findIndex((entry) => entry.uid === uid && entry.decode === decode && queryEqual(entry.source, source))
      if (index >= 0) cache.splice(index, 1)
    }
    return onSnapshot(
      source,
      (snapshot) => {
        try {
          const data = snapshot.docs.map(decode)
          discardCached()
          cache.push({ uid, source, decode, data })
          if (cache.length > 32) cache.shift()
          setState({ source, uid, revision, data, error: null })
        } catch (error) {
          discardCached()
          console.error(message, error)
          setState({ source, uid, revision, data: [], error: message })
        }
      },
      (error) => {
        discardCached()
        console.error(message, error)
        setState({ source, uid, revision, data: [], error: message })
      },
    )
  }, [source, uid, decode, message, revision])

  const current = state?.source === source && state.uid === uid && state.revision === revision ? state : null
  const cached = source && revision === 0
    ? cache.find((entry) => entry.uid === uid && entry.decode === decode && queryEqual(entry.source, source))
    : undefined
  const reload = useCallback(async () => setRevision((value) => value + 1), [])

  return {
    data: current?.data ?? (cached?.data as T[] | undefined) ?? EMPTY_DATA,
    loading: source !== null && !current && !cached,
    error: current?.error ?? null,
    reload,
  }
}

/**
 * Live single document.
 *
 * Because document IDs are the only identity in this database, a detail page is
 * a direct document read rather than a `where("id", "==", …)` query — one
 * lookup instead of an index scan, and it works without a composite index.
 */
export function useFirestoreDocument<T extends { id: string }>(
  source: DocumentReference<DocumentData> | null,
  message: string,
) {
  const [state, setState] = useState<{
    source: typeof source
    data: T | null
    error: string | null
  } | null>(null)

  useEffect(() => {
    if (!source) return
    return onSnapshot(
      source,
      (snapshot) => {
        setState({
          source,
          data: snapshot.exists() ? ({ ...snapshot.data(), id: snapshot.id } as T) : null,
          error: null,
        })
      },
      (error) => {
        console.error(message, error)
        setState({ source, data: null, error: message })
      },
    )
  }, [source, message])

  const current = state?.source === source ? state : null
  return {
    data: current?.data ?? null,
    loading: source !== null && !current,
    error: current?.error ?? null,
  }
}
