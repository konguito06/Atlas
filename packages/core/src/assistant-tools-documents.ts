import { z } from "zod";
import {
  changesSomething,
  count,
  DOCUMENT_TEXT_LIMIT,
  findDocument,
  findFolder,
  findTrashedDocument,
  id,
  quoted,
  type ToolContext,
  tool,
} from "./assistant-tool";
import { DOCUMENT_TITLE_MAX_LENGTH } from "./data";
import { formatLocalDate } from "./dates";
import {
  type AtlasDocument,
  countWords,
  documentToPlainText,
  parseDocument,
} from "./document";
import { documentToMarkdown, markdownToDocument } from "./document-markdown";
import { TRASH_RETENTION_DAYS, validateFolderName } from "./library";
import {
  type DocumentLink,
  LINK_KINDS,
  type LinkKind,
  sameLink,
} from "./links";

// Tools that add, change, file and trash documents, and manage folders.
// Contents are written as Markdown and stored only after conversion to the
// document format.

/** The most Markdown the assistant may write in one go. */
const MARKDOWN_LIMIT = 50_000;

const markdown = z
  .string()
  .max(MARKDOWN_LIMIT)
  .describe(
    "Markdown: # headings (up to ###), **bold**, *italic*, ~~strike~~, <u>underline</u>, `code`, [links](https://…), - lists, 1. lists, - [ ] check lists, > quotes, ``` code blocks, ---",
  );

const title = z.string().max(DOCUMENT_TITLE_MAX_LENGTH);

/** The stored content, refusing what this app cannot safely rewrite. */
async function editableContent(
  context: ToolContext,
  documentId: string,
): Promise<AtlasDocument> {
  const parsed = parseDocument(
    await context.data.getDocumentContent(documentId),
  );
  if (!parsed.ok) {
    throw new Error(
      parsed.reason === "newer-version"
        ? "That document was written by a newer version of ATLAS and cannot be changed here."
        : "That document cannot be read, so it cannot be changed.",
    );
  }
  return parsed.document;
}

function words(document: AtlasDocument): string {
  return count(countWords(documentToPlainText(document)), "word");
}

/** What each task, event and exam is called, by kind and id. */
async function targetNames(
  context: ToolContext,
): Promise<Record<LinkKind, Map<string, string>>> {
  const { data, workspaceId, today } = context;
  const [tasks, events, exams] = await Promise.all([
    data.listTasks(workspaceId),
    data.listEvents(workspaceId),
    data.listExams(workspaceId),
  ]);
  return {
    task: new Map(tasks.map((task) => [task.id, task.title])),
    event: new Map(
      events.map((event) => [
        event.id,
        `${event.title} (${formatLocalDate(event.date, today)})`,
      ]),
    ),
    exam: new Map(
      exams.map((exam) => [
        exam.id,
        `${exam.subject} (${formatLocalDate(exam.date, today)})`,
      ]),
    ),
  };
}

function linkList(
  links: DocumentLink[],
  names: Record<LinkKind, Map<string, string>>,
) {
  return links.length
    ? links.map((link) => ({
        kind: link.kind,
        id: link.targetId,
        name: names[link.kind].get(link.targetId),
      }))
    : undefined;
}

/** "the task “Essay”", or "the event “Lecture (Fri 20 Nov)”". */
async function describeTarget(
  context: ToolContext,
  kind: LinkKind,
  targetId: string,
): Promise<string> {
  const name = (await targetNames(context))[kind].get(targetId);
  if (!name) throw new Error(`There is no ${kind} with that id.`);
  return `the ${kind} ${quoted(name)}`;
}

const linkInput = z.object({
  documentId: id.describe("A document id from list_documents"),
  kind: z.enum(LINK_KINDS),
  targetId: id.describe(
    "The id of the task (list_tasks), event (get_schedule) or exam (list_exams)",
  ),
});

/** A document that has only its empty first paragraph. */
function isBlank(document: AtlasDocument): boolean {
  return documentToPlainText(document).trim() === "";
}

