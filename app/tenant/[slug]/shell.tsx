"use client";

import { AICopilotButton } from "@/components/AICopilotButton";
import { PlanLimitBanner } from "@/components/billing/PlanLimitBanner";
import { Sidebar } from "@/components/Sidebar";
import { Topbar } from "@/components/Topbar";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { PlatformCopilotButton } from "@/components/platform-copilot/PlatformCopilotButton";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { normalizeTenantModules, getModuleKeyForPath, isTenantModuleEnabled } from "@/lib/tenant-modules";
import { getTenantSettingsSyncEventName } from "@/lib/hospital-settings-sync";
import { applyTenantPreferences } from "@/lib/tenant-preferences";
import { getTenantLoginPath, isTenantLoginPath, withTenantPrefix } from "@/lib/tenant-routing";
import { useAuthStore } from "@/stores/auth";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { authClient } from "@/lib/auth-client";

interface TenantInfo {
  id: string;
  name: string;
  slug: string;
  plan: string;
  logoUrl: string | null;
}

function PersistTenantContext({ tenant }: { tenant: TenantInfo }) {
  useEffect(() => {
    try {
      document.cookie = `x-tenant-slug=${tenant.slug}; path=/; SameSite=Lax`;
      sessionStorage.setItem("active_tenant_slug", tenant.slug);
      sessionStorage.setItem("active_tenant_id", tenant.id);
      sessionStorage.setItem("active_tenant_name", tenant.name);

      if (tenant.logoUrl) {
        sessionStorage.setItem("active_tenant_logo", tenant.logoUrl);
      } else {
        sessionStorage.removeItem("active_tenant_logo");
      }

      if (sessionStorage.getItem("active_tenant_settings_loading") === tenant.id) {
        return;
      }
      sessionStorage.setItem("active_tenant_settings_loading", tenant.id);

      fetch(`/api/tenants/${tenant.slug}/settings`, {
        credentials: "include",
      })
        .then(async (response) => {
          if (!response.ok) return null;
          return response.json();
        })
        .then((data) => {
          const branding = data?.branding || {};
          const hospitalName = branding.hospitalName || data?.hospital?.name || data?.tenant?.name || tenant.name;
          const logoUrl = branding.logoUrl || data?.tenant?.logoUrl || tenant.logoUrl || "";
          const primaryColor = branding.primaryColor || "";
          const accentColor = branding.accentColor || primaryColor;

          sessionStorage.setItem("active_tenant_name", hospitalName);
          if (logoUrl) {
            sessionStorage.setItem("active_tenant_logo", logoUrl);
          } else {
            sessionStorage.removeItem("active_tenant_logo");
          }
          if (primaryColor) {
            document.documentElement.style.setProperty("--color-primary", primaryColor);
            document.documentElement.style.setProperty("--color-accent", accentColor);
          }
          if (data?.modules) {
            sessionStorage.setItem("active_tenant_modules", JSON.stringify(normalizeTenantModules(data.modules)));
          }
          if (data?.preferences) {
            sessionStorage.setItem("active_tenant_preferences", JSON.stringify(data.preferences));
            applyTenantPreferences(data.preferences);
          }
          if (data?.workflow) {
            sessionStorage.setItem("active_tenant_workflow", JSON.stringify(data.workflow));
          }
          localStorage.setItem(`hospital_settings_${tenant.id}`, JSON.stringify({
            name: hospitalName,
            logoUrl,
            primaryColor,
            accentColor,
            modules: data?.modules ? normalizeTenantModules(data.modules) : undefined,
            preferences: data?.preferences,
            workflow: data?.workflow,
          }));
          window.dispatchEvent(new CustomEvent(getTenantSettingsSyncEventName(), {
            detail: {
              name: hospitalName,
              logoUrl,
              primaryColor,
              accentColor,
              modules: data?.modules ? normalizeTenantModules(data.modules) : undefined,
              preferences: data?.preferences,
              workflow: data?.workflow,
            },
          }));
        })
        .catch(() => {})
        .finally(() => {
          try {
            if (sessionStorage.getItem("active_tenant_settings_loading") === tenant.id) {
              sessionStorage.removeItem("active_tenant_settings_loading");
            }
          } catch {}
        });
    } catch {}
  }, [tenant.id, tenant.logoUrl, tenant.name, tenant.slug]);

  return null;
}

