import type { Metadata } from "next"
import Link from "next/link"

import { PageHeader } from "@/components/site/PageHeader"
import { site } from "@/lib/site"

export const metadata: Metadata = {
  title: "Site map",
  description: `All pages of the ${site.identity.nameEn} website.`,
  alternates: { canonical: "/site-map" },
}

export default function Page() {
  const pages = [
    ...site.nav,
    {
      label: "Accessibility statement",
      labelHi: "सुगम्यता विवरण",
      href: "/accessibility",
    },
  ]
  return (
    <>
      <PageHeader title="Site map" titleHi="साइट मानचित्र" />
      <div className="mx-auto max-w-3xl px-4 py-10 md:px-8">
        <ul className="divide-line border-line divide-y rounded-lg border bg-white">
          {pages.map((p) => (
            <li key={p.href}>
              <Link
                href={p.href}
                className="hover:bg-page flex min-h-12 items-center justify-between gap-4 px-5"
              >
                <span className="text-brand font-semibold">{p.label}</span>
                {p.labelHi ? (
                  <span className="text-ink-2 text-sm" lang="hi">
                    {p.labelHi}
                  </span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </>
  )
}
