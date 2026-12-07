import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AtlasDocument } from "./document";
import type { JournalData, JournalMood } from "./journal";

const journalKey = (workspaceId: string) => ["journal", workspaceId] as const;

/** Every day that has words or a mood, newest first. */
export function useJournal(data: JournalData, workspaceId: string) {
  return useQuery({
    queryKey: journalKey(workspaceId),
    queryFn: () => data.listJournal(workspaceId),
  });
}

/** One day's entry, or null when nothing was written. */
export function useJournalEntry(
  data: JournalData,
  workspaceId: string,
  date: string,
) {
  return useQuery({
    queryKey: [...journalKey(workspaceId), date],
    queryFn: () => data.getJournalEntry(workspaceId, date),
  });
}

export function useSaveJournalEntry(data: JournalData, workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      date: string;
      content?: AtlasDocument;
      mood?: JournalMood | null;
    }) => data.saveJournalEntry({ workspaceId, ...input }),
    onSuccess: (_, input) => {
      // The open entry already shows what was typed; refresh the lists and,
      // for a mood, the entry itself.
      void queryClient.invalidateQueries({
        queryKey: journalKey(workspaceId),
        exact: true,
      });
      if (input.mood !== undefined) {
        void queryClient.invalidateQueries({
          queryKey: [...journalKey(workspaceId), input.date],
        });
      }
    },
  });
}
