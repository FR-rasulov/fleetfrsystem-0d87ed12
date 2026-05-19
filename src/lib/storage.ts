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
  const { data } = supabase.storage.from('attachments').getPublicUrl(path);
  return { url: data.publicUrl, path, name: file.name, type: detectFileType(file), mimeType: file.type || '' };
}

export async function deleteFile(path: string): Promise<void> {
  if (!path) return;
  await supabase.storage.from('attachments').remove([path]);
}
