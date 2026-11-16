"use client"

import Link from "next/link"
import { useMemo, useState } from "react"
import { ChevronRight, LayoutGrid, Map as MapIcon, MapPin, Search, X } from "lucide-react"
import { haversineDistanceInKm } from "@/lib/utils/geo"
import { useCategories } from "@/lib/hooks/useCategories"
import { useActiveServices } from "@/lib/hooks/useServices"
import type { LocationSuggestion } from "@/lib/hooks/useLocationSuggestions"
import { formatDistance, formatPriceRange } from "@/lib/utils/format"
import LocationField from "@/components/LocationField"
import ListState from "@/components/ListState"
import ServiceImage from "@/components/ServiceImage"
import PageHeader from "@/components/layout/PageHeader"
import PinMap, { type MapPin as Pin } from "@/components/map/PinMap"
import type { Service } from "@/lib/types/service"

type Sort = "newest" | "price" | "distance"
type View = "list" | "map"
type RankedService = Service & { distanceKm: number | null }

const normalize = (value: string) => value.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")

/**
 * Three questions: what, where, which kind. "Where" does the clever part — a
 * service only shows up if the customer's address lies inside the radius its
 * provider is willing to travel, so there is no radius to pick.
 */
export default function ServiceSearchPage() {
  const { services, loading, error } = useActiveServices()
  const { categories } = useCategories()

  const [query, setQuery] = useState("")
  const [categoryId, setCategoryId] = useState("")
  const [placeText, setPlaceText] = useState("")
  const [place, setPlace] = useState<LocationSuggestion | null>(null)
  const [sort, setSort] = useState<Sort>("newest")
  const [view, setView] = useState<View>("list")
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const results = useMemo<RankedService[]>(() => {
    const search = normalize(query.trim())
    return services
      .map((service) => ({
        ...service,
        distanceKm: place
          ? haversineDistanceInKm(place, { lat: service.place.geo.latitude, lon: service.place.geo.longitude })
          : null,
      }))
      .filter((service) => {
        if (categoryId && service.categoryId !== categoryId) return false
        if (service.distanceKm !== null && service.distanceKm > service.radiusKm) return false
        if (!search) return true
        return normalize([service.title, service.description, service.providerName, service.subcategoryName].join(" ")).includes(search)
      })
      .sort((a, b) => {
        if (sort === "price") return a.minPriceInCent - b.minPriceInCent
        if (sort === "distance") return (a.distanceKm ?? 0) - (b.distanceKm ?? 0)
        return b.createdAt.toMillis() - a.createdAt.toMillis()
      })
  }, [categoryId, place, query, services, sort])

  const filtered = Boolean(query || categoryId || place)

  const pins = useMemo<Pin[]>(
    () => results.map((service) => ({
      id: service.id,
      lat: service.place.geo.latitude,
      lng: service.place.geo.longitude,
      title: service.title,
    })),
    [results],
  )
  const origin = useMemo(() => (place ? { lat: place.lat, lng: place.lon } : null), [place])
  const selected = results.find((service) => service.id === selectedId) ?? null
  // How far the selected provider travels, so "comes to me?" is answered at a glance.
  const circles = useMemo(
    () =>
      selected
        ? [{ id: selected.id, lat: selected.place.geo.latitude, lng: selected.place.geo.longitude, radiusM: selected.radiusKm * 1000 }]
        : [],
    [selected],
  )

  function reset() {
    setQuery("")
    setCategoryId("")
    setPlaceText("")
    setPlace(null)
    setSort("newest")
    setSelectedId(null)
  }

  return (
    <main id="main" className="shell-wide py-10 md:py-12">
      <PageHeader
        title="Services in Köln"
        count={loading ? undefined : results.length}
        actions={
          <div className="flex items-center gap-1 rounded-md border border-secondary p-1">
            {([
              { key: "list", label: "Liste", icon: LayoutGrid },
              { key: "map", label: "Karte", icon: MapIcon },
            ] as const).map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                type="button"
                onClick={() => setView(key)}
                data-active={view === key}
                aria-pressed={view === key}
                className="flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-[13px] font-medium text-text/55 transition-colors hover:text-text data-[active=true]:bg-primary data-[active=true]:text-white"
              >
                <Icon size={14} strokeWidth={1.9} aria-hidden />
                {label}
              </button>
            ))}
          </div>
        }
      />

      <section className="mb-8 grid gap-2.5 md:grid-cols-[1.3fr_1.3fr_1fr_0.8fr]">
        <div className="field-group field-h">
          <Search size={15} strokeWidth={1.8} className="flex-none text-text/30" aria-hidden />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Was brauchst du?"
            aria-label="Suche"
          />
        </div>

        <LocationField
          label={null}
          placeholder="Deine Adresse"
          value={placeText}
          selected={place}
          onChange={(value) => {
            setPlaceText(value)
            setPlace(null)
            if (sort === "distance") setSort("newest")
          }}
          onSelect={(suggestion) => {
            setPlaceText(suggestion.label)
            setPlace(suggestion)
            setSort("distance")
          }}
        />

        <select
          aria-label="Kategorie"
          value={categoryId}
          onChange={(event) => setCategoryId(event.target.value)}
          className="field field-h field-select"
        >
          <option value="">Alle Kategorien</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.nameDE}
            </option>
          ))}
        </select>

        <select
          aria-label="Sortierung"
          value={sort}
          onChange={(event) => setSort(event.target.value as Sort)}
          className="field field-h field-select"
        >
          <option value="newest">Neueste</option>
          <option value="price">Günstigste</option>
          <option value="distance" disabled={!place}>
            Nächste
          </option>
        </select>
      </section>

      <ListState
        loading={loading}
        error={error}
        empty={view === "list" && results.length === 0}
        emptyText={place ? "Für diese Adresse fährt gerade niemand raus. Erstell einen Auftrag, dann kommen die Angebote zu dir." : "Nichts gefunden."}
      >
        <div className="flex justify-center gap-2">
          {filtered && (
            <button type="button" onClick={reset} className="btn btn-outline">
              Filter zurücksetzen
            </button>
          )}
          <Link href="/my-orders/create" className="btn btn-primary">
            Auftrag erstellen
          </Link>
        </div>
      </ListState>

      {view === "map" && !loading && !error && (
        <div className="relative h-[min(70vh,640px)] min-h-[380px] overflow-hidden rounded-xl border border-secondary">
          <PinMap
            pins={pins}
            selectedId={selectedId}
            onSelect={setSelectedId}
            origin={origin}
            circles={circles}
            className="h-full"
          />
          {results.length === 0 && (
            <p className="absolute left-1/2 top-4 -translate-x-1/2 rounded-full bg-background/95 px-4 py-2 text-[13px] text-text/60 shadow">
              Keine Services mit diesen Filtern.
            </p>
          )}
          {selected && <ServiceMapCard service={selected} onClose={() => setSelectedId(null)} />}
        </div>
      )}

      <div hidden={view !== "list"} className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {results.map((service) => (
          <Link
            key={service.id}
            href={`/find-services/${service.id}`}
            className="card card-interactive group flex flex-col overflow-hidden"
          >
            <ServiceImage
              src={service.imageUrl}
              sizes="(min-width: 1280px) 33vw, (min-width: 768px) 50vw, 100vw"
              className="h-44"
            />

            <div className="flex flex-1 flex-col p-5">
              <p className="text-[12.5px] text-text/50">{service.subcategoryName ?? service.categoryName}</p>
              <h2 className="mt-1 line-clamp-2 text-[17px] font-semibold leading-snug text-text">{service.title}</h2>
              <p className="mt-2 line-clamp-2 text-[13.5px] leading-relaxed text-text/55">{service.description}</p>

              <div className="mt-auto flex items-end justify-between gap-3 pt-5">
                <p className="flex min-w-0 items-center gap-1.5 text-[12.5px] text-text/50">
                  <MapPin size={13} strokeWidth={1.8} className="flex-none text-text/35" aria-hidden />
                  <span className="truncate">
                    {service.providerName} · {service.distanceKm === null ? service.place.city : formatDistance(service.distanceKm)}
                  </span>
                </p>
                <p className="num flex-none text-[16px] font-semibold text-text">
                  {formatPriceRange(service.minPriceInCent, service.maxPriceInCent, service.pricing)}
                </p>
              </div>
            </div>
          </Link>
        ))}
      </div>
    </main>
  )
}

