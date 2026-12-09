export interface NotificationRecipient {
  target_type?: "all" | "level" | "user" | null
  target_user_id?: string | null
  target_level?: number | null
}

export function isNotificationVisibleToUser(
  notification: NotificationRecipient,
  userId: string | null,
  userLevel: number | null
): boolean {
  if (!notification.target_type || notification.target_type === "all") return true
  if (notification.target_type === "user") {
    return !!userId && notification.target_user_id === userId
  }
  if (notification.target_type === "level") {
    return userLevel !== null && notification.target_level === userLevel
  }
  return false
}
