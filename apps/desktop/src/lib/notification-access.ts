import type { NotificationAccess } from "@atlas/core";
import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";

// Notifications on this Mac, through Tauri's notification plugin. macOS
// asks the person once; after that the answer lives in System Settings.

function answer(permission: string): "granted" | "denied" | "unknown" {
  return permission === "granted"
    ? "granted"
    : permission === "denied"
      ? "denied"
      : "unknown";
}

export const nativeNotifications: NotificationAccess = {
  async permission() {
    return (await isPermissionGranted()) ? "granted" : "unknown";
  },
  async request() {
    return answer(await requestPermission());
  },
  async send({ title, body }) {
    sendNotification({ title, body });
  },
};
