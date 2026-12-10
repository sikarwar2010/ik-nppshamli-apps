/**
 * Sign-in uses the portal's own type (Inter + Noto Sans Devanagari, loaded in
 * the root layout) so every staff screen shares one typographic system.
 */
export default function LoginLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <div className="min-h-svh font-sans [--font-auth-body:var(--font-sans)] [--font-auth-display:var(--font-sans)]">
      {children}
    </div>
  )
}
