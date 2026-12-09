import { describe, expect, it } from "vitest"
import { isNotificationVisibleToUser } from "@/lib/notificationVisibility"

describe("isNotificationVisibleToUser", () => {
  it("shows broadcasts and legacy notifications to authenticated users", () => {
    expect(isNotificationVisibleToUser({ target_type: "all" }, "user-1", 1)).toBe(true)
    expect(isNotificationVisibleToUser({ target_type: null }, "user-1", 1)).toBe(true)
  })

  it("shows a direct notification only to its recipient, including administrators", () => {
    const notification = { target_type: "user" as const, target_user_id: "user-1" }

    expect(isNotificationVisibleToUser(notification, "user-1", 1)).toBe(true)
    expect(isNotificationVisibleToUser(notification, "user-2", 1)).toBe(false)
  })

  it("shows level notifications only to users in that level", () => {
    const notification = { target_type: "level" as const, target_level: 2 }

    expect(isNotificationVisibleToUser(notification, "user-1", 2)).toBe(true)
    expect(isNotificationVisibleToUser(notification, "user-1", 1)).toBe(false)
    expect(isNotificationVisibleToUser(notification, "user-1", null)).toBe(false)
  })
})
