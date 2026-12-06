import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { calendarIsStale, syncCalendar } from "./calendar-sync";
import type {
  CalendarAccess,
  CalendarFeed,
  CalendarFeedDraft,
  CalendarFeedsData,
} from "./calendars";

const feedsKey = (workspaceId: string) =>
  ["calendar-feeds", workspaceId] as const;

/** How often the app looks for calendars due to be downloaded again. */
const CHECK_MS = 60_000;

export function useCalendarFeeds(data: CalendarFeedsData, workspaceId: string) {
  return useQuery({
    queryKey: feedsKey(workspaceId),
    queryFn: () => data.listCalendarFeeds(workspaceId),
  });
}

/** Adds a calendar and downloads it straight away. */
export function useAddCalendarFeed(
  data: CalendarFeedsData,
  workspaceId: string,
  access: CalendarAccess | undefined,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (draft: CalendarFeedDraft) => {
      const feed = await data.createCalendarFeed({
        id: crypto.randomUUID(),
        workspaceId,
        ...draft,
      });
      return access ? syncCalendar(data, access, feed) : feed;
    },
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: feedsKey(workspaceId) }),
  });
}

export function useRemoveCalendarFeed(
  data: CalendarFeedsData,
  workspaceId: string,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => data.deleteCalendarFeed(id),
    onSuccess: (_, id) =>
      queryClient.setQueryData<CalendarFeed[]>(
        feedsKey(workspaceId),
        (feeds = []) => feeds.filter((feed) => feed.id !== id),
      ),
  });
}

/** Downloads every calendar now, whatever their age. */
export function useRefreshCalendars(
  data: CalendarFeedsData,
  workspaceId: string,
  access: CalendarAccess | undefined,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      if (!access) return;
      for (const feed of await data.listCalendarFeeds(workspaceId)) {
        await syncCalendar(data, access, feed);
      }
    },
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: feedsKey(workspaceId) }),
  });
}

/**
 * While the app is open, downloads each calendar when it opens and every
 * half hour after (CALENDAR_SYNC_MINUTES).
 */
export function useCalendarSync(
  data: CalendarFeedsData,
  workspaceId: string,
  access: CalendarAccess | undefined,
) {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!access) return;
    const download = access;
    let running = false;
    async function check() {
      if (running) return;
      running = true;
      try {
        const now = new Date();
        const stale = (await data.listCalendarFeeds(workspaceId)).filter(
          (feed) => calendarIsStale(feed, now),
        );
        for (const feed of stale) await syncCalendar(data, download, feed, now);
        if (stale.length > 0) {
          await queryClient.invalidateQueries({
            queryKey: feedsKey(workspaceId),
          });
        }
      } catch {
        // The next check tries again.
      } finally {
        running = false;
      }
    }
    void check();
    const timer = setInterval(() => void check(), CHECK_MS);
    return () => clearInterval(timer);
  }, [data, workspaceId, access, queryClient]);
}
