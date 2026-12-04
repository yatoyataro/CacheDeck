import type { SupportedUploadKind } from "../storage.js";
import { AppError } from "../logger.js";

export interface ExtractedDocument {
  text: string;
  charCount: number;
  pageCount?: number;
  chunks: string[];
}

/**
 * Clean raw extracted document text:
 * - Normalize line endings
 * - Fix hyphenated line breaks ("algo-\nrithm" -> "algorithm")
 * - Strip standalone page numbers ("Page 1", "1 / 12", "- 4 -")
 * - Strip repeated short header/footer lines appearing across many pages
 * - Collapse excessive blank lines
 */
export function cleanExtractedText(raw: string): string {
  let text = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  // Repair hyphenated line breaks across lines
  text = text.replace(/([a-zA-Z])-\n([a-zA-Z])/g, "$1$2");

  const lines = text.split("\n");
  const freq = new Map<string, number>();
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length >= 3 && trimmed.length <= 55 && !/[.!?]$/.test(trimmed)) {
      freq.set(trimmed, (freq.get(trimmed) || 0) + 1);
    }
  }

  const cleanedLines = lines.filter((line) => {
    const trimmed = line.trim();
    if (!trimmed) return true;
    // Standalone page numbers
    if (/^(page\s*)?\d+(\s*(of|\/)\s*\d+)?$/i.test(trimmed)) return false;
    if (/^[-–—]\s*\d+\s*[-–—]$/.test(trimmed)) return false;
    // Repeated header/footer appearing >= 5 times
    if ((freq.get(trimmed) || 0) >= 5 && trimmed.length <= 55) return false;
    return true;
  });

  return cleanedLines
    .join("\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

/**
 * Split long documents into balanced, section-aware chunks with small overlap
 * so long textbooks or lecture decks are covered evenly without silent truncation.
 */
export function chunkDocumentText(
  text: string,
  maxChunkChars = 22000,
  maxChunks = 4
): string[] {
  const clean = text.trim();
  if (!clean) return [];
  if (clean.length <= maxChunkChars) return [clean];

  // Split on markdown headings or double newlines
  const blocks = clean.split(/\n(?=#{1,4}\s)|\n\n+/);
  const chunks: string[] = [];
  let current = "";

  for (const block of blocks) {
    const candidate = current ? `${current}\n\n${block}` : block;
    if (candidate.length <= maxChunkChars) {
      current = candidate;
    } else {
      if (current) {
        chunks.push(current);
        if (chunks.length >= maxChunks) break;
        // Carry small overlap (last ~400 chars) for continuity
        const overlap = current.slice(-400);
        current = `${overlap}\n\n${block}`.slice(0, maxChunkChars);
      } else {
        chunks.push(block.slice(0, maxChunkChars));
        if (chunks.length >= maxChunks) break;
        current = "";
      }
    }
  }

  if (current && chunks.length < maxChunks) {
    chunks.push(current);
  }

  return chunks;
}

export async function extractTextFromBuffer(
  buffer: Buffer,
  kind: SupportedUploadKind
): Promise<ExtractedDocument> {
  let rawText = "";
  let pageCount: number | undefined;

  if (kind === "pdf") {
    try {
      const { extractText, getDocumentProxy } = await import("unpdf");
      const pdf = await getDocumentProxy(new Uint8Array(buffer));
      const { totalPages, text: extractedText } = await extractText(pdf, { mergePages: true });
      rawText = extractedText || "";
      pageCount = totalPages;
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError(
        "Failed to read PDF file. It may be corrupted, encrypted, or password-protected.",
        422,
        "PDF_PARSE_ERROR",
        "text_extract",
        false
      );
    }
  } else if (kind === "docx") {
    try {
      const mammoth = await import("mammoth");
      const result = await mammoth.extractRawText({ buffer });
      rawText = result.value || "";
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError(
        "Failed to read DOCX file. Please verify the document is not corrupted.",
        422,
        "DOCX_PARSE_ERROR",
        "text_extract",
        false
      );
    }
  } else {
    rawText = buffer.toString("utf8");
  }

  const text = cleanExtractedText(rawText);
  if (text.replace(/\s+/g, "").length < 50) {
    throw new AppError(
      "Could not extract enough readable text from this file (minimum 50 characters). If this is a scanned image PDF, please run OCR or paste your notes directly.",
      422,
      "UNREADABLE_DOCUMENT",
      "text_extract",
      false
    );
  }

  const chunks = chunkDocumentText(text);
  return {
    text,
    charCount: text.length,
    pageCount,
    chunks,
  };
}
