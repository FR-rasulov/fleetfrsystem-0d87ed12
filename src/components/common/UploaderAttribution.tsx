import { UserBadge } from "@/components/profile/UserBadge";
import { RelativeTime } from "@/components/common/RelativeTime";
import type { ActorSnapshot } from "@/lib/activity";

export function UploaderAttribution({
  actor,
  uploadedAt,
}: {
  actor?: ActorSnapshot | null;
  uploadedAt?: string | Date;
}) {
  if (!actor && !uploadedAt) return null;
  return (
    <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground mt-0.5">
      {actor && <UserBadge actor={actor} size="xs" />}
      {uploadedAt && (
        <>
          <span>•</span>
          <RelativeTime date={uploadedAt} />
        </>
      )}
    </div>
  );
}
