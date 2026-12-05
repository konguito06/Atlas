import {
  type AtlasDocument,
  type Block,
  createEmptyDocument,
  DOCUMENT_VERSION,
  type Inline,
  type List,
  type ListItem,
  type Mark,
  type Paragraph,
  parseDocument,
  type TaskItem,
} from "./document";

// Markdown is how the assistant reads and writes a document's contents:
// language models know it well, and it covers every block and mark the
// document format allows. Only that subset is understood; anything else is
// kept as plain text. The result always goes through parseDocument, so
// nothing outside the format is ever stored.
//
// Bold **, italic *, strikethrough ~~, underline <u></u>, inline code `,
// links [text](url); headings #, ##, ###; lists -, 1., - [ ], - [x], nested
// by indenting; quotes >; fenced code ```; dividers ---. A line ending in a
// backslash is a line break inside its paragraph.

// ---------------------------------------------------------------- writing

const ESCAPED = /[\\*_`[\]~<]/g;

function escapeText(text: string): string {
  return text.replace(ESCAPED, (char) => `\\${char}`);
}

type OpenMark = Exclude<Mark, { type: "code" }>;

const MARK_ORDER: OpenMark["type"][] = [
  "link",
  "bold",
  "italic",
  "strike",
  "underline",
];

function markKey(mark: Mark): string {
  return mark.type === "link" ? `link:${mark.attrs.href}` : mark.type;
}

function opener(mark: OpenMark): string {
  switch (mark.type) {
    case "link":
      return "[";
    case "bold":
      return "**";
    case "italic":
      return "*";
    case "strike":
      return "~~";
    case "underline":
      return "<u>";
  }
}

function closer(mark: OpenMark): string {
  switch (mark.type) {
    case "link":
      return `](${mark.attrs.href})`;
    case "bold":
      return "**";
    case "italic":
      return "*";
    case "strike":
      return "~~";
    case "underline":
      return "</u>";
  }
}

/** Inline content as Markdown; marks open and close only where they change. */
function inlineToMarkdown(content: Inline[] = [], breakIndent = ""): string {
  let out = "";
  const open: OpenMark[] = [];

  function closeFrom(index: number) {
    while (open.length > index) {
      const mark = open.pop();
      if (mark) out += closer(mark);
    }
  }

  for (const node of content) {
    if (node.type === "hardBreak") {
      closeFrom(0);
      out += `\\\n${breakIndent}`;
      continue;
    }
    const marks = node.marks ?? [];
    const code = marks.some((mark) => mark.type === "code");
    const wanted = marks.filter(
      (mark): mark is OpenMark => mark.type !== "code",
    );
    const wantedKeys = new Set(wanted.map(markKey));
    // Keep the longest run of open marks that still apply; close the rest.
    let keep = 0;
    while (keep < open.length && wantedKeys.has(markKey(open[keep] as Mark))) {
      keep++;
    }
    closeFrom(keep);
    const openKeys = new Set(open.map(markKey));
    const toOpen = wanted
      .filter((mark) => !openKeys.has(markKey(mark)))
      .sort((a, b) => MARK_ORDER.indexOf(a.type) - MARK_ORDER.indexOf(b.type));
    for (const mark of toOpen) {
      out += opener(mark);
      open.push(mark);
    }
    out +=
      code && !node.text.includes("`")
        ? `\`${node.text}\``
        : escapeText(node.text);
  }
  closeFrom(0);
  return out;
}

function listToMarkdown(list: List, indent: string): string {
  return list.content
    .map((item, index) => {
      const marker =
        list.type === "orderedList"
          ? `${(list.attrs?.start ?? 1) + index}. `
          : list.type === "taskList"
            ? `- [${(item as TaskItem).attrs.checked ? "x" : " "}] `
            : "- ";
      const inner = indent + " ".repeat(marker.length);
      const [paragraph, ...nested] = item.content;
      const text = inlineToMarkdown(paragraph.content, inner);
      return [
        `${indent}${marker}${text}`,
        ...nested.map((child) => listToMarkdown(child, inner)),
      ].join("\n");
    })
    .join("\n");
}

