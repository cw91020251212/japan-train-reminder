export function shouldRaiseNotification(input: {
  permission: NotificationPermission | "unsupported";
  visible: boolean;
  formal: boolean;
}): boolean {
  return input.formal && input.visible && input.permission === "granted";
}
