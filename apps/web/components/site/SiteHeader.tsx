import { Phone, ReceiptIndianRupee } from "lucide-react"
import Link from "next/link"

import { publishableContact, site } from "@/lib/site"

import { SiteNav } from "./SiteNav"
import { TextSizeControl } from "./TextSizeControl"

/**
 * Government utility bar → municipal identity with the primary action → main
 * navigation. Only verified contact details are shown (publishableContact).
 */
export function SiteHeader() {
  const contact = publishableContact()
  const phone = contact?.phones[0]
  const { identity } = site
  return (
    <>
      <a
        href="#main-content"
        className="text-gov-blue-dark sr-only z-50 rounded bg-white px-4 py-2 font-semibold focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to main content
      </a>

      <div className="bg-[#0C2B25] text-xs text-white print:hidden">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-1 md:px-8">
          <p className="py-1">
            Government of {identity.state}
            <span aria-hidden> · </span>
            <span lang="hi">उत्तर प्रदेश सरकार</span>
          </p>
          <div className="flex flex-wrap items-center gap-x-4">
            {phone ? (
              <a
                href={phone.href}
                className="inline-flex min-h-8 items-center gap-1.5 hover:underline"
              >
                <Phone className="size-3.5" aria-hidden />
                <span>
                  {phone.label}: {phone.value}
                </span>
              </a>
            ) : null}
            <TextSizeControl />
          </div>
        </div>
      </div>

      <header className="border-line border-b bg-white print:border-0">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-6 px-4 py-4 md:px-8 md:py-5">
          <Link
            href="/"
            className="flex min-w-0 items-center gap-3 sm:gap-4"
            aria-label={`${identity.nameEn} — home`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- static emblem from /public */}
            <img
              src={identity.logo.src}
              alt={identity.logo.alt}
              width={72}
              height={72}
              className="size-14 shrink-0 object-contain sm:size-[68px]"
            />
            <span className="border-gold/60 min-w-0 border-l pl-3 sm:pl-4">
              <span
                className="text-gov-blue-dark block text-xl leading-snug font-bold sm:text-2xl"
                lang="hi"
              >
                {identity.nameHi}
              </span>
              <span className="text-ink block text-sm font-semibold sm:text-base">
                {identity.nameEn}
              </span>
              <span className="text-ink-2 block text-xs sm:text-sm">
                District {identity.district}, {identity.state}
              </span>
            </span>
          </Link>

          <Link
            href="/propertytax"
            className="bg-gov-blue-dark hover:bg-gov-blue-medium hidden min-h-11 shrink-0 items-center gap-2 rounded-md px-4 text-sm font-semibold text-white md:inline-flex"
          >
            <ReceiptIndianRupee className="size-4" aria-hidden />
            Pay property tax
          </Link>
        </div>
      </header>
      <SiteNav items={site.nav} />
    </>
  )
}
