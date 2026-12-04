import crypto from "node:crypto";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { getEnv } from "./env.js";

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024; // 20 MB

export type SupportedUploadKind = "pdf" | "docx" | "txt" | "md";

const ALLOWED_EXTENSIONS: Record<string, SupportedUploadKind> = {
  ".pdf": "pdf",
  ".docx": "docx",
  ".txt": "txt",
  ".md": "md",
};

const ALLOWED_MIMES: Record<string, SupportedUploadKind> = {
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "text/plain": "txt",
  "text/markdown": "md",
  "text/x-markdown": "md",
};

let cachedS3: S3Client | null = null;

export function getS3Client(): S3Client {
  if (cachedS3) return cachedS3;
  const env = getEnv();
  if (!env.s3Endpoint || !env.s3AccessKeyId || !env.s3SecretAccessKey) {
    throw new Error("Neon Object Storage credentials are not configured");
  }
  cachedS3 = new S3Client({
    region: env.s3Region,
    endpoint: env.s3Endpoint,
    forcePathStyle: true,
    credentials: {
      accessKeyId: env.s3AccessKeyId,
      secretAccessKey: env.s3SecretAccessKey,
    },
  });
  return cachedS3;
}

export function sanitizeFilename(name: string): string {
  const base = name.split(/[/\\]/).pop() || "document";
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^\.+/, "");
  return cleaned.slice(0, 120) || "document";
}

export function detectAndValidateFile(
  fileName: string,
  mimeType: string,
  buffer: Buffer
): { valid: true; kind: SupportedUploadKind; safeName: string } | { valid: false; error: string } {
  if (buffer.length === 0) {
    return { valid: false, error: "Uploaded file is empty." };
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    return { valid: false, error: "File exceeds the 20 MB maximum size limit." };
  }

  const lower = fileName.toLowerCase();
  const extMatch = Object.keys(ALLOWED_EXTENSIONS).find((ext) => lower.endsWith(ext));
  const kind = extMatch ? ALLOWED_EXTENSIONS[extMatch] : ALLOWED_MIMES[mimeType];

  if (!kind) {
    return {
      valid: false,
      error: "Unsupported file type. Please upload a PDF, DOCX, TXT, or Markdown (.md) file.",
    };
  }

  // Magic-byte verification
  if (kind === "pdf") {
    const header = buffer.subarray(0, 5).toString("ascii");
    if (header !== "%PDF-") {
      return { valid: false, error: "Invalid PDF file signature." };
    }
  } else if (kind === "docx") {
    // DOCX is a ZIP container starting with PK\x03\x04
    if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b || buffer[2] !== 0x03 || buffer[3] !== 0x04) {
      return { valid: false, error: "Invalid DOCX file signature." };
    }
  } else {
    // Plain text / markdown: reject binary files containing NUL bytes
    const sample = buffer.subarray(0, Math.min(buffer.length, 4096));
    if (sample.includes(0x00)) {
      return { valid: false, error: "Text file appears to contain binary data." };
    }
  }

  return {
    valid: true,
    kind,
    safeName: sanitizeFilename(fileName),
  };
}

export function buildStorageKey(userId: string, safeName: string): string {
  const safeUser = userId.replace(/[^a-zA-Z0-9_-]/g, "_");
  return `uploads/${safeUser}/${crypto.randomUUID()}-${safeName}`;
}

export async function uploadBufferToStorage(key: string, buffer: Buffer, contentType: string): Promise<void> {
  const { s3Bucket } = getEnv();
  const s3 = getS3Client();
  await s3.send(
    new PutObjectCommand({
      Bucket: s3Bucket,
      Key: key,
      Body: buffer,
      ContentType: contentType,
    })
  );
}

export async function downloadBufferFromStorage(key: string): Promise<Buffer> {
  const { s3Bucket } = getEnv();
  const s3 = getS3Client();
  const response = await s3.send(
    new GetObjectCommand({
      Bucket: s3Bucket,
      Key: key,
    })
  );
  if (!response.Body) {
    throw new Error("Empty body returned from Neon Object Storage");
  }
  const bytes = await response.Body.transformToByteArray();
  return Buffer.from(bytes);
}

export async function deleteFromStorage(key: string): Promise<void> {
  const { s3Bucket } = getEnv();
  const s3 = getS3Client();
  await s3.send(
    new DeleteObjectCommand({
      Bucket: s3Bucket,
      Key: key,
    })
  );
}
