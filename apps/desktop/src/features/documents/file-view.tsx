import {
  type DocumentSummary,
  type FileAccess,
  formatFileSize,
  type StoredFile,
} from "@atlas/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { FileIcon } from "./library-view";

/**
 * An imported file, opened. PDFs and images show here; every file can also
 * be opened in the app the Mac opens it with.
 */
export function FileView({
  document,
  file,
  files,
}: {
  document: DocumentSummary;
  file: StoredFile;
  /** Without it the file can be described but not shown or opened. */
  files?: FileAccess;
}) {
  const shown = file.kind !== "other";
  const url = useQuery({
    queryKey: ["file-url", file.storedName],
    queryFn: () => (files as FileAccess).url(file.storedName),
    enabled: files !== undefined && shown,
    staleTime: Number.POSITIVE_INFINITY,
  });
  const open = useMutation({
    mutationFn: () => (files as FileAccess).open(file.storedName),
  });
  const title = document.title || file.originalName;
  const error = url.error ?? open.error;

  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2 text-sm text-muted-foreground">
        <FileIcon kind={file.kind} className="size-4" />
        <span className="min-w-0 truncate">{file.originalName}</span>
        <span aria-hidden="true">·</span>
        <span className="shrink-0 tabular-nums">
          {formatFileSize(file.size)}
        </span>
        {files && (
          <Button
            variant="outline"
            size="sm"
            className="ml-auto"
            disabled={open.isPending}
            onClick={() => open.mutate()}
          >
            Open in Default App
          </Button>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {error.message}
        </p>
      )}

      {file.kind === "pdf" && url.data && (
        <iframe
          title={title}
          src={url.data}
          className="mt-4 h-[75vh] w-full rounded-lg border border-border bg-background"
        />
      )}
      {file.kind === "image" && url.data && (
        <img
          src={url.data}
          alt={title}
          className="mt-4 max-h-[75vh] max-w-full rounded-lg"
        />
      )}
      {!shown && (
        <p className="mt-10 text-sm text-muted-foreground">
          This kind of file opens in its own app.
        </p>
      )}
    </div>
  );
}
