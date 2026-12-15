import { filesApi } from "./files";

/* ============================================================
 * getPresignedUrl — module-cached 60s presigned URL helper.
 * ============================================================ */

const signedUrlCache: Record<string, { url: string; expiresAt: number }> = {};

export async function getPresignedUrl(fileKey: string): Promise<string> {
  if (signedUrlCache[fileKey]) {
    if (signedUrlCache[fileKey].expiresAt < Date.now()) {
      delete signedUrlCache[fileKey];
    } else {
      return signedUrlCache[fileKey].url;
    }
  }
  const response = await filesApi.download(fileKey);
  const json = await response.json();
  signedUrlCache[fileKey] = {
    url: json.url,
    expiresAt: Date.now() + 60 * 1000,
  };
  return json.url;
}
