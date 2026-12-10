import { describe, it, expect } from "vitest"
import { isDeviceTokenValid } from "@/lib/auth/deviceSession"

describe("Single-device session management", () => {
  it("allows only the token currently registered to the account", () => {
    expect(isDeviceTokenValid("token-laptop", "token-laptop")).toBe(true)
    expect(isDeviceTokenValid("token-laptop", "token-mobile")).toBe(false)
  })

  it("rejects old multi-device tokens instead of treating them as active", () => {
    expect(isDeviceTokenValid("token-mobile,token-laptop", "token-mobile")).toBe(false)
  })

  it("rejects missing active or client tokens", () => {
    expect(isDeviceTokenValid(null, "token-mobile")).toBe(false)
    expect(isDeviceTokenValid("token-mobile", null)).toBe(false)
    expect(isDeviceTokenValid("", "")).toBe(false)
  })
})
