import {
  type AtlasData,
  type FileAccess,
  useDocuments,
  useFolders,
} from "@atlas/core";
import { useState } from "react";
import type { Destination } from "@/features/workspace/destination";
import { DocumentPane } from "./document-pane";
import { LibraryView } from "./library-view";

/** The Documents section: the library, or the document opened from it. */
export function DocumentsView({
  data,
  workspaceId,
  initialDocumentId,
  initialJournalDate,
  files,
  onGo,
}: {
  data: AtlasData;
  workspaceId: string;
  /** The document to show first, when arriving from a link to it. */
  initialDocumentId?: string;
  /** The journal day to show first, when arriving from a link to it. */
  initialJournalDate?: string;
  /** Imported files. Without it nothing can be imported or shown. */
  files?: FileAccess;
  /** Goes to a task, event or exam a document is linked to. */
  onGo?: (destination: Destination) => void;
}) {
  const documents = useDocuments(data, workspaceId);
  const folders = useFolders(data, workspaceId);
  const [openId, setOpenId] = useState(initialDocumentId);
  const open = documents.data?.find((document) => document.id === openId);

  // While an opened document is still loading, show nothing instead of
  // flashing the library first.
  if (openId && documents.isPending) return null;

  return open ? (
    <DocumentPane
      key={open.id}
      data={data}
      workspaceId={workspaceId}
      document={open}
      folders={folders.data ?? []}
      onBack={() => setOpenId(undefined)}
      files={files}
      onGo={onGo}
    />
  ) : (
    <LibraryView
      data={data}
      workspaceId={workspaceId}
      files={files}
      onOpen={setOpenId}
      initialJournalDate={initialJournalDate}
    />
  );
}
