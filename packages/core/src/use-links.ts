import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AtlasData } from "./data";
import type { DocumentLink } from "./links";

const linksKey = (workspaceId: string) =>
  ["document-links", workspaceId] as const;

/** Every link between documents and tasks, events and exams. */
export function useDocumentLinks(data: AtlasData, workspaceId: string) {
  return useQuery({
    queryKey: linksKey(workspaceId),
    queryFn: () => data.listDocumentLinks(workspaceId),
  });
}

/** Adds and removes links; the list is read again after each. */
export function useLinkActions(data: AtlasData, workspaceId: string) {
  const queryClient = useQueryClient();
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: linksKey(workspaceId) });
  return {
    link: useMutation({
      mutationFn: (link: DocumentLink) => data.linkDocument(link),
      onSuccess: refresh,
    }),
    unlink: useMutation({
      mutationFn: (link: DocumentLink) => data.unlinkDocument(link),
      onSuccess: refresh,
    }),
  };
}
