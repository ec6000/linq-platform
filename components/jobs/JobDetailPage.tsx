"use client"

import Link from "next/link"
import { useMemo } from "react"
import { ArrowLeft, CalendarDays, ExternalLink, Mail, MapPin, Phone, Tag, UserRound } from "lucide-react"
import { useAuth } from "@/components/auth/AuthProvider"
import { useJob } from "@/lib/hooks/useJobs"
import { JobSourceType, JobStatus } from "@/lib/types/job"
import { formatDateTime, formatPrice } from "@/lib/utils/format"
import { getHomeForRole } from "@/lib/utils/auth"
import StatusPill from "@/components/StatusPill"
import JobActions from "@/components/jobs/JobActions"
import JobPhotoSection from "@/components/jobs/JobPhotoSection"
import PinMap from "@/components/map/PinMap"

function Shell({ children }: { children: React.ReactNode }) {
  return <main id="main" className="mx-auto max-w-5xl px-4 py-8 sm:px-6 md:px-10 md:py-10">{children}</main>
}

function BackLink({ href }: { href: string }) {
  return (
    <Link href={href} className="link-quiet mb-7 inline-flex items-center gap-1.5 text-[13.5px]">
      <ArrowLeft size={14} strokeWidth={2} aria-hidden />
      Zur Übersicht
    </Link>
  )
}

/**
 * Everything about one agreed job, for both sides: what, when, where, who, and
 * the pictures — the customer's of what needs doing, the provider's of the result.
 */
