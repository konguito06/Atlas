import { describe, expect, test } from "vitest";
import {
  type AtlasDocument,
  createEmptyDocument,
  type Inline,
  type Mark,
  parseDocument,
} from "./document";
import { documentToMarkdown, markdownToDocument } from "./document-markdown";

const doc = (...content: AtlasDocument["content"]): AtlasDocument => ({
  version: 1,
  type: "doc",
  content,
});

type SimpleMark = Exclude<Mark["type"], "link">;

const text = (value: string, ...marks: SimpleMark[]): Inline =>
  marks.length
    ? { type: "text", text: value, marks: marks.map((type) => ({ type })) }
    : { type: "text", text: value };

const paragraph = (...content: Inline[]) => ({
  type: "paragraph" as const,
  content,
});

describe("reading Markdown", () => {
  test("headings, paragraphs, dividers and code", () => {
    expect(
      markdownToDocument(
        "# Trip\n\nBook the ferry\nand the hotel.\n\n---\n\n```js\nlet a = 1;\n```",
      ),
    ).toEqual(
      doc(
        { type: "heading", attrs: { level: 1 }, content: [text("Trip")] },
        paragraph(text("Book the ferry and the hotel.")),
        { type: "horizontalRule" },
        {
          type: "codeBlock",
          attrs: { language: "js" },
          content: [{ type: "text", text: "let a = 1;" }],
        },
      ),
    );
  });

  test("marks, including ones inside others", () => {
    expect(
      markdownToDocument(
        "**bold *and italic*** then ~~gone~~, <u>under</u>, `x*y` and _also_",
      ).content,
    ).toEqual([
      paragraph(
        text("bold ", "bold"),
        text("and italic", "bold", "italic"),
        text(" then "),
        text("gone", "strike"),
        text(", "),
        text("under", "underline"),
        text(", "),
        text("x*y", "code"),
        text(" and "),
        text("also", "italic"),
      ),
    ]);
  });

  test("links, but only safe ones", () => {
    expect(
      markdownToDocument("[site](https://example.com) [bad](javascript:x)")
        .content,
    ).toEqual([
      paragraph(
        {
          type: "text",
          text: "site",
          marks: [{ type: "link", attrs: { href: "https://example.com" } }],
        },
        text(" [bad](javascript:x)"),
      ),
    ]);
  });

  test("snake_case and stray symbols stay as they are", () => {
    expect(markdownToDocument("my_file_name costs 2 * 3").content).toEqual([
      paragraph(text("my_file_name costs 2 * 3")),
    ]);
  });

  test("lists of each kind, nested", () => {
    expect(
      markdownToDocument(
        "- Pack\n  1. Passport\n  2. Tickets\n- Leave\n\n3. Third\n\n- [x] Done\n- [ ] Not yet",
      ).content,
    ).toEqual([
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [
              paragraph(text("Pack")),
              {
                type: "orderedList",
                content: [
                  { type: "listItem", content: [paragraph(text("Passport"))] },
                  { type: "listItem", content: [paragraph(text("Tickets"))] },
                ],
              },
            ],
          },
          { type: "listItem", content: [paragraph(text("Leave"))] },
        ],
      },
      {
        type: "orderedList",
        attrs: { start: 3 },
        content: [{ type: "listItem", content: [paragraph(text("Third"))] }],
      },
      {
        type: "taskList",
        content: [
          {
            type: "taskItem",
            attrs: { checked: true },
            content: [paragraph(text("Done"))],
          },
          {
            type: "taskItem",
            attrs: { checked: false },
            content: [paragraph(text("Not yet"))],
          },
        ],
      },
    ]);
  });

  test("quotes and line breaks", () => {
    expect(
      markdownToDocument("> First\\\n> line\n>\n> Second").content,
    ).toEqual([
      {
        type: "blockquote",
        content: [
          {
            type: "paragraph",
            content: [text("First"), { type: "hardBreak" }, text("line")],
          },
          paragraph(text("Second")),
        ],
      },
    ]);
  });

  test("nothing at all is the empty document", () => {
    expect(markdownToDocument("  \n\n")).toEqual(createEmptyDocument());
  });
});

describe("writing Markdown", () => {
  const rich = doc(
    { type: "heading", attrs: { level: 2 }, content: [text("Plan")] },
    paragraph(
      text("Read "),
      text("chapter *3*", "bold"),
      text(" and ", "bold", "italic"),
      text("code()", "code"),
    ),
    {
      type: "blockquote",
      content: [
        {
          type: "paragraph",
          content: [text("a"), { type: "hardBreak" }, text("b")],
        },
      ],
    },
    {
      type: "taskList",
      content: [
        {
          type: "taskItem",
          attrs: { checked: true },
          content: [
            paragraph(text("Outer")),
            {
              type: "bulletList",
              content: [
                { type: "listItem", content: [paragraph(text("Inner"))] },
              ],
            },
          ],
        },
      ],
    },
    {
      type: "orderedList",
      attrs: { start: 4 },
      content: [{ type: "listItem", content: [paragraph(text("Four"))] }],
    },
    {
      type: "codeBlock",
      attrs: { language: null },
      content: [{ type: "text", text: "x = 1" }],
    },
    { type: "horizontalRule" },
  );

  test("reads naturally", () => {
    expect(documentToMarkdown(rich)).toBe(
      [
        "## Plan",
        "Read **chapter \\*3\\** and ***`code()`",
        "> a\\\n> b",
        "- [x] Outer\n      - Inner",
        "4. Four",
        "```\nx = 1\n```",
        "---",
      ].join("\n\n"),
    );
  });

  test("comes back as the same document", () => {
    const back = markdownToDocument(documentToMarkdown(rich));
    expect(back).toEqual(rich);
    expect(parseDocument(back).ok).toBe(true);
  });

  test("the empty document is no text", () => {
    expect(documentToMarkdown(createEmptyDocument())).toBe("");
  });
});
