import type { Metadata } from "next"

import { PageHeader } from "@/components/site/PageHeader"
import { publishableContact, site } from "@/lib/site"

export const metadata: Metadata = {
  title: "Accessibility statement",
  description: `Accessibility of the ${site.identity.nameEn} website and how to report a barrier.`,
  alternates: { canonical: "/accessibility" },
}

export default function Page() {
  const contact = publishableContact()
  return (
    <>
      <PageHeader title="Accessibility statement" titleHi="सुगम्यता विवरण" />
      <article className="text-ink mx-auto max-w-3xl space-y-5 px-4 py-10 text-base leading-relaxed md:px-8">
        <p>
          {site.identity.nameEn} wants this website to be usable by everyone,
          including people who use screen readers, keyboard navigation,
          magnification or larger text. The site is built to follow the Web
          Content Accessibility Guidelines (WCAG) 2.2 at level AA and the
          Guidelines for Indian Government Websites (GIGW). It has not yet been
          formally audited or certified.
        </p>
        <h2 className="text-brand text-xl font-semibold">
          What the site supports
        </h2>
        <ul className="list-disc space-y-1 pl-6">
          <li>
            Keyboard access to every link, menu and form, with a visible focus
            indicator and a “Skip to main content” link.
          </li>
          <li>
            A text-size control (A / A+ / A++) in the top bar, and layouts
            designed to reflow when zoomed.
          </li>
          <li>
            Colours chosen for at least 4.5:1 contrast for text; status is not
            shown by colour alone.
          </li>
          <li>
            Hindi text marked with its language so screen readers pronounce it
            correctly.
          </li>
          <li>
            Animations are reduced when your device asks for reduced motion.
          </li>
        </ul>
        <h2 className="text-brand text-xl font-semibold">Known limitations</h2>
        <ul className="list-disc space-y-1 pl-6">
          <li>
            Some documents are PDF files that may not work well with assistive
            technology; ask the office for another format.
          </li>
          <li>
            External portals linked from this site (State and Union government
            services) have their own accessibility.
          </li>
        </ul>
        <h2 className="text-brand text-xl font-semibold">Report a barrier</h2>
        <p>
          If something on this website is hard to use, please tell the municipal
          office and say which page and what happened.
          {contact?.emails[0] ? (
            <>
              {" "}
              E-mail:{" "}
              <a
                className="text-brand-2 font-semibold underline"
                href={`mailto:${contact.emails[0]}`}
              >
                {contact.emails[0]}
              </a>
              .
            </>
          ) : null}
          {contact?.phones[0] ? (
            <>
              {" "}
              Phone:{" "}
              <a
                className="text-brand-2 font-semibold underline"
                href={contact.phones[0].href}
              >
                {contact.phones[0].value}
              </a>
              .
            </>
          ) : null}
        </p>
      </article>
    </>
  )
}
