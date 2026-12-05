import type { FileAccess, StoredFile } from "@atlas/core";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

// Imported files on this Mac. Native code (src-tauri/src/files.rs) shows
// the file chooser, keeps the copies and opens them; a PDF's words are read
// here, where a file that cannot be read is simply left without words.

/** The most text kept from one PDF, for search and the assistant. */
const PDF_TEXT_LIMIT = 200_000;

async function native<Result>(
  command: string,
  args?: Record<string, unknown>,
): Promise<Result> {
  try {
    return await invoke<Result>(command, args);
  } catch (cause) {
    throw new Error(
      typeof cause === "string" ? cause : "The file could not be reached.",
    );
  }
}

async function fileUrl(storedName: string): Promise<string> {
  return convertFileSrc(await native<string>("files_path", { storedName }));
}

/** The words in a PDF, page by page; none if it cannot be read. */
async function pdfText(url: string): Promise<string> {
  try {
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
    const task = pdfjs.getDocument({ url });
    const pdf = await task.promise;
    let text = "";
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const content = await page.getTextContent();
      for (const item of content.items) {
        if ("str" in item) text += item.str + (item.hasEOL ? "\n" : "");
      }
      text += "\n";
      if (text.length >= PDF_TEXT_LIMIT) break;
    }
    await task.destroy();
    return text.trim().slice(0, PDF_TEXT_LIMIT);
  } catch {
    return "";
  }
}

export const nativeFileAccess: FileAccess = {
  async pick() {
    const picked = await native<StoredFile[]>("files_pick");
    return Promise.all(
      picked.map(async (file) => ({
        ...file,
        text:
          file.kind === "pdf"
            ? await pdfText(await fileUrl(file.storedName))
            : "",
      })),
    );
  },
  url: fileUrl,
  open: (storedName) => native("files_open", { storedName }),
  removeUnused: (keep) => native("files_remove_unused", { keep }),
};