export const DOCUMENT_TOOLS = [
  tool({
    name: "list_documents",
    doing: "Looking at your documents",
    description:
      "The documents in the library, most recently edited first, with their folder, whether they are favourites, and the tasks, events and exams each is linked to; and the folders. With trash set to true, lists the documents in the trash instead.",
    input: z.object({ trash: z.boolean().default(false) }),
    async run({ trash }, context) {
      const { data, workspaceId } = context;
      const folders = await data.listFolders(workspaceId);
      const folderName = (folderId: string | null) =>
        folders.find((folder) => folder.id === folderId)?.name;
      if (trash) {
        return {
          trash: (await data.listTrash(workspaceId)).map((document) => ({
            id: document.id,
            title: document.title || "Untitled",
            trashedAt: document.deletedAt.slice(0, 10),
          })),
        };
      }
      const documents = [...(await data.listDocuments(workspaceId))].sort(
        (a, b) => b.updatedAt.localeCompare(a.updatedAt),
      );
      const links = await data.listDocumentLinks(workspaceId);
      const names = await targetNames(context);
      return {
        folders: folders.map((folder) => ({
          id: folder.id,
          name: folder.name,
        })),
        documents: documents.map((document) => ({
          id: document.id,
          title: document.title || "Untitled",
          folder: folderName(document.folderId),
          favourite: document.favorite || undefined,
          importedFile: document.file
            ? `${document.file.kind === "other" ? "file" : document.file.kind}: ${document.file.originalName}`
            : undefined,
          edited: document.updatedAt.slice(0, 10),
          trashedAfterItsEvents: document.autoTrash,
          linkedTo: linkList(
            links.filter((link) => link.documentId === document.id),
            names,
          ),
        })),
      };
    },
  }),

  tool({
    name: "read_document",
    doing: "Reading a document",
    description:
      "The contents of one document as Markdown, by the id that search_workspace or list_documents returned; for an imported PDF, the text found in it. Long documents are cut short.",
    input: z.object({ id }),
    async run({ id: documentId }, context) {
      const summary = await findDocument(context, documentId);
      if (summary.file) {
        const words =
          (await context.data.listDocumentTexts(context.workspaceId)).find(
            (item) => item.id === documentId,
          )?.text ?? "";
        return {
          title: summary.title || "Untitled",
          importedFile: summary.file.originalName,
          text: words
            ? words.slice(0, DOCUMENT_TEXT_LIMIT)
            : "This imported file has no text that can be read (it may be an image, a scan or another kind of file).",
          cutShort: words.length > DOCUMENT_TEXT_LIMIT,
        };
      }
      const parsed = parseDocument(
        await context.data.getDocumentContent(documentId),
      );
      if (!parsed.ok) throw new Error("That document cannot be read.");
      const text = documentToMarkdown(parsed.document);
      return {
        title: summary.title || "Untitled",
        text: text.slice(0, DOCUMENT_TEXT_LIMIT),
        cutShort: text.length > DOCUMENT_TEXT_LIMIT,
      };
    },
  }),

  tool({
    name: "create_document",
    doing: "Creating a document",
    description:
      "Creates a note in the library, with a title and optionally its contents and a folder. The person is asked to allow it first.",
    input: z.object({
      title: title.min(1),
      content: markdown.optional(),
      folderId: id.optional().describe("A folder id from list_documents"),
    }),
    summary: async (input, context) => {
      const folder = input.folderId
        ? await findFolder(context, input.folderId)
        : undefined;
      const document = input.content
        ? markdownToDocument(input.content)
        : undefined;
      return [
        `Create the document ${quoted(input.title)}`,
        folder && `in ${quoted(folder.name)}`,
        document && !isBlank(document) && `with ${words(document)}`,
      ]
        .filter(Boolean)
        .join(" ");
    },
    async run(input, context) {
      if (input.folderId) await findFolder(context, input.folderId);
      const documentId = crypto.randomUUID();
      await context.data.createDocument({
        id: documentId,
        workspaceId: context.workspaceId,
        folderId: input.folderId ?? null,
      });
      context.onUndo?.(async () => {
        await context.data.trashDocument(documentId);
        await context.data.deleteDocumentForever(documentId);
      });
      await context.data.renameDocument(documentId, input.title.trim());
      if (input.content) {
        await context.data.saveDocumentContent(
          documentId,
          markdownToDocument(input.content),
        );
      }
      return { created: true, id: documentId, title: input.title.trim() };
    },
  }),

  tool({
    name: "write_document",
    doing: "Editing a document",
    description:
      "Changes a document's contents, by the id that search_workspace or list_documents returned. With mode 'append', adds the Markdown to the end. With mode 'replace', the Markdown becomes the whole document: read it with read_document first and keep everything that should stay. The person is asked to allow it first.",
    input: z.object({
      id,
      mode: z.enum(["append", "replace"]),
      content: markdown,
    }),
    summary: async ({ id: documentId, mode, content }, context) => {
      const summary = await findDocument(context, documentId);
      const next = markdownToDocument(content);
      if (mode === "append") {
        return `Add ${words(next)} to the end of ${quoted(summary.title)}`;
      }
      const current = await editableContent(context, documentId);
      return `Rewrite ${quoted(summary.title)}: it has ${words(current)} now and will have ${words(next)}`;
    },
    async run({ id: documentId, mode, content }, context) {
      const summary = await findDocument(context, documentId);
      if (summary.file) {
        throw new Error(
          "That is an imported file, which cannot be written in. Create a note instead.",
        );
      }
      const current = await editableContent(context, documentId);
      const next = markdownToDocument(content);
      if (
        mode === "replace" &&
        documentToMarkdown(current).length > DOCUMENT_TEXT_LIMIT
      ) {
        // The model never saw all of it, so rewriting would lose the rest.
        throw new Error(
          "That document is too long to rewrite whole. Add to it instead.",
        );
      }
      const saved: AtlasDocument =
        mode === "replace" || isBlank(current)
          ? next
          : { ...current, content: [...current.content, ...next.content] };
      const checked = parseDocument(saved);
      if (!checked.ok) throw new Error("That content cannot be saved.");
      await context.data.saveDocumentContent(documentId, checked.document);
      context.onUndo?.(async () => {
        await context.data.saveDocumentContent(documentId, current);
      });
      return { saved: true, words: countWords(documentToPlainText(saved)) };
    },
  }),

  tool({
    name: "update_document",
    doing: "Updating a document",
    description:
      "Renames a document, files it in a folder or takes it out (folderId null), marks it as a favourite or not, or sets whether it moves to the trash once every event it is linked to is over (autoTrash), by the id that list_documents returned. Pass only what changes. The person is asked to allow it first.",
    input: z
      .object({
        id,
        title: title.optional(),
        folderId: id.nullable().optional(),
        favourite: z.boolean().optional(),
        autoTrash: z.boolean().optional(),
      })
      .refine(changesSomething, { message: "Say what to change." }),
    summary: async (change, context) => {
      const document = await findDocument(context, change.id);
      const folder = change.folderId
        ? await findFolder(context, change.folderId)
        : undefined;
      const parts = [
        change.title !== undefined && `rename it to ${quoted(change.title)}`,
        folder && `move it to ${quoted(folder.name)}`,
        change.folderId === null && "take it out of its folder",
        change.favourite === true && "mark it as a favourite",
        change.favourite === false && "remove it from favourites",
        change.autoTrash === true &&
          "move it to the trash once its events are over",
        change.autoTrash === false && "keep it after its events are over",
      ].filter(Boolean);
      return `Change the document ${quoted(document.title)}: ${parts.join(", ")}`;
    },
    async run({ id: documentId, ...change }, context) {
      const before = await findDocument(context, documentId);
      if (change.folderId) await findFolder(context, change.folderId);
      if (change.title !== undefined) {
        await context.data.renameDocument(documentId, change.title.trim());
      }
      const saved =
        change.folderId !== undefined ||
        change.favourite !== undefined ||
        change.autoTrash !== undefined
          ? await context.data.organizeDocument(documentId, {
              folderId: change.folderId,
              favorite: change.favourite,
              autoTrash: change.autoTrash,
            })
          : await findDocument(context, documentId);
      context.onUndo?.(async () => {
        if (change.title !== undefined) {
          await context.data.renameDocument(documentId, before.title);
        }
        await context.data.organizeDocument(documentId, {
          folderId: change.folderId === undefined ? undefined : before.folderId,
          favorite:
            change.favourite === undefined ? undefined : before.favorite,
          autoTrash:
            change.autoTrash === undefined
              ? undefined
              : before.autoTrash === true,
        });
      });
      return {
        saved: true,
        title: saved.title,
        favourite: saved.favorite,
        folderId: saved.folderId,
        autoTrash: saved.autoTrash === true,
      };
    },
  }),

  tool({
    name: "trash_document",
    doing: "Moving a document to the trash",
    description: `Moves a document to the trash, by the id that list_documents or search_workspace returned. It can be restored for ${TRASH_RETENTION_DAYS} days. The person is asked to allow it first.`,
    input: z.object({ id }),
    summary: async ({ id: documentId }, context) =>
      `Move ${quoted((await findDocument(context, documentId)).title)} to the trash. It can be restored for ${TRASH_RETENTION_DAYS} days.`,
    async run({ id: documentId }, context) {
      const document = await findDocument(context, documentId);
      await context.data.trashDocument(documentId);
      context.onUndo?.(async () => {
        await context.data.restoreDocument(documentId);
        // Restoring switches auto-delete off; put back what it was.
        if (document.autoTrash) {
          await context.data.organizeDocument(documentId, { autoTrash: true });
        }
      });
      return { trashed: true, title: document.title };
    },
  }),

  tool({
    name: "restore_document",
    doing: "Restoring a document",
    description:
      "Takes a document out of the trash, as it was, by the id that list_documents with trash true returned. The person is asked to allow it first.",
    input: z.object({ id }),
    summary: async ({ id: documentId }, context) =>
      `Restore ${quoted((await findTrashedDocument(context, documentId)).title)} from the trash`,
    async run({ id: documentId }, context) {
      const trashed = await findTrashedDocument(context, documentId);
      const restored = await context.data.restoreDocument(documentId);
      context.onUndo?.(async () => {
        if (trashed.autoTrash) {
          await context.data.organizeDocument(documentId, { autoTrash: true });
        }
        await context.data.trashDocument(documentId);
      });
      return { restored: true, title: restored.title };
    },
  }),

  tool({
    name: "link_document",
    doing: "Linking a document",
    description:
      "Links a document to a task, event or exam, so it shows there. A document can be linked to several. The person is asked to allow it first.",
    input: linkInput,
    summary: async ({ documentId, kind, targetId }, context) =>
      `Link ${quoted((await findDocument(context, documentId)).title)} to ${await describeTarget(
        context,
        kind,
        targetId,
      )}`,
    async run(link, context) {
      await findDocument(context, link.documentId);
      await describeTarget(context, link.kind, link.targetId);
      const before = await context.data.listDocumentLinks(context.workspaceId);
      await context.data.linkDocument(link);
      const existed = before.some((other) => sameLink(other, link));
      if (!existed) {
        context.onUndo?.(() => context.data.unlinkDocument(link));
      }
      return { linked: true };
    },
  }),

  tool({
    name: "unlink_document",
    doing: "Unlinking a document",
    description:
      "Removes the link between a document and a task, event or exam. Neither is deleted. The person is asked to allow it first.",
    input: linkInput,
    summary: async ({ documentId, kind, targetId }, context) =>
      `Unlink ${quoted((await findDocument(context, documentId)).title)} from ${await describeTarget(
        context,
        kind,
        targetId,
      )}`,
    async run(link, context) {
      const links = await context.data.listDocumentLinks(context.workspaceId);
      if (!links.some((other) => sameLink(other, link))) {
        throw new Error("Those two are not linked.");
      }
      await context.data.unlinkDocument(link);
      context.onUndo?.(() => context.data.linkDocument(link));
      return { unlinked: true };
    },
  }),

  tool({
    name: "create_folder",
    doing: "Adding a folder",
    description:
      "Adds a folder to the document library. The person is asked to allow it first.",
    input: z.object({ name: z.string().min(1).max(100) }),
    summary: ({ name }) => `Add the folder ${quoted(name)}`,
    async run({ name }, context) {
      const checked = validateFolderName(name);
      if (!checked.ok) throw new Error(checked.message);
      const created = await context.data.createFolder({
        id: crypto.randomUUID(),
        workspaceId: context.workspaceId,
        name: checked.value,
      });
      context.onUndo?.(() => context.data.deleteFolder(created.id));
      return { added: true, id: created.id, name: created.name };
    },
  }),

  tool({
    name: "rename_folder",
    doing: "Renaming a folder",
    description:
      "Renames a folder, by the id that list_documents returned. The person is asked to allow it first.",
    input: z.object({ id, name: z.string().min(1).max(100) }),
    summary: async ({ id: folderId, name }, context) =>
      `Rename the folder ${quoted((await findFolder(context, folderId)).name)} to ${quoted(name)}`,
    async run({ id: folderId, name }, context) {
      const folder = await findFolder(context, folderId);
      const checked = validateFolderName(name);
      if (!checked.ok) throw new Error(checked.message);
      const saved = await context.data.renameFolder(folderId, checked.value);
      context.onUndo?.(async () => {
        await context.data.renameFolder(folderId, folder.name);
      });
      return { saved: true, name: saved.name };
    },
  }),

  tool({
    name: "delete_folder",
    doing: "Deleting a folder",
    description:
      "Deletes a folder, by the id that list_documents returned. Its documents are kept, outside any folder. The person is asked to allow it first.",
    input: z.object({ id }),
    summary: async ({ id: folderId }, context) => {
      const folder = await findFolder(context, folderId);
      const documents = (
        await context.data.listDocuments(context.workspaceId)
      ).filter((document) => document.folderId === folderId).length;
      return `Delete the folder ${quoted(folder.name)}${
        documents
          ? `; its ${count(documents, "document")} will be kept outside any folder`
          : ""
      }`;
    },
    async run({ id: folderId }, context) {
      const folder = await findFolder(context, folderId);
      const filed = (await context.data.listDocuments(context.workspaceId))
        .filter((document) => document.folderId === folderId)
        .map((document) => document.id);
      await context.data.deleteFolder(folderId);
      context.onUndo?.(async () => {
        await context.data.createFolder({
          id: folder.id,
          workspaceId: context.workspaceId,
          name: folder.name,
        });
        const remaining = new Set(
          (await context.data.listDocuments(context.workspaceId)).map(
            (document) => document.id,
          ),
        );
        for (const documentId of filed) {
          if (remaining.has(documentId)) {
            await context.data.organizeDocument(documentId, { folderId });
          }
        }
      });
      return { deleted: true, name: folder.name };
    },
  }),
];
