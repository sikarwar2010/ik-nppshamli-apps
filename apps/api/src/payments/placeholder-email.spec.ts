import { citizenPlaceholderEmail, placeholderEmailDomain } from "./placeholder-email"

describe("citizen placeholder e-mail", () => {
  it("uses the Shamli domain for ULB 800645", () => {
    expect(placeholderEmailDomain({ ULB_CODE: "800645" })).toBe("citizen.nppshamli.in")
    expect(citizenPlaceholderEmail("98765 43210", { ULB_CODE: "800645" })).toBe(
      "9876543210@citizen.nppshamli.in"
    )
  })

  it("prefers the configured domain and never falls back to another ULB", () => {
    expect(
      citizenPlaceholderEmail("9876543210", {
        ULB_CODE: "800645",
        PAYMENT_PLACEHOLDER_EMAIL_DOMAIN: "@pay.example.org",
      })
    ).toBe("9876543210@pay.example.org")
    expect(citizenPlaceholderEmail(null, {})).toBe("citizen@citizen.invalid")
    expect(citizenPlaceholderEmail("1", { ULB_CODE: "999" })).not.toMatch(/chhata/)
  })
})
