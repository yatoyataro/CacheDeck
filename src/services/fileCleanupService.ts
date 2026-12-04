import { apiFetch } from "@/lib/api";

export async function cleanupOldUploadedFiles(): Promise<{
  deletedCount: number;
  errors: string[];
}> {
  return apiFetch("/api/cleanup/files", { method: "POST" });
}
