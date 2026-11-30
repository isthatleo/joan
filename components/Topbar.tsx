"use client";

import { useMemo, useState, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bell, ChevronDown, Home, LogOut, Menu, Settings, User } from "lucide-react";
import { useAuthStore } from "@/stores/auth";
import { authClient } from "@/lib/auth-client";
import { getResolvedTenantLoginPath, getTenantDashboardPath, resolveTenantSlug, withTenantPrefix } from "@/lib/tenant-routing";
import { ThemeToggle } from "./theme/ThemeToggle";
import { cn } from "@/lib/utils";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { NotificationDialog } from "./NotificationDialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui";
import { connectRealtimeSocket, socket } from "@/lib/socket";
import { playNotificationSound } from "@/lib/notification-sounds";

interface BreadcrumbItem {
  label: string;
  href?: string;
}

interface TopbarProps {
  breadcrumbs?: BreadcrumbItem[];
  onMobileMenuClick?: () => void;
}

let cachedNotificationSoundSettings: { sound: string; volume: number; customDataUrl: string } | null = null;

/**
 * Auto-derive breadcrumbs from the current pathname when none are passed.
 * "/admin/departments" → [Admin, Departments]
 * "/" → [Dashboard]
 *
 * Dynamic record identifiers are deliberately rendered as "Details" so
 * patient or workspace identifiers never leak into the global chrome.
 */
function deriveBreadcrumbs(pathname: string): BreadcrumbItem[] {
  if (pathname === "/" || pathname === "") return [{ label: "Dashboard" }];
  const parts = pathname.split("/").filter(Boolean);
  return parts.map((seg, i) => {
    const href = "/" + parts.slice(0, i + 1).join("/");
    const looksLikeRecordId =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(seg) ||
      /^[0-9a-f]{20,32}$/i.test(seg) ||
      /^\d{6,}$/.test(seg);
    const label = looksLikeRecordId
      ? "Details"
      : seg === "tenant"
        ? "Workspace"
        : seg
            .split("-")
            .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
            .join(" ");
    return i === parts.length - 1 ? { label } : { label, href };
  });
}

