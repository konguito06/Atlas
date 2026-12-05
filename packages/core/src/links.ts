// Links between documents and the things they are for: a document can be
// linked to several tasks, events and exams, and each of those to several
// documents (decision 0006). Deleting either side removes only the link.

export const LINK_KINDS = ["task", "event", "exam"] as const;
export type LinkKind = (typeof LINK_KINDS)[number];

export interface DocumentLink {
  documentId: string;
  kind: LinkKind;
  /** The id of the task, event or exam. */
  targetId: string;
}

export function sameLink(a: DocumentLink, b: DocumentLink): boolean {
  return (
    a.documentId === b.documentId &&
    a.kind === b.kind &&
    a.targetId === b.targetId
  );
}

/** The ids of the documents linked to one task, event or exam. */
export function documentsLinkedTo(
  links: DocumentLink[],
  kind: LinkKind,
  targetId: string,
): string[] {
  return links
    .filter((link) => link.kind === kind && link.targetId === targetId)
    .map((link) => link.documentId);
}

/** What one document is linked to. */
export function linksOfDocument(
  links: DocumentLink[],
  documentId: string,
): DocumentLink[] {
  return links.filter((link) => link.documentId === documentId);
}

export interface LinksData {
  /**
   * Every link, oldest first. Links of documents in the trash are left out;
   * they come back when the document is restored.
   */
  listDocumentLinks(workspaceId: string): Promise<DocumentLink[]>;
  /** Linking twice is the same as linking once. */
  linkDocument(link: DocumentLink): Promise<void>;
  unlinkDocument(link: DocumentLink): Promise<void>;
}
