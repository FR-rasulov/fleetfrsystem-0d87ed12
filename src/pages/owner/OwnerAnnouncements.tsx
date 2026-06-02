import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { Megaphone, Send, Users, Loader2, CheckCircle2, X, Search, AlertCircle, Clock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { OwnerLayout } from "@/components/owner/OwnerLayout";
import { useOwnerAuth } from "@/hooks/useOwnerAuth";
import { RelativeTime } from "@/components/common/RelativeTime";
import { toast } from "sonner";

interface Profile {
  id: string;
  email: string;
  display_name: string;
}

interface SentAnnouncement {
  id: string;
  title: string;
  message: string;
  send_to_all: boolean;
  created_at: string;
  recipient_count?: number;
}

export default function OwnerAnnouncements() {
  const { token, isAuthenticated } = useOwnerAuth();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [announcements, setAnnouncements] = useState<SentAnnouncement[]>([]);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [sendToAll, setSendToAll] = useState(true);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [excludedIds, setExcludedIds] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    if (!isAuthenticated) return;
    loadData();
  }, [isAuthenticated]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [profilesRes, announcementsRes] = await Promise.all([
        supabase.from("profiles").select("id, email, display_name").order("display_name", { ascending: true }),
        supabase.from("owner_announcements").select("*").order("created_at", { ascending: false }).limit(50),
      ]);

      if (profilesRes.error) throw profilesRes.error;
      if (announcementsRes.error) throw announcementsRes.error;

      setProfiles(profilesRes.data || []);
      setAnnouncements(announcementsRes.data || []);
    } catch (err: any) {
      console.error("Failed to load data:", err);
    } finally {
      setLoading(false);
    }
  };

  const handleSend = async () => {
    if (!token) {
      toast.error("Not authenticated");
      return;
    }
    if (!title.trim() || !message.trim()) {
      toast.error("Title and message are required");
      return;
    }

    setSending(true);
    try {
      const { data, error } = await supabase.rpc("owner_create_announcement", {
        p_token: token,
        p_title: title.trim(),
        p_message: message.trim(),
        p_send_to_all: sendToAll,
        p_recipient_ids: sendToAll ? [] : selectedIds,
        p_excluded_ids: sendToAll ? excludedIds : [],
      });

      if (error) throw error;

      toast.success(`Announcement sent${sendToAll ? " to all users" : ` to ${selectedIds.length} user(s)`}`);
      setTitle("");
      setMessage("");
      setSelectedIds([]);
      setExcludedIds([]);
      await loadData();
    } catch (err: any) {
      toast.error(err.message || "Failed to send announcement");
    } finally {
      setSending(false);
    }
  };

  const filteredProfiles = profiles.filter(
    (p) =>
      p.display_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.email?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const toggleUser = (id: string) => {
    if (sendToAll) {
      setExcludedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    } else {
      setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    }
  };

  if (!isAuthenticated) return null;

  return (
    <OwnerLayout>
      <div className="p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto">
        <div className="flex items-center gap-3 mb-8">
          <div className="h-9 w-9 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center">
            <Megaphone className="h-4 w-4 text-amber-400" />
          </div>
          <div>
            <h1 className="text-xl font-semibold text-white/90 tracking-tight">Announcements</h1>
            <p className="text-sm text-white/40 mt-0.5">Send messages to fleet workers</p>
          </div>
        </div>

        {/* Send announcement form */}
        <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-5 mb-8">
          <h2 className="text-sm font-semibold text-white/70 mb-4">New Announcement</h2>

          <div className="space-y-4">
            <div>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Announcement title"
                className="w-full h-10 bg-white/[0.04] border border-white/[0.08] rounded-lg px-3 text-sm text-white/80 placeholder:text-white/20 outline-none focus:border-emerald-500/30 transition-all"
              />
            </div>
            <div>
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Write your announcement message..."
                rows={4}
                className="w-full bg-white/[0.04] border border-white/[0.08] rounded-lg px-3 py-2.5 text-sm text-white/80 placeholder:text-white/20 outline-none focus:border-emerald-500/30 transition-all resize-none"
              />
            </div>

            {/* Delivery options */}
            <div className="flex items-center gap-4">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  checked={sendToAll}
                  onChange={() => setSendToAll(true)}
                  className="accent-emerald-500"
                />
                <span className="text-xs text-white/60">Send to all users</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  checked={!sendToAll}
                  onChange={() => setSendToAll(false)}
                  className="accent-emerald-500"
                />
                <span className="text-xs text-white/60">Select specific users</span>
              </label>
            </div>

            {/* User selection */}
            <div className="border border-white/[0.06] rounded-lg">
              <div className="flex items-center gap-2 p-3 border-b border-white/[0.06]">
                <Search className="h-3.5 w-3.5 text-white/20" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search users..."
                  className="flex-1 bg-transparent text-xs text-white/60 placeholder:text-white/20 outline-none"
                />
                <span className="text-[10px] text-white/20">
                  {sendToAll
                    ? `${excludedIds.length} excluded`
                    : `${selectedIds.length} selected`}
                </span>
              </div>
              <div className="max-h-[200px] overflow-y-auto p-1">
                {filteredProfiles.length === 0 ? (
                  <p className="p-3 text-xs text-white/20 text-center">No users found</p>
                ) : (
                  filteredProfiles.map((p) => {
                    const isSelected = sendToAll
                      ? !excludedIds.includes(p.id)
                      : selectedIds.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        onClick={() => toggleUser(p.id)}
                        className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left transition-all ${
                          isSelected
                            ? "bg-emerald-500/5 text-white/70"
                            : "text-white/30 hover:text-white/50 hover:bg-white/[0.02]"
                        }`}
                      >
                        <div className="h-6 w-6 rounded-full bg-gradient-to-br from-emerald-500/20 to-emerald-600/10 border border-emerald-500/20 flex items-center justify-center shrink-0">
                          <span className="text-[9px] font-semibold text-emerald-400/70">
                            {p.display_name?.charAt(0)?.toUpperCase() || "?"}
                          </span>
                        </div>
                        <div className="flex-1 min-w-0 text-left">
                          <p className="text-xs font-medium truncate">{p.display_name || "Unknown"}</p>
                          <p className="text-[10px] text-white/20 truncate">{p.email}</p>
                        </div>
                        {isSelected && (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            <button
              onClick={handleSend}
              disabled={sending || !title.trim() || !message.trim()}
              className="h-10 px-6 rounded-lg bg-gradient-to-br from-emerald-600 to-emerald-700 text-white text-sm font-medium hover:from-emerald-500 hover:to-emerald-600 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center gap-2 shadow-lg shadow-emerald-900/20"
            >
              {sending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              {sending ? "Sending..." : `Send Announcement${!sendToAll && selectedIds.length > 0 ? ` (${selectedIds.length})` : ""}`}
            </button>
          </div>
        </div>

        {/* Previous announcements */}
        <div className="rounded-xl border border-white/[0.06] bg-white/[0.02]">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/[0.06]">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-white/30" />
              <h2 className="text-sm font-semibold text-white/70">Sent Announcements</h2>
            </div>
          </div>

          {loading ? (
            <div className="p-8 text-center">
              <Loader2 className="h-5 w-5 animate-spin text-white/20 mx-auto" />
            </div>
          ) : announcements.length === 0 ? (
            <div className="p-8 text-center">
              <Megaphone className="h-6 w-6 text-white/10 mx-auto mb-2" />
              <p className="text-xs text-white/20">No announcements sent yet</p>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.04]">
              {announcements.map((a) => (
                <div key={a.id} className="px-5 py-4">
                  <div className="flex items-start gap-3">
                    <div className="h-7 w-7 rounded-lg bg-amber-500/10 border border-amber-500/10 flex items-center justify-center shrink-0 mt-0.5">
                      <Megaphone className="h-3.5 w-3.5 text-amber-400" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="text-sm font-medium text-white/70">{a.title}</h3>
                      <p className="text-xs text-white/40 mt-1 leading-relaxed">{a.message}</p>
                      <div className="flex items-center gap-3 mt-2">
                        <span className="text-[10px] text-white/20">
                          <RelativeTime date={a.created_at} />
                        </span>
                        <span className="text-[10px] text-white/20">
                          {a.send_to_all ? "Sent to all users" : "Selected users"}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </OwnerLayout>
  );
}
