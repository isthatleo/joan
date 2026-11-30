"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  AlertCircle, Bell, Clock, Eye, Loader2, Package, Pill, Save,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/PageHeader";
import { SectionCard } from "@/components/SectionCard";
import { StatusPill } from "@/components/StatusPill";

interface PharmacistSettings {
  notificationsEnabled: boolean;
  emailAlerts: boolean;
  lowStockThreshold: number;
  criticalStockThreshold: number;
  autoReorder: boolean;
  reorderLeadTime: number;
  dispensingQueueRefresh: number;
  dashboardLayout: "compact" | "default" | "expanded";
  showAnalytics: boolean;
  prescriptionValidation: boolean;
  interactionChecks: boolean;
  requireSecondVerification: boolean;
  workingHours: {
    startTime: string;
    endTime: string;
  };
}

export default function SettingsPage() {
  const params = useParams();
  const slug = params?.slug as string;
  const [settings, setSettings] = useState<PharmacistSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState("notifications");
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    fetchSettings();
  }, []);

  const fetchSettings = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/tenant/${slug}/pharmacy/settings`);
      if (res.ok) {
        setSettings(await res.json());
      }
    } catch (error) {
      console.error("Failed to fetch settings:", error);
      setMessage({ type: "error", text: "Failed to load settings" });
    } finally {
      setLoading(false);
    }
  };

  const handleSaveSettings = async () => {
    setSaving(true);
    try {
      const res = await fetch(`/api/tenant/${slug}/pharmacy/settings`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });

      if (res.ok) {
        setMessage({ type: "success", text: "Settings saved successfully" });
        setTimeout(() => setMessage(null), 3000);
      } else {
        setMessage({ type: "error", text: "Failed to save settings" });
      }
    } catch (error) {
      console.error("Failed to save settings:", error);
      setMessage({ type: "error", text: "Error saving settings" });
    } finally {
      setSaving(false);
    }
  };

  const handleSettingChange = (key: string, value: any) => {
    if (!settings) return;
    const keys = key.split(".");
    const newSettings: any = { ...settings };
    if (keys.length === 1) {
      newSettings[key as keyof PharmacistSettings] = value;
    } else {
      const parent = keys[0] as keyof PharmacistSettings;
      newSettings[parent] = { ...(newSettings[parent] || {}), [keys[1]]: value };
    }
    setSettings(newSettings);
  };

  const header = (
    <PageHeader
      eyebrow="Management"
      title="Settings"
      subtitle="Configure your pharmacy dashboard preferences."
      actions={
        message ? (
          <StatusPill tone={message.type === "success" ? "success" : "destructive"} withDot>
            {message.type === "success" ? "Saved" : "Action needed"}
          </StatusPill>
        ) : (
          <StatusPill tone="neutral" withDot>Ready</StatusPill>
        )
      }
    />
  );

  if (loading) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <SectionCard>
          <div className="flex items-center justify-center gap-3 py-16 text-sm text-muted-foreground">
            <Loader2 className="size-6 animate-spin text-primary" />
            Loading settings...
          </div>
        </SectionCard>
      </div>
    );
  }

  const tabs = [
    { id: "notifications", label: "Notifications", icon: Bell },
    { id: "inventory", label: "Inventory", icon: Package },
    { id: "dispensing", label: "Dispensing", icon: Pill },
    { id: "safety", label: "Safety", icon: AlertCircle },
    { id: "display", label: "Display", icon: Eye },
  ];

  const ToggleRow = ({
    label,
    description,
    checked,
    onChange,
  }: {
    label: string;
    description: string;
    checked: boolean;
    onChange: (checked: boolean) => void;
  }) => (
    <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-border bg-background p-4 transition-colors hover:bg-muted/50">
      <div className="min-w-0">
        <p className="font-medium text-foreground">{label}</p>
        <p className="mt-1 text-xs text-muted-foreground">{description}</p>
      </div>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        aria-label={label}
        className="size-4 shrink-0 accent-primary"
      />
    </label>
  );

  return (
    <div className="flex flex-col gap-6">
      {header}

      {message && (
        <div className={`rounded-xl border px-4 py-3 text-sm ${
          message.type === "success"
            ? "border-success/30 bg-success-soft text-success-soft-foreground"
            : "border-destructive/30 bg-destructive-soft text-destructive-soft-foreground"
        }`}>
          {message.text}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
        <nav className="flex gap-2 overflow-x-auto border-b border-border px-3 pt-2" aria-label="Settings sections">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 whitespace-nowrap rounded-t-lg border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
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
          {/* Notifications Tab */}
          {activeTab === "notifications" && settings && (
            <div className="space-y-5">
              <SectionCard title="Push notifications" description="Workspace alerts that appear inside the pharmacy dashboard." leadIcon={<Bell className="size-4" />}>
                <ToggleRow
                  label="Enable Notifications"
                  description="Receive pharmacy alerts and updates"
                  checked={settings.notificationsEnabled}
                  onChange={(value) => handleSettingChange("notificationsEnabled", value)}
                />
              </SectionCard>

              <SectionCard title="Email alerts" description="Stock updates delivered to your inbox.">
                <ToggleRow
                  label="Stock Alerts via Email"
                  description="Get notified about low stock items"
                  checked={settings.emailAlerts}
                  onChange={(value) => handleSettingChange("emailAlerts", value)}
                />
              </SectionCard>

              <SectionCard title="Notification frequency" description="Control how quickly the queue checks for changes.">
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-background p-4">
                  <div>
                    <p className="font-medium text-foreground">Queue Refresh Rate</p>
                    <p className="mt-1 text-xs text-muted-foreground">How often to check for new items</p>
                  </div>
                  <select
                    value={settings.dispensingQueueRefresh}
                    onChange={(e) => handleSettingChange("dispensingQueueRefresh", parseInt(e.target.value))}
                    aria-label="Queue refresh rate"
                    className="h-10 rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none"
                  >
                    <option value={5}>Every 5 seconds</option>
                    <option value={10}>Every 10 seconds</option>
                    <option value={30}>Every 30 seconds</option>
                    <option value={60}>Every 1 minute</option>
                  </select>
                </div>
              </SectionCard>
            </div>
          )}

          {/* Inventory Tab */}
          {activeTab === "inventory" && settings && (
            <div className="space-y-5">
              <SectionCard title="Stock thresholds" description="Define when inventory is flagged for review." leadIcon={<Package className="size-4" />}>
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="lowStockThreshold">Low Stock Threshold (%)</Label>
                    <Input
                      id="lowStockThreshold"
                      type="number"
                      value={settings.lowStockThreshold}
                      onChange={(e) => handleSettingChange("lowStockThreshold", parseInt(e.target.value))}
                    />
                    <p className="text-xs text-muted-foreground">Alert when stock below this percentage</p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="criticalStockThreshold">Critical Stock Threshold (%)</Label>
                    <Input
                      id="criticalStockThreshold"
                      type="number"
                      value={settings.criticalStockThreshold}
                      onChange={(e) => handleSettingChange("criticalStockThreshold", parseInt(e.target.value))}
                    />
                    <p className="text-xs text-muted-foreground">Critical alert when below this level</p>
                  </div>
                </div>
              </SectionCard>

              <SectionCard title="Auto reorder" description="Let the workspace prepare purchase orders for low stock.">
                <div className="space-y-4">
                  <ToggleRow
                    label="Enable Auto Reorder"
                    description="Automatically create purchase orders"
                    checked={settings.autoReorder}
                    onChange={(value) => handleSettingChange("autoReorder", value)}
                  />
                  {settings.autoReorder && (
                    <div className="space-y-2 rounded-xl border border-border bg-background p-4">
                      <Label htmlFor="reorderLeadTime">Lead Time (days)</Label>
                      <Input
                        id="reorderLeadTime"
                        type="number"
                        value={settings.reorderLeadTime}
                        onChange={(e) => handleSettingChange("reorderLeadTime", parseInt(e.target.value))}
                      />
                      <p className="text-xs text-muted-foreground">Days before estimated stock depletion</p>
                    </div>
                  )}
                </div>
              </SectionCard>
            </div>
          )}

          {/* Dispensing Tab */}
          {activeTab === "dispensing" && settings && (
            <SectionCard title="Working hours" description="Operational window for the pharmacy workspace." leadIcon={<Clock className="size-4" />}>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="startTime">Start Time</Label>
                  <Input
                    id="startTime"
                    type="time"
                    value={settings.workingHours.startTime}
                    onChange={(e) => handleSettingChange("workingHours.startTime", e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="endTime">End Time</Label>
                  <Input
                    id="endTime"
                    type="time"
                    value={settings.workingHours.endTime}
                    onChange={(e) => handleSettingChange("workingHours.endTime", e.target.value)}
                  />
                </div>
              </div>
            </SectionCard>
          )}

          {/* Safety Tab */}
          {activeTab === "safety" && settings && (
            <SectionCard title="Safety checks" description="Controls applied during prescription review." leadIcon={<AlertCircle className="size-4" />}>
              <div className="space-y-3">
                <ToggleRow
                  label="Drug Interaction Checks"
                  description="Automatically check for interactions"
                  checked={settings.interactionChecks}
                  onChange={(value) => handleSettingChange("interactionChecks", value)}
                />
                <ToggleRow
                  label="Prescription Validation"
                  description="Validate prescription format"
                  checked={settings.prescriptionValidation}
                  onChange={(value) => handleSettingChange("prescriptionValidation", value)}
                />
                <ToggleRow
                  label="Require Second Verification"
                  description="High-risk medications require approval"
                  checked={settings.requireSecondVerification}
                  onChange={(value) => handleSettingChange("requireSecondVerification", value)}
                />
              </div>
            </SectionCard>
          )}

          {/* Display Tab */}
          {activeTab === "display" && settings && (
            <div className="space-y-5">
              <SectionCard title="Dashboard layout" description="Choose how much detail appears on the pharmacy dashboard." leadIcon={<Eye className="size-4" />}>
                <div className="space-y-2">
                  {["compact", "default", "expanded"].map((layout) => (
                    <label key={layout} className="flex cursor-pointer items-center gap-3 rounded-xl border border-border bg-background p-3 transition-colors hover:bg-muted/50">
                      <input
                        type="radio"
                        name="layout"
                        value={layout}
                        checked={settings.dashboardLayout === layout}
                        onChange={(e) => handleSettingChange("dashboardLayout", e.target.value)}
                        className="size-4 accent-primary"
                      />
                      <div>
                        <p className="font-medium text-foreground capitalize">{layout} Layout</p>
                        <p className="text-xs text-muted-foreground">
                          {layout === "compact" && "Minimal view with key metrics"}
                          {layout === "default" && "Standard view with all features"}
                          {layout === "expanded" && "Full view with advanced options"}
                        </p>
                      </div>
                    </label>
                  ))}
                </div>
              </SectionCard>

              <SectionCard title="Dashboard features" description="Optional widgets on the main dashboard.">
                <ToggleRow
                  label="Show Analytics"
                  description="Display analytics widgets"
                  checked={settings.showAnalytics}
                  onChange={(value) => handleSettingChange("showAnalytics", value)}
                />
              </SectionCard>
            </div>
          )}
        </div>
      </div>

      {/* Save Button */}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={fetchSettings}>Cancel</Button>
        <Button onClick={handleSaveSettings} disabled={saving}>
          {saving ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              Saving...
            </>
          ) : (
            <>
              <Save className="size-4" />
              Save Settings
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
