import { ExternalLink, Mail, MapPin, Phone } from "lucide-react"
import Link from "next/link"

import { publishableContact, site } from "@/lib/site"

const linkClass =
  "inline-flex min-h-10 items-center text-slate-200 hover:text-white hover:underline"

export function SiteFooter() {
  const contact = publishableContact()
  const year = new Date().getFullYear()
  const { identity } = site
  const services = site.externalServices.slice(0, 5)
  return (
    <footer className="bg-brand mt-auto text-slate-200 print:hidden">
      <div className="bg-gold h-1" aria-hidden />
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:grid-cols-2 md:px-8 lg:grid-cols-4">
        <section aria-labelledby="footer-about">
          <h2
            id="footer-about"
            className="text-base font-semibold text-white"
            lang="hi"
          >
            {identity.nameHi}
          </h2>
          <p className="mt-1 text-sm font-medium text-slate-200">
            {identity.nameEn}
          </p>
          <p className="mt-3 text-sm leading-relaxed text-slate-300">
            District {identity.district}, {identity.state}, India.
          </p>
        </section>

        <section aria-labelledby="footer-services">
          <h2
            id="footer-services"
            className="text-base font-semibold text-white"
          >
            Citizen services
          </h2>
          <ul className="mt-3 text-sm">
            {services.map((s) => {
              const external = /^https?:\/\//.test(s.href)
              return (
                <li key={s.id}>
                  {external ? (
                    <a
                      href={s.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`${linkClass} gap-1.5`}
                    >
                      {s.title}
                      <ExternalLink className="size-3.5" aria-hidden />
                      <span className="sr-only">
                        (opens an external website)
                      </span>
                    </a>
                  ) : (
                    <Link href={s.href} className={linkClass}>
                      {s.title}
                    </Link>
                  )}
                </li>
              )
            })}
          </ul>
        </section>

        <section aria-labelledby="footer-links">
          <h2 id="footer-links" className="text-base font-semibold text-white">
            Information
          </h2>
          <ul className="mt-3 text-sm">
            {site.nav
              .filter((item) => item.href !== "/")
              .map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className={linkClass}>
                    {item.label}
                  </Link>
                </li>
              ))}
          </ul>
        </section>

        <section aria-labelledby="footer-contact">
          <h2
            id="footer-contact"
            className="text-base font-semibold text-white"
          >
            Contact
          </h2>
          {contact ? (
            <ul className="mt-3 space-y-1 text-sm">
              {contact.addressLines?.length ? (
                <li className="flex gap-2 py-2">
                  <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span>{contact.addressLines.join(", ")}</span>
                </li>
              ) : null}
              {contact.phones.map((p) => (
                <li key={p.value}>
                  <a href={p.href} className={`${linkClass} gap-2`}>
                    <Phone className="size-4 shrink-0" aria-hidden />
                    {p.label}: {p.value}
                  </a>
                </li>
              ))}
              {contact.emails.map((e) => (
                <li key={e}>
                  <a
                    href={`mailto:${e}`}
                    className={`${linkClass} gap-2 break-all`}
                  >
                    <Mail className="size-4 shrink-0" aria-hidden />
                    {e}
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-slate-300">
              Contact details are being verified with the office.
            </p>
          )}
        </section>
      </div>

      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-5 text-xs text-slate-300 md:flex-row md:items-center md:justify-between md:px-8">
          <p>
            © {year} {identity.nameEn}. Content reviewed{" "}
            {formatDate(site.contact.reviewedOn)}; confirm time-sensitive
            details with the office.
          </p>
          <ul className="flex flex-wrap gap-x-5">
            <li>
              <Link
                href="/accessibility"
                className="inline-flex min-h-10 items-center hover:text-white hover:underline"
              >
                Accessibility statement
              </Link>
            </li>
            <li>
              <Link
                href="/site-map"
                className="inline-flex min-h-10 items-center hover:text-white hover:underline"
              >
                Site map
              </Link>
            </li>
          </ul>
        </div>
      </div>
    </footer>
  )
}

function formatDate(iso: string | undefined) {
  if (!iso) return "recently"
  const d = new Date(`${iso}T00:00:00Z`)
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString("en-IN", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      })
}
