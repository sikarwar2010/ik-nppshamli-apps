import type { Metadata } from "next"
import localFont from "next/font/local"

import QueryProvider from "@/components/providers/query-providers"
import { site } from "@/lib/site"
import { cn } from "@/lib/utils"

import "./globals.css"

// Self-hosted (OFL) variable fonts: no third-party font requests from citizens'
// browsers, and builds do not depend on Google Fonts being reachable.
const inter = localFont({
  src: "../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-sans",
  display: "swap",
})
// Hindi text gets a real Devanagari face (see :lang(hi) in globals.css).
const notoDeva = localFont({
  src: "../node_modules/@fontsource-variable/noto-sans-devanagari/files/noto-sans-devanagari-devanagari-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-noto-deva",
  display: "swap",
  preload: false,
})

export const metadata: Metadata = {
  metadataBase: new URL(site.origin),
  title: { default: site.seo.title, template: `%s | ${site.identity.nameEn}` },
  description: site.seo.description,
  keywords: site.seo.keywords,
  applicationName: site.identity.nameEn,
  openGraph: {
    type: "website",
    siteName: site.identity.nameEn,
    title: site.seo.title,
    description: site.seo.description,
    locale: "en_IN",
    url: site.origin,
  },
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      data-site={site.id}
      suppressHydrationWarning
      className={cn("font-sans", inter.variable, notoDeva.variable)}
    >
      <body className="flex min-h-screen flex-col bg-white text-slate-800 antialiased">
        <QueryProvider>{children}</QueryProvider>
      </body>
    </html>
  )
}
