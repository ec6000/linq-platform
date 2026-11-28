"use client"

import { useEffect, useRef } from "react"
import dynamic from "next/dynamic"
import { useGoogleMaps } from "@/lib/hooks/useGoogleMaps"

export interface MapPin {
  id: string
  lat: number
  lng: number
  title: string
}

export interface MapCircle {
  id: string
  lat: number
  lng: number
  radiusM: number
}

export interface LatLng {
  lat: number
  lng: number
}

export interface PinMapProps {
  pins: MapPin[]
  selectedId?: string | null
  onSelect?: (id: string) => void
  /** The place someone searched from, drawn as a dot rather than a pin. */
  origin?: LatLng | null
  /** Shaded areas: a search radius, a provider's reach, a neighbourhood. */
  circles?: MapCircle[]
  /** Zoom when there is exactly one thing to show. */
  focusZoom?: number
  className?: string
}

const KOELN: LatLng = { lat: 50.9375, lng: 6.9603 }
const GeoapifyMap = dynamic(() => import("@/components/map/GeoapifyMap"), {
  ssr: false,
  loading: () => <div className="flex h-full min-h-40 items-center justify-center text-[13px] text-text/40">Karte wird geladen…</div>,
})

// Google Maps needs resolved colours rather than CSS var() expressions.
function mapColors() {
  const styles = getComputedStyle(document.documentElement)
  return {
    primary: styles.getPropertyValue("--primary").trim() || "#1e3a5f",
    accent: styles.getPropertyValue("--accent").trim() || "#38bdf8",
  }
}

