/**
 * Atom NDPS requires a customer e-mail. Citizens often pay without one, so a
 * syntactically valid placeholder is sent instead. The domain must belong to
 * the municipality this deployment serves — never another ULB — so it is
 * configurable and defaults by ULB code.
 */
const DEFAULT_DOMAIN_BY_ULB: Record<string, string> = {
  "800645": "citizen.nppshamli.in",
}
const FALLBACK_DOMAIN = "citizen.invalid"

export function placeholderEmailDomain(
  env: NodeJS.ProcessEnv = process.env
): string {
  const configured = env.PAYMENT_PLACEHOLDER_EMAIL_DOMAIN?.trim()
  if (configured) return configured.replace(/^@/, "")
  const ulb = env.ULB_CODE?.trim() ?? ""
  return DEFAULT_DOMAIN_BY_ULB[ulb] ?? FALLBACK_DOMAIN
}

export function citizenPlaceholderEmail(
  mobile: string | null | undefined,
  env: NodeJS.ProcessEnv = process.env
): string {
  const domain = placeholderEmailDomain(env)
  const digits = (mobile ?? "").replace(/\D/g, "")
  return digits ? `${digits}@${domain}` : `citizen@${domain}`
}
