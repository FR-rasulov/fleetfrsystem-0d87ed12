import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useAuth } from "@/hooks/useAuth";
import { useNotificationContext } from "@/hooks/useNotificationContext";
import { RelativeTime } from "@/components/common/RelativeTime";
import {
  Bell,
  Megaphone,
  CheckCheck,
  MessageSquare,
  ChevronRight,
  Inbox as InboxIcon,
  Loader2,
  RefreshCw,
  Eye,
  EyeOff,
  Volume2,
  VolumeX,
} from "lucide-react";
import { cn } from "@/lib/utils";

export default function Inbox() {
  const { user } = useAuth();
  const {
    announcements,
    notifications,
    unreadAnnouncements,
    unreadNotifications,
    markAnnouncementRead,
    markNotificationRead,
    markAllAnnouncementsRead,
    markAllNotificationsRead,
    refresh,
  } = useNotificationContext();

  const loading = false; // Context always has data — no separate loading state needed

  const [tab, setTab] = useState<"announcements" | "notifications">("announcements");
  const [soundsEnabled, setSoundsEnabled] = useState(() => {
    return localStorage.getItem("fleetops_notification_sounds") !== "off";
  });

  useEffect(() => {
    localStorage.setItem("fleetops_notification_sounds", soundsEnabled ? "on" : "off");
  }, [soundsEnabled]);

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-muted-foreground text-sm">Please sign in to view your inbox</div>
      </div>
    );
  }

  const activeItems = tab === "announcements" ? announcements : notifications;
  const unreadCount = tab === "announcements" ? unreadAnnouncements : unreadNotifications;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="max-w-3xl mx-auto"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Inbox</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Owner announcements and system notifications
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setSoundsEnabled(!soundsEnabled)}
            className={cn(
              "h-8 px-3 rounded-lg border text-xs flex items-center gap-1.5 transition-colors",
              soundsEnabled
                ? "border-border bg-card text-muted-foreground hover:text-foreground"
                : "border-border/40 bg-card/40 text-muted-foreground/40"
            )}
            title={soundsEnabled ? "Disable notification sounds" : "Enable notification sounds"}
          >
            {soundsEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
          </button>
          <button
            onClick={refresh}
            className="h-8 px-3 rounded-lg border border-border bg-card text-xs text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1.5"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 bg-card rounded-lg border border-border p-1 mb-4">
        <button
          onClick={() => setTab("announcements")}
          className={cn(
            "flex-1 flex items-center justify-center gap-1.5 sm:gap-2 px-2 sm:px-4 py-2 rounded-md text-xs sm:text-sm font-medium transition-colors",
            tab === "announcements"
              ? "bg-accent text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          <Megaphone className="h-4 w-4" />
          Announcements
          {unreadAnnouncements > 0 && (
            <span className="h-5 min-w-[20px] px-1.5 rounded-full bg-primary text-[11px] font-semibold text-primary-foreground flex items-center justify-center">
              {unreadAnnouncements}
            </span>
          )}
        </button>
        <button
          onClick={() => setTab("notifications")}
          className={cn(
            "flex-1 flex items-center justify-center gap-1.5 sm:gap-2 px-2 sm:px-4 py-2 rounded-md text-xs sm:text-sm font-medium transition-colors",
            tab === "notifications"
              ? "bg-accent text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          <Bell className="h-4 w-4" />
          Notifications
          {unreadNotifications > 0 && (
            <span className="h-5 min-w-[20px] px-1.5 rounded-full bg-primary text-[11px] font-semibold text-primary-foreground flex items-center justify-center">
              {unreadNotifications}
            </span>
          )}
        </button>
      </div>

      {/* Mark all read button */}
      {unreadCount > 0 && (
        <button
          onClick={tab === "announcements" ? markAllAnnouncementsRead : markAllNotificationsRead}
          className="mb-3 text-xs text-primary hover:underline flex items-center gap-1.5"
        >
          <CheckCheck className="h-3.5 w-3.5" />
          Mark all as read
        </button>
      )}

      {/* Content */}
      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      ) : activeItems.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <div className="h-12 w-12 rounded-full bg-accent flex items-center justify-center mb-3">
            <InboxIcon className="h-6 w-6 text-muted-foreground/50" />
          </div>
          <p className="text-sm font-medium text-muted-foreground">Your inbox is empty</p>
          <p className="text-xs text-muted-foreground/60 mt-1">
            {tab === "announcements"
              ? "Owner announcements will appear here"
              : "System notifications will appear here"}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <AnimatePresence>
            {activeItems.map((item: any) => (
              <InboxItem
                key={item.id}
                item={item}
                type={tab}
                onMarkRead={tab === "announcements" ? markAnnouncementRead : markNotificationRead}
              />
            ))}
          </AnimatePresence>
        </div>
      )}
    </motion.div>
  );
}

function InboxItem({
  item,
  type,
  onMarkRead,
}: {
  item: any;
  type: "announcements" | "notifications";
  onMarkRead: (id: string) => void;
}) {
  const isUnread = !item.is_read;

  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      layout
      className={cn(
        "rounded-lg border p-4 transition-colors",
        isUnread
          ? "border-primary/20 bg-primary/[0.02]"
          : "border-border bg-card"
      )}
    >
      <div className="flex items-start gap-3">
        <div
          className={cn(
            "h-8 w-8 rounded-lg flex items-center justify-center shrink-0",
            type === "announcements"
              ? "bg-amber-500/10 border border-amber-500/10"
              : "bg-blue-500/10 border border-blue-500/10"
          )}
        >
          {type === "announcements" ? (
            <Megaphone className="h-4 w-4 text-amber-500" />
          ) : (
            <Bell className="h-4 w-4 text-blue-500" />
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <h3 className={cn("text-sm", isUnread ? "font-semibold" : "font-medium")}>
              {item.title}
            </h3>
            {isUnread && (
              <span className="h-2 w-2 rounded-full bg-primary shrink-0" />
            )}
          </div>
          <p className={cn("text-sm leading-relaxed", isUnread ? "text-foreground" : "text-muted-foreground")}>
            {item.message}
          </p>
          <div className="flex items-center gap-3 mt-2">
            <span className="text-[11px] text-muted-foreground/60">
              <RelativeTime date={item.created_at} />
            </span>
            {item.read_at && (
              <span className="text-[11px] text-muted-foreground/40 flex items-center gap-1">
                <Eye className="h-3 w-3" />
                Read <RelativeTime date={item.read_at} />
              </span>
            )}
          </div>
        </div>
        {isUnread && (
          <button
            onClick={() => onMarkRead(item.id)}
            className="h-7 px-2.5 rounded-md border border-border bg-card text-[11px] text-muted-foreground hover:text-foreground hover:bg-accent transition-colors shrink-0 flex items-center gap-1"
          >
            <CheckCheck className="h-3 w-3" />
            Mark read
          </button>
        )}
      </div>
    </motion.div>
  );
}