function AuthenticatedShell({
  tenant,
  children,
}: {
  tenant: TenantInfo;
  children: React.ReactNode;
}) {
  const { user, isLoading } = useAuthStore();
  const pathname = usePathname();
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const mobileNavEnabled = user?.role === "patient" || user?.role === "guardian";
  const dashboardHref = user
    ? `/${user.role === "hospital_admin" ? "admin" : user.role === "lab_technician" ? "lab" : user.role === "pharmacist" ? "pharmacy" : user.role === "receptionist" ? "reception" : user.role}`
    : null;

  useEffect(() => {
    if (typeof window === "undefined" || !dashboardHref) return;

    const checkModuleAccess = () => {
      try {
        const raw = sessionStorage.getItem("active_tenant_modules");
        if (!raw) return;
        const modules = normalizeTenantModules(JSON.parse(raw));
        const moduleKey = getModuleKeyForPath(pathname);
        if (moduleKey && !isTenantModuleEnabled(modules, moduleKey) && pathname !== dashboardHref) {
          window.location.replace(dashboardHref);
        }
      } catch {}
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key && event.key !== "active_tenant_modules" && !event.key.startsWith("hospital_settings_")) return;
      checkModuleAccess();
    };

    checkModuleAccess();
    window.addEventListener(getTenantSettingsSyncEventName(), checkModuleAccess as EventListener);
    window.addEventListener("storage", handleStorage);

    return () => {
      window.removeEventListener(getTenantSettingsSyncEventName(), checkModuleAccess as EventListener);
      window.removeEventListener("storage", handleStorage);
    };
  }, [dashboardHref, pathname]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const applyStoredPreferences = () => {
      try {
        const raw = sessionStorage.getItem("active_tenant_preferences");
        if (!raw) return;
        applyTenantPreferences(JSON.parse(raw));
      } catch {}
    };

    const applyIncomingPreferences = (preferences: unknown) => {
      if (!preferences || typeof preferences !== "object") return;
      try {
        sessionStorage.setItem("active_tenant_preferences", JSON.stringify(preferences));
        applyTenantPreferences(preferences as any);
      } catch {}
    };

    const refreshPreferences = async () => {
      if (sessionStorage.getItem("active_tenant_preferences")) return;
      if (sessionStorage.getItem("active_tenant_settings_loading") === tenant.id) return;

      try {
        sessionStorage.setItem("active_tenant_settings_loading", tenant.id);
        const response = await fetch(`/api/tenants/${tenant.slug}/settings`, {
          credentials: "include",
        });
        if (!response.ok) return;
        const data = await response.json().catch(() => null);
        if (data?.preferences) {
          sessionStorage.setItem("active_tenant_preferences", JSON.stringify(data.preferences));
          applyTenantPreferences(data.preferences);
        }
      } catch {
      } finally {
        try {
          if (sessionStorage.getItem("active_tenant_settings_loading") === tenant.id) {
            sessionStorage.removeItem("active_tenant_settings_loading");
          }
        } catch {}
      }
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key && event.key !== "active_tenant_preferences" && !event.key.startsWith("hospital_settings_")) return;
      if (event.key?.startsWith("hospital_settings_") && event.newValue) {
        try {
          const update = JSON.parse(event.newValue);
          if (update?.preferences) {
            applyIncomingPreferences(update.preferences);
            return;
          }
        } catch {}
      }
      applyStoredPreferences();
    };

    const handleTenantSettingsEvent = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      if (detail?.preferences) {
        applyIncomingPreferences(detail.preferences);
        return;
      }
      if (detail?.workflow) {
        try {
          sessionStorage.setItem("active_tenant_workflow", JSON.stringify(detail.workflow));
        } catch {}
      }
      applyStoredPreferences();
    };

    applyStoredPreferences();
    void refreshPreferences();
    window.addEventListener("storage", handleStorage);
    window.addEventListener(getTenantSettingsSyncEventName(), handleTenantSettingsEvent as EventListener);
    const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(`hospital_settings_${tenant.id}`) : null;
    if (channel) {
      channel.onmessage = (event) => {
        const preferences = event.data?.data?.preferences || event.data?.preferences;
        if (preferences) applyIncomingPreferences(preferences);
        const workflow = event.data?.data?.workflow || event.data?.workflow;
        if (workflow) {
          try {
            sessionStorage.setItem("active_tenant_workflow", JSON.stringify(workflow));
          } catch {}
        }
      };
    }

    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener(getTenantSettingsSyncEventName(), handleTenantSettingsEvent as EventListener);
      channel?.close();
    };
  }, [tenant.id, tenant.slug]);

  useEffect(() => {
    if (!user || typeof window === "undefined" || isTenantLoginPath(pathname) || pathname.includes("/verify-2fa")) {
      return;
    }

    let timeoutId: number | null = null;
    let lastSecurityCheckAt = 0;
    let cachedSessionTimeout = 60;
    let cancelled = false;

    const scheduleLogout = () => {
      if (timeoutId) {
        window.clearTimeout(timeoutId);
      }
      timeoutId = window.setTimeout(async () => {
        await authClient.signOut().catch(() => null);
        window.location.replace(getTenantLoginPath(tenant.slug, window.location.hostname));
      }, cachedSessionTimeout * 60 * 1000);
    };

    const refreshSecurityPolicy = async (force = false) => {
      const now = Date.now();
      if (!force && now - lastSecurityCheckAt < 60_000) {
        scheduleLogout();
        return;
      }
      lastSecurityCheckAt = now;
      try {
        const response = await fetch(`/api/tenant/${tenant.slug}/security/session`, {
          credentials: "include",
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || cancelled) return;

        if (data?.twoFactorRequired && !data?.twoFactorVerified) {
          const verifyPath = withTenantPrefix("/verify-2fa", tenant.slug, window.location.hostname);
          window.location.replace(`${verifyPath}?redirect=${encodeURIComponent(pathname)}`);
          return;
        }

        cachedSessionTimeout = Number(data?.sessionTimeout || 60);
        scheduleLogout();
      } catch {}
    };

    const resetTimer = () => {
      void refreshSecurityPolicy(false);
    };

    const activityEvents = ["mousemove", "keydown", "click", "scroll", "touchstart"];
    void refreshSecurityPolicy(true);
    activityEvents.forEach((eventName) => window.addEventListener(eventName, resetTimer, { passive: true }));

    return () => {
      cancelled = true;
      if (timeoutId) {
        window.clearTimeout(timeoutId);
      }
      activityEvents.forEach((eventName) => window.removeEventListener(eventName, resetTimer));
    };
  }, [pathname, tenant.slug, user]);

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-subtle">
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <div className="h-2 w-2 animate-pulse rounded-full bg-orange-500" />
          Loading {tenant.name}...
        </div>
      </div>
    );
  }

  if (!user) {
    if (typeof window !== "undefined") {
      window.location.href = getTenantLoginPath(tenant.slug, window.location.hostname);
    }
    return null;
  }

  return (
    <>
      <div className="flex h-screen bg-subtle text-foreground">
        <Sidebar
          mobileEnabled={mobileNavEnabled}
          mobileOpen={mobileNavEnabled && mobileSidebarOpen}
          onMobileClose={() => setMobileSidebarOpen(false)}
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar onMobileMenuClick={mobileNavEnabled ? () => setMobileSidebarOpen(true) : undefined} />
          <main className={`flex-1 overflow-y-auto scrollbar-thin ${mobileNavEnabled ? "px-3 py-4 sm:px-4 lg:px-6 lg:py-6" : "px-6 py-6"}`}>
            <PlanLimitBanner slug={tenant.slug} />
            <div className={mobileNavEnabled ? "pt-3" : "pt-4"}>{children}</div>
          </main>
        </div>
      </div>
      {user.role === "super_admin" ? (
        <PlatformCopilotButton sessionKey={`platform-copilot:${user.id || user.email}`} />
      ) : (
        <AICopilotButton
          sessionKey={`tenant-copilot:${user.id || user.email}:${user.tenantId || user.hospitalId || tenant.slug}`}
        />
      )}
    </>
  );
}

function TenantShellRouter({
  tenant,
  children,
}: {
  tenant: TenantInfo;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const isLoginRoute = isTenantLoginPath(pathname);

  if (isLoginRoute) {
    return <>{children}</>;
  }

  return (
    <AuthProvider>
      <AuthenticatedShell tenant={tenant}>{children}</AuthenticatedShell>
    </AuthProvider>
  );
}

export function TenantDashboardShell({
  tenant,
  children,
}: {
  tenant: TenantInfo;
  children: React.ReactNode;
}) {
  return (
    <ThemeProvider>
      <PersistTenantContext tenant={tenant} />
      <TenantShellRouter tenant={tenant}>{children}</TenantShellRouter>
    </ThemeProvider>
  );
}
