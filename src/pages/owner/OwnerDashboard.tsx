import { useEffect, useState, useMemo } from "react";
import { Navigate } from "react-router-dom";
import { motion } from "framer-motion";
import {
  Users,
  UserCheck,
  UserX,
  Activity,
  TrendingUp,
  Wrench,
  Building2,
  Truck,
  FolderOpen,
  AlertCircle,
  CheckCircle2,
  Search,
  Zap,
  Flame,
  Timer,
  Hash,
  DollarSign,
  ExternalLink,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { RelativeTime } from "@/components/common/RelativeTime";
import { OwnerLayout } from "@/components/owner/OwnerLayout";
import { useOwnerAuth } from "@/hooks/useOwnerAuth";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

interface UserLastSeen {
  user_id: string;
  last_seen_at: string;
  online_status: string;
}

interface UserActivityLog {
  id: string;
  user_id: string | null;
  user_name: string | null;
  activity_type: string;
  entity_type: string | null;
  entity_id: string | null;
  message: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

interface ProfileSummary {
  id: string;
  email: string;
  display_name: string;
  created_at: string;
  avatar_url?: string | null;
}

interface DashboardStats {
  totalUsers: number;
  activeUsers: number;
  inactiveUsers: number;
  recentlyActive: number;
  totalCases: number;
  openCases: number;
  completedCases: number;
  totalVehicles: number;
  totalCompanies: number;
  totalShops: number;
  totalPaymentsThisMonth: number;
  totalPaidThisMonth: number;
  totalSavedThisMonth: number;
  avgCompletionTime: string;
  mostCommonCategory: { name: string; count: number } | null;
  shopCounts: number;
  activeShopCount: number;
}

const defaultStats: DashboardStats = {
  totalUsers: 0, activeUsers: 0, inactiveUsers: 0, recentlyActive: 0,
  totalCases: 0, openCases: 0, completedCases: 0,
  totalVehicles: 0, totalCompanies: 0, totalShops: 0,
  totalPaymentsThisMonth: 0, totalPaidThisMonth: 0, totalSavedThisMonth: 0,
  avgCompletionTime: "—", mostCommonCategory: null,
  shopCounts: 0, activeShopCount: 0,
};

export default function OwnerDashboard() {
  const { isAuthenticated } = useOwnerAuth();
  const [profiles, setProfiles] = useState<ProfileSummary[]>([]);
  const [lastSeenMap, setLastSeenMap] = useState<Map<string, UserLastSeen>>(new Map());
  const [activityLog, setActivityLog] = useState<UserActivityLog[]>([]);
  const [lastActivityMap, setLastActivityMap] = useState<Map<string, string>>(new Map());
  const [stats, setStats] = useState<DashboardStats>(defaultStats);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showAllActivity, setShowAllActivity] = useState(false);

  useEffect(() => {
    if (!isAuthenticated) return;
    loadData();
  }, [isAuthenticated]);

  const loadData = async () => {
    setLoading(true);
    setError(null);

    // Graceful query wrapper — partial failures are ok
    const safeQuery = async <T,>(q: Promise<{ data: T | null; error: any }>, label: string): Promise<{ data: T | null; error: any }> => {
      try {
        const result = await q;
        if (result.error) console.warn(`[Dashboard] ${label}:`, result.error);
        return result;
      } catch (e) {
        console.warn(`[Dashboard] ${label} threw:`, e);
        return { data: null, error: e };
      }
    };

    try {
      const [
        profilesRes, lastSeenRes, activityRes,
        casesRes, vehiclesRes, companiesRes, shopsRes, paymentsRes
      ] = await Promise.all([
        safeQuery(supabase.from("profiles").select("id, email, display_name, created_at").order("created_at", { ascending: false }), "profiles"),
        safeQuery(supabase.from("user_last_seen").select("*"), "user_last_seen"),
        safeQuery(supabase.from("activity_events").select("*").order("created_at", { ascending: false }).limit(100), "activity_events"),
        safeQuery(supabase.from("cases").select("id, category, open_date, done_date"), "cases"),
        safeQuery(supabase.from("vehicles").select("id"), "vehicles"),
        safeQuery(supabase.from("companies").select("id"), "companies"),
        safeQuery(supabase.from("shops").select("id, status"), "shops"),
        safeQuery(supabase.from("payments").select("amount, paid_amount, savings_amount, created_at"), "payments"),
      ]);

      const profilesData = profilesRes.data || [];
      const lastSeenData = lastSeenRes.data || [];
      const activityData = (activityRes.data || []).map((e: any) => ({
        id: e.id,
        user_id: e.actor_id,
        user_name: e.actor_snapshot?.displayName || null,
        activity_type: e.action,
        entity_type: e.entity_type,
        entity_id: e.entity_id,
        message: e.action?.replace(/\./g, " ") + (e.entity_type ? ` ${e.entity_type}` : ""),
        metadata: e.metadata || {},
        created_at: e.created_at,
      }));
      const casesData = casesRes.data || [];
      const vehiclesData = vehiclesRes.data || [];
      const companiesData = companiesRes.data || [];
      const shopsData = shopsRes.data || [];
      const paymentsData = paymentsRes.data || [];

      // If core user data failed, show error
      if (profilesRes.error && profilesData.length === 0) {
        throw new Error("Failed to load user data — check database connection");
      }

      setProfiles(profilesData);
      const map = new Map<string, UserLastSeen>();
      (lastSeenData as UserLastSeen[]).forEach((u) => map.set(u.user_id, u));
      setLastSeenMap(map);
      setActivityLog(activityData as UserActivityLog[]);

      // Build fallback last activity map from activity_events
      const lastActMap = new Map<string, string>();
      (activityData as UserActivityLog[]).forEach((a) => {
        if (a.user_id && (!lastActMap.has(a.user_id) || a.created_at > lastActMap.get(a.user_id)!)) {
          lastActMap.set(a.user_id, a.created_at);
        }
      });
      setLastActivityMap(lastActMap);

      // Compute stats
      const now = Date.now();
      const fiveMin = new Date(now - 5 * 60 * 1000).toISOString();
      const thirtyMin = new Date(now - 30 * 60 * 1000).toISOString();

      let activeCount = 0;
      let recentCount = 0;
      profilesData.forEach((p: ProfileSummary) => {
        const ls = map.get(p.id);
        if (ls) {
          if (ls.last_seen_at >= thirtyMin) activeCount++;
          if (ls.last_seen_at >= fiveMin) recentCount++;
        }
      });

      const allCases = casesData as any[];
      const completed = allCases.filter((c: any) => c.done_date);

      // Category frequency
      const catCount: Record<string, number> = {};
      allCases.forEach((c: any) => {
        const cat = c.category || "Uncategorized";
        catCount[cat] = (catCount[cat] || 0) + 1;
      });
      const catEntries = Object.entries(catCount).sort((a, b) => b[1] - a[1]);
      const topCategory = catEntries.length > 0 ? { name: catEntries[0][0], count: catEntries[0][1] } : null;

      // Avg completion time
      const dated = completed.filter((c: any) => c.open_date);
      let avgTime = "—";
      if (dated.length > 0) {
        const totalMs = dated.reduce((sum: number, c: any) =>
          sum + (new Date(c.done_date).getTime() - new Date(c.open_date).getTime()), 0);
        const hrs = Math.round(totalMs / dated.length / (1000 * 60 * 60));
        avgTime = hrs < 24 ? `${hrs}h` : `${Math.round(hrs / 24)}d`;
      }

      // This month payments
      const nowDate = new Date();
      const monthStart = new Date(nowDate.getFullYear(), nowDate.getMonth(), 1);
      const monthPayments = (paymentsData as any[]).filter((p: any) =>
        new Date(p.created_at) >= monthStart);
      const totalPaid = monthPayments.reduce((s: number, p: any) => s + (p.paid_amount ?? p.amount ?? 0), 0);
      const totalSaved = monthPayments.reduce((s: number, p: any) => s + (p.savings_amount ?? 0), 0);
      const activeShops = (shopsData as any[]).filter((s: any) => s.status === "Active" || !s.status).length;

      setStats({
        totalUsers: profilesData.length,
        activeUsers: activeCount,
        inactiveUsers: profilesData.length - activeCount,
        recentlyActive: recentCount,
        totalCases: allCases.length,
        openCases: allCases.length - completed.length,
        completedCases: completed.length,
        totalVehicles: vehiclesData.length,
        totalCompanies: companiesData.length,
        totalShops: shopsData.length,
        totalPaymentsThisMonth: monthPayments.length,
        totalPaidThisMonth: totalPaid,
        totalSavedThisMonth: totalSaved,
        avgCompletionTime: avgTime,
        mostCommonCategory: topCategory,
        shopCounts: shopsData.length,
        activeShopCount: activeShops,
      });
    } catch (err: any) {
      setError(err.message || "Failed to load dashboard data");
    } finally {
      setLoading(false);
    }
  };

  // Engagement distribution
  const engagementBuckets = useMemo(() => {
    const now = Date.now();
    const buckets = { online: 0, active5m: 0, active30m: 0, active1h: 0, activeToday: 0, inactive: 0 };
    profiles.forEach((p) => {
      const ls = lastSeenMap.get(p.id);
      if (!ls) { buckets.inactive++; return; }
      const diff = now - new Date(ls.last_seen_at).getTime();
      if (ls.online_status === "online") buckets.online++;
      else if (diff < 5 * 60 * 1000) buckets.active5m++;
      else if (diff < 30 * 60 * 1000) buckets.active30m++;
      else if (diff < 60 * 60 * 1000) buckets.active1h++;
      else if (diff < 24 * 60 * 60 * 1000) buckets.activeToday++;
      else buckets.inactive++;
    });
    return buckets;
  }, [profiles, lastSeenMap]);

  if (!isAuthenticated) return <Navigate to="/owner/login" replace />;

  return (
    <OwnerLayout>
      <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-xl font-semibold text-white/90 tracking-tight">Dashboard</h1>
            <p className="text-sm text-white/40 mt-1">System overview and operational intelligence</p>
          </div>
          <button onClick={loadData} className="h-9 px-4 rounded-lg bg-white/[0.04] border border-white/[0.08] text-xs text-white/40 hover:text-white/60 hover:bg-white/[0.06] transition-all flex items-center gap-2">
            <Activity className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>

        {loading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-24 rounded-xl bg-white/[0.03] border border-white/[0.06] animate-pulse" />
            ))}
          </div>
        ) : error ? (
          <div className="rounded-xl border border-red-500/10 bg-red-500/5 p-6 text-center">
            <AlertCircle className="h-8 w-8 text-red-400/50 mx-auto mb-3" />
            <p className="text-sm text-red-400/70">{error}</p>
            <button onClick={loadData} className="mt-3 text-xs text-white/40 hover:text-white/60 underline">Try again</button>
          </div>
        ) : (
          <div className="space-y-6">
            {/* System Overview Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <StatCard icon={Users} label="Total Users" value={stats.totalUsers} accent="from-blue-500/10 to-blue-600/5" border="border-blue-500/10" iconColor="text-blue-400" />
              <StatCard icon={UserCheck} label="Active (30m)" value={stats.activeUsers} accent="from-emerald-500/10 to-emerald-600/5" border="border-emerald-500/10" iconColor="text-emerald-400" />
              <StatCard icon={UserX} label="Inactive" value={stats.inactiveUsers} accent="from-amber-500/10 to-amber-600/5" border="border-amber-500/10" iconColor="text-amber-400" />
              <StatCard icon={Zap} label="Recently Active" value={stats.recentlyActive} accent="from-violet-500/10 to-violet-600/5" border="border-violet-500/10" iconColor="text-violet-400" />
            </div>

            {/* Engagement Monitoring + Activity Feed */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-1 rounded-xl border border-white/[0.06] bg-white/[0.02] p-5">
                <div className="flex items-center gap-2 mb-4">
                  <Activity className="h-4 w-4 text-emerald-400" />
                  <h2 className="text-sm font-semibold text-white/70">Engagement</h2>
                </div>
                <div className="space-y-3">
                  <EngagementBar label="Online Now" value={engagementBuckets.online} total={stats.totalUsers} color="bg-emerald-500" />
                  <EngagementBar label="< 5m ago" value={engagementBuckets.active5m} total={stats.totalUsers} color="bg-emerald-400" />
                  <EngagementBar label="< 30m ago" value={engagementBuckets.active30m} total={stats.totalUsers} color="bg-blue-400" />
                  <EngagementBar label="< 1h ago" value={engagementBuckets.active1h} total={stats.totalUsers} color="bg-violet-400" />
                  <EngagementBar label="Today" value={engagementBuckets.activeToday} total={stats.totalUsers} color="bg-amber-400" />
                  <EngagementBar label="Inactive" value={engagementBuckets.inactive} total={stats.totalUsers} color="bg-white/10" />
                </div>
              </div>

              <div className="lg:col-span-2 rounded-xl border border-white/[0.06] bg-white/[0.02]">
                <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/[0.06]">
                  <div className="flex items-center gap-2">
                    <Activity className="h-4 w-4 text-emerald-400" />
                    <h2 className="text-sm font-semibold text-white/70">Global Activity Feed</h2>
                  </div>
                  <span className="text-[10px] text-white/20 uppercase tracking-wider">{activityLog.length} events</span>
                </div>
                <div className="divide-y divide-white/[0.04]">
                  {activityLog.length === 0 ? (
                    <div className="p-8 text-center">
                      <Activity className="h-6 w-6 text-white/10 mx-auto mb-2" />
                      <p className="text-xs text-white/20">No activity recorded yet</p>
                    </div>
                  ) : (
                    <>
                      {activityLog.slice(0, 10).map((log) => <ActivityFeedItem key={log.id} log={log} />)}
                      {activityLog.length > 10 && (
                        <button
                          onClick={() => setShowAllActivity(true)}
                          className="w-full flex items-center justify-center gap-2 px-5 py-3 text-xs text-emerald-400/60 hover:text-emerald-400 hover:bg-white/[0.02] transition-all"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          View All Activity ({activityLog.length} total)
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* Full Activity Modal */}
              <Dialog open={showAllActivity} onOpenChange={setShowAllActivity}>
                <DialogContent className="max-w-3xl max-h-[80vh] flex flex-col bg-[#0d0d0e] border border-white/[0.08]">
                  <DialogHeader>
                    <DialogTitle className="text-white/80 text-base flex items-center gap-2">
                      <Activity className="h-4 w-4 text-emerald-400" />
                      Full Activity Log
                      <span className="text-[11px] font-normal text-white/30 ml-1">({activityLog.length} events)</span>
                    </DialogTitle>
                  </DialogHeader>
                  <div className="flex-1 overflow-y-auto divide-y divide-white/[0.04] -mx-6 -mb-6 px-6">
                    {activityLog.map((log) => <ActivityFeedItem key={log.id} log={log} />)}
                  </div>
                </DialogContent>
              </Dialog>
            </div>

            {/* Analytics Section */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-5">
                <div className="flex items-center gap-2 mb-4">
                  <FolderOpen className="h-4 w-4 text-blue-400" />
                  <h2 className="text-sm font-semibold text-white/70">Case Activity</h2>
                </div>
                <div className="space-y-3">
                  <AnalyticsRow label="Total Cases" value={stats.totalCases} icon={FolderOpen} color="text-blue-400" />
                  <AnalyticsRow label="Open Cases" value={stats.openCases} icon={AlertCircle} color="text-amber-400" />
                  <AnalyticsRow label="Completed" value={stats.completedCases} icon={CheckCircle2} color="text-emerald-400" />
                  <AnalyticsRow label="Avg Completion" value={stats.avgCompletionTime} icon={Timer} color="text-violet-400" />
                </div>
              </div>

              <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-5">
                <div className="flex items-center gap-2 mb-4">
                  <Truck className="h-4 w-4 text-amber-400" />
                  <h2 className="text-sm font-semibold text-white/70">Fleet &amp; Operations</h2>
                </div>
                <div className="space-y-3">
                  <AnalyticsRow label="Vehicles" value={stats.totalVehicles} icon={Truck} color="text-amber-400" />
                  <AnalyticsRow label="Companies" value={stats.totalCompanies} icon={Building2} color="text-blue-400" />
                  <AnalyticsRow label="Shops" value={stats.totalShops} icon={Wrench} color="text-violet-400" />
                  <AnalyticsRow label="Active Shops" value={stats.activeShopCount} icon={Wrench} color="text-emerald-400" />
                </div>
              </div>

              <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-5">
                <div className="flex items-center gap-2 mb-4">
                  <Flame className="h-4 w-4 text-orange-400" />
                  <h2 className="text-sm font-semibold text-white/70">Common Issues</h2>
                </div>
                {stats.mostCommonCategory ? (
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl bg-orange-500/10 border border-orange-500/20 flex items-center justify-center">
                      <Hash className="h-5 w-5 text-orange-400" />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-white/70">{stats.mostCommonCategory.name}</p>
                      <p className="text-xs text-white/30">{stats.mostCommonCategory.count} occurrences</p>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-white/20">Insufficient data</p>
                )}
              </div>

              <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-5">
                <div className="flex items-center gap-2 mb-4">
                  <TrendingUp className="h-4 w-4 text-emerald-400" />
                  <h2 className="text-sm font-semibold text-white/70">Engagement</h2>
                </div>
                <div className="space-y-3">
                  <AnalyticsRow label="Active Rate" value={stats.totalUsers > 0 ? `${Math.round((stats.activeUsers / stats.totalUsers) * 100)}%` : "0%"} icon={UserCheck} color="text-emerald-400" />
                  <AnalyticsRow label="Online Now" value={engagementBuckets.online} icon={Zap} color="text-emerald-400" />
                  <AnalyticsRow label="Engaged Today" value={profiles.length - engagementBuckets.inactive} icon={Activity} color="text-blue-400" />
                  <AnalyticsRow label="Inactive" value={engagementBuckets.inactive} icon={UserX} color="text-amber-400" />
                </div>
              </div>
            </div>

            {/* All Users Table */}
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02]">
              <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/[0.06]">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-emerald-400" />
                  <h2 className="text-sm font-semibold text-white/70">All Users</h2>
                </div>
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-white/20" />
                  <input type="text" placeholder="Search users..." className="h-8 w-40 bg-white/[0.04] border border-white/[0.06] rounded-lg pl-8 pr-3 text-xs text-white/60 placeholder:text-white/20 outline-none focus:border-emerald-500/20 transition-all" />
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-white/[0.04]">
                      <th className="text-left px-5 py-3 text-[10px] uppercase tracking-wider text-white/20 font-medium">User</th>
                      <th className="text-left px-5 py-3 text-[10px] uppercase tracking-wider text-white/20 font-medium">Last Seen</th>
                      <th className="text-left px-5 py-3 text-[10px] uppercase tracking-wider text-white/20 font-medium">Status</th>
                      <th className="text-left px-5 py-3 text-[10px] uppercase tracking-wider text-white/20 font-medium">Joined</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.04]">
                    {profiles.map((p) => {
                      const ls = lastSeenMap.get(p.id);
                      const status = ls?.online_status || "offline";
                      const lastSeen = ls?.last_seen_at || lastActivityMap.get(p.id) || null;
                      return (
                        <tr key={p.id} className="hover:bg-white/[0.02] transition-colors">
                          <td className="px-5 py-3">
                            <div className="flex items-center gap-3">
                              <div className="relative shrink-0">
                                <Avatar className="h-7 w-7">
                                  {p.avatar_url && <AvatarImage src={p.avatar_url} alt={p.display_name || "User"} className="object-cover" />}
                                  <AvatarFallback className="bg-gradient-to-br from-emerald-500/20 to-emerald-600/10 border border-emerald-500/20 text-[10px] font-semibold text-emerald-400/70">
                                    {p.display_name?.charAt(0)?.toUpperCase() || "?"}
                                  </AvatarFallback>
                                </Avatar>
                                <span
                                  className={cn(
                                    "absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border-2 border-[#0a0a0b]",
                                    status === "online" ? "bg-emerald-500" : "bg-white/20"
                                  )}
                                />
                              </div>
                              <div>
                                <p className="text-sm font-medium text-white/70">{p.display_name || "Unknown"}</p>
                                <p className="text-[11px] text-white/30">{p.email}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-5 py-3">
                            {lastSeen ? (
                              <span className="text-xs text-white/40"><RelativeTime date={lastSeen} /></span>
                            ) : (
                              <span className="text-xs text-white/20">Never</span>
                            )}
                          </td>
                          <td className="px-5 py-3"><StatusBadge status={status} /></td>
                          <td className="px-5 py-3">
                            <span className="text-xs text-white/30"><RelativeTime date={p.created_at} /></span>
                          </td>
                        </tr>
                      );
                    })}
                    {profiles.length === 0 && (
                      <tr><td colSpan={4} className="px-5 py-8 text-center text-xs text-white/20">No users found</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </OwnerLayout>
  );
}

function StatCard({ icon: Icon, label, value, accent, border, iconColor }: {
  icon: React.ElementType; label: string; value: number; accent: string; border: string; iconColor: string;
}) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
      className={`rounded-xl border ${border} bg-gradient-to-br ${accent} p-4`}>
      <div className="flex items-center justify-between mb-3">
        <span className="text-[10px] uppercase tracking-wider font-medium text-white/30">{label}</span>
        <Icon className={`h-4 w-4 ${iconColor}`} />
      </div>
      <p className="text-2xl font-semibold text-white/90 tabular-nums">{value}</p>
    </motion.div>
  );
}

function EngagementBar({ label, value, total, color }: { label: string; value: number; total: number; color: string }) {
  const pct = total > 0 ? (value / total) * 100 : 0;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="text-white/40">{label}</span>
        <span className="font-mono text-white/60 tabular-nums">{value}</span>
      </div>
      <div className="h-1.5 bg-white/[0.04] rounded-full overflow-hidden">
        <div className={`h-full rounded-full transition-all duration-500 ${color}`} style={{ width: `${Math.max(pct, 2)}%` }} />
      </div>
    </div>
  );
}

function ActivityFeedItem({ log }: { log: UserActivityLog }) {
  const getIcon = () => {
    const type = log.activity_type?.toLowerCase() || "";
    const entity = log.entity_type?.toLowerCase() || "";
    if (type.includes("created") || type.includes("added")) return <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400/70" />;
    if (type.includes("deleted") || type.includes("removed")) return <AlertCircle className="h-3.5 w-3.5 text-red-400/70" />;
    if (type.includes("updated") || type.includes("changed")) return <TrendingUp className="h-3.5 w-3.5 text-blue-400/70" />;
    if (entity.includes("payment") || type.includes("payment")) return <DollarSign className="h-3.5 w-3.5 text-emerald-400/70" />;
    if (entity.includes("vehicle") || entity.includes("mileage")) return <Truck className="h-3.5 w-3.5 text-amber-400/70" />;
    if (entity.includes("shop")) return <Wrench className="h-3.5 w-3.5 text-violet-400/70" />;
    if (entity.includes("company")) return <Building2 className="h-3.5 w-3.5 text-blue-400/70" />;
    if (entity.includes("case")) return <FolderOpen className="h-3.5 w-3.5 text-cyan-400/70" />;
    if (entity.includes("file") || type.includes("upload")) return <Zap className="h-3.5 w-3.5 text-amber-400/70" />;
    return <Activity className="h-3.5 w-3.5 text-white/30" />;
  };

  const name = log.user_name || "System";
  const msg = log.message || `${log.activity_type?.replace(/\./g, " ") || "action"}${log.entity_type ? ` on ${log.entity_type}` : ""}`;

  return (
    <div className="flex items-start gap-3 px-5 py-3 hover:bg-white/[0.02] transition-colors">
      <div className="mt-0.5 shrink-0">{getIcon()}</div>
      <div className="flex-1 min-w-0">
        <p className="text-xs text-white/60 leading-relaxed truncate">{name} {msg}</p>
      </div>
      <span className="text-[10px] text-white/20 whitespace-nowrap shrink-0"><RelativeTime date={log.created_at} /></span>
    </div>
  );
}

function AnalyticsRow({ label, value, icon: Icon, color }: { label: string; value: string | number; icon: React.ElementType; color: string }) {
  return (
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-2">
        <Icon className={`h-3.5 w-3.5 ${color}`} />
        <span className="text-xs text-white/40">{label}</span>
      </div>
      <span className="text-sm font-semibold text-white/70 tabular-nums">{value}</span>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const online = status === "online";
  return (
    <span className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${online ? "text-emerald-400/70" : "text-white/30"}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${online ? "bg-emerald-500" : "bg-white/10"}`} />
      {online ? "Online" : "Offline"}
    </span>
  );
}