// The city drops back to a quiet base map so the pins carry the colour.
const MAP_STYLE: google.maps.MapTypeStyle[] = [
  { elementType: "geometry", stylers: [{ color: "#f4f6f9" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#ffffff" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#8a94a6" }] },
  { elementType: "labels.icon", stylers: [{ visibility: "off" }] },
  { featureType: "administrative", elementType: "geometry.stroke", stylers: [{ color: "#dfe4ec" }] },
  { featureType: "administrative.land_parcel", stylers: [{ visibility: "off" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#ffffff" }] },
  { featureType: "road", elementType: "labels", stylers: [{ visibility: "simplified" }] },
  { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#eef1f6" }] },
  { featureType: "road.highway", elementType: "geometry.stroke", stylers: [{ color: "#e2e7f0" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#dcecf7" }] },
  { featureType: "water", elementType: "labels.text.fill", stylers: [{ color: "#9dbdd4" }] },
  { featureType: "poi", stylers: [{ visibility: "off" }] },
  { featureType: "poi.park", elementType: "geometry", stylers: [{ color: "#e6eee4" }, { visibility: "on" }] },
  { featureType: "transit", stylers: [{ visibility: "off" }] },
]

const PIN_PATH =
  "M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z"

/**
 * Reuses the server-side Geoapify configuration when no optional Google key
 * is configured. Both renderers use the same pins, selection and radius data.
 */
export default function PinMap({ className = "", ...props }: PinMapProps) {
  const googleEnabled = Boolean(process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY)
  const { ready, error } = useGoogleMaps(googleEnabled)
  return (
    <div className={`relative isolate overflow-hidden bg-muted ${className}`}>
      {!googleEnabled ? <GeoapifyMap {...props} /> : ready ? (
        <MapCanvas {...props} />
      ) : (
        <div className="flex h-full min-h-40 items-center justify-center px-6 text-center">
          <p className="text-[13px] text-text/40">{error ?? "Karte wird geladen…"}</p>
        </div>
      )}
    </div>
  )
}

function MapCanvas({ pins, selectedId = null, onSelect, origin = null, circles = [], focusZoom = 14 }: Omit<PinMapProps, "className">) {
  const elementRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<google.maps.Map | null>(null)
  const markersRef = useRef(new Map<string, google.maps.Marker>())
  const originRef = useRef<google.maps.Marker | null>(null)
  const circlesRef = useRef<google.maps.Circle[]>([])
  const onSelectRef = useRef(onSelect)

  useEffect(() => {
    onSelectRef.current = onSelect
  }, [onSelect])

  // The map itself, once.
  useEffect(() => {
    if (!elementRef.current) return
    const map = new google.maps.Map(elementRef.current, {
      center: KOELN,
      zoom: 12,
      styles: MAP_STYLE,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false,
      clickableIcons: false,
      zoomControlOptions: { position: google.maps.ControlPosition.RIGHT_BOTTOM },
    })
    mapRef.current = map
    const markers = markersRef.current
    return () => {
      markers.forEach((marker) => {
        google.maps.event.clearInstanceListeners(marker)
        marker.setMap(null)
      })
      markers.clear()
      originRef.current?.setMap(null)
      originRef.current = null
      circlesRef.current.forEach((circle) => circle.setMap(null))
      circlesRef.current = []
      google.maps.event.clearInstanceListeners(map)
      mapRef.current = null
    }
  }, [])

  // Pins follow the list; the selected one is larger and in the accent colour.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const colors = mapColors()
    const ids = new Set(pins.map((pin) => pin.id))

    markersRef.current.forEach((marker, id) => {
      if (ids.has(id)) return
      google.maps.event.clearInstanceListeners(marker)
      marker.setMap(null)
      markersRef.current.delete(id)
    })

    for (const pin of pins) {
      const selected = pin.id === selectedId
      const icon: google.maps.Symbol = {
        path: PIN_PATH,
        fillColor: selected ? colors.accent : colors.primary,
        fillOpacity: 1,
        strokeColor: "#ffffff",
        strokeWeight: selected ? 2.5 : 1.5,
        scale: selected ? 1.8 : 1.4,
        anchor: new google.maps.Point(12, 22),
      }
      const position = { lat: pin.lat, lng: pin.lng }
      const existing = markersRef.current.get(pin.id)
      if (existing) {
        existing.setPosition(position)
        existing.setTitle(pin.title)
        existing.setIcon(icon)
        existing.setZIndex(selected ? 10 : 1)
        continue
      }
      const marker = new google.maps.Marker({
        position,
        map,
        icon,
        title: pin.title,
        zIndex: selected ? 10 : 1,
        clickable: Boolean(onSelectRef.current),
      })
      marker.addListener("click", () => onSelectRef.current?.(pin.id))
      markersRef.current.set(pin.id, marker)
    }
  }, [pins, selectedId])

  // The searched place.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    originRef.current?.setMap(null)
    originRef.current = null
    if (!origin) return
    originRef.current = new google.maps.Marker({
      position: origin,
      map,
      title: "Dein Ort",
      zIndex: 20,
      clickable: false,
      icon: {
        path: google.maps.SymbolPath.CIRCLE,
        scale: 7,
        fillColor: mapColors().accent,
        fillOpacity: 1,
        strokeColor: "#ffffff",
        strokeWeight: 3,
      },
    })
  }, [origin])

  // Shaded areas.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    circlesRef.current.forEach((circle) => circle.setMap(null))
    const colors = mapColors()
    circlesRef.current = circles.map(
      (circle) =>
        new google.maps.Circle({
          map,
          center: { lat: circle.lat, lng: circle.lng },
          radius: circle.radiusM,
          fillColor: colors.accent,
          fillOpacity: 0.1,
          strokeColor: colors.accent,
          strokeOpacity: 0.6,
          strokeWeight: 1.5,
          clickable: false,
        }),
    )
  }, [circles])

  // Frame everything when what is shown changes, but not when only the selection does.
  const pinKey = pins.map((pin) => pin.id).join(",")
  const originKey = origin ? `${origin.lat},${origin.lng}` : ""
  const areaKey = pins.length === 0 ? circles.map((circle) => `${circle.lat},${circle.lng},${circle.radiusM}`).join(";") : ""
  const framingRef = useRef({ pins, origin, circles, focusZoom })
  useEffect(() => {
    framingRef.current = { pins, origin, circles, focusZoom }
  })
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const { pins, origin, circles, focusZoom } = framingRef.current
    const bounds = new google.maps.LatLngBounds()
    pins.forEach((pin) => bounds.extend({ lat: pin.lat, lng: pin.lng }))
    if (origin) bounds.extend(origin)
    if (pins.length === 0) {
      circles.forEach((circle) => {
        const area = new google.maps.Circle({ center: { lat: circle.lat, lng: circle.lng }, radius: circle.radiusM }).getBounds()
        if (area) bounds.union(area)
      })
    }

    if (bounds.isEmpty()) {
      map.setCenter(KOELN)
      map.setZoom(12)
    } else if (bounds.getNorthEast().equals(bounds.getSouthWest())) {
      map.setCenter(bounds.getCenter())
      map.setZoom(focusZoom)
    } else {
      map.fitBounds(bounds, 48)
    }
  }, [pinKey, originKey, areaKey])

  // Bring the selected pin into view.
  useEffect(() => {
    const map = mapRef.current
    const pin = framingRef.current.pins.find((entry) => entry.id === selectedId)
    if (map && pin) map.panTo({ lat: pin.lat, lng: pin.lng })
  }, [selectedId])

  return <div ref={elementRef} className="absolute inset-0" />
}
