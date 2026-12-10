import {
  ArrowRight,
  ExternalLink,
  FileText,
  Mail,
  Megaphone,
  Phone,
  ReceiptIndianRupee,
} from "lucide-react"
import Link from "next/link"

import { publishableContact, publishedOfficials, site } from "@/lib/site"
import type { DocumentLink, ExternalService } from "@/sites/types"

import { LeadershipCards } from "./Leadership"
import { PageHeader } from "./PageHeader"

const container = "mx-auto max-w-7xl px-4 md:px-8"

function isExternal(href: string) {
  return /^https?:\/\//.test(href)
}

function SmartLink({
  href,
  className,
  children,
}: {
  href: string
  className?: string
  children: React.ReactNode
}) {
  if (isExternal(href)) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={className}
      >
        {children}
        <span className="sr-only"> (opens an external website)</span>
      </a>
    )
  }
  return (
    <Link href={href} className={className}>
      {children}
    </Link>
  )
}

function ServiceCard({ service }: { service: ExternalService }) {
  return (
    <li className="flex">
      <SmartLink
        href={service.href}
        className="group border-line hover:border-brand-2 flex w-full flex-col rounded-lg border bg-white p-5 transition-colors"
      >
        <span className="text-brand text-lg font-semibold">
          {service.title}
        </span>
        <span className="text-gold-text text-sm font-medium" lang="hi">
          {service.titleHi}
        </span>
        <span className="text-ink-2 mt-2 flex-1 text-sm leading-relaxed">
          {service.description}
        </span>
        <span className="text-brand-2 mt-4 inline-flex items-center gap-1.5 text-sm font-semibold">
          {isExternal(service.href) ? "Open portal" : "Open"}
          {isExternal(service.href) ? (
            <ExternalLink className="size-4" aria-hidden />
          ) : (
            <ArrowRight className="size-4" aria-hidden />
          )}
        </span>
        <span className="text-ink-2 mt-2 text-xs">
          Operated by: {service.operator}
        </span>
      </SmartLink>
    </li>
  )
}

function ContactList() {
  const contact = publishableContact()
  if (!contact) {
    return (
      <p className="text-slate-600">
        Contact details are being verified with the office and will be published
        shortly.
      </p>
    )
  }
  return (
    <ul className="space-y-2 text-base">
      {contact.addressLines?.length ? (
        <li>{contact.addressLines.join(", ")}</li>
      ) : null}
      {contact.phones.map((p) => (
        <li key={p.value}>
          <a
            href={p.href}
            className="text-gov-blue-medium inline-flex min-h-11 items-center gap-2 font-semibold hover:underline"
          >
            <Phone className="size-4" aria-hidden /> {p.label}: {p.value}
          </a>
        </li>
      ))}
      {contact.emails.map((e) => (
        <li key={e}>
          <a
            href={`mailto:${e}`}
            className="text-gov-blue-medium inline-flex min-h-11 items-center gap-2 font-semibold break-all hover:underline"
          >
            <Mail className="size-4" aria-hidden /> {e}
          </a>
        </li>
      ))}
    </ul>
  )
}

/** Quick links with a working destination each (internal page or official portal). */
function quickServices() {
  const ext = (id: string) => site.externalServices.find((s) => s.id === id)
  const items: Array<{
    title: string
    titleHi: string
    href: string
    note?: string
  }> = [
    {
      title: "Pay property tax",
      titleHi: "गृह कर जमा करें",
      href: "/propertytax",
    },
    {
      title: "Pay water tax",
      titleHi: "जल कर जमा करें",
      href: "/propertytax?tax=water",
      note: "Search your property, then choose water tax",
    },
    {
      title: "Property search",
      titleHi: "सम्पत्ति खोजें",
      href: "/propertytax",
    },
    {
      title: "Public grievance",
      titleHi: "जन शिकायत",
      href: "/public-grievance",
    },
    { title: "Right to information", titleHi: "सूचना का अधिकार", href: "/rti" },
    {
      title: "Budget & reports",
      titleHi: "बजट एवं रिपोर्ट",
      href: "/documents",
    },
    {
      title: "Contact the office",
      titleHi: "कार्यालय से संपर्क",
      href: "/contact",
    },
  ]
  const birth = ext("birth-death")
  if (birth)
    items.splice(4, 0, {
      title: birth.title,
      titleHi: birth.titleHi,
      href: birth.href,
      note: birth.operator,
    })
  return items
}

