import Link from "next/link"

export function PageHeader({
  title,
  titleHi,
  description,
}: {
  title: string
  titleHi?: string
  description?: string
}) {
  return (
    <div className="border-line bg-page border-b">
      <div className="mx-auto max-w-7xl px-4 py-8 md:px-8 md:py-10">
        <nav aria-label="Breadcrumb" className="text-ink-2 text-sm">
          <ol className="flex flex-wrap items-center gap-1.5">
            <li>
              <Link href="/" className="hover:underline">
                Home
              </Link>
            </li>
            <li aria-hidden>›</li>
            <li aria-current="page" className="text-ink font-medium">
              {title}
            </li>
          </ol>
        </nav>
        <h1 className="text-brand mt-3 text-3xl font-bold tracking-tight md:text-4xl">
          {title}
        </h1>
        {titleHi ? (
          <p className="text-gold-text mt-1 text-lg font-medium" lang="hi">
            {titleHi}
          </p>
        ) : null}
        <div className="bg-gold mt-4 h-0.5 w-16" aria-hidden />
        {description ? (
          <p className="text-ink-2 mt-4 max-w-3xl text-base leading-relaxed">
            {description}
          </p>
        ) : null}
      </div>
    </div>
  )
}
