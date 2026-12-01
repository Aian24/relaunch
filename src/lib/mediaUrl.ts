export function toPlayableMediaUrl(url?: string | null): string {
  if (!url) return "";
  if (url.startsWith("s3://")) {
    return `/api/studio/media?ref=${encodeURIComponent(url)}`;
  }
  return url;
}