export function SiteHome() {
  const { identity, about, publicMessages, externalServices, documents } = site
  const featuredDocs = documents.items
    .filter((d) => d.category === "Budget" || d.category === "Audit")
    .slice(0, 4)
  return (
    <>
      <section className="border-line bg-page border-b">
        <div
          className={`${container} grid gap-10 py-12 md:py-16 lg:grid-cols-[3fr_2fr] lg:items-start`}
        >
          <div>
            <p className="text-gold-text text-sm font-semibold">
              {identity.district} · {identity.state}
            </p>
            <h1
              className="text-brand mt-3 text-3xl leading-snug font-bold sm:text-4xl md:text-[2.75rem]"
              lang="hi"
            >
              {identity.nameHi}
            </h1>
            <p className="text-ink mt-1 text-xl font-medium">
              Welcome to {identity.nameEn}
            </p>
            <div className="bg-gold mt-5 h-0.5 w-16" aria-hidden />
            {about.introEn[0] ? (
              <p className="text-ink-2 mt-5 max-w-2xl text-lg leading-relaxed">
                {about.introEn[0]}
              </p>
            ) : null}
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <Link
                href="/propertytax"
                className="bg-brand hover:bg-brand-2 inline-flex min-h-12 items-center justify-center gap-2 rounded-md px-5 font-semibold text-white"
              >
                <ReceiptIndianRupee className="size-5" aria-hidden /> Pay
                property tax
              </Link>
              <Link
                href="/propertytax?tax=water"
                className="border-brand text-brand hover:bg-brand-tint inline-flex min-h-12 items-center justify-center gap-2 rounded-md border px-5 font-semibold"
              >
                Pay water tax
              </Link>
              <Link
                href="/services"
                className="text-brand inline-flex min-h-12 items-center justify-center gap-1.5 rounded-md px-3 font-semibold underline-offset-4 hover:underline"
              >
                All citizen services{" "}
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            </div>
          </div>
          {publicMessages.length ? (
            <aside
              aria-labelledby="public-messages"
              className="border-line rounded-lg border bg-white p-6"
            >
              <h2
                id="public-messages"
                className="text-brand flex items-center gap-2 text-base font-semibold"
              >
                <Megaphone className="text-gold size-5" aria-hidden />{" "}
                <span lang="hi">जन संदेश</span>
                <span className="text-ink-2 font-normal">
                  · Public messages
                </span>
              </h2>
              <ul className="text-ink mt-4 space-y-3 text-base" lang="hi">
                {publicMessages.map((m) => (
                  <li key={m.text} className="border-gold border-l-2 pl-3">
                    {m.text}
                  </li>
                ))}
              </ul>
            </aside>
          ) : null}
        </div>
      </section>

      <section aria-labelledby="quick-heading" className={`${container} py-12`}>
        <h2 id="quick-heading" className="text-brand text-2xl font-bold">
          Quick services{" "}
          <span className="text-gold-text text-lg font-medium" lang="hi">
            · त्वरित सेवाएँ
          </span>
        </h2>
        {/* Hairline grid: 1px gaps over the line colour give even dividers at every breakpoint. */}
        <ul className="border-line bg-line mt-6 grid gap-px overflow-hidden rounded-lg border sm:grid-cols-2 lg:grid-cols-4">
          {quickServices().map((q) => (
            <li key={q.title} className="bg-white">
              <SmartLink
                href={q.href}
                className="group hover:bg-page flex h-full min-h-24 flex-col justify-center px-5 py-4"
              >
                <span className="text-ink group-hover:text-brand flex items-center justify-between gap-2 font-semibold">
                  {q.title}
                  {isExternal(q.href) ? (
                    <ExternalLink
                      className="text-ink-2 size-4 shrink-0"
                      aria-hidden
                    />
                  ) : (
                    <ArrowRight
                      className="text-gold size-4 shrink-0 transition-transform group-hover:translate-x-0.5"
                      aria-hidden
                    />
                  )}
                </span>
                <span className="text-gold-text text-sm" lang="hi">
                  {q.titleHi}
                </span>
                {q.note ? (
                  <span className="text-ink-2 mt-1 text-xs">{q.note}</span>
                ) : null}
              </SmartLink>
            </li>
          ))}
        </ul>
      </section>

      {publishedOfficials().length ? (
        <section
          id="leadership"
          aria-labelledby="leadership-heading"
          className={`${container} pb-12`}
        >
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
            <h2
              id="leadership-heading"
              className="text-brand text-2xl font-bold"
            >
              Leadership{" "}
              <span className="text-gold-text text-lg font-medium" lang="hi">
                · नेतृत्व
              </span>
            </h2>
            <Link
              href="/staff"
              className="text-brand-2 inline-flex min-h-11 items-center gap-1.5 font-semibold underline-offset-4 hover:underline"
            >
              Administration &amp; Team{" "}
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
          <LeadershipCards className="mt-4" />
        </section>
      ) : null}

      <section
        aria-labelledby="services-heading"
        className={`${container} pb-12`}
      >
        <h2 id="services-heading" className="text-brand text-2xl font-bold">
          Online services{" "}
          <span className="text-gold-text text-lg font-medium" lang="hi">
            · ऑनलाइन सेवाएँ
          </span>
        </h2>
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {externalServices.map((s) => (
            <ServiceCard key={s.id} service={s} />
          ))}
        </ul>
      </section>

      <section className="border-line bg-page border-t">
        <div className={`${container} grid gap-8 py-12 lg:grid-cols-2`}>
          {about.introHi.length ? (
            <div>
              <h2 className="text-gov-blue-dark text-2xl font-extrabold">
                About {identity.shortName}{" "}
                <span
                  className="text-gov-saffron-dark text-lg font-semibold"
                  lang="hi"
                >
                  · परिचय
                </span>
              </h2>
              <p
                className="mt-3 text-base leading-relaxed text-slate-700"
                lang="hi"
              >
                {about.introHi[0]}
              </p>
              <Link
                href="/about"
                className="text-gov-blue-medium mt-4 inline-flex min-h-11 items-center gap-1.5 font-semibold hover:underline"
              >
                Read more <ArrowRight className="size-4" aria-hidden />
              </Link>
            </div>
          ) : null}
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            {featuredDocs.length ? (
              <div>
                <h2 className="text-gov-blue-dark text-xl font-extrabold">
                  Budget &amp; reports
                </h2>
                <ul className="mt-3 space-y-1">
                  {featuredDocs.map((d) => (
                    <li key={d.href}>
                      <a
                        href={d.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-gov-blue-medium inline-flex min-h-10 items-center gap-2 hover:underline"
                      >
                        <FileText className="size-4 shrink-0" aria-hidden />{" "}
                        {d.title} <span className="sr-only">(PDF)</span>
                      </a>
                    </li>
                  ))}
                </ul>
                <Link
                  href="/documents"
                  className="text-gov-blue-medium mt-2 inline-flex min-h-11 items-center gap-1.5 font-semibold hover:underline"
                >
                  All documents <ArrowRight className="size-4" aria-hidden />
                </Link>
              </div>
            ) : null}
            <div>
              <h2 className="text-gov-blue-dark text-xl font-extrabold">
                Contact the office
              </h2>
              <div className="mt-3">
                <ContactList />
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  )
}

export function SiteAbout() {
  const { identity, about } = site
  return (
    <>
      <PageHeader
        title={`About ${identity.nameEn}`}
        titleHi="पालिका को जानें"
      />
      <div className={`${container} grid gap-10 py-10 lg:grid-cols-[2fr_1fr]`}>
        <article className="space-y-4 text-base leading-relaxed text-slate-800">
          {about.introHi.map((p) => (
            <p key={p} lang="hi">
              {p}
            </p>
          ))}
          {about.introEn.map((p) => (
            <p key={p}>{p}</p>
          ))}
          {!about.introHi.length && !about.introEn.length ? (
            <p className="text-slate-600">
              An introduction will be published once provided by the
              municipality.
            </p>
          ) : null}
        </article>
        {about.facts.length ? (
          <aside
            aria-labelledby="facts"
            className="h-fit rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <h2 id="facts" className="text-gov-blue-dark text-lg font-bold">
              At a glance
            </h2>
            <dl className="mt-3 divide-y divide-slate-100">
              {about.facts.map((f) => (
                <div
                  key={f.label}
                  className="flex justify-between gap-4 py-2 text-sm"
                >
                  <dt className="text-slate-600">{f.label}</dt>
                  <dd className="text-right font-semibold text-slate-900">
                    {f.value}
                  </dd>
                </div>
              ))}
            </dl>
          </aside>
        ) : null}
      </div>
    </>
  )
}

export function SiteAdministration() {
  const { identity } = site
  return (
    <>
      <PageHeader
        title="Administration & Team"
        titleHi="प्रशासन एवं टीम"
        description={`${identity.nameEn} is governed by an elected board led by the Chairman, while the Executive Officer heads the municipal administration and its departments.`}
      />
      <section
        id="leadership"
        aria-labelledby="leadership-heading"
        className={`${container} py-10 md:py-12`}
      >
        <h2 id="leadership-heading" className="text-brand text-2xl font-bold">
          Leadership{" "}
          <span className="text-gold-text text-lg font-medium" lang="hi">
            · नेतृत्व
          </span>
        </h2>
        <p className="text-ink-2 mt-1 text-base" lang="hi">
          {identity.nameHi} का नेतृत्व निर्वाचित अध्यक्ष करते हैं तथा अधिशासी
          अधिकारी पालिका प्रशासन के प्रमुख हैं।
        </p>
        <LeadershipCards className="mt-6" />
      </section>
      <section
        aria-labelledby="team-heading"
        className="border-line bg-page border-t"
      >
        <div className={`${container} py-10 md:py-12`}>
          <h2 id="team-heading" className="text-brand text-2xl font-bold">
            Team{" "}
            <span className="text-gold-text text-lg font-medium" lang="hi">
              · पालिका टीम
            </span>
          </h2>
          <p className="text-ink-2 mt-3 max-w-3xl text-base leading-relaxed">
            Details of ward councillors and departmental officers will be
            published here once confirmed by the municipal office. For any
            department, please contact the office.
          </p>
          <Link
            href="/contact"
            className="text-brand-2 mt-3 inline-flex min-h-11 items-center gap-1.5 font-semibold underline-offset-4 hover:underline"
          >
            Contact the office <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
      </section>
    </>
  )
}

export function SiteServices() {
  return (
    <>
      <PageHeader
        title="Citizen e-services"
        titleHi="ई-सेवाएँ"
        description="Online services of the municipality and official State / Union government portals used by citizens."
      />
      <div className={`${container} py-10`}>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {site.externalServices.map((s) => (
            <ServiceCard key={s.id} service={s} />
          ))}
        </ul>
      </div>
    </>
  )
}

export function SiteNotices() {
  const notices = site.notices.filter((n) => n.verified)
  return (
    <>
      <PageHeader title="Notices & announcements" titleHi="सूचना" />
      <div className={`${container} py-10`}>
        {notices.length ? (
          <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
            {notices.map((n) => (
              <li key={n.id} className="p-5">
                <p className="text-sm text-slate-500">
                  <time dateTime={n.publishedOn}>
                    {new Date(n.publishedOn).toLocaleDateString("en-IN", {
                      dateStyle: "long",
                    })}
                  </time>
                </p>
                <h2 className="text-gov-blue-dark mt-1 text-lg font-bold">
                  {n.href ? (
                    <SmartLink href={n.href} className="hover:underline">
                      {n.title}
                    </SmartLink>
                  ) : (
                    n.title
                  )}
                </h2>
                {n.summary ? (
                  <p className="mt-1 text-slate-700">{n.summary}</p>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <div
            role="status"
            className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center"
          >
            <Megaphone className="mx-auto size-8 text-slate-400" aria-hidden />
            <h2 className="mt-3 text-lg font-bold text-slate-800">
              No notices published yet
            </h2>
            <p className="mx-auto mt-1 max-w-xl text-slate-600">
              Official notices and tenders will appear here once released by{" "}
              {site.identity.nameEn}. For current information please contact the
              office.
            </p>
            <Link
              href="/contact"
              className="text-gov-blue-medium mt-4 inline-flex min-h-11 items-center font-semibold hover:underline"
            >
              Contact details
            </Link>
          </div>
        )}
      </div>
    </>
  )
}

const CATEGORY_ORDER: DocumentLink["category"][] = [
  "Budget",
  "Balance Sheet",
  "Audit",
  "AMRUT / Reforms",
  "Plans & Reports",
  "e-Patrika",
  "Other",
]

export function SiteDocuments() {
  const { items, note } = site.documents
  const groups = CATEGORY_ORDER.map((c) => ({
    category: c,
    docs: items.filter((d) => d.category === c),
  })).filter((g) => g.docs.length)
  return (
    <>
      <PageHeader
        title="Budget, audit & reports"
        titleHi="बजट-ऑडिट एवं प्रतिवेदन"
        description="Public financial statements, audit reports and scheme documents (PDF)."
      />
      <div className={`${container} space-y-8 py-10`}>
        {groups.length ? (
          groups.map((g) => {
            const list = (
              <ul className="mt-3 grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
                {g.docs.map((d) => (
                  <li key={d.href}>
                    <a
                      href={d.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-gov-blue-medium inline-flex min-h-11 items-start gap-2 py-1 hover:underline"
                    >
                      <FileText
                        className="mt-0.5 size-4 shrink-0"
                        aria-hidden
                      />
                      <span>
                        {d.title}{" "}
                        <span className="text-xs text-slate-500">(PDF)</span>
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            )
            return g.docs.length > 12 ? (
              <details
                key={g.category}
                className="rounded-xl border border-slate-200 bg-white p-5"
              >
                <summary className="text-gov-blue-dark min-h-11 cursor-pointer text-xl font-bold">
                  {g.category} ({g.docs.length})
                </summary>
                {list}
              </details>
            ) : (
              <section key={g.category} aria-labelledby={`doc-${g.category}`}>
                <h2
                  id={`doc-${g.category}`}
                  className="text-gov-blue-dark text-xl font-bold"
                >
                  {g.category}
                </h2>
                {list}
              </section>
            )
          })
        ) : (
          <p
            role="status"
            className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-slate-600"
          >
            {note ?? "No documents published yet."}
          </p>
        )}
      </div>
    </>
  )
}

export function SiteRti() {
  return (
    <>
      <PageHeader title="Right to Information" titleHi="सूचना का अधिकार" />
      <div className={`${container} grid gap-8 py-10 lg:grid-cols-[2fr_1fr]`}>
        <article
          className="space-y-4 text-base leading-relaxed text-slate-800"
          lang="hi"
        >
          {site.rti.guidanceHi.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </article>
        <aside className="bg-gov-orange-light h-fit rounded-xl border border-amber-200 p-5">
          <h2 className="text-gov-blue-dark font-bold">
            Public Information Officer
          </h2>
          <p className="mt-2 text-sm text-slate-700">{site.rti.officerNote}</p>
          <div className="mt-3">
            <ContactList />
          </div>
        </aside>
      </div>
    </>
  )
}

export function SiteContact() {
  return (
    <>
      <PageHeader
        title="Contact us"
        titleHi="संपर्क"
        description={`Office of ${site.identity.nameEn}, District ${site.identity.district}, ${site.identity.state}.`}
      />
      <div className={`${container} py-10`}>
        <div className="max-w-xl rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <ContactList />
        </div>
      </div>
    </>
  )
}

export function SiteGrievance() {
  return (
    <>
      <PageHeader
        title="Public grievance"
        titleHi="शिकायत दर्ज कराएं"
        description="Choose the channel that suits you. Complaints filed on Jansunwai can be tracked online."
      />
      <div className={`${container} py-10`}>
        <ul className="grid gap-4 md:grid-cols-2">
          {site.grievance.channels.map((c) => (
            <li key={c.title} className="flex">
              {c.href ? (
                <SmartLink
                  href={c.href}
                  className="hover:border-gov-blue-medium flex w-full flex-col rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
                >
                  <span className="text-gov-blue-dark text-lg font-bold">
                    {c.title}
                  </span>
                  <span className="mt-2 text-slate-700">{c.description}</span>
                </SmartLink>
              ) : (
                <div className="w-full rounded-xl border border-slate-200 bg-white p-6">
                  <p className="text-gov-blue-dark text-lg font-bold">
                    {c.title}
                  </p>
                  <p className="mt-2 text-slate-700">{c.description}</p>
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
    </>
  )
}
