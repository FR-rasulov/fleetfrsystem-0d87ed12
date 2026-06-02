import { createContext, useContext, useEffect, useState, useCallback, useRef, ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";

export interface Announcement {
  id: string;
  announcement_id: string;
  title: string;
  message: string;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export interface InAppNotification {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: string;
  is_read: boolean;
  created_at: string;
}

interface NotificationContextValue {
  announcements: Announcement[];
  notifications: InAppNotification[];
  unreadAnnouncements: number;
  unreadNotifications: number;
  markAnnouncementRead: (recipientId: string) => Promise<void>;
  markNotificationRead: (notificationId: string) => Promise<void>;
  markAllAnnouncementsRead: () => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  refresh: () => Promise<void>;
}

// Singleton AudioContext — reused across notification sounds
let audioCtx: AudioContext | null = null;
function getAudioContext(): AudioContext | null {
  if (audioCtx) return audioCtx;
  try {
    audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    return audioCtx;
  } catch {
    return null;
  }
}

function playNotificationSound() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = 660;
    osc.type = "sine";
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.4);
  } catch {
    // Audio not available
  }
}

const NotificationContext = createContext<NotificationContextValue | null>(null);

export function NotificationProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [notifications, setNotifications] = useState<InAppNotification[]>([]);
  const prevUnreadRef = useRef(-1);

  const fetchAnnouncements = useCallback(async () => {
    if (!user) return;
    try {
      const { data, error } = await supabase
        .from("owner_announcement_recipients")
        .select("id, announcement_id, is_read, read_at, created_at, owner_announcements!inner(title, message, created_at)")
        .eq("recipient_user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(50);

      if (error) throw error;

      const mapped: Announcement[] = (data || []).map((r: any) => ({
        id: r.id,
        announcement_id: r.announcement_id,
        title: r.owner_announcements?.title || "",
        message: r.owner_announcements?.message || "",
        is_read: !!r.is_read,
        read_at: r.read_at || null,
        created_at: r.owner_announcements?.created_at || r.created_at,
      }));

      const unreadCount = mapped.filter((a) => !a.is_read).length;

      // Toast + sound for new announcements (skip initial mount)
      const soundsEnabled = localStorage.getItem("fleetops_notification_sounds") !== "off";
      if (unreadCount > prevUnreadRef.current && prevUnreadRef.current >= 0) {
        const latest = mapped.find((a) => !a.is_read);
        if (latest) {
          toast(latest.title, {
            description: latest.message?.length > 120 ? latest.message.slice(0, 120) + "..." : latest.message,
            duration: 5000,
          });
          if (soundsEnabled) playNotificationSound();
        }
      }
      prevUnreadRef.current = unreadCount;

      setAnnouncements(mapped);
    } catch (err) {
      console.error("[NotificationProvider] fetch announcements error:", err);
    }
  }, [user]);

  const fetchNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const { data, error } = await supabase
        .from("in_app_notifications")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(50);

      if (error) throw error;
      setNotifications(data || []);
    } catch (err) {
      console.error("[NotificationProvider] fetch notifications error:", err);
    }
  }, [user]);

  const refresh = useCallback(async () => {
    await Promise.all([fetchAnnouncements(), fetchNotifications()]);
  }, [fetchAnnouncements, fetchNotifications]);

  // Initial fetch + polling — single interval shared across all consumers
  useEffect(() => {
    if (!user) {
      setAnnouncements([]);
      setNotifications([]);
      prevUnreadRef.current = -1;
      return;
    }

    refresh();

    const interval = setInterval(() => {
      fetchAnnouncements();
      fetchNotifications();
    }, 15_000);

    return () => clearInterval(interval);
  }, [user, refresh, fetchAnnouncements, fetchNotifications]);

  const markAnnouncementRead = useCallback(async (recipientId: string) => {
    try {
      const { error } = await supabase
        .from("owner_announcement_recipients")
        .update({ is_read: true, read_at: new Date().toISOString() })
        .eq("id", recipientId);

      if (error) throw error;

      setAnnouncements((prev) =>
        prev.map((a) => (a.id === recipientId ? { ...a, is_read: true, read_at: new Date().toISOString() } : a))
      );
    } catch (err) {
      console.error("[NotificationProvider] mark read error:", err);
    }
  }, []);

  const markNotificationRead = useCallback(async (notificationId: string) => {
    try {
      const { error } = await supabase
        .from("in_app_notifications")
        .update({ is_read: true })
        .eq("id", notificationId);

      if (error) throw error;

      setNotifications((prev) =>
        prev.map((n) => (n.id === notificationId ? { ...n, is_read: true } : n))
      );
    } catch (err) {
      console.error("[NotificationProvider] mark notif read error:", err);
    }
  }, []);

  const markAllAnnouncementsRead = useCallback(async () => {
    const unreadIds = announcements.filter((a) => !a.is_read).map((a) => a.id);
    if (unreadIds.length === 0) return;

    try {
      const { error } = await supabase
        .from("owner_announcement_recipients")
        .update({ is_read: true, read_at: new Date().toISOString() })
        .in("id", unreadIds);

      if (error) throw error;

      setAnnouncements((prev) =>
        prev.map((a) => (unreadIds.includes(a.id) ? { ...a, is_read: true, read_at: new Date().toISOString() } : a))
      );
    } catch (err) {
      console.error("[NotificationProvider] mark all read error:", err);
    }
  }, [announcements]);

  const markAllNotificationsRead = useCallback(async () => {
    const unreadIds = notifications.filter((n) => !n.is_read).map((n) => n.id);
    if (unreadIds.length === 0) return;

    try {
      const { error } = await supabase
        .from("in_app_notifications")
        .update({ is_read: true })
        .in("id", unreadIds);

      if (error) throw error;

      setNotifications((prev) =>
        prev.map((n) => (unreadIds.includes(n.id) ? { ...n, is_read: true } : n))
      );
    } catch (err) {
      console.error("[NotificationProvider] mark all notif read error:", err);
    }
  }, [notifications]);

  const unreadAnnouncements = announcements.filter((a) => !a.is_read).length;
  const unreadNotifications = notifications.filter((n) => !n.is_read).length;

  return (
    <NotificationContext.Provider
      value={{
        announcements,
        notifications,
        unreadAnnouncements,
        unreadNotifications,
        markAnnouncementRead,
        markNotificationRead,
        markAllAnnouncementsRead,
        markAllNotificationsRead,
        refresh,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotificationContext(): NotificationContextValue {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error("useNotificationContext must be used within NotificationProvider");
  return ctx;
}
