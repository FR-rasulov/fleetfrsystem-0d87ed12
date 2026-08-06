// File-handling utilities. ALL new uploads go through Supabase Storage
// (lib/storage.ts) which returns signed URLs for authenticated access.
// These helpers distinguish those modern signed URLs from legacy data:/blob:
// URLs that older records may still hold, and route opening/downloading correctly.

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export function detectFileType(file: File): 'image' | 'video' | 'file' {
  const mimeType = file?.type || '';
  if (mimeType.startsWith('image')) return 'image';
  if (mimeType.startsWith('video')) return 'video';
  return 'file';
}

/** True if URL is a real fetchable HTTP(S) URL (Supabase public URL etc.). */
export function isHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

/**
 * Detect file kind from mime-type first, then fall back to URL/filename.
 */
export type FileKind = 'image' | 'video' | 'pdf' | 'other';
export function getFileType(input: string | { url?: string; name?: string; mimeType?: string; type?: string }): FileKind {
  const mimeType = (typeof input === 'string' ? '' : (input.mimeType || input.type || '')).toLowerCase();
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType.startsWith('video/')) return 'video';
  if (mimeType === 'application/pdf') return 'pdf';

  const urlOrName = typeof input === 'string'
    ? input
    : (input.url || input.name || '');
  const clean = urlOrName.split('?')[0].split('#')[0];
  const ext = clean.split('.').pop()?.toLowerCase();
  if (!ext) return 'other';
  if (['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg', 'avif', 'heic'].includes(ext)) return 'image';
  if (['mp4', 'webm', 'mov', 'm4v', 'mkv'].includes(ext)) return 'video';
  if (ext === 'pdf') return 'pdf';
  return 'other';
}

/** True if URL is a legacy unsupported scheme (data:, blob:). */
export function isLegacyUrl(url: string): boolean {
  return /^(data:|blob:)/i.test(url);
}

/**
 * Open a file URL in a new tab. For http(s) Supabase URLs this is a clean
 * window.open — no download attribute, no transformation. For legacy
 * data:/blob: URLs (blocked by modern browsers) we fall back to a forced
 * download so the user can still access the file.
 */
export function openInNewTab(url: string, filename?: string) {
  if (isLegacyUrl(url)) {
    triggerDownload(url, filename || 'file');
    return;
  }
  const win = window.open(url, '_blank', 'noopener,noreferrer');
  if (win) return;
  // Popup blocked — try blank-then-redirect (Chrome/Brave workaround).
  const blank = window.open();
  if (blank) {
    blank.opener = null;
    blank.location.href = url;
  }
}

/**
 * Force a real download. Fetches as blob and uses an object URL so the
 * browser triggers the download dialog instead of navigating away.
 */
export async function triggerDownload(url: string, filename: string) {
  try {
    const res = await fetch(url, { mode: 'cors' });
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = filename || 'download';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  } catch {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || 'download';
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
}

/**
 * Build descriptive alt text for an attachment image.
 * Strips the file extension and normalizes separators so screen readers
 * and search engines get a readable description instead of a raw filename.
 */
export function attachmentAlt(name?: string | null, context?: string): string {
  const base = (name || '')
    .replace(/\.[a-z0-9]{1,5}$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const label = base || 'Attachment';
  return context ? `${label} — ${context}` : `${label} attachment preview`;
}
