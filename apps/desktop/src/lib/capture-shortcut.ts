import { isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useRef } from "react";

// Capture from anywhere (roadmap step 8): native code registers the global
// shortcut, Control-Option-Space, brings this window forward when it is
// pressed, and sends this event. Outside the app (tests, the design
// preview) there is no global shortcut and this does nothing.

/** The global shortcut, as macOS writes it. */
export const CAPTURE_SHORTCUT = "⌃⌥Space";
const EVENT = "atlas://capture";

/** Calls `onCapture` whenever the global shortcut is pressed. */
export function useGlobalCapture(onCapture: () => void) {
  const latest = useRef(onCapture);
  latest.current = onCapture;
  useEffect(() => {
    if (!isTauri()) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    listen(EVENT, () => latest.current()).then((unlisten) => {
      if (cancelled) unlisten();
      else stop = unlisten;
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, []);
}

/** The same shortcut pressed while ATLAS is in front. */
export function isCaptureKey(event: KeyboardEvent): boolean {
  return (
    event.ctrlKey &&
    event.altKey &&
    !event.metaKey &&
    !event.shiftKey &&
    event.code === "Space"
  );
}
