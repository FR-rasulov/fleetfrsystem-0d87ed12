import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { uploadFile, deleteFile, resolveAttachmentUrl, type StorageScope } from '@/lib/storage';

export type EntityType = 'vehicle' | 'company' | 'case';

export interface DBAttachment {
  id: string;
  entity_type: EntityType;
  entity_id: string;
  name: string;
  description: string | null;
  url: string;
  storage_path: string | null;
  file_type: 'image' | 'video' | 'file';
  created_at: string;
}

const scopeOf = (t: EntityType): StorageScope =>
  t === 'vehicle' ? 'vehicles' : t === 'company' ? 'companies' : 'cases';

/**
 * Hook: load + manage attachments for a single entity (vehicle/company/case).
 * Source of truth = Supabase `attachments` table.
 */
export function useAttachments(entityType: EntityType, entityId: string | null) {
  const [items, setItems] = useState<DBAttachment[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    if (!entityId) { setItems([]); return; }
    setLoading(true); setError(null);
    const { data, error } = await supabase
      .from('attachments')
      .select('*')
      .eq('entity_type', entityType)
      .eq('entity_id', entityId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false });
    if (error) {
      setError(error.message);
    } else {
      const rows = (data || []) as DBAttachment[];
      // Resolve all URLs in parallel — generates signed URLs for any attachment
      // with a storage_path, ensuring legacy public URLs work after bucket privacy change.
      const resolved = await Promise.all(
        rows.map(async (att) => ({
          ...att,
          url: await resolveAttachmentUrl(att),
        }))
      );
      setItems(resolved);
    }
    setLoading(false);
  }, [entityType, entityId]);

  useEffect(() => { refetch(); }, [refetch]);

  /** Upload a file to storage and insert metadata row, then refetch. */
  const upload = useCallback(async (file: File, description?: string) => {
    if (!entityId) throw new Error('entityId required');
    const u = await uploadFile(scopeOf(entityType), entityId, file);
    const { error } = await supabase.from('attachments').insert({
      entity_type: entityType,
      entity_id: entityId,
      name: u.name,
      url: u.url,
      storage_path: u.path,
      file_type: u.type,
      description: description || null,
    });
    if (error) throw error;
    await refetch();
  }, [entityType, entityId, refetch]);

  const update = useCallback(async (id: string, patch: Partial<Pick<DBAttachment, 'name' | 'description'>>) => {
    const { error } = await supabase.from('attachments').update(patch).eq('id', id);
    if (error) throw error;
    await refetch();
  }, [refetch]);

  /** Replace file: upload new, swap row, delete old storage object. */
  const replace = useCallback(async (id: string, file: File) => {
    if (!entityId) throw new Error('entityId required');
    const old = items.find(i => i.id === id);
    const u = await uploadFile(scopeOf(entityType), entityId, file);
    const { error } = await supabase.from('attachments').update({
      name: u.name, url: u.url, storage_path: u.path, file_type: u.type,
    }).eq('id', id);
    if (error) throw error;
    if (old?.storage_path) await deleteFile(old.storage_path);
    await refetch();
  }, [entityType, entityId, items, refetch]);

  const remove = useCallback(async (id: string) => {
    // Soft delete: the row moves to the Bin and the storage file is kept
    // so the attachment can be restored. Permanent purge happens in the Bin.
    const { error } = await supabase
      .from('attachments')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id);
    if (error) throw error;
    await refetch();
  }, [refetch]);

  return { items, loading, error, refetch, upload, update, replace, remove };
}