export default function JobDetailPage({ jobId }: { jobId: string | null }) {
  const { user } = useAuth()
  const { job, loading, error } = useJob(jobId ?? undefined)
  const role = user?.role ?? "customer"
  const home = getHomeForRole(role)

  const pin = useMemo(
    () => (job ? [{ id: job.id, lat: job.place.geo.latitude, lng: job.place.geo.longitude, title: job.place.address }] : []),
    [job],
  )

  if (loading) {
    return (
      <Shell>
        <div className="skeleton h-[560px] rounded-xl" />
      </Shell>
    )
  }

  // A job the user is not part of is unreadable by the rules, so it looks the same as a missing one.
  if (!job || !user || (job.customerId !== user.uid && job.providerId !== user.uid)) {
    return (
      <Shell>
        <BackLink href={home} />
        <div className="empty">
          <h1 className="text-[17px] font-semibold text-text">Job nicht gefunden</h1>
          <p className="mx-auto mt-2 max-w-sm text-[14px] leading-relaxed text-text/50">
            {error ? "Der Job ist nicht verfügbar oder gehört nicht zu deinem Konto." : "Diesen Job gibt es nicht."}
          </p>
          <Link href={home} className="btn btn-outline mt-7">
            Zur Übersicht
          </Link>
        </div>
      </Shell>
    )
  }

  const isProvider = job.providerId === user.uid
  const other = isProvider
    ? { label: "Kunde", name: job.customerName, contact: job.customerContact }
    : { label: "Dienstleister", name: job.providerName, contact: job.providerContact }
  const live = job.status === JobStatus.scheduled || job.status === JobStatus.inProgress
  const { latitude, longitude } = job.place.geo
  const routeUrl = `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`

  const facts = [
    { icon: CalendarDays, label: "Termin", value: job.dateText || formatDateTime(job.scheduledAt) },
    { icon: MapPin, label: "Adresse", value: job.place.address },
    { icon: UserRound, label: other.label, value: other.name },
    {
      icon: Tag,
      label: "Entstanden aus",
      value: job.sourceType === JobSourceType.order ? "Auftrag mit Angebot" : "Anfrage zu einem Service",
    },
  ]

  return (
    <Shell>
      <BackLink href={home} />

      <section className="card bg-background p-5 sm:p-6 md:p-9">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <p className="text-[12.5px] text-text/50">
              {job.categoryName}
              {job.subcategoryName && ` · ${job.subcategoryName}`}
            </p>
            <h1 className="display mt-2 text-[26px] text-primary md:text-[34px]">{job.title}</h1>
            <div className="mt-4">
              <StatusPill status={job.status} />
            </div>
          </div>

          <div className="card-sunken flex-none px-5 py-4 sm:text-right">
            <p className="text-[11.5px] font-semibold uppercase tracking-[0.12em] text-text/40">Vereinbart</p>
            <p className="num mt-1 text-[24px] font-semibold text-text">{formatPrice(job.priceInCent, job.pricing)}</p>
          </div>
        </div>

        <dl className="mt-8 grid gap-px overflow-hidden rounded-lg border border-secondary bg-secondary sm:grid-cols-2 lg:grid-cols-4">
          {facts.map(({ icon: Icon, label, value }) => (
            <div key={label} className="bg-background p-5">
              <dt className="flex items-center gap-2 text-[11.5px] font-semibold uppercase tracking-[0.12em] text-text/40">
                <Icon size={13} strokeWidth={2} aria-hidden />
                {label}
              </dt>
              <dd className="mt-2 text-[14px] text-text">{value}</dd>
            </div>
          ))}
        </dl>

        {live && (other.contact?.phone || other.contact?.email) && (
          <div className="card-sunken mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 text-[13.5px]">
            <span className="font-medium text-text">{other.name} erreichen:</span>
            {other.contact?.phone && (
              <a href={`tel:${other.contact.phone}`} className="link-quiet inline-flex items-center gap-1.5">
                <Phone size={13} strokeWidth={1.9} aria-hidden />
                {other.contact.phone}
              </a>
            )}
            {other.contact?.email && (
              <a href={`mailto:${other.contact.email}`} className="link-quiet inline-flex items-center gap-1.5">
                <Mail size={13} strokeWidth={1.9} aria-hidden />
                {other.contact.email}
              </a>
            )}
          </div>
        )}

        <JobActions job={job} role={role} size="md" />

        <div className="mt-9">
          <h2 className="text-[11.5px] font-semibold uppercase tracking-[0.12em] text-text/40">Beschreibung</h2>
          <p className="mt-3 whitespace-pre-wrap text-[15px] leading-[1.7] text-text/75">{job.description}</p>
        </div>

        <div className="mt-9">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[11.5px] font-semibold uppercase tracking-[0.12em] text-text/40">Ort</h2>
            <a href={routeUrl} target="_blank" rel="noopener noreferrer" className="link-quiet inline-flex items-center gap-1.5 text-[13px]">
              Route in Google Maps
              <ExternalLink size={13} strokeWidth={1.9} aria-hidden />
            </a>
          </div>
          <PinMap pins={pin} focusZoom={15} className="mt-3 h-64 rounded-lg border border-secondary md:h-80" />
        </div>

        <div className="mt-10 flex flex-col gap-9 border-t border-secondary pt-8">
          <JobPhotoSection
            job={job}
            uid={user.uid}
            kind="photos"
            title="Fotos vom Kunden"
            hint="Zeig, worum es geht. Bis der Job startet, kannst du Fotos ergänzen."
            emptyText={isProvider ? "Der Kunde hat keine Fotos hinzugefügt." : "Du hast keine Fotos hinzugefügt."}
          />
          <JobPhotoSection
            job={job}
            uid={user.uid}
            kind="resultPhotos"
            title="Ergebnis"
            hint="Zeig, was erledigt ist. Die Fotos sieht nur dein Kunde."
            emptyText={
              job.status === JobStatus.scheduled
                ? isProvider
                  ? "Sobald du den Job startest, kannst du hier Fotos vom Ergebnis hochladen."
                  : "Hier erscheinen die Ergebnisfotos, sobald der Job läuft."
                : "Noch keine Ergebnisfotos."
            }
          />
        </div>
      </section>
    </Shell>
  )
}
