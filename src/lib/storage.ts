import { supabase } from '@/integrations/supabase/client';
import { detectFileType } from './fileUtils';

export type StorageScope = 'vehicles' | 'companies' | 'cases' | 'shops' | 'profiles';

export interface UploadedFile {
  url: string;
  path: string;
  name: string;
  type: 'image' | 'video' | 'file';
  mimeType: string;
}

/**
 * Upload a file to the public `attachments` bucket and return a permanent
 * public URL. Files persist across refresh and devices.
 */
export async function uploadFile(scope: StorageScope, ownerId: string, file: File): Promise<UploadedFile> {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const path = `${scope}/${ownerId}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${safeName}`;
  const { error } = await supabase.storage.from('attachments').upload(path, file, {
    cacheControl: '3600',
    upsert: false,
    contentType: file.type || undefined,
  });
  if (error) throw error;
  // Private bucket: use signed URL instead of public URL for authenticated access
  const { data: signed } = await supabase.storage.from('attachments').createSignedUrl(path, 60 * 60 * 24 * 365); // 1 year
  return { url: signed?.signedUrl || '', path, name: file.name, type: detectFileType(file), mimeType: file.type || '' };
}

export async function deleteFile(path: string): Promise<void> {
  if (!path) return;
  await supabase.storage.from('attachments').remove([path]);
}

/**
 * Resolve a displayable URL for an attachment record.
 * If a `storagePath` exists, always generate a fresh signed URL (handles both
 * new uploads that already have signed URLs AND legacy uploads with public URLs
 * that will break after the bucket is made private).
 * Falls back to the stored `url` field if no storage path exists.
 */
export async function resolveAttachmentUrl(attachment: {
  url: string;
  storagePath?: string | null;
  storage_path?: string | null;
}): Promise<string> {
  const path = attachment.storagePath || attachment.storage_path;
  if (path) {
    try {
      const { data } = await supabase.storage.from('attachments').createSignedUrl(path, 60 * 60 * 24 * 365); // 1 year
      if (data?.signedUrl) return data.signedUrl;
    } catch {
      // fall through to stored url
    }
  }
  return attachment.url;
}

/**
 * Generate a fresh signed URL for an existing storage path.
 * Used for legacy files that were uploaded before bucket was made private.
 * Returns the signed URL, or undefined if the path is empty.
 */
export async function getSignedUrl(path: string | null | undefined): Promise<string | undefined> {
  if (!path) return undefined;
  try {
    const { data } = await supabase.storage.from('attachments').createSignedUrl(path, 60 * 60); // 1 hour
    return data?.signedUrl;
  } catch {
    return undefined;
  }
}
