import {
  type AtlasData,
  documentsLinkedTo,
  type LinkKind,
  useDocumentLinks,
  useDocuments,
  useLinkActions,
} from "@atlas/core";
import { FileText } from "lucide-react";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";

/**
 * The documents linked to one task, event or exam, inside its dialog. Links
 * save as they are added or removed, like subtasks.
 */
export function LinkedDocuments({
  data,
  workspaceId,
  kind,
  targetId,
  onOpenDocument,
}: {
  data: AtlasData;
  workspaceId: string;
  kind: LinkKind;
  targetId: string;
  /** Opens a linked document. Left out where there is nowhere to go. */
  onOpenDocument?: (documentId: string) => void;
}) {
  const selectId = useId();
  const documents = useDocuments(data, workspaceId);
  const links = useDocumentLinks(data, workspaceId);
  const { link, unlink } = useLinkActions(data, workspaceId);
  const all = documents.data ?? [];
  const linkedIds = documentsLinkedTo(links.data ?? [], kind, targetId);
  const linked = all.filter((document) => linkedIds.includes(document.id));
  const others = all
    .filter((document) => !linkedIds.includes(document.id))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const error = documents.error ?? links.error ?? link.error ?? unlink.error;

  return (
    <div className="grid gap-1.5">
      <label htmlFor={selectId} className="text-sm leading-none font-medium">
        Documents (optional)
      </label>
      {linked.length > 0 && (
        <ul aria-label="Linked documents" className="grid gap-1">
          {linked.map((document) => {
            const title = document.title || "Untitled";
            return (
              <li key={document.id} className="flex items-center gap-2">
                <FileText
                  aria-hidden="true"
                  strokeWidth={1.75}
                  className="size-4 shrink-0 text-muted-foreground"
                />
                {onOpenDocument ? (
                  <button
                    type="button"
                    aria-label={`Open ${title}`}
                    onClick={() => onOpenDocument(document.id)}
                    className="min-w-0 flex-1 truncate rounded-sm text-left text-sm text-link outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    {title}
                  </button>
                ) : (
                  <span className="min-w-0 flex-1 truncate text-sm">
                    {title}
                  </span>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`Unlink ${title}`}
                  disabled={unlink.isPending}
                  onClick={() =>
                    unlink.mutate({ documentId: document.id, kind, targetId })
                  }
                >
                  Unlink
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <NativeSelect
        id={selectId}
        value=""
        disabled={others.length === 0 || link.isPending}
        onChange={(event) => {
          const documentId = event.target.value;
          if (documentId) link.mutate({ documentId, kind, targetId });
        }}
      >
        <option value="">
          {all.length === 0
            ? "No documents yet"
            : others.length === 0
              ? "Every document is linked"
              : "Link a document…"}
        </option>
        {others.map((document) => (
          <option key={document.id} value={document.id}>
            {document.title || "Untitled"}
          </option>
        ))}
      </NativeSelect>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error.message}
        </p>
      )}
    </div>
  );
}
