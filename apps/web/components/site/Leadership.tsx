import { Quote, UserRound } from "lucide-react"
import Image from "next/image"

import { publishedOfficials, site } from "@/lib/site"
import type { Official } from "@/sites/types"

function Portrait({ official }: { official: Official }) {
  return (
    <div className="border-line bg-brand-tint relative aspect-4/5 w-24 shrink-0 overflow-hidden rounded-md border sm:w-32">
      {official.photo ? (
        <Image
          src={official.photo.src}
          alt={official.photo.alt}
          fill
          sizes="(min-width: 640px) 128px, 96px"
          className="object-cover object-top"
        />
      ) : (
        // Neutral placeholder until a verified photograph is approved.
        <div className="flex h-full items-end justify-center" aria-hidden>
          <UserRound
            className="text-brand/25 size-[85%] translate-y-[12%]"
            strokeWidth={1.25}
          />
        </div>
      )}
    </div>
  )
}

function OfficialCard({
  official,
  headingLevel,
}: {
  official: Official
  headingLevel: "h2" | "h3"
}) {
  const { identity } = site
  const Heading = headingLevel
  const { message } = official
  return (
    <li className="flex" data-official={official.id}>
      <article className="border-line flex w-full flex-col rounded-lg border bg-white shadow-[0_1px_2px_rgb(24_37_43/0.05)]">
        <div className="flex flex-1 items-start gap-4 p-5 sm:items-center sm:gap-6 sm:p-6">
          <Portrait official={official} />
          <div className="min-w-0 flex-1">
            <Heading className="text-brand text-xl leading-snug font-bold sm:text-2xl">
              {official.name}
            </Heading>
            <p className="text-ink-2 mt-1 text-sm">
              <span className="text-gold-text font-semibold">
                {official.designation}
              </span>
              , {identity.nameEn}
            </p>

            <div className="bg-line my-3 h-px w-12" aria-hidden />

            <div lang="hi">
              <p className="text-ink text-base font-semibold sm:text-lg">
                {official.nameHi}
              </p>
              <p className="text-ink-2 text-sm">
                <span className="text-gold-text font-semibold">
                  {official.designationHi}
                </span>
                , {identity.nameHi}
              </p>
            </div>
          </div>
        </div>
        {message?.en || message?.hi ? (
          <blockquote className="border-line text-ink-2 border-t px-5 py-4 text-sm leading-relaxed sm:px-6">
            <Quote className="text-gold mb-2 size-4" aria-hidden />
            {message.hi ? <p lang="hi">{message.hi}</p> : null}
            {message.en ? (
              <p className={message.hi ? "mt-2" : undefined}>{message.en}</p>
            ) : null}
          </blockquote>
        ) : null}
      </article>
    </li>
  )
}

/** Chairman and Executive Officer cards, driven only by `site.officials`. */
export function LeadershipCards({
  headingLevel = "h3",
  className = "",
}: {
  headingLevel?: "h2" | "h3"
  className?: string
}) {
  const officials = publishedOfficials()
  if (!officials.length) return null
  return (
    <ul className={`grid items-stretch gap-5 lg:grid-cols-2 ${className}`}>
      {officials.map((o) => (
        <OfficialCard key={o.id} official={o} headingLevel={headingLevel} />
      ))}
    </ul>
  )
}
