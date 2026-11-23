import { useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, Megaphone, CheckCheck, ChevronRight, BarChart3 } from "lucide-react";
import { useNotificationContext } from "@/hooks/useNotificationContext";
import { RelativeTime } from "@/components/common/RelativeTime";

export function NotificationBell() {
  const { unreadAnnouncements, unreadNotifications, announcements, notifications, markAnnouncementRead, markNotificationRead, markAllAnnouncementsRead, markAllNotificationsRead } = useNotificationContext();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const ref = useRef<HTMLDivElement>(null);

  const totalUnread = unreadAnnouncements + unreadNotifications;

  // Close on click outside
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  // Announcements and system notifications (e.g. weekly summary) in one list, newest first
  const recentUnread = [
    ...announcements.filter((a) => !a.is_read).map((a) => ({ ...a, kind: "announcement" as const })),
    ...notifications.filter((n) => !n.is_read).map((n) => ({ ...n, kind: n.type === "weekly_report" ? ("report" as const) : ("notification" as const) })),
  ]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 6);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={`Notifications${totalUnread > 0 ? ` (${totalUnread} unread)` : ""}`}
      >
        <Bell className="h-4 w-4" />
        {totalUnread > 0 && (
          <span className="absolute -top-1 -right-1 h-4.5 min-w-[18px] px-1 rounded-full bg-primary text-[11px] font-bold text-primary-foreground flex items-center justify-center tabular-nums shadow-sm">
            {totalUnread > 9 ? "9+" : totalUnread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-[calc(100vw-1.5rem)] sm:w-80 rounded-xl border border-border bg-card shadow-2xl shadow-black/20 z-50 overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-border">
            <h3 className="text-sm font-semibold">Notifications</h3>
            {totalUnread > 0 && (
              <button
                onClick={() => { markAllAnnouncementsRead(); markAllNotificationsRead(); }}
                className="text-[11px] text-primary hover:underline flex items-center gap-1"
              >
                <CheckCheck className="h-3 w-3" />
                Mark all read
              </button>
            )}
          </div>

          {/* Content */}
          {recentUnread.length === 0 ? (
            <div className="p-6 text-center">
              <div className="h-8 w-8 rounded-full bg-accent flex items-center justify-center mx-auto mb-2">
                <Bell className="h-4 w-4 text-muted-foreground/50" />
              </div>
              <p className="text-xs text-muted-foreground/60">All caught up!</p>
            </div>
          ) : (
            <div className="max-h-[320px] overflow-y-auto divide-y divide-border">
              {recentUnread.map((a) => (
                <button
                  key={`${a.kind}-${a.id}`}
                  onClick={() => {
                    if (a.kind === "announcement") markAnnouncementRead(a.id);
                    else markNotificationRead(a.id);
                    setOpen(false);
                    navigate("/inbox");
                  }}
                  className="w-full flex items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/50 focus-visible:bg-accent/60 focus-visible:outline-none"
                >
                  {a.kind === "report" ? (
                    <div className="h-7 w-7 rounded-lg bg-primary/10 border border-primary/10 flex items-center justify-center shrink-0 mt-0.5">
                      <BarChart3 className="h-3.5 w-3.5 text-primary" />
                    </div>
                  ) : (
                    <div className="h-7 w-7 rounded-lg bg-amber-500/10 border border-amber-500/10 flex items-center justify-center shrink-0 mt-0.5">
                      <Megaphone className="h-3.5 w-3.5 text-amber-500" />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] font-medium truncate">{a.title}</p>
                    <p className="text-[11px] text-muted-foreground line-clamp-3 mt-0.5">
                      {a.message}
                    </p>
                    <span className="text-[11px] text-muted-foreground/50 mt-1 block">
                      <RelativeTime date={a.created_at} />
                    </span>
                  </div>
                  <span className="h-2 w-2 rounded-full bg-primary shrink-0 mt-2" />
                </button>
              ))}
            </div>
          )}

          {/* Footer */}
          <div className="border-t border-border px-4 py-2.5">
            <button
              onClick={() => {
                setOpen(false);
                navigate("/inbox");
              }}
              className="w-full flex items-center justify-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              View all notifications
              <ChevronRight className="h-3 w-3" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
