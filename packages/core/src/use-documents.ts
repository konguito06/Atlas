import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import type { AtlasData, DocumentSummary } from "./data";
import type { AtlasDocument } from "./document";
import { type Folder, trashCutoff } from "./library";

const workspacesKey = ["workspaces"] as const;
const documentsKey = (workspaceId: string) =>
  ["documents", workspaceId] as const;
const foldersKey = (workspaceId: string) => ["folders", workspaceId] as const;
const trashKey = (workspaceId: string) => ["trash", workspaceId] as const;
const textsKey = (workspaceId: string) =>
  ["document-texts", workspaceId] as const;
const contentKey = (documentId: string) =>
  ["document-content", documentId] as const;

export function useWorkspaces(data: AtlasData) {
  return useQuery({
    queryKey: workspacesKey,
    queryFn: () => data.listWorkspaces(),
  });
}

export function useDocuments(data: AtlasData, workspaceId: string) {
  return useQuery({
    queryKey: documentsKey(workspaceId),
    queryFn: () => data.listDocuments(workspaceId),
  });
}

export function useCreateDocument(data: AtlasData, workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: string | { id: string; folderId: string | null }) =>
      data.createDocument(
        typeof input === "string"
          ? { id: input, workspaceId }
          : { ...input, workspaceId },
      ),
    onSuccess: (created) => {
      queryClient.setQueryData<DocumentSummary[]>(
        documentsKey(workspaceId),
        (documents = []) => [created, ...documents],
      );
    },
  });
}

export function useRenameDocument(data: AtlasData, workspaceId: string) {
  const queryClient = useQueryClient();
  const key = documentsKey(workspaceId);

  function replace(id: string, change: Partial<DocumentSummary>) {
    queryClient.setQueryData<DocumentSummary[]>(key, (documents = []) =>
      documents.map((document) =>
        document.id === id ? { ...document, ...change } : document,
      ),
    );
  }

  return useMutation({
    mutationFn: ({ id, title }: { id: string; title: string }) =>
      data.renameDocument(id, title),
    // Show the new title at once; put the old one back if saving fails.
    onMutate: async ({ id, title }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient
        .getQueryData<DocumentSummary[]>(key)
        ?.find((document) => document.id === id);
      replace(id, { title });
      return { previous };
    },
    onError: (_error, { id }, context) => {
      if (context?.previous) replace(id, context.previous);
    },
    onSuccess: (renamed) => replace(renamed.id, renamed),
  });
}

/** Moves a document to the trash. */
export function useTrashDocument(data: AtlasData, workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => data.trashDocument(id),
    onSuccess: (_result, id) => {
      queryClient.setQueryData<DocumentSummary[]>(
        documentsKey(workspaceId),
        (documents = []) => documents.filter((document) => document.id !== id),
      );
      queryClient.invalidateQueries({ queryKey: trashKey(workspaceId) });
    },
  });
}

/** The documents in the trash, most recently trashed first. */
export function useTrash(data: AtlasData, workspaceId: string) {
  return useQuery({
    queryKey: trashKey(workspaceId),
    queryFn: () => data.listTrash(workspaceId),
  });
}

/** Restores a document, and deletes trashed documents for good. */
export function useTrashActions(data: AtlasData, workspaceId: string) {
  const queryClient = useQueryClient();
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: trashKey(workspaceId) }),
      queryClient.invalidateQueries({ queryKey: documentsKey(workspaceId) }),
    ]);
  return {
    restore: useMutation({
      mutationFn: (id: string) => data.restoreDocument(id),
      onSuccess: refresh,
    }),
    deleteForever: useMutation({
      mutationFn: (id: string) => data.deleteDocumentForever(id),
      onSuccess: refresh,
    }),
    empty: useMutation({
      mutationFn: () => data.emptyTrash(workspaceId),
      onSuccess: refresh,
    }),
  };
}

const TRASH_CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

