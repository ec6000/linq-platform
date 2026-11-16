"use client"

import Link from "next/link"
import { ChevronRight, X } from "lucide-react"
import type { Order } from "@/lib/types/order"
import { formatDistance, formatEuro, formatTimeRange } from "@/lib/utils/format"

/** An order with its distance from the searched place, if there is one. */
export type RankedOrder = Order & { distanceKm: number | null }

export function DetailPanel({ order, onClose }: { order: RankedOrder; onClose: () => void }) {
  const facts = [
    { label: "Zeitfenster", value: formatTimeRange(order.timeWindow.start, order.timeWindow.end) },
    { label: "Gegend", value: order.place.city },
    { label: "Unterkategorie", value: order.subcategoryName },
    {
      label: "Entfernung",
      value: order.distanceKm === null ? null : formatDistance(order.distanceKm),
    },
  ].filter((fact): fact is { label: string; value: string } => Boolean(fact.value))

  return (
    <div className="flex h-full flex-col overflow-hidden bg-background">
      <div className="border-b border-secondary px-5 py-5">
        <div className="flex items-start justify-between gap-3">
          <span className="pill pill-primary">{order.categoryName}</span>
          <button
            type="button"
            onClick={onClose}
            className="icon-btn -mr-1.5 -mt-1"
            aria-label="Panel schließen"
          >
            <X size={16} strokeWidth={1.9} aria-hidden />
          </button>
        </div>

        <h2 className="mt-3.5 text-[17px] font-semibold leading-snug text-text">{order.title}</h2>
        <p className="mt-1 text-[13px] text-text/50">{order.customerName}</p>

        <p className="num mt-4 text-[24px] font-semibold text-text">
          {formatEuro(order.budgetInCent, { decimals: false })} €
        </p>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-5">
        <dl className="mb-6 flex flex-col">
          {facts.map((fact) => (
            <div
              key={fact.label}
              className="border-t border-secondary py-3 first:border-t-0 first:pt-0"
            >
              <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-text/40">
                {fact.label}
              </dt>
              <dd className="mt-1 text-[14px] text-text/75">{fact.value}</dd>
            </div>
          ))}
        </dl>

        <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-text/40">
          Beschreibung
        </h3>
        <p className="whitespace-pre-line text-[14px] leading-relaxed text-text/75">{order.description}</p>
      </div>

      <div className="border-t border-secondary p-4">
        <Link href={`/find-jobs/${order.id}`} className="btn btn-primary btn-block">
          Auftrag ansehen
          <ChevronRight size={16} strokeWidth={2.2} aria-hidden />
        </Link>
      </div>
    </div>
  )
}
