import { useState, useEffect, useMemo } from "react";
import { Navigate } from "react-router-dom";
import { motion } from "framer-motion";
import {
  Users,
  Clock,
  Activity,
  Search,
  Loader2,
  AlertCircle,
  ChevronRight,
  Megaphone,
  Eye,
  EyeOff,
  ArrowUpDown,
} from "lucide-react";
import { ownerCall } from "@/lib/ownerApi";
import { RelativeTime } from "@/components/common/RelativeTime";
import { OwnerLayout } from "@/components/owner/OwnerLayout";
import { useOwnerAuth } from "@/hooks/useOwnerAuth";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

interface ProfileWithActivity {
  id: string;
  email: string;
  display_name: string;
  avatar_url: string | null;
  created_at: string;
  lastSeen: string | null;
  onlineStatus: string;
  activityCount: number;
  lastActivity: string | null;
  lastActivityType: string | null;
  role: string | null;
}

type SortField = "name" | "email" | "created_at" | "lastSeen" | "activityCount";
type SortDir = "asc" | "desc";

export default function OwnerUsers() {
  const { isAuthenticated } = useOwnerAuth();
  const [profiles, setProfiles] = useState<ProfileWithActivity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedUser, setSelectedUser] = useState<ProfileWithActivity | null>(null);
  const [userActivity, setUserActivity] = useState<any[]>([]);
  const [userAnnouncements, setUserAnnouncements] = useState<any[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [sortField, setSortField] = useState<SortField>("created_at");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [statusFilter, setStatusFilter] = useState<"all" | "online" | "offline">("all");

  useEffect(() => {
    if (!isAuthenticated) return;
    loadUsers();
  }, [isAuthenticated]);

  const loadUsers = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await ownerCall<{
        profiles: any[]; lastSeen: any[]; activity: any[]; roles: { user_id: string; role: string }[];
      }>("overview");

      const lastSeenMap = new Map<string, any>();
      (res.lastSeen || []).forEach((u: any) => lastSeenMap.set(u.user_id, u));

      const roleMap = new Map<string, string>();
      (res.roles || []).forEach((r) => roleMap.set(r.user_id, r.role));

      // Count activity per user from activity_events
      const activityMap = new Map<string, { count: number; last: string; lastType: string }>();
      (res.activity || []).forEach((a: any) => {
        if (!a.actor_id) return;
        const existing = activityMap.get(a.actor_id) || { count: 0, last: a.created_at, lastType: a.action };
        existing.count++;
        if (a.created_at > existing.last) {
          existing.last = a.created_at;
          existing.lastType = a.action;
        }
        activityMap.set(a.actor_id, existing);
      });

      const mapped: ProfileWithActivity[] = (res.profiles || []).map((p: any) => {
        const ls = lastSeenMap.get(p.id);
        const act = activityMap.get(p.id);
        return {
          id: p.id,
          email: p.email,
          display_name: p.display_name || "Unknown",
          avatar_url: p.avatar_url,
          created_at: p.created_at,
          lastSeen: ls?.last_seen_at || act?.last || null,
          onlineStatus: ls?.online_status || "offline",
          activityCount: act?.count || 0,
          lastActivity: act?.last || null,
          lastActivityType: act?.lastType || null,
          role: roleMap.get(p.id) ?? null,
        };
      });

      setProfiles(mapped);
    } catch (err) {
      setError("Failed to load users");
    } finally {
      setLoading(false);
    }
  };

  const setUserRole = async (userId: string, role: "admin" | "worker" | "none") => {
    try {
      await ownerCall("set_user_role", { user_id: userId, role });
      setProfiles((prev) =>
        prev.map((p) => (p.id === userId ? { ...p, role: role === "none" ? null : role } : p))
      );
      setSelectedUser((prev) =>
        prev && prev.id === userId ? { ...prev, role: role === "none" ? null : role } : prev
      );
    } catch {
      setError("Failed to update access level");
    }
  };

  const loadUserDetail = async (userId: string) => {
    setDetailLoading(true);
    try {
      const res = await ownerCall<{ activity: any[]; announcements: any[] }>("user_detail", {
        user_id: userId,
      });

      setUserActivity(
        (res.activity || []).slice(0, 20).map((e: any) => ({
          id: e.id,
          activity_type: e.action,
          created_at: e.created_at,
          entity_type: e.entity_type,
          entity_id: e.entity_id,
        }))
      );
      setUserAnnouncements((res.announcements || []).slice(0, 10));
    } catch (err) {
      console.error("Failed to load user detail");
    } finally {
      setDetailLoading(false);
    }
  };

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir("desc");
    }
  };

  const filteredAndSorted = useMemo(() => {
    let list = [...profiles];

    // Status filter
    if (statusFilter === "online") {
      list = list.filter((p) => p.onlineStatus === "online");
    } else if (statusFilter === "offline") {
      list = list.filter((p) => p.onlineStatus !== "online");
    }

    // Search filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (p) =>
          p.display_name.toLowerCase().includes(q) ||
          p.email.toLowerCase().includes(q)
      );
    }

    // Sort
    list.sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case "name":
          cmp = a.display_name.localeCompare(b.display_name);
          break;
        case "email":
          cmp = a.email.localeCompare(b.email);
          break;
        case "created_at":
          cmp = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
          break;
        case "lastSeen": {
          const aTime = a.lastSeen ? new Date(a.lastSeen).getTime() : 0;
          const bTime = b.lastSeen ? new Date(b.lastSeen).getTime() : 0;
          cmp = aTime - bTime;
          break;
        }
        case "activityCount":
          cmp = a.activityCount - b.activityCount;
          break;
      }
      return sortDir === "asc" ? cmp : -cmp;
    });

    return list;
  }, [profiles, searchQuery, sortField, sortDir, statusFilter]);

  const onlineCount = profiles.filter((p) => p.onlineStatus === "online").length;

  if (!isAuthenticated) {
    return <Navigate to="/owner/login" replace />;
  }

  return (
    <OwnerLayout>
      <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center">
              <Users className="h-4 w-4 text-blue-400" />
            </div>
            <div>
              <h1 className="text-xl font-semibold text-white/90 tracking-tight">Users</h1>
              <p className="text-sm text-white/40 mt-0.5">
                {profiles.length} user{profiles.length !== 1 ? "s" : ""} &middot; {onlineCount} online
              </p>
            </div>
          </div>
          <button
            onClick={loadUsers}
            disabled={loading}
            className="h-9 px-4 rounded-lg bg-white/[0.04] border border-white/[0.08] text-xs text-white/40 hover:text-white/60 hover:bg-white/[0.06] transition-all flex items-center gap-2 disabled:opacity-50"
          >
            <Activity className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-16 rounded-xl bg-white/[0.03] border border-white/[0.06] animate-pulse" />
            ))}
          </div>
        ) : error ? (
          <div className="rounded-xl border border-red-500/10 bg-red-500/5 p-6 text-center">
            <AlertCircle className="h-8 w-8 text-red-400/50 mx-auto mb-3" />
            <p className="text-sm text-red-400/70">{error}</p>
            <button onClick={loadUsers} className="mt-3 text-xs text-white/40 hover:text-white/60 underline">
              Try again
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* User List */}
            <div className={cn("lg:col-span-2", selectedUser ? "hidden lg:block" : "block")}>
              <div className="rounded-xl border border-white/[0.06] bg-white/[0.02]">
                {/* Filters */}
                <div className="flex items-center gap-3 p-3 border-b border-white/[0.06] flex-wrap">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-white/20" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search by name or email..."
                      className="w-full h-9 bg-white/[0.04] border border-white/[0.08] rounded-lg pl-9 pr-3 text-xs text-white/60 placeholder:text-white/20 outline-none focus:border-emerald-500/20 transition-all"
                    />
                  </div>
                  <div className="flex items-center gap-1">
                    {(["all", "online", "offline"] as const).map((f) => (
                      <button
                        key={f}
                        onClick={() => setStatusFilter(f)}
                        className={cn(
                          "h-8 px-3 rounded-lg text-[10px] uppercase tracking-wider font-medium transition-all border",
                          statusFilter === f
                            ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                            : "bg-white/[0.02] text-white/30 border-white/[0.06] hover:text-white/50 hover:bg-white/[0.04]"
                        )}
                      >
                        {f === "all" ? "All" : f === "online" ? "Online" : "Offline"}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Column headers */}
                <div className="hidden md:flex items-center gap-4 px-5 py-2.5 border-b border-white/[0.04] text-[10px] uppercase tracking-wider text-white/20 font-medium">
                  <SortHeader label="User" field="name" current={sortField} dir={sortDir} onClick={toggleSort} className="flex-[2]" />
                  <SortHeader label="Email" field="email" current={sortField} dir={sortDir} onClick={toggleSort} className="flex-[2]" />
                  <SortHeader label="Last Seen" field="lastSeen" current={sortField} dir={sortDir} onClick={toggleSort} className="flex-1" />
                  <SortHeader label="Activity" field="activityCount" current={sortField} dir={sortDir} onClick={toggleSort} className="flex-1" />
                  <SortHeader label="Joined" field="created_at" current={sortField} dir={sortDir} onClick={toggleSort} className="flex-1" />
                  <div className="w-8" />
                </div>

                {/* User rows */}
                <div className="divide-y divide-white/[0.04] max-h-[600px] overflow-y-auto">
                  {filteredAndSorted.length === 0 ? (
                    <div className="p-8 text-center">
                      <Users className="h-6 w-6 text-white/10 mx-auto mb-2" />
                      <p className="text-xs text-white/20">No users found</p>
                    </div>
                  ) : (
                    filteredAndSorted.map((user) => (
                      <button
                        key={user.id}
                        onClick={() => {
                          setSelectedUser(user);
                          loadUserDetail(user.id);
                        }}
                        className={cn(
                          "w-full flex items-center gap-4 px-4 md:px-5 py-3 text-left hover:bg-white/[0.02] transition-colors",
                          selectedUser?.id === user.id && "bg-white/[0.03]"
                        )}
                      >
                        <div className="relative shrink-0">
                          <Avatar className="h-8 w-8">
                            {user.avatar_url && <AvatarImage src={user.avatar_url} alt={user.display_name} className="object-cover" />}
                            <AvatarFallback className="bg-gradient-to-br from-blue-500/20 to-emerald-600/10 border border-white/[0.08] text-[11px] font-semibold text-white/60">
                              {user.display_name.charAt(0).toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                          <span
                            className={cn(
                              "absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#0a0a0b]",
                              user.onlineStatus === "online" ? "bg-emerald-500" : "bg-white/20"
                            )}
                          />
                        </div>
                        <div className="flex-1 min-w-0 md:hidden">
                          <p className="text-sm font-medium text-white/70 truncate">{user.display_name}</p>
                          <p className="text-[11px] text-white/30 truncate">{user.email}</p>
                        </div>
                        <div className="hidden md:block flex-[2] min-w-0">
                          <p className="text-sm font-medium text-white/70 truncate">{user.display_name}</p>
                        </div>
                        <div className="hidden md:block flex-[2] min-w-0">
                          <p className="text-xs text-white/40 truncate">{user.email}</p>
                        </div>
                        <div className="hidden md:block flex-1">
                          {user.lastSeen ? (
                            <span className="text-xs text-white/40">
                              <RelativeTime date={user.lastSeen} />
                            </span>
                          ) : (
                            <span className="text-xs text-white/20">Never</span>
                          )}
                        </div>
                        <div className="hidden md:block flex-1">
                          <span className="text-xs text-white/40 tabular-nums">{user.activityCount}</span>
                        </div>
                        <div className="hidden md:block flex-1">
                          <span className="text-xs text-white/30">
                            <RelativeTime date={user.created_at} />
                          </span>
                        </div>
                        <ChevronRight className="h-4 w-4 text-white/20 shrink-0" />
                      </button>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* User Detail Panel */}
            {selectedUser && (
              <motion.div
                initial={{ opacity: 0, x: 8 }}
                animate={{ opacity: 1, x: 0 }}
                className={cn("lg:col-span-1", "fixed inset-0 z-40 lg:static lg:z-auto bg-[#0a0a0b] lg:bg-transparent overflow-y-auto", "lg:block")}
              >
                {/* Mobile backdrop */}
                <div className="lg:hidden fixed inset-0 bg-black/60 z-10" onClick={() => setSelectedUser(null)} />

                <div className="relative z-20 lg:z-auto h-full lg:h-auto rounded-xl border border-white/[0.06] bg-[#0d0d0e] lg:bg-white/[0.02] p-5">
                  {/* Close button */}
                  <button
                    onClick={() => setSelectedUser(null)}
                    className="lg:hidden absolute top-4 right-4 h-8 w-8 rounded-lg bg-white/[0.04] border border-white/[0.06] flex items-center justify-center text-white/40 hover:text-white/70"
                  >
                    X
                  </button>

                  {/* User profile card */}
                  <div className="flex items-center gap-3 mb-5">
                    <Avatar className="h-12 w-12 shrink-0">
                      {selectedUser.avatar_url && <AvatarImage src={selectedUser.avatar_url} alt={selectedUser.display_name} className="object-cover" />}
                      <AvatarFallback className="bg-gradient-to-br from-blue-500/20 to-emerald-600/10 border border-white/[0.08] text-sm font-semibold text-white/70">
                        {selectedUser.display_name.charAt(0).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <h2 className="text-sm font-semibold text-white/80 truncate">{selectedUser.display_name}</h2>
                      <p className="text-[11px] text-white/40 truncate">{selectedUser.email}</p>
                      <div className="flex items-center gap-2 mt-1">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 text-[10px] font-medium",
                            selectedUser.onlineStatus === "online" ? "text-emerald-400/70" : "text-white/30"
                          )}
                        >
                          <span className={cn("h-1.5 w-1.5 rounded-full", selectedUser.onlineStatus === "online" ? "bg-emerald-500" : "bg-white/10")} />
                          {selectedUser.onlineStatus === "online" ? "Online" : "Offline"}
                        </span>
                        <span className="text-[10px] text-white/20">·</span>
                        <span className="text-[10px] text-white/30">
                          Joined <RelativeTime date={selectedUser.created_at} />
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Stats */}
                  <div className="grid grid-cols-2 gap-2 mb-5">
                    <div className="rounded-lg bg-white/[0.03] border border-white/[0.06] p-3">
                      <div className="flex items-center gap-1.5 mb-1">
                        <Activity className="h-3 w-3 text-blue-400" />
                        <span className="text-[9px] uppercase tracking-wider text-white/30">Activity</span>
                      </div>
                      <p className="text-lg font-semibold text-white/70 tabular-nums">{selectedUser.activityCount}</p>
                    </div>
                    <div className="rounded-lg bg-white/[0.03] border border-white/[0.06] p-3">
                      <div className="flex items-center gap-1.5 mb-1">
                        <Clock className="h-3 w-3 text-amber-400" />
                        <span className="text-[9px] uppercase tracking-wider text-white/30">Last Seen</span>
                      </div>
                      <p className="text-sm font-semibold text-white/70">
                        {selectedUser.lastSeen ? (
                          <RelativeTime date={selectedUser.lastSeen} />
                        ) : (
                          <span className="text-white/30">Never</span>
                        )}
                      </p>
                    </div>
                  </div>

                  {/* Access level */}
                  <div className="rounded-lg bg-white/[0.03] border border-white/[0.06] p-3 mb-5">
                    <div className="flex items-center gap-1.5 mb-2">
                      <Users className="h-3 w-3 text-violet-400" />
                      <span className="text-[9px] uppercase tracking-wider text-white/30">Access Level</span>
                    </div>
                    <div className="flex gap-1.5">
                      {(["none", "worker", "admin"] as const).map((r) => {
                        const current = (selectedUser.role ?? "none") === r;
                        return (
                          <button
                            key={r}
                            onClick={() => setUserRole(selectedUser.id, r)}
                            className={cn(
                              "flex-1 rounded-md border px-2 py-1.5 text-[11px] font-medium capitalize transition-colors",
                              current
                                ? "border-violet-500/40 bg-violet-500/15 text-violet-200"
                                : "border-white/[0.06] bg-white/[0.02] text-white/40 hover:text-white/70 hover:bg-white/[0.05]"
                            )}
                          >
                            {r === "none" ? "No access" : r}
                          </button>
                        );
                      })}
                    </div>
                    <p className="mt-2 text-[10px] leading-relaxed text-white/30">
                      Only users with an access level can view or change fleet data.
                    </p>
                  </div>

                  {/* Recent Activity */}
                  <div className="mb-4">
                    <h3 className="text-[10px] uppercase tracking-wider text-white/30 font-medium mb-2 flex items-center gap-1.5">
                      <Activity className="h-3 w-3" />
                      Recent Activity
                    </h3>
                    {detailLoading ? (
                      <div className="flex items-center justify-center py-6">
                        <Loader2 className="h-4 w-4 animate-spin text-white/20" />
                      </div>
                    ) : userActivity.length === 0 ? (
                      <p className="text-xs text-white/20 text-center py-4">No activity recorded</p>
                    ) : (
                      <div className="space-y-1 max-h-[240px] overflow-y-auto">
                        {userActivity.map((a: any) => (
                          <div key={a.id} className="flex items-start gap-2 px-2 py-1.5 rounded-md hover:bg-white/[0.02]">
                            <Activity className="h-3 w-3 text-white/20 mt-0.5 shrink-0" />
                            <div className="min-w-0">
                              <p className="text-[11px] text-white/50 truncate">
                                {a.activity_type?.replace(/\./g, " ") || a.action?.replace(/\./g, " ") || "Unknown action"}
                              </p>
                              <span className="text-[9px] text-white/20">
                                <RelativeTime date={a.created_at} />
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Announcements */}
                  <div>
                    <h3 className="text-[10px] uppercase tracking-wider text-white/30 font-medium mb-2 flex items-center gap-1.5">
                      <Megaphone className="h-3 w-3" />
                      Announcements
                    </h3>
                    {detailLoading ? (
                      <div className="flex items-center justify-center py-6">
                        <Loader2 className="h-4 w-4 animate-spin text-white/20" />
                      </div>
                    ) : userAnnouncements.length === 0 ? (
                      <p className="text-xs text-white/20 text-center py-4">No announcements received</p>
                    ) : (
                      <div className="space-y-1 max-h-[200px] overflow-y-auto">
                        {userAnnouncements.map((r: any) => (
                          <div key={r.id} className="flex items-start gap-2 px-2 py-1.5 rounded-md hover:bg-white/[0.02]">
                            <div className="mt-0.5 shrink-0">
                              {r.is_read ? (
                                <Eye className="h-3 w-3 text-white/20" />
                              ) : (
                                <EyeOff className="h-3 w-3 text-amber-400/70" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-[11px] text-white/60 font-medium truncate">{r.owner_announcements?.title || "Untitled"}</p>
                              <p className="text-[9px] text-white/30 line-clamp-1">{r.owner_announcements?.message}</p>
                              <div className="flex items-center gap-2 mt-0.5">
                                <span className="text-[9px] text-white/20">
                                  <RelativeTime date={r.created_at} />
                                </span>
                                {r.is_read && (
                                  <span className="text-[9px] text-white/20">· Read</span>
                                )}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </motion.div>
            )}
          </div>
        )}
      </div>
    </OwnerLayout>
  );
}

function SortHeader({
  label,
  field,
  current,
  dir,
  onClick,
  className,
}: {
  label: string;
  field: SortField;
  current: SortField;
  dir: SortDir;
  onClick: (f: SortField) => void;
  className?: string;
}) {
  const isActive = current === field;
  return (
    <button
      onClick={() => onClick(field)}
      className={cn("flex items-center gap-1 hover:text-white/40 transition-colors", className)}
    >
      {label}
      {isActive && (
        <ArrowUpDown className={`h-3 w-3 transition-transform ${dir === "asc" ? "rotate-180" : ""}`} />
      )}
    </button>
  );
}