/**
 * Deletes for good what has been in the trash longer than it keeps
 * documents: once when the app opens, then every hour while it stays open.
 */
export function useTrashCleanup(data: AtlasData, workspaceId: string) {
  const queryClient = useQueryClient();
  useEffect(() => {
    function clean() {
      data
        .emptyTrash(workspaceId, { deletedBefore: trashCutoff(new Date()) })
        .then(() =>
          queryClient.invalidateQueries({ queryKey: trashKey(workspaceId) }),
        )
        // Nothing to tell the person: the next run tries again.
        .catch(() => {});
    }
    clean();
    const timer = setInterval(clean, TRASH_CLEANUP_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [data, workspaceId, queryClient]);
}

/** A document's stored content, read fresh each time it is opened. */
export function useDocumentContent(data: AtlasData, documentId: string) {
  return useQuery({
    queryKey: contentKey(documentId),
    queryFn: () => data.getDocumentContent(documentId),
    // The editor holds the content from here on; a background refetch
    // would only race with what is being typed.
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
  });
}

export function useSaveDocumentContent(data: AtlasData, workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, content }: { id: string; content: AtlasDocument }) =>
      data.saveDocumentContent(id, content),
    onSuccess: (saved) => {
      // Keeps "last edited" current in the list.
      queryClient.setQueryData<DocumentSummary[]>(
        documentsKey(workspaceId),
        (documents = []) =>
          documents.map((document) =>
            document.id === saved.id ? saved : document,
          ),
      );
    },
  });
}

/** Marks a document as a favourite, or files it in a folder. */
export function useOrganizeDocument(data: AtlasData, workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      ...change
    }: {
      id: string;
      favorite?: boolean;
      folderId?: string | null;
    }) => data.organizeDocument(id, change),
    onSuccess: (saved) => {
      queryClient.setQueryData<DocumentSummary[]>(
        documentsKey(workspaceId),
        (documents = []) =>
          documents.map((document) =>
            document.id === saved.id ? saved : document,
          ),
      );
    },
  });
}

export function useFolders(data: AtlasData, workspaceId: string) {
  return useQuery({
    queryKey: foldersKey(workspaceId),
    queryFn: () => data.listFolders(workspaceId),
  });
}

export function useCreateFolder(data: AtlasData, workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; name: string }) =>
      data.createFolder({ ...input, workspaceId }),
    onSuccess: (created) => {
      queryClient.setQueryData<Folder[]>(
        foldersKey(workspaceId),
        (folders = []) => [...folders, created],
      );
    },
  });
}

export function useRenameFolder(data: AtlasData, workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      data.renameFolder(id, name),
    onSuccess: (saved) => {
      queryClient.setQueryData<Folder[]>(
        foldersKey(workspaceId),
        (folders = []) =>
          folders.map((folder) => (folder.id === saved.id ? saved : folder)),
      );
    },
  });
}

export function useDeleteFolder(data: AtlasData, workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => data.deleteFolder(id),
    onSuccess: (_result, id) => {
      queryClient.setQueryData<Folder[]>(
        foldersKey(workspaceId),
        (folders = []) => folders.filter((folder) => folder.id !== id),
      );
      // Its documents are kept, outside any folder.
      queryClient.setQueryData<DocumentSummary[]>(
        documentsKey(workspaceId),
        (documents = []) =>
          documents.map((document) =>
            document.folderId === id
              ? { ...document, folderId: null }
              : document,
          ),
      );
    },
  });
}

/**
 * Every document's plain text, for search. Read afresh each time search is
 * opened, so it always has what was last written.
 */
export function useDocumentTexts(
  data: AtlasData,
  workspaceId: string,
  enabled: boolean,
) {
  return useQuery({
    queryKey: textsKey(workspaceId),
    queryFn: () => data.listDocumentTexts(workspaceId),
    enabled,
    staleTime: 0,
    gcTime: 0,
  });
}