function blockToMarkdown(block: Block): string {
  switch (block.type) {
    case "paragraph":
      return inlineToMarkdown(block.content);
    case "heading":
      return `${"#".repeat(block.attrs.level)} ${inlineToMarkdown(block.content)}`;
    case "blockquote":
      return block.content
        .map((paragraph) =>
          inlineToMarkdown(paragraph.content, "> ")
            .split("\n")
            .map((line) => (line.startsWith("> ") ? line : `> ${line}`))
            .join("\n"),
        )
        .join("\n>\n");
    case "codeBlock":
      return [
        `\`\`\`${block.attrs?.language ?? ""}`,
        ...(block.content ?? []).map((text) => text.text),
        "```",
      ].join("\n");
    case "horizontalRule":
      return "---";
    case "bulletList":
    case "orderedList":
    case "taskList":
      return listToMarkdown(block, "");
  }
}

/** A document as Markdown, for the assistant to read. */
export function documentToMarkdown(document: AtlasDocument): string {
  return document.content
    .map(blockToMarkdown)
    .filter((text) => text !== "")
    .join("\n\n");
}

// ---------------------------------------------------------------- reading

function sameMarks(a: Mark[] = [], b: Mark[] = []): boolean {
  return (
    a.length === b.length &&
    a.map(markKey).sort().join() === b.map(markKey).sort().join()
  );
}

function pushText(out: Inline[], text: string, marks: Mark[]) {
  if (!text) return;
  const last = out[out.length - 1];
  if (last?.type === "text" && sameMarks(last.marks, marks)) {
    last.text += text;
    return;
  }
  out.push(
    marks.length ? { type: "text", text, marks } : { type: "text", text },
  );
}

function isWordChar(char: string | undefined): boolean {
  return char !== undefined && /[\p{L}\p{N}]/u.test(char);
}

/**
 * Where a run of asterisks closes an emphasis of `length` (1 or 2) opened
 * before `from`. A closing run is taken from its end, so `***` can close an
 * italic and a bold at once.
 */
function findAsteriskClose(text: string, from: number, length: number) {
  let index = from;
  while (index < text.length) {
    if (text[index] === "\\") {
      index += 2;
      continue;
    }
    if (text[index] === "`") {
      const end = text.indexOf("`", index + 1);
      if (end !== -1) {
        index = end + 1;
        continue;
      }
    }
    if (text[index] !== "*") {
      index++;
      continue;
    }
    let end = index;
    while (text[end] === "*") end++;
    const run = end - index;
    if (index > from && run >= length && !(length === 1 && run === 2)) {
      return end - length;
    }
    index = end;
  }
  return -1;
}

function parseLinkHref(href: string): string | null {
  const parsed = parseDocument({
    version: DOCUMENT_VERSION,
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          {
            type: "text",
            text: "x",
            marks: [{ type: "link", attrs: { href } }],
          },
        ],
      },
    ],
  });
  return parsed.ok ? href : null;
}

function parseInline(text: string, marks: Mark[], out: Inline[]): void {
  let plain = "";
  const flush = () => {
    pushText(out, plain, marks);
    plain = "";
  };
  const has = (type: Mark["type"]) => marks.some((mark) => mark.type === type);

  let index = 0;
  while (index < text.length) {
    const char = text[index] as string;
    const rest = text.slice(index);

    if (char === "\\" && index + 1 < text.length) {
      plain += text[index + 1];
      index += 2;
      continue;
    }
    if (char === "\n") {
      flush();
      out.push({ type: "hardBreak" });
      index++;
      continue;
    }
    if (char === "`") {
      const end = text.indexOf("`", index + 1);
      if (end > index + 1) {
        flush();
        pushText(out, text.slice(index + 1, end), [...marks, { type: "code" }]);
        index = end + 1;
        continue;
      }
    }
    if (char === "*") {
      const length = rest.startsWith("**") && !has("bold") ? 2 : 1;
      const type = length === 2 ? "bold" : "italic";
      if (!has(type)) {
        const end = findAsteriskClose(text, index + length, length);
        if (end !== -1) {
          flush();
          parseInline(
            text.slice(index + length, end),
            [...marks, { type }],
            out,
          );
          index = end + length;
          continue;
        }
      }
    }
    if (
      char === "_" &&
      !has("italic") &&
      !isWordChar(text[index - 1]) &&
      !rest.startsWith("__")
    ) {
      let end = text.indexOf("_", index + 1);
      while (end !== -1 && isWordChar(text[end + 1])) {
        end = text.indexOf("_", end + 1);
      }
      if (end > index + 1) {
        flush();
        parseInline(
          text.slice(index + 1, end),
          [...marks, { type: "italic" }],
          out,
        );
        index = end + 1;
        continue;
      }
    }
    if (rest.startsWith("~~") && !has("strike")) {
      const end = text.indexOf("~~", index + 2);
      if (end > index + 2) {
        flush();
        parseInline(
          text.slice(index + 2, end),
          [...marks, { type: "strike" }],
          out,
        );
        index = end + 2;
        continue;
      }
    }
    if (rest.startsWith("<u>") && !has("underline")) {
      const end = text.indexOf("</u>", index + 3);
      if (end > index + 3) {
        flush();
        parseInline(
          text.slice(index + 3, end),
          [...marks, { type: "underline" }],
          out,
        );
        index = end + 4;
        continue;
      }
    }
    if (char === "[" && !has("link")) {
      const match = /^\[((?:\\.|[^\]\\])*)\]\(([^)\s]+)\)/.exec(rest);
      const href = match?.[2] ? parseLinkHref(match[2]) : null;
      if (match && href && match[1]) {
        flush();
        parseInline(
          match[1],
          [...marks, { type: "link", attrs: { href } }],
          out,
        );
        index += match[0].length;
        continue;
      }
    }
    plain += char;
    index++;
  }
  flush();
}

