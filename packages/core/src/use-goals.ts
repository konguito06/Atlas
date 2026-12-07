import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { GoalDraft, GoalLink, GoalsData } from "./goals";

const goalsKey = (workspaceId: string) => ["goals", workspaceId] as const;

export function useGoals(data: GoalsData, workspaceId: string) {
  return useQuery({
    queryKey: goalsKey(workspaceId),
    queryFn: () => data.listGoals(workspaceId),
  });
}

/** Every change to goals refreshes the list once it is done. */
function useGoalMutation<Input>(
  workspaceId: string,
  run: (input: Input) => Promise<unknown>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: goalsKey(workspaceId) }),
  });
}

export function useCreateGoal(data: GoalsData, workspaceId: string) {
  return useGoalMutation(workspaceId, (draft: GoalDraft) =>
    data.createGoal({ id: crypto.randomUUID(), workspaceId, ...draft }),
  );
}

export function useUpdateGoal(data: GoalsData, workspaceId: string) {
  return useGoalMutation(
    workspaceId,
    ({
      id,
      ...change
    }: { id: string } & Partial<GoalDraft> & { achievedAt?: string | null }) =>
      data.updateGoal(id, change),
  );
}

export function useDeleteGoal(data: GoalsData, workspaceId: string) {
  return useGoalMutation(workspaceId, (id: string) => data.deleteGoal(id));
}

export function useLinkGoal(data: GoalsData, workspaceId: string) {
  return useGoalMutation(
    workspaceId,
    ({
      goalId,
      link,
      linked,
    }: {
      goalId: string;
      link: GoalLink;
      linked: boolean;
    }) =>
      linked ? data.linkGoal(goalId, link) : data.unlinkGoal(goalId, link),
  );
}