export function Topbar({ breadcrumbs, onMobileMenuClick }: TopbarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuthStore();
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [selectedNotification, setSelectedNotification] = useState<any>(null);
  const [notificationDialogOpen, setNotificationDialogOpen] = useState(false);
  const notificationSoundRef = useRef({ sound: "chime", volume: 0.65, customDataUrl: "" });
  const playedNotificationIdsRef = useRef<Set<string>>(new Set());
  const lastFallbackNotificationIdRef = useRef<string | null>(null);
  const queryClient = useQueryClient();

  // Extract tenant slug from pathname
  const tenantSlug = useMemo(() => {
    const hostname = typeof window !== "undefined" ? window.location.hostname : null;
    const storedSlug = typeof window !== "undefined" ? sessionStorage.getItem("active_tenant_slug") : null;
    return resolveTenantSlug(pathname, hostname, storedSlug);
  }, [pathname]);
  const hostname = typeof window !== "undefined" ? window.location.hostname : null;
  const dashboardHref = tenantSlug
    ? getTenantDashboardPath(tenantSlug, user?.role ?? null, hostname)
    : "/";
  const showTenantSettings = user?.role === "hospital_admin";

  const crumbs = useMemo(
    () => (breadcrumbs && breadcrumbs.length ? breadcrumbs : deriveBreadcrumbs(pathname)),
    [breadcrumbs, pathname]
  );

  // Construct base URL for notifications API
  const notificationApiBaseUrl = useMemo(() => {
    let url = `/api/notifications?userId=${user?.id}`;
    if (tenantSlug) {
      url += `&tenantId=${tenantSlug}`;
    }
    return url;
  }, [user?.id, tenantSlug]);

  // Fetch notification count
  const { data: notificationData } = useQuery({
    queryKey: ["notification-count", user?.id, tenantSlug],
    queryFn: async () => {
      const response = await fetch(`${notificationApiBaseUrl}&countOnly=true`);
      if (!response.ok) throw new Error("Failed to fetch notification count");
      return response.json();
    },
    enabled: !!user?.id,
    staleTime: 60_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });

  // Fetch notifications for dropdown
  const { data: notificationsData } = useQuery({
    queryKey: ["notifications", user?.id, tenantSlug],
    queryFn: async () => {
      const response = await fetch(notificationApiBaseUrl);
      if (!response.ok) throw new Error("Failed to fetch notifications");
      return response.json();
    },
    enabled: !!user?.id && notifOpen,
    staleTime: 30_000,
    refetchInterval: notifOpen ? 60_000 : false,
    refetchIntervalInBackground: false,
  });

  const unreadCount = notificationData?.unreadCount || 0;

  useEffect(() => {
    if (!user?.id) return;
    const latestNonMessageUnread = notificationsData?.notifications?.find((notification: any) => !notification.read && notification.type !== "message");
    if (!latestNonMessageUnread?.id) return;
    if (lastFallbackNotificationIdRef.current === null) {
      lastFallbackNotificationIdRef.current = latestNonMessageUnread.id;
      return;
    }
    if (latestNonMessageUnread.id !== lastFallbackNotificationIdRef.current) {
      lastFallbackNotificationIdRef.current = latestNonMessageUnread.id;
      playNotificationSound(notificationSoundRef.current);
    }
  }, [notificationsData?.notifications, user?.id]);

  useEffect(() => {
    if (!user?.id) return;
    if (cachedNotificationSoundSettings) {
      notificationSoundRef.current = cachedNotificationSoundSettings;
      return;
    }

    let active = true;
    void fetch("/api/users/settings", { cache: "no-store", credentials: "include" })
      .then((response) => response.json())
      .then((settings) => {
        if (!active) return;
        const notifications = settings?.notifications || {};
        cachedNotificationSoundSettings = {
          sound: String(notifications.notificationSound || "chime"),
          volume: typeof notifications.notificationVolume === "number" ? notifications.notificationVolume : 0.65,
          customDataUrl: String(notifications.customNotificationSoundDataUrl || ""),
        };
        notificationSoundRef.current = cachedNotificationSoundSettings;
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id) return;

    void connectRealtimeSocket({
      userId: user.id,
      tenantId: user.tenantId,
    });

    const onNotification = (payload: any) => {
      if (!payload || payload.type === "message") return;
      const notificationId = payload.id || payload.notificationId || payload.metadata?.notificationId || payload.metadata?.messageId;
      if (notificationId) {
        if (playedNotificationIdsRef.current.has(notificationId)) return;
        playedNotificationIdsRef.current.add(notificationId);
        window.setTimeout(() => {
          playedNotificationIdsRef.current.delete(notificationId);
        }, 10_000);
      }

      playNotificationSound(notificationSoundRef.current);
      queryClient.invalidateQueries({ queryKey: ["notification-count"] });
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    };

    socket.on("notification", onNotification);
    return () => {
      socket.off("notification", onNotification);
    };
  }, [queryClient, user?.id, user?.tenantId]);

  useEffect(() => {
    if (!user?.id) return;

    const heartbeatPath = tenantSlug ? `/api/tenant/${tenantSlug}/messages/presence` : "/api/messages/presence";
    const sendHeartbeat = () =>
      fetch(heartbeatPath, {
        method: "POST",
        cache: "no-store",
        credentials: "include",
        keepalive: true,
      }).catch(() => undefined);

    void sendHeartbeat();
    const interval = window.setInterval(sendHeartbeat, 10_000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void sendHeartbeat();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [tenantSlug, user?.id]);

  const formatTime = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffInMinutes = Math.floor((now.getTime() - date.getTime()) / (1000 * 60));

    if (diffInMinutes < 1) return "Just now";
    if (diffInMinutes < 60) return `${diffInMinutes}m ago`;
    if (diffInMinutes < 1440) return `${Math.floor(diffInMinutes / 60)}h ago`;
    return format(date, "MMM dd");
  };

  const handleLogout = async () => {
    try {
      await authClient.signOut();
    } catch (e) {
      // ignore
    }
    logout();
    const hostname = typeof window !== "undefined" ? window.location.hostname : null;
    const storedSlug = typeof window !== "undefined" ? sessionStorage.getItem("active_tenant_slug") : null;
    router.push(getResolvedTenantLoginPath(pathname, hostname, storedSlug, user?.role));
  };

  // Close dropdowns when clicking outside
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (notifOpen && notifRef.current && !notifRef.current.contains(target)) {
        setNotifOpen(false);
      }
      if (profileOpen && profileRef.current && !profileRef.current.contains(target)) {
        setProfileOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [notifOpen, profileOpen]);

  return (
    <header className={cn(
      "relative sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80",
      onMobileMenuClick ? "gap-2 px-3 sm:px-4 lg:px-6" : "gap-4 px-6"
    )}>
      <span className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-primary via-primary/40 to-transparent" />
      {/* Breadcrumbs */}
      <div className="flex min-w-0 items-center gap-2">
        {onMobileMenuClick ? (
          <button
            type="button"
            onClick={onMobileMenuClick}
            aria-label="Open navigation menu"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground lg:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>
        ) : null}
      <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 overflow-hidden text-sm">
        <Link href={dashboardHref} className="text-muted-foreground hover:text-foreground">
          <Home className="h-4 w-4" />
        </Link>
        {(onMobileMenuClick ? crumbs.slice(-2) : crumbs).map((c, i) => (
          <div key={`${c.label}-${i}`} className="flex items-center gap-1.5">
            <span className="text-muted-foreground/60">/</span>
            {c.href ? (
              <Link href={withTenantPrefix(c.href, tenantSlug, hostname)} className={cn("text-muted-foreground hover:text-foreground", onMobileMenuClick && "max-w-[7rem] truncate sm:max-w-none")}>
                {c.label}
              </Link>
            ) : (
              <span className={cn("font-medium text-foreground", onMobileMenuClick && "max-w-[9rem] truncate sm:max-w-none")}>{c.label}</span>
            )}
          </div>
        ))}
      </nav>
      </div>

      {/* Right cluster */}
      <div className="flex items-center gap-1">
        <ThemeToggle />

        {/* Notifications */}
        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={() => setNotifOpen((v) => !v)}
            aria-label="Notifications"
            className="relative flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-primary" />
            )}
          </button>
          {notifOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setNotifOpen(false)} />
              <div className="absolute right-0 top-full z-50 mt-2 w-80 overflow-hidden rounded-xl border border-border bg-popover shadow-lg">
                <div className="border-b border-border px-4 py-3">
                  <p className="text-sm font-semibold">Notifications</p>
                  {unreadCount > 0 && (
                    <p className="text-xs text-muted-foreground">{unreadCount} unread</p>
                  )}
                </div>
                <div className="max-h-80 overflow-y-auto p-2 text-sm text-muted-foreground">
                  {notificationsData?.notifications?.slice(0, 5).map((notification: any) => (
                    <div
                      key={notification.id}
                      className={cn(
                        "rounded-lg px-3 py-2 hover:bg-muted cursor-pointer",
                        !notification.read && "bg-primary/5"
                      )}
                      onClick={() => {
                        setSelectedNotification(notification);
                        setNotificationDialogOpen(true);
                        setNotifOpen(false);
                      }}
                    >
                      <p className="font-medium text-foreground text-sm line-clamp-1">
                        {notification.title}
                      </p>
                      <p className="text-xs text-muted-foreground line-clamp-2">
                        {notification.message}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {formatTime(notification.createdAt)}
                      </p>
                    </div>
                  )) || (
                    <div className="rounded-lg px-3 py-2">
                      <p className="font-medium text-foreground">Welcome to Joan Healthcare OS</p>
                      <p className="text-xs">You're all set. Explore your dashboard.</p>
                    </div>
                  )}
                </div>
                <div className="border-t border-border p-2">
                  <Link
                    href={withTenantPrefix("/notifications", tenantSlug, hostname)}
                    className="block w-full text-center text-sm text-primary hover:underline"
                    onClick={() => setNotifOpen(false)}
                  >
                    View all notifications
                  </Link>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Profile */}
        <div className="relative ml-1 sm:ml-2" ref={profileRef}>
          <button
            type="button"
            onClick={() => setProfileOpen((v) => !v)}
            className="flex items-center gap-2 rounded-lg px-2 py-1.5 transition-colors hover:bg-muted"
          >
            <Avatar className="h-8 w-8">
              <AvatarImage src={user?.avatar || undefined} alt={user?.fullName || "User"} />
              <AvatarFallback className="text-xs font-semibold">
                {(user?.fullName || user?.email || "U").charAt(0).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div className="hidden text-left sm:block">
              <p className="text-sm font-medium leading-tight text-foreground">
                {user?.fullName || "User"}
              </p>
              <p className="text-[11px] capitalize leading-tight text-muted-foreground">
                {(user?.role || "staff").replace(/_/g, " ")}
              </p>
            </div>
            <ChevronDown className="hidden h-4 w-4 text-muted-foreground sm:block" />
          </button>

           {profileOpen && (
             <>
               <div className="fixed inset-0 z-40" onClick={() => setProfileOpen(false)} />
               <div className="absolute right-0 top-full z-50 mt-2 w-52 overflow-hidden rounded-xl border border-border bg-popover py-1 shadow-lg">
                 <Link
                   href={withTenantPrefix("/profile", tenantSlug, hostname)}
                   className="flex items-center gap-2 px-3 py-2 text-sm text-foreground hover:bg-muted"
                   onClick={() => setProfileOpen(false)}
                 >
                   <User className="h-4 w-4" /> My Profile
                 </Link>
                 <Link
                   href={withTenantPrefix("/profile/settings", tenantSlug, hostname)}
                   className="flex items-center gap-2 px-3 py-2 text-sm text-foreground hover:bg-muted"
                   onClick={() => setProfileOpen(false)}
                 >
                   <Settings className="h-4 w-4" /> Settings
                 </Link>
                 {tenantSlug && showTenantSettings && (
                   <>
                     <div className="my-1 border-t border-border" />
                     <Link
                       href={withTenantPrefix("/settings", tenantSlug, hostname)}
                       className="flex items-center gap-2 px-3 py-2 text-sm text-foreground hover:bg-muted"
                       onClick={() => setProfileOpen(false)}
                     >
                       <Settings className="h-4 w-4" /> Hospital Settings
                     </Link>
                   </>
                 )}
                 <div className="my-1 border-t border-border" />
                 <button
                   type="button"
                   onClick={handleLogout}
                   className={cn(
                     "flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-destructive hover:bg-muted"
                   )}
                 >
                   <LogOut className="h-4 w-4" /> Sign out
                 </button>
               </div>
             </>
           )}
        </div>
      </div>

      {/* Notification Dialog - Moved outside to avoid portal issues */}
      {selectedNotification && (
        <NotificationDialog
          open={notificationDialogOpen}
          onOpenChange={setNotificationDialogOpen}
          notification={selectedNotification}
          onMarkAsRead={(notificationId) => {
            fetch(`/api/notifications/${notificationId}/read`, {
              method: "POST",
            }).then(() => {
              queryClient.invalidateQueries({ queryKey: ["notification-count"] });
              if (notifOpen) {
                queryClient.invalidateQueries({ queryKey: ["notifications"] });
              }
              setSelectedNotification((prev: any) => (prev ? { ...prev, read: true } : null));
            });
          }}
        />
      )}
    </header>
  );
}