function inlineFrom(text: string): Inline[] {
  const out: Inline[] = [];
  parseInline(text, [], out);
  // A line break at either end carries nothing.
  while (out[0]?.type === "hardBreak") out.shift();
  while (out[out.length - 1]?.type === "hardBreak") out.pop();
  return out;
}

function paragraphFrom(text: string): Paragraph {
  const content = inlineFrom(text);
  return content.length
    ? { type: "paragraph", content }
    : { type: "paragraph" };
}

/** Joins a paragraph's lines: a trailing backslash keeps the line break. */
function joinLines(lines: string[]): string {
  let out = "";
  lines.forEach((raw, index) => {
    const line = raw.trim();
    const hard = line.endsWith("\\") && !line.endsWith("\\\\");
    out += hard ? line.slice(0, -1) : line;
    if (index < lines.length - 1) out += hard ? "\n" : " ";
  });
  return out;
}

const FENCE = /^ {0,3}```\s*([\w+#.-]*)\s*$/;
const HEADING = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const RULE = /^ {0,3}([-*_])( *\1){2,} *$/;
const QUOTE = /^ {0,3}>/;
const LIST_ITEM = /^( *)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const TASK_BOX = /^\[([ xX])\]\s+(.*)$/;

type ListKind = List["type"];

interface ParsedItem {
  indent: number;
  kind: ListKind;
  number: number;
  checked: boolean;
  text: string;
}

function listItemAt(line: string): ParsedItem | null {
  const match = LIST_ITEM.exec(line);
  if (!match) return null;
  const [, spaces = "", marker = "", body = ""] = match;
  if (/^\d/.test(marker)) {
    return {
      indent: spaces.length,
      kind: "orderedList",
      number: Number.parseInt(marker, 10),
      checked: false,
      text: body,
    };
  }
  const task = TASK_BOX.exec(body);
  return {
    indent: spaces.length,
    kind: task ? "taskList" : "bulletList",
    number: 0,
    checked: task?.[1]?.toLowerCase() === "x",
    text: task ? (task[2] ?? "") : body,
  };
}

function isBlockStart(line: string): boolean {
  return (
    FENCE.test(line) ||
    HEADING.test(line) ||
    RULE.test(line) ||
    QUOTE.test(line) ||
    LIST_ITEM.test(line)
  );
}

const indentOf = (line: string) => line.length - line.trimStart().length;

/** Reads one list starting at `start`; returns it and the line after it. */
function parseList(lines: string[], start: number): [List, number] {
  const first = listItemAt(lines[start] ?? "") as ParsedItem;
  const items: (ListItem | TaskItem)[] = [];
  let index = start;

  while (index < lines.length) {
    const item = listItemAt(lines[index] ?? "");
    if (!item || item.indent !== first.indent || item.kind !== first.kind) {
      break;
    }
    index++;
    const text: string[] = [item.text];
    const nested: List[] = [];
    while (index < lines.length) {
      const line = lines[index] ?? "";
      if (line.trim() === "") {
        // A blank line ends the item unless the list carries on after it.
        const next = lines.slice(index + 1).find((l) => l.trim() !== "");
        const after = next ? listItemAt(next) : null;
        if (after && after.indent >= first.indent) {
          index++;
          continue;
        }
        break;
      }
      const child = listItemAt(line);
      if (child && child.indent > first.indent) {
        const [list, next] = parseList(lines, index);
        nested.push(list);
        index = next;
        continue;
      }
      if (child || indentOf(line) <= first.indent || nested.length > 0) break;
      text.push(line);
      index++;
    }
    const content: [Paragraph, ...List[]] = [
      paragraphFrom(joinLines(text)),
      ...nested,
    ];
    items.push(
      first.kind === "taskList"
        ? { type: "taskItem", attrs: { checked: item.checked }, content }
        : { type: "listItem", content },
    );
  }

  let list: List;
  if (first.kind === "taskList") {
    list = { type: "taskList", content: items as TaskItem[] };
  } else if (first.kind === "orderedList") {
    list = {
      type: "orderedList",
      ...(first.number !== 1 ? { attrs: { start: first.number } } : {}),
      content: items as ListItem[],
    };
  } else {
    list = { type: "bulletList", content: items as ListItem[] };
  }
  return [list, index];
}

function parseBlocks(markdown: string): Block[] {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index] ?? "";
    if (line.trim() === "") {
      index++;
      continue;
    }

    const fence = FENCE.exec(line);
    if (fence) {
      const body: string[] = [];
      index++;
      while (
        index < lines.length &&
        !/^ {0,3}```\s*$/.test(lines[index] ?? "")
      ) {
        body.push(lines[index] ?? "");
        index++;
      }
      index++;
      const code = body.join("\n");
      blocks.push({
        type: "codeBlock",
        attrs: { language: fence[1] || null },
        ...(code ? { content: [{ type: "text", text: code }] } : {}),
      });
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      const level = Math.min(heading[1]?.length ?? 1, 3) as 1 | 2 | 3;
      const content = inlineFrom(heading[2] ?? "");
      blocks.push({
        type: "heading",
        attrs: { level },
        ...(content.length ? { content } : {}),
      });
      index++;
      continue;
    }

    if (RULE.test(line)) {
      blocks.push({ type: "horizontalRule" });
      index++;
      continue;
    }

    if (QUOTE.test(line)) {
      const body: string[] = [];
      while (index < lines.length && QUOTE.test(lines[index] ?? "")) {
        body.push((lines[index] ?? "").replace(/^ {0,3}> ?/, ""));
        index++;
      }
      const paragraphs = body
        .join("\n")
        .split(/\n\s*\n/)
        .map((part) => paragraphFrom(joinLines(part.split("\n"))))
        .filter((paragraph) => paragraph.content);
      if (paragraphs.length) {
        blocks.push({
          type: "blockquote",
          content: paragraphs as [Paragraph, ...Paragraph[]],
        });
      }
      continue;
    }

    if (listItemAt(line)) {
      const [list, next] = parseList(lines, index);
      blocks.push(list);
      index = next;
      continue;
    }

    const body: string[] = [];
    while (
      index < lines.length &&
      (lines[index] ?? "").trim() !== "" &&
      (body.length === 0 || !isBlockStart(lines[index] ?? ""))
    ) {
      body.push(lines[index] ?? "");
      index++;
    }
    blocks.push(paragraphFrom(joinLines(body)));
  }
  return blocks;
}

/**
 * Markdown as a document. Anything the format cannot hold is kept as plain
 * text, so the result is always a valid document.
 */
export function markdownToDocument(markdown: string): AtlasDocument {
  const blocks = parseBlocks(markdown);
  const parsed = parseDocument({
    version: DOCUMENT_VERSION,
    type: "doc",
    content: blocks.length ? blocks : createEmptyDocument().content,
  });
  if (parsed.ok) return parsed.document;
  // Should not happen; if it does, lose the formatting, not the words.
  const paragraphs = markdown
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map(
      (text): Paragraph => ({
        type: "paragraph",
        content: [{ type: "text", text }],
      }),
    );
  return paragraphs.length
    ? { version: DOCUMENT_VERSION, type: "doc", content: paragraphs }
    : createEmptyDocument();
}
