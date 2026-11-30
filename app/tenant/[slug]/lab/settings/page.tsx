"use client";

import { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { useAuthStore } from "@/stores/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/PageHeader";
import { SectionCard } from "@/components/SectionCard";
import { StatusPill } from "@/components/StatusPill";
import {
  AlertCircle,
  ArrowLeft,
  Bell,
  Clock,
  Key,
  Palette,
  Save,
  Shield,
  User,
} from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PhoneNumberInput } from "@/components/forms/PhoneNumberInput";

interface LabTechnicianSettings {
  displayName: string;
  email: string;
  phone?: string;

  // Notification Settings
  emailNotifications: boolean;
  labOrderAlerts: boolean;
  resultReadyAlerts: boolean;
  inventoryAlerts: boolean;
  systemNotifications: boolean;

  // Preferences
  theme: "light" | "dark" | "system";
  language: string;
  timezone: string;
  dateFormat: string;
  timeFormat: "12h" | "24h";

  // Dashboard Settings
  itemsPerPage: number;
  autoRefresh: boolean;
  refreshInterval: number;
  defaultView: "dashboard" | "orders" | "results";
}

type SettingsTab = "profile" | "notifications" | "preferences" | "security";

const tabs: Array<{ id: SettingsTab; label: string; icon: typeof User }> = [
  { id: "profile", label: "Profile", icon: User },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "preferences", label: "Preferences", icon: Palette },
  { id: "security", label: "Security", icon: Shield },
];

