import { describe, expect, it } from "vitest";
import { detectAndValidateFile, sanitizeFilename } from "../server/storage";

describe("file upload validation", () => {
  it("accepts valid PDF magic bytes", () => {
    const pdf = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj");
    const res = detectAndValidateFile("../../my notes.pdf", "application/pdf", pdf);
    expect(res.valid).toBe(true);
    if (res.valid) {
      expect(res.kind).toBe("pdf");
      expect(res.safeName).toBe("my_notes.pdf");
    }
  });

  it("rejects fake PDFs with wrong magic bytes", () => {
    const fake = Buffer.from("MZ\x90\x00not a pdf");
    const res = detectAndValidateFile("notes.pdf", "application/pdf", fake);
    expect(res.valid).toBe(false);
  });

  it("accepts valid DOCX zip signature", () => {
    const docx = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
    const res = detectAndValidateFile("lecture.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", docx);
    expect(res.valid).toBe(true);
  });

  it("rejects binary disguised as .txt and sanitizes traversal names", () => {
    const bin = Buffer.from([0x48, 0x65, 0x00, 0x6c, 0x6f]);
    expect(detectAndValidateFile("notes.txt", "text/plain", bin).valid).toBe(false);
    expect(sanitizeFilename("../../../etc/passwd")).toBe("passwd");
  });
});
