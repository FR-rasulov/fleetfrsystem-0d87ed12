import { useCallback, useEffect, useRef, useState } from "react";
import { v4 as uuid } from "uuid";
import { uploadFile, type StorageScope, type UploadedFile } from "@/lib/storage";
import { toast } from "@/hooks/use-toast";
import { logActivity } from "@/lib/activity";

export interface PendingUpload {
  id: string;
  name: string;
  size: number;
  progress: number;
}

export interface PremiumUploadResult extends UploadedFile {
  size: number;
}

interface Options {
  scope: StorageScope;
  ownerId: string | (() => string);
  onUploaded: (file: PremiumUploadResult) => void;
  /** Entity type for audit attribution (e.g. 'vehicle', 'shop', 'company'). Falls back to scope. */
  entityType?: string;
}

/**
 * Centralized premium upload UX:
 * - Skeleton placeholders w/ animated progress
 * - Non-blocking parallel uploads
 * - Toast on failure
 * Reused everywhere (Shops, Cases, Companies, Vehicles, Inspections, Files).
 */
export function usePremiumUploads({ scope, ownerId, onUploaded, entityType }: Options) {
  const [pendingUploads, setPendingUploads] = useState<PendingUpload[]>([]);
  const intervalsRef = useRef<Record<string, ReturnType<typeof setInterval>>>({});

  useEffect(() => () => {
    Object.values(intervalsRef.current).forEach(clearInterval);
  }, []);

  const upload = useCallback(async (files: File[] | FileList | null) => {
    const list = files ? Array.from(files as ArrayLike<File>) : [];
    if (!list.length) return;
    const id = typeof ownerId === "function" ? ownerId() : ownerId;

    const pending: PendingUpload[] = list.map((f) => ({
      id: uuid(),
      name: f.name,
      size: f.size,
      progress: 8,
    }));
    setPendingUploads((prev) => [...prev, ...pending]);

    pending.forEach((p) => {
      intervalsRef.current[p.id] = setInterval(() => {
        setPendingUploads((prev) =>
          prev.map((x) =>
            x.id === p.id && x.progress < 90
              ? { ...x, progress: Math.min(90, x.progress + Math.random() * 12) }
              : x,
          ),
        );
      }, 220);
    });

    await Promise.all(
      list.map(async (file, i) => {
        const pid = pending[i].id;
        try {
          const u = await uploadFile(scope, id, file);
          clearInterval(intervalsRef.current[pid]);
          delete intervalsRef.current[pid];
          setPendingUploads((prev) =>
            prev.map((x) => (x.id === pid ? { ...x, progress: 100 } : x)),
          );
          onUploaded({ ...u, size: file.size });
          logActivity({
            action: "file.uploaded",
            entityType: entityType ?? scope,
            entityId: id,
            metadata: { fileName: file.name, size: file.size, mimeType: file.type, url: u.url },
          });
          setTimeout(() => {
            setPendingUploads((prev) => prev.filter((x) => x.id !== pid));
          }, 350);
        } catch (err) {
          clearInterval(intervalsRef.current[pid]);
          delete intervalsRef.current[pid];
          console.error("Upload failed", err);
          toast({
            title: "Upload failed",
            description: file.name,
            variant: "destructive",
          });
          setPendingUploads((prev) => prev.filter((x) => x.id !== pid));
        }
      }),
    );
  }, [scope, ownerId, onUploaded, entityType]);

  return { pendingUploads, upload, uploading: pendingUploads.length > 0 };
}
