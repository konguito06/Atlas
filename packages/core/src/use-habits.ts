import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { HabitDraft, HabitsData } from "./habits";

const habitsKey = (workspaceId: string) => ["habits", workspaceId] as const;
const checksKey = (workspaceId: string) =>
  ["habit-checks", workspaceId] as const;

export function useHabits(data: HabitsData, workspaceId: string) {
  return useQuery({
    queryKey: habitsKey(workspaceId),
    queryFn: () => data.listHabits(workspaceId),
  });
}

/** The days habits were done between two dates, inclusive. */
export function useHabitChecks(
  data: HabitsData,
  workspaceId: string,
  from: string,
  to: string,
) {
  return useQuery({
    queryKey: [...checksKey(workspaceId), from, to],
    queryFn: () => data.listHabitChecks(workspaceId, from, to),
  });
}

export function useCreateHabit(data: HabitsData, workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (draft: HabitDraft) =>
      data.createHabit({ id: crypto.randomUUID(), workspaceId, ...draft }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: habitsKey(workspaceId) }),
  });
}

export function useUpdateHabit(data: HabitsData, workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...draft }: { id: string } & HabitDraft) =>
      data.updateHabit(id, draft),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: habitsKey(workspaceId) }),
  });
}

export function useDeleteHabit(data: HabitsData, workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => data.deleteHabit(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: habitsKey(workspaceId) });
      void queryClient.invalidateQueries({ queryKey: checksKey(workspaceId) });
    },
  });
}

/** Ticks a habit off on a date, or takes the tick away. */
export function useSetHabitCheck(data: HabitsData, workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      habitId,
      date,
      done,
    }: {
      habitId: string;
      date: string;
      done: boolean;
    }) => data.setHabitCheck(habitId, date, done),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: checksKey(workspaceId) }),
  });
}
