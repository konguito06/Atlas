import {
  type AtlasData,
  DISPLAY_LOCALE,
  DOCUMENT_TITLE_MAX_LENGTH,
  type DocumentSummary,
  type FileAccess,
  type Folder,
  parseDocument,
  useDocumentContent,
  useOrganizeDocument,
  useRenameDocument,
  useSaveDocumentContent,
  useTrashDocument,
} from "@atlas/core";
import { ChevronLeft, Star } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import type { Destination } from "@/features/workspace/destination";
import { cn } from "@/lib/utils";
import { DocumentLinks } from "./document-links";
import { DocumentEditor } from "./editor/document-editor";
import { FileView } from "./file-view";

const editedAtFormat = new Intl.DateTimeFormat(DISPLAY_LOCALE, {
  dateStyle: "medium",
  timeStyle: "short",
});

/** The open document. Remount it (with `key`) when another one is opened. */
export function DocumentPane({
  data,
  workspaceId,
  document,
  folders,
  onBack,
  files,
  onGo,
}: {
  data: AtlasData;
  workspaceId: string;
  document: DocumentSummary;
  /** The folders it can be filed in. */
  folders: Folder[];
  /** Returns to the library. */
  onBack: () => void;
  /** Shows and opens imported files. */
  files?: FileAccess;
  /** Goes to a task, event or exam the document is linked to. */
  onGo?: (destination: Destination) => void;
}) {
  const rename = useRenameDocument(data, workspaceId);
  const trash = useTrashDocument(data, workspaceId);
  const isFile = document.type === "file";
  const content = useDocumentContent(data, document.id);
  const saveContent = useSaveDocumentContent(data, workspaceId);
  const organize = useOrganizeDocument(data, workspaceId);
  const [title, setTitle] = useState(document.title);

  function saveTitle() {
    if (title !== document.title) {
      rename.mutate({ id: document.id, title });
    }
  }

  const error = rename.error ?? trash.error ?? organize.error ?? content.error;
  const parsed = content.isSuccess ? parseDocument(content.data) : undefined;

  return (
    <article className="mx-auto w-full max-w-2xl px-12 pt-14 pb-16">
      <div className="flex min-h-8 items-center justify-end gap-2">
        <Button
          variant="ghost"
          size="sm"
          className="mr-auto -ml-2 text-muted-foreground"
          onClick={onBack}
        >
          <ChevronLeft data-icon="inline-start" />
          Documents
        </Button>
        {folders.length > 0 && (
          <NativeSelect
            aria-label="Folder"
            value={document.folderId ?? ""}
            className="h-7 w-40 text-[0.8rem]"
            onChange={(event) =>
              organize.mutate({
                id: document.id,
                folderId: event.target.value || null,
              })
            }
          >
            <option value="">No folder</option>
            {folders.map((folder) => (
              <option key={folder.id} value={folder.id}>
                {folder.name}
              </option>
            ))}
          </NativeSelect>
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-pressed={document.favorite}
          aria-label="Favourite"
          className={cn(
            document.favorite ? "text-signal" : "text-muted-foreground",
          )}
          onClick={() =>
            organize.mutate({
              id: document.id,
              favorite: !document.favorite,
            })
          }
        >
          <Star className={cn(document.favorite && "fill-current")} />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground"
          disabled={trash.isPending}
          onClick={() => trash.mutate(document.id, { onSuccess: onBack })}
        >
          Move to Trash
        </Button>
      </div>

      <input
        aria-label="Document title"
        placeholder="Untitled"
        value={title}
        maxLength={DOCUMENT_TITLE_MAX_LENGTH}
        onChange={(event) => setTitle(event.target.value)}
        onBlur={saveTitle}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
        // biome-ignore lint/a11y/noAutofocus: a document with no title yet opens ready to be named
        autoFocus={document.title === ""}
        className="mt-6 w-full bg-transparent font-heading text-4xl tracking-tight outline-none placeholder:text-muted-foreground/50"
      />
      <p className="mt-3 text-sm text-muted-foreground">
        {isFile
          ? `Imported ${editedAtFormat.format(new Date(document.createdAt))}`
          : `Last edited ${editedAtFormat.format(new Date(document.updatedAt))}`}
      </p>

      <DocumentLinks
        data={data}
        workspaceId={workspaceId}
        documentId={document.id}
        autoTrash={document.autoTrash === true}
        onGo={onGo}
      />

      {error && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {error.message}
        </p>
      )}

      {document.file && (
        <FileView document={document} file={document.file} files={files} />
      )}

      {!isFile && (
        <div className="mt-6">
          {parsed?.ok && (
            <DocumentEditor
              initial={parsed.document}
              onSave={(next) =>
                saveContent.mutateAsync({ id: document.id, content: next })
              }
            />
          )}
          {parsed && !parsed.ok && (
            <p className="text-sm text-muted-foreground">
              {parsed.reason === "newer-version"
                ? "This document was written with a newer version of ATLAS. Update the app to open it."
                : "This document's content is damaged and cannot be shown. Its title can still be changed."}
            </p>
          )}
        </div>
      )}
    </article>
  );
}
