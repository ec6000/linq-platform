"use client"

import { useEffect, useRef, useState } from "react"
import L from "leaflet"
import "leaflet/dist/leaflet.css"
import type { PinMapProps } from "@/components/map/PinMap"

const COLOGNE: L.LatLngExpression = [50.9375, 6.9603]
const EMPTY_CIRCLES: NonNullable<PinMapProps["circles"]> = []

function icon(selected: boolean) {
  return L.divIcon({
    className: "linq-map-marker",
    html: `<span class="linq-map-pin" data-selected="${selected}"></span>`,
    iconSize: [28, 36],
    iconAnchor: [14, 34],
  })
}

export default function GeoapifyMap({ pins, selectedId = null, onSelect, origin = null, circles = EMPTY_CIRCLES, focusZoom = 14 }: Omit<PinMapProps, "className">) {
  const elementRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const tileRef = useRef<L.TileLayer | null>(null)
  const markersRef = useRef(new Map<string, L.Marker>())
  const areasRef = useRef<L.LayerGroup | null>(null)
  const selectRef = useRef(onSelect)
  const [tileError, setTileError] = useState(false)

  useEffect(() => { selectRef.current = onSelect }, [onSelect])

  useEffect(() => {
    if (!elementRef.current) return
    const map = L.map(elementRef.current, { zoomControl: false, scrollWheelZoom: false, minZoom: 2, maxZoom: 20 })
      .setView(COLOGNE, 12)
    L.control.zoom({ position: "topright", zoomInTitle: "Vergrößern", zoomOutTitle: "Verkleinern" }).addTo(map)
    // Attribution stays above the service preview card on compact screens.
    map.attributionControl.setPosition("topright")
    const tiles = L.tileLayer(`/api/geoapify/tiles/{z}/{x}/{y}?scale=${L.Browser.retina ? 2 : 1}`, {
      maxZoom: 20,
      attribution: 'Powered by <a href="https://www.geoapify.com/" target="_blank" rel="noopener noreferrer">Geoapify</a> | <a href="https://openmaptiles.org/" target="_blank" rel="noopener noreferrer">© OpenMapTiles</a> <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>',
    })
    let failed = false
    tiles.on("loading", () => { failed = false })
    tiles.on("tileerror", () => { failed = true })
    tiles.on("load", () => setTileError(failed))
    tiles.addTo(map)
    mapRef.current = map
    tileRef.current = tiles
    areasRef.current = L.layerGroup().addTo(map)
    const markers = markersRef.current
    const resize = new ResizeObserver(() => map.invalidateSize({ pan: false }))
    resize.observe(elementRef.current)
    return () => {
      resize.disconnect()
      tiles.off()
      map.remove()
      markers.clear()
      mapRef.current = null
      tileRef.current = null
      areasRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const ids = new Set(pins.map((pin) => pin.id))
    markersRef.current.forEach((marker, id) => {
      if (!ids.has(id)) { marker.remove(); markersRef.current.delete(id) }
    })
    for (const pin of pins) {
      const selected = pin.id === selectedId
      let marker = markersRef.current.get(pin.id)
      if (!marker) {
        marker = L.marker([pin.lat, pin.lng], { icon: icon(selected), title: pin.title, alt: pin.title, keyboard: true })
          .on("click", () => selectRef.current?.(pin.id)).addTo(map)
        markersRef.current.set(pin.id, marker)
      }
      marker.setLatLng([pin.lat, pin.lng]).setIcon(icon(selected)).setZIndexOffset(selected ? 1000 : 0)
      marker.getElement()?.setAttribute("title", pin.title)
      marker.getElement()?.setAttribute("aria-label", pin.title)
      marker.getElement()?.setAttribute("data-pin-id", pin.id)
      marker.getElement()?.setAttribute("aria-pressed", String(selected))
    }
  }, [pins, selectedId])

  useEffect(() => {
    const layer = areasRef.current
    if (!layer) return
    layer.clearLayers()
    for (const area of circles) {
      L.circle([area.lat, area.lng], { radius: area.radiusM, color: "#38bdf8", weight: 1.5, fillOpacity: 0.1, interactive: false }).addTo(layer)
    }
    if (origin) L.circleMarker([origin.lat, origin.lng], { radius: 7, color: "#ffffff", weight: 3, fillColor: "#38bdf8", fillOpacity: 1, interactive: false }).addTo(layer)
  }, [circles, origin])

  // Selection must not reset a user's zoom; changes to results and search origin do.
  const frame = JSON.stringify({
    points: pins.map(({ lat, lng }) => [lat, lng]), origin,
    areas: pins.length === 0 ? circles : [], focusZoom,
  })
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const { points, origin, areas, focusZoom } = JSON.parse(frame) as {
      points: L.LatLngTuple[]; origin: PinMapProps["origin"]; areas: typeof circles; focusZoom: number
    }
    const bounds = L.latLngBounds(points)
    if (origin) bounds.extend([origin.lat, origin.lng])
    for (const area of areas) bounds.extend(L.latLng(area.lat, area.lng).toBounds(area.radiusM * 2))
    if (!bounds.isValid()) map.setView(COLOGNE, 12, { animate: false })
    else map.fitBounds(bounds, { padding: [40, 40], maxZoom: focusZoom, animate: false })
  }, [frame])

  useEffect(() => {
    const marker = selectedId ? markersRef.current.get(selectedId) : undefined
    if (marker) mapRef.current?.panTo(marker.getLatLng(), { animate: false })
  }, [selectedId])

  return (
    <>
      <div ref={elementRef} role="region" aria-label="Karte der Standorte" className="absolute inset-0" />
      {tileError && (
        <div role="status" className="absolute left-3 top-3 z-[1000] max-w-[65%] rounded-md bg-background/95 p-3 text-[12px] shadow">
          <p>Die Karte konnte nicht vollständig geladen werden.</p>
          <button type="button" className="mt-1 underline" onClick={() => { setTileError(false); tileRef.current?.redraw() }}>Erneut versuchen</button>
        </div>
      )}
    </>
  )
}