export default function LabSettingsPage() {
  const params = useParams();
  const slug = params?.slug as string;
  const { user } = useAuthStore();
  const queryClient = useQueryClient();

  const [settings, setSettings] = useState<LabTechnicianSettings | null>(null);
  const [hasChanges, setHasChanges] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [activeTab, setActiveTab] = useState<SettingsTab>("profile");

  // Fetch settings
  const { data: settingsData, isLoading } = useQuery({
    queryKey: ["lab-settings", slug, user?.id],
    queryFn: async () => {
      const response = await fetch(`/api/lab/settings`);
      if (!response.ok) throw new Error("Failed to fetch settings");
      return response.json();
    },
  });

  useEffect(() => {
    if (settingsData) {
      setSettings(settingsData);
    }
  }, [settingsData]);

  const updateSettingsMutation = useMutation({
    mutationFn: async (updates: Partial<LabTechnicianSettings>) => {
      const response = await fetch("/api/lab/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });
      if (!response.ok) throw new Error("Failed to update settings");
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["lab-settings"] });
      setHasChanges(false);
    },
  });

  const handleSettingChange = (key: string, value: any) => {
    setSettings(prev => prev ? { ...prev, [key]: value } : null);
    setHasChanges(true);
  };

  const handleSave = () => {
    if (settings) {
      updateSettingsMutation.mutate(settings);
    }
  };

  const header = (
    <PageHeader
      eyebrow="Dashboard Settings"
      title="Lab Technician Settings"
      subtitle="Manage your profile, notifications, and preferences."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill tone={hasChanges ? "warning" : "success"} withDot>
            {hasChanges ? "Unsaved changes" : "All changes saved"}
          </StatusPill>
          <Button asChild variant="ghost" size="sm">
            <Link href={`/tenant/${slug}/lab`}>
              <ArrowLeft />
              Back to Dashboard
            </Link>
          </Button>
          {hasChanges && (
            <Button size="sm" onClick={handleSave} disabled={updateSettingsMutation.isPending}>
              <Save />
              {updateSettingsMutation.isPending ? "Saving..." : "Save Changes"}
            </Button>
          )}
        </div>
      }
    />
  );

  if (isLoading) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <SectionCard>
          <div className="py-12 text-center text-sm text-muted-foreground">Loading settings...</div>
        </SectionCard>
      </div>
    );
  }

  if (!settings) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <SectionCard>
          <div className="flex flex-col items-center gap-3 py-12 text-center">
            <AlertCircle className="size-10 text-destructive" />
            <p className="text-sm text-muted-foreground">Failed to load settings</p>
          </div>
        </SectionCard>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {header}

      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
        <nav className="flex flex-wrap gap-1 border-b border-border px-3 pt-2" aria-label="Settings sections">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 rounded-t-lg border-b-2 px-3 py-3 text-sm font-medium transition-colors ${
                  activeTab === tab.id
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                <Icon className="size-4" />
                {tab.label}
              </button>
            );
          })}
        </nav>

        <div className="p-5 sm:p-6">
          {/* Profile Tab */}
          {activeTab === "profile" && (
            <SectionCard
              className="border-none bg-transparent shadow-none"
              title="Profile information"
              description="Basic details associated with your workspace account."
              leadIcon={<User className="size-4" />}
            >
              <div className="grid max-w-2xl grid-cols-1 gap-5 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="displayName">Display Name</Label>
                  <Input
                    id="displayName"
                    type="text"
                    value={settings.displayName}
                    onChange={e => handleSettingChange("displayName", e.target.value)}
                    className="h-10 px-4"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email">Email Address</Label>
                  <Input
                    id="email"
                    type="email"
                    value={settings.email}
                    onChange={e => handleSettingChange("email", e.target.value)}
                    className="h-10 px-4"
                  />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="phone">Phone Number</Label>
                  <PhoneNumberInput
                    id="phone"
                    value={settings.phone || ""}
                    onChange={value => handleSettingChange("phone", value)}
                    placeholder="+1 (555) 000-0000"
                    className="h-10"
                  />
                </div>
                <div className="border-t border-border pt-4 sm:col-span-2">
                  <Button variant="outline" onClick={() => setShowPasswordModal(true)}>
                    <Key />
                    Change Password
                  </Button>
                </div>
              </div>
            </SectionCard>
          )}

          {/* Notifications Tab */}
          {activeTab === "notifications" && (
            <SectionCard
              className="border-none bg-transparent shadow-none"
              title="Alert preferences"
              description="Choose which lab workspace events reach you."
              leadIcon={<Bell className="size-4" />}
            >
              <div className="max-w-2xl space-y-3">
                {[
                  { key: "labOrderAlerts", label: "Lab Order Alerts", description: "Get notified when new lab orders arrive" },
                  { key: "resultReadyAlerts", label: "Result Ready Alerts", description: "Get notified when test results are ready" },
                  { key: "inventoryAlerts", label: "Inventory Alerts", description: "Get notified about low stock items" },
                  { key: "emailNotifications", label: "Email Notifications", description: "Receive alerts via email" },
                  { key: "systemNotifications", label: "System Notifications", description: "Get system-wide notifications" },
                ].map(item => (
                  <div key={item.key} className="flex items-center justify-between gap-4 rounded-xl border border-border bg-muted/30 p-4">
                    <div>
                      <p className="text-sm font-medium text-foreground">{item.label}</p>
                      <p className="mt-1 text-xs text-muted-foreground">{item.description}</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={Boolean(settings[item.key as keyof LabTechnicianSettings])}
                      aria-label={item.label}
                      onClick={() => handleSettingChange(item.key, !settings[item.key as keyof LabTechnicianSettings])}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                        settings[item.key as keyof LabTechnicianSettings]
                          ? "bg-primary"
                          : "bg-muted"
                      }`}
                    >
                      <span
                        className={`inline-block size-4 transform rounded-full bg-white transition-transform ${
                          settings[item.key as keyof LabTechnicianSettings] ? "translate-x-6" : "translate-x-1"
                        }`}
                      />
                    </button>
                  </div>
                ))}
              </div>
            </SectionCard>
          )}

          {/* Preferences Tab */}
          {activeTab === "preferences" && (
            <SectionCard
              className="border-none bg-transparent shadow-none"
              title="Preferences"
              description="Set the display language, theme, and workspace conventions."
              leadIcon={<Palette className="size-4" />}
            >
              <div className="max-w-2xl space-y-6">
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="theme">Theme</Label>
                    <select
                      id="theme"
                      value={settings.theme}
                      onChange={e => handleSettingChange("theme", e.target.value)}
                      className="h-10 w-full rounded-lg border border-border bg-background px-3 text-foreground focus:outline-none focus:border-primary"
                    >
                      <option value="light">Light</option>
                      <option value="dark">Dark</option>
                      <option value="system">System</option>
                    </select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="language">Language</Label>
                    <select
                      id="language"
                      value={settings.language}
                      onChange={e => handleSettingChange("language", e.target.value)}
                      className="h-10 w-full rounded-lg border border-border bg-background px-3 text-foreground focus:outline-none focus:border-primary"
                    >
                      <option value="en">English</option>
                      <option value="es">Español</option>
                      <option value="fr">Français</option>
                      <option value="de">Deutsch</option>
                    </select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="timezone">Timezone</Label>
                    <select
                      id="timezone"
                      value={settings.timezone}
                      onChange={e => handleSettingChange("timezone", e.target.value)}
                      className="h-10 w-full rounded-lg border border-border bg-background px-3 text-foreground focus:outline-none focus:border-primary"
                    >
                      <option value="UTC">UTC</option>
                      <option value="EST">Eastern Time</option>
                      <option value="CST">Central Time</option>
                      <option value="MST">Mountain Time</option>
                      <option value="PST">Pacific Time</option>
                    </select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="dateFormat">Date Format</Label>
                    <select
                      id="dateFormat"
                      value={settings.dateFormat}
                      onChange={e => handleSettingChange("dateFormat", e.target.value)}
                      className="h-10 w-full rounded-lg border border-border bg-background px-3 text-foreground focus:outline-none focus:border-primary"
                    >
                      <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                      <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                      <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                    </select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="timeFormat">Time Format</Label>
                    <select
                      id="timeFormat"
                      value={settings.timeFormat}
                      onChange={e => handleSettingChange("timeFormat", e.target.value)}
                      className="h-10 w-full rounded-lg border border-border bg-background px-3 text-foreground focus:outline-none focus:border-primary"
                    >
                      <option value="12h">12 Hour</option>
                      <option value="24h">24 Hour</option>
                    </select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="defaultView">Default View</Label>
                    <select
                      id="defaultView"
                      value={settings.defaultView}
                      onChange={e => handleSettingChange("defaultView", e.target.value)}
                      className="h-10 w-full rounded-lg border border-border bg-background px-3 text-foreground focus:outline-none focus:border-primary"
                    >
                      <option value="dashboard">Dashboard</option>
                      <option value="orders">Lab Orders</option>
                      <option value="results">Lab Results</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-4 border-t border-border pt-4">
                  <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
                    <Clock className="size-4 text-muted-foreground" />
                    Dashboard Options
                  </p>

                  <div className="space-y-2">
                    <Label htmlFor="itemsPerPage">Items Per Page</Label>
                    <Input
                      id="itemsPerPage"
                      type="number"
                      min="10"
                      max="100"
                      value={settings.itemsPerPage}
                      onChange={e => handleSettingChange("itemsPerPage", parseInt(e.target.value))}
                      className="h-10 px-4"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-muted/30 p-4">
                    <div>
                      <p className="text-sm font-medium text-foreground">Auto Refresh</p>
                      <p className="mt-1 text-xs text-muted-foreground">Automatically refresh data at intervals</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.autoRefresh}
                      aria-label="Auto Refresh"
                      onClick={() => handleSettingChange("autoRefresh", !settings.autoRefresh)}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                        settings.autoRefresh ? "bg-primary" : "bg-muted"
                      }`}
                    >
                      <span
                        className={`inline-block size-4 transform rounded-full bg-white transition-transform ${
                          settings.autoRefresh ? "translate-x-6" : "translate-x-1"
                        }`}
                      />
                    </button>
                  </div>

                  {settings.autoRefresh && (
                    <div className="space-y-2">
                      <Label htmlFor="refreshInterval">Refresh Interval (seconds)</Label>
                      <Input
                        id="refreshInterval"
                        type="number"
                        min="10"
                        max="300"
                        value={settings.refreshInterval}
                        onChange={e => handleSettingChange("refreshInterval", parseInt(e.target.value))}
                        className="h-10 px-4"
                      />
                    </div>
                  )}
                </div>
              </div>
            </SectionCard>
          )}

          {/* Security Tab */}
          {activeTab === "security" && (
            <div className="max-w-2xl space-y-5">
              <div className="rounded-xl border border-info/30 bg-info-soft px-4 py-3 text-sm text-info-soft-foreground">
                <strong>Security Tip:</strong> Keep your password strong and unique. Never share your sign-in details with anyone.
              </div>

              <SectionCard
                className="border-none bg-transparent shadow-none"
                title="Password management"
                description="Update the password used to access this workspace."
                leadIcon={<Key className="size-4" />}
              >
                <Button variant="outline" onClick={() => setShowPasswordModal(true)}>
                  <Key />
                  Change Password
                </Button>
              </SectionCard>

              <SectionCard
                className="border-none bg-transparent shadow-none"
                title="Session information"
                description="Current workspace session details."
                leadIcon={<Shield className="size-4" />}
              >
                <div className="space-y-3">
                  {[
                    { label: "Current Session", value: "Active", tone: true },
                    { label: "Last Login", value: "Today at 10:30 AM", tone: false },
                    { label: "Session Timeout", value: "30 minutes", tone: false },
                  ].map((row) => (
                    <div key={row.label} className="flex items-center justify-between rounded-xl border border-border bg-muted/30 px-4 py-3">
                      <span className="text-sm text-muted-foreground">{row.label}</span>
                      {row.tone ? (
                        <StatusPill tone="success" withDot>{row.value}</StatusPill>
                      ) : (
                        <span className="text-sm font-semibold text-foreground">{row.value}</span>
                      )}
                    </div>
                  ))}
                </div>
              </SectionCard>
            </div>
          )}
        </div>
      </div>

      {/* Password Change Modal */}
      {showPasswordModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md overflow-hidden rounded-xl border border-border bg-card shadow-lg">
            <div className="relative border-b border-border px-5 py-4">
              <span className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-primary via-primary/50 to-transparent" />
              <h2 className="text-lg font-semibold text-foreground">Change Password</h2>
            </div>
            <div className="space-y-4 px-5 py-5">
              <div className="space-y-2">
                <Label htmlFor="currentPassword">Current Password</Label>
                <Input id="currentPassword" type="password" placeholder="Current Password" className="h-10 px-4" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="newPassword">New Password</Label>
                <Input id="newPassword" type="password" placeholder="New Password" className="h-10 px-4" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirmPassword">Confirm New Password</Label>
                <Input id="confirmPassword" type="password" placeholder="Confirm New Password" className="h-10 px-4" />
              </div>
            </div>
            <div className="flex gap-3 border-t border-border px-5 py-4">
              <Button variant="outline" className="flex-1" onClick={() => setShowPasswordModal(false)}>
                Cancel
              </Button>
              <Button className="flex-1">Update Password</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
