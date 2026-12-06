import { useEffect } from "react";
import type { AtlasData } from "./data";
import { type NotificationAccess, remindersBetween } from "./reminders";

/** How often reminders are looked for while the app is open. */
const CHECK_MS = 30_000;
/** Reminders missed this recently, while the app was closed, still come. */
const CATCH_UP_MS = 60 * 60_000;

/**
 * Sends the reminders that fall due while the app is open, each once, and
 * when it opens, those missed in the last hour. Nothing is sent unless
 * notifications are allowed.
 */
export function useReminders(
  data: AtlasData,
  workspaceId: string,
  notifications: NotificationAccess | undefined,
) {
  useEffect(() => {
    if (!notifications) return;
    const access = notifications;
    let since = new Date(Date.now() - CATCH_UP_MS);
    let running = false;

    async function check() {
      if (running) return;
      running = true;
      try {
        const now = new Date();
        if ((await access.permission()) !== "granted") {
          // Nothing piles up to be sent all at once when they are allowed.
          since = now;
          return;
        }
        const [events, tasks, exams] = await Promise.all([
          data.listEvents(workspaceId),
          data.listTasks(workspaceId),
          data.listExams(workspaceId),
        ]);
        const due = remindersBetween({ events, tasks, exams }, since, now);
        since = now;
        if (due.length === 0) return;
        const unsent = new Set(
          await data.unsentReminders(due.map((reminder) => reminder.key)),
        );
        for (const reminder of due) {
          if (!unsent.has(reminder.key)) continue;
          await access.send({ title: reminder.title, body: reminder.body });
          await data.markRemindersSent([reminder.key]);
        }
      } catch {
        // The next check tries again; a failed one sends nothing twice.
      } finally {
        running = false;
      }
    }

    void check();
    const timer = setInterval(() => void check(), CHECK_MS);
    return () => clearInterval(timer);
  }, [data, workspaceId, notifications]);
}
