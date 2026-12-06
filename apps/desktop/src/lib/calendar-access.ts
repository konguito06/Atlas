import type { CalendarAccess } from "@atlas/core";
import { invoke } from "@tauri-apps/api/core";

// Outside calendars are downloaded by native code (src-tauri/src/calendars.rs),
// since the web view cannot fetch other sites. It fails with a sentence
// meant for the person, passed on here.
export const nativeCalendarAccess: CalendarAccess = {
  async fetch(url) {
    try {
      return await invoke<string>("calendar_fetch", { url });
    } catch (cause) {
      throw new Error(
        typeof cause === "string"
          ? cause
          : "The calendar could not be downloaded.",
      );
    }
  },
};
