import {
  type AtlasData,
  daysLeftInTrash,
  TRASH_RETENTION_DAYS,
  type TrashedDocument,
  useTrash,
  useTrashActions,
} from "@atlas/core";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useNow } from "@/lib/use-now";

/**
 * The documents in the trash. Each can be restored or deleted for good;
 * anything left is deleted for good after the retention period.
 */
export function TrashView({
  data,
  workspaceId,
}: {
  data: AtlasData;
  workspaceId: string;
}) {
  const trash = useTrash(data, workspaceId);
  const actions = useTrashActions(data, workspaceId);
  const [confirmingEmpty, setConfirmingEmpty] = useState(false);
  const now = useNow();
  const documents = trash.data ?? [];
  const error =
    trash.error ??
    actions.restore.error ??
    actions.deleteForever.error ??
    actions.empty.error;

  return (
    <>
      <div className="flex flex-wrap items-end gap-2">
        <h1 className="mr-auto font-heading text-4xl tracking-tight">Trash</h1>
        {documents.length > 0 && !confirmingEmpty && (
          <Button variant="outline" onClick={() => setConfirmingEmpty(true)}>
            Empty Trash
          </Button>
        )}
      </div>
      <p className="mt-3 text-sm text-muted-foreground">
        Documents here are deleted for good after {TRASH_RETENTION_DAYS} days.
      </p>

      {confirmingEmpty && (
        <div className="mt-6 flex flex-wrap items-center gap-2">
          <p className="mr-auto text-sm">
            Delete{" "}
            {documents.length === 1 ? "this document" : "these documents"} for
            good? This can't be undone.
          </p>
          <Button
            variant="destructive"
            size="sm"
            disabled={actions.empty.isPending}
            onClick={() =>
              actions.empty.mutate(undefined, {
                onSuccess: () => setConfirmingEmpty(false),
              })
            }
          >
            Delete for good
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={actions.empty.isPending}
            onClick={() => setConfirmingEmpty(false)}
          >
            Cancel
          </Button>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {error.message}
        </p>
      )}

      {trash.isSuccess && documents.length === 0 && (
        <p className="mt-10 text-sm text-muted-foreground">
          The trash is empty.
        </p>
      )}

      {documents.length > 0 && (
        <ul aria-label="Trash" className="mt-6 divide-y divide-border">
          {documents.map((document) => (
            <TrashRow
              key={document.id}
              document={document}
              daysLeft={daysLeftInTrash(document.deletedAt, now)}
              busy={
                actions.restore.isPending || actions.deleteForever.isPending
              }
              onRestore={() => actions.restore.mutate(document.id)}
              onDelete={() => actions.deleteForever.mutate(document.id)}
            />
          ))}
        </ul>
      )}
    </>
  );
}

function TrashRow({
  document,
  daysLeft,
  busy,
  onRestore,
  onDelete,
}: {
  document: TrashedDocument;
  daysLeft: number;
  busy: boolean;
  onRestore: () => void;
  onDelete: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const title = document.title || "Untitled";

  return (
    <li className="flex items-center gap-3 py-2.5 text-sm">
      <span
        className={
          document.title
            ? "min-w-0 flex-1 truncate font-medium"
            : "min-w-0 flex-1 truncate text-muted-foreground"
        }
      >
        {title}
      </span>
      {confirming ? (
        <>
          <span className="shrink-0 text-muted-foreground">
            Delete for good?
          </span>
          <Button
            variant="destructive"
            size="sm"
            disabled={busy}
            aria-label={`Delete ${title} for good`}
            onClick={onDelete}
          >
            Delete
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => setConfirming(false)}
          >
            Cancel
          </Button>
        </>
      ) : (
        <>
          <span className="shrink-0 text-muted-foreground tabular-nums">
            {daysLeft === 1 ? "Last day" : `${daysLeft} days left`}
          </span>
          <Button
            variant="ghost"
            size="sm"
            disabled={busy}
            aria-label={`Restore ${title}`}
            onClick={onRestore}
          >
            Restore
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground"
            disabled={busy}
            aria-label={`Delete ${title}`}
            onClick={() => setConfirming(true)}
          >
            Delete…
          </Button>
        </>
      )}
    </li>
  );
}
