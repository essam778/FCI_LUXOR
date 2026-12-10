export function isDeviceTokenValid(
  activeToken: string | null | undefined,
  clientToken: string | null | undefined
): boolean {
  return Boolean(activeToken && clientToken && activeToken === clientToken)
}