/** The picked pin, floating over the map: enough to decide whether to open it. */
function ServiceMapCard({ service, onClose }: { service: RankedService; onClose: () => void }) {
  return (
    <div className="card absolute inset-x-3 bottom-3 flex gap-3.5 overflow-hidden bg-background p-3 shadow-lg sm:inset-x-auto sm:left-4 sm:w-[400px]">
      <ServiceImage src={service.imageUrl} sizes="96px" iconSize={20} className="h-24 w-24 flex-none rounded-md" />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start justify-between gap-2">
          <p className="truncate text-[12px] text-text/50">{service.subcategoryName ?? service.categoryName}</p>
          <button type="button" onClick={onClose} className="icon-btn -mr-1 -mt-1 h-7 w-7" aria-label="Schließen">
            <X size={14} strokeWidth={2} aria-hidden />
          </button>
        </div>
        <h2 className="line-clamp-2 text-[14.5px] font-semibold leading-snug text-text">{service.title}</h2>
        <p className="mt-0.5 truncate text-[12px] text-text/50">
          {service.providerName} · fährt bis {service.radiusKm} km
          {service.distanceKm !== null && ` · ${formatDistance(service.distanceKm)} entfernt`}
        </p>
        <div className="mt-auto flex items-center justify-between gap-2 pt-2">
          <p className="num text-[14px] font-semibold text-text">
            {formatPriceRange(service.minPriceInCent, service.maxPriceInCent, service.pricing)}
          </p>
          <Link href={`/find-services/${service.id}`} className="btn btn-primary btn-sm">
            Ansehen
            <ChevronRight size={14} strokeWidth={2.2} aria-hidden />
          </Link>
        </div>
      </div>
    </div>
  )
}
