import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ownerCall } from "@/lib/ownerApi";
import { useOwnerAuth } from "@/hooks/useOwnerAuth";

/**
 * Shared owner-portal data.
 *
 * Queries live at the persistent owner layout route, so navigating between
 * Dashboard / Users / Requests / Announcements reads the React Query cache
 * instantly (no remount, no skeleton, no duplicate `overview` call). React
 * Query revalidates in the background and keeps the cache pinned to the
 * signed-in owner via the owner id in every query key.
 */

export interface OwnerProfile {
  id: string;
  email: string;
  display_name: string;
  avatar_url: string | null;
  created_at: string;
}

export interface OwnerLastSeen {
  user_id: string;
  last_seen_at: string;
  online_status: string;
}

export interface OwnerActivityEvent {
  id: string;
  actor_id: string | null;
  actor_snapshot: { displayName?: string } | null;
  action: string;
  entity_type: string;
  entity_id: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface OwnerCaseSummary {
  id: string;
  category: string | null;
  open_date: string | null;
  done_date: string | null;
  status_id: string | null;
}

export interface OwnerPaymentSummary {
  amount: number | null;
  paid_amount: number | null;
  savings_amount: number | null;
  created_at: string;
}

export interface OwnerShopSummary {
  id: string;
  status: string | null;
}

export interface OwnerOverview {
  profiles: OwnerProfile[];
  lastSeen: OwnerLastSeen[];
  activity: OwnerActivityEvent[];
  cases: OwnerCaseSummary[];
  vehicles: { id: string }[];
  companies: { id: string }[];
  shops: OwnerShopSummary[];
  payments: OwnerPaymentSummary[];
  roles: { user_id: string; role: string }[];
  company?: { id: string; name: string; slug: string } | null;
}

export type AccessRequestStatus = "pending" | "approved" | "denied";

export interface OwnerAccessRequest {
  user_id: string;
  email: string;
  display_name: string;
  auth_provider: string;
  status: AccessRequestStatus;
  decided_at: string | null;
  created_at: string;
  company_id?: string | null;
}

export interface OwnerAnnouncement {
  id: string;
  title: string;
  message: string;
  send_to_all: boolean;
  created_at: string;
  recipient_count?: number;
}

export interface OwnerAnnouncementsData {
  profiles: Pick<OwnerProfile, "id" | "email" | "display_name">[];
  announcements: OwnerAnnouncement[];
}

/** Root key used to clear the whole cache when the owner signs out. */
export const OWNER_QUERY_ROOT = ["owner"] as const;

export const ownerQueryKeys = {
  root: OWNER_QUERY_ROOT,
  overview: (ownerId: string | null) => ["owner", "overview", ownerId] as const,
  requests: (ownerId: string | null) => ["owner", "requests", ownerId] as const,
  announcements: (ownerId: string | null) => ["owner", "announcements", ownerId] as const,
};

function useOwnerScopeId(): string | null {
  return useOwnerAuth().ownerId;
}

/** Tenant-scoped system overview (profiles, fleet, cases, payments, activity). */
export function useOwnerOverview() {
  const ownerId = useOwnerScopeId();
  return useQuery({
    queryKey: ownerQueryKeys.overview(ownerId),
    queryFn: () => ownerCall<OwnerOverview>("overview"),
    enabled: !!ownerId,
    // Cached data opens instantly; the background refresh keeps KPIs current.
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}

/** Worker access requests for the owner's tenant. */
export function useOwnerRequests() {
  const ownerId = useOwnerScopeId();
  return useQuery({
    queryKey: ownerQueryKeys.requests(ownerId),
    queryFn: () => ownerCall<{ requests: OwnerAccessRequest[] }>("access_requests"),
    enabled: !!ownerId,
    staleTime: 5_000,
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
  });
}

/** Tenant worker directory + sent announcements. */
export function useOwnerAnnouncements() {
  const ownerId = useOwnerScopeId();
  return useQuery({
    queryKey: ownerQueryKeys.announcements(ownerId),
    queryFn: () => ownerCall<OwnerAnnouncementsData>("announcements"),
    enabled: !!ownerId,
    staleTime: 30_000,
    refetchInterval: 120_000,
    refetchOnWindowFocus: true,
  });
}

/** Approve / deny a request with an instant cache patch. */
export function useDecideAccessRequest() {
  const queryClient = useQueryClient();
  const ownerId = useOwnerScopeId();

  return useMutation({
    mutationFn: ({ userId, decision }: { userId: string; decision: "approve" | "deny" }) =>
      ownerCall("decide_access_request", { user_id: userId, decision }),
    onSuccess: (_result, variables) => {
      const status: AccessRequestStatus =
        variables.decision === "approve" ? "approved" : "denied";
      queryClient.setQueryData<{ requests: OwnerAccessRequest[] }>(
        ownerQueryKeys.requests(ownerId),
        (old) =>
          old
            ? {
                ...old,
                requests: old.requests.map((request) =>
                  request.user_id === variables.userId
                    ? { ...request, status, decided_at: new Date().toISOString() }
                    : request,
                ),
              }
            : old,
      );
      // Worker counts on the dashboard change too.
      void queryClient.invalidateQueries({
        queryKey: ownerQueryKeys.overview(ownerId),
      });
    },
  });
}

/** Persist a user's access level and patch the cached role map. */
export function useSetOwnerUserRole() {
  const queryClient = useQueryClient();
  const ownerId = useOwnerScopeId();

  return useMutation({
    mutationFn: ({
      userId,
      role,
    }: {
      userId: string;
      role: "admin" | "worker" | "none";
    }) => ownerCall("set_user_role", { user_id: userId, role }),
    onSuccess: (_result, variables) => {
      queryClient.setQueryData<OwnerOverview>(
        ownerQueryKeys.overview(ownerId),
        (old) =>
          old
            ? {
                ...old,
                roles:
                  variables.role === "none"
                    ? old.roles.filter((r) => r.user_id !== variables.userId)
                    : [
                        ...old.roles.filter((r) => r.user_id !== variables.userId),
                        { user_id: variables.userId, role: variables.role },
                      ],
              }
            : old,
      );
      void queryClient.invalidateQueries({ queryKey: ownerQueryKeys.announcements(ownerId) });
    },
  });
}
