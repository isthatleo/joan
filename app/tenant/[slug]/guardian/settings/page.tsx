"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  User, Bell, Shield, Eye, EyeOff,
  Save, Loader2, AlertCircle, Key
} from "lucide-react";
import { PageHeader, SectionCard } from "@/components/ui";
import { PhoneNumberInput } from "@/components/forms/PhoneNumberInput";

interface GuardianSettings {
  profile: {
    fullName: string;
    email: string;
    phone: string;
    address: string;
    dateOfBirth: string;
    emergencyContact: {
      name: string;
      relationship: string;
      phone: string;
    };
  };
  preferences: {
    language: string;
    timezone: string;
    dateFormat: string;
    theme: "light" | "dark" | "auto";
  };
  notifications: {
    emailNotifications: boolean;
    smsNotifications: boolean;
    pushNotifications: boolean;
    appointmentReminders: boolean;
    vaccinationReminders: boolean;
    medicationReminders: boolean;
    healthCheckReminders: boolean;
    marketingEmails: boolean;
  };
  privacy: {
    profileVisibility: "private" | "family" | "public";
    dataSharing: boolean;
    analyticsTracking: boolean;
  };
}

export default function GuardianSettingsPage() {
  const params = useParams();
  const slug = params?.slug as string;
  const [settings, setSettings] = useState<GuardianSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState("profile");
  const [showPassword, setShowPassword] = useState(false);
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: ""
  });

  useEffect(() => {
    fetchSettings();
  }, []);

  const fetchSettings = async () => {
    try {
      const res = await fetch(`/api/guardian/settings?slug=${slug}`);
      if (res.ok) {
        setSettings(await res.json());
      }
    } catch (error) {
      console.error("Failed to fetch settings:", error);
    } finally {
      setLoading(false);
    }
  };

  const updateSettings = async (updates: Partial<GuardianSettings>) => {
    if (!settings) return;

    setSaving(true);
    try {
      const res = await fetch(`/api/guardian/settings?slug=${slug}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...settings, ...updates })
      });

      if (res.ok) {
        setSettings(await res.json());
      }
    } catch (error) {
      console.error("Failed to update settings:", error);
    } finally {
      setSaving(false);
    }
  };

  const updatePassword = async () => {
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      alert("New passwords don't match");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`/api/guardian/change-password?slug=${slug}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(passwordForm)
      });

      if (res.ok) {
        setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
        alert("Password updated successfully");
      } else {
        alert("Failed to update password");
      }
    } catch (error) {
      console.error("Failed to update password:", error);
      alert("Failed to update password");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-64 items-center justify-center rounded-2xl border border-border bg-card">
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <div className="h-2 w-2 animate-pulse rounded-full bg-primary" />
          Loading settings...
        </div>
      </div>
    );
  }

  if (!settings) {
    return (
      <div className="rounded-2xl border border-destructive/30 bg-destructive-soft p-12 text-center">
        <AlertCircle className="mx-auto mb-4 h-10 w-10 text-destructive" />
        <h2 className="mb-2 text-lg font-semibold text-foreground">Failed to load settings</h2>
        <p className="text-sm text-muted-foreground">Please try refreshing the page</p>
      </div>
    );
  }

  const tabs = [
    { id: "profile", label: "Profile", icon: User },
    { id: "notifications", label: "Notifications", icon: Bell },
    { id: "privacy", label: "Privacy", icon: Shield },
    { id: "security", label: "Security", icon: Key },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Guardian Settings"
        title="Account Preferences"
        subtitle="Manage your account settings and preferences"
        actions={
          activeTab !== "security" ? (
            <button
              onClick={() => updateSettings(settings)}
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  Save Changes
                </>
              )}
            </button>
          ) : null
        }
      />

      {/* Tab Navigation */}
      <div className="flex flex-wrap gap-1 rounded-xl border border-border bg-card p-1 shadow-sm">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
              activeTab === tab.id
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            <tab.icon className="h-4 w-4" />
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <SectionCard contentClassName="p-6">
        {activeTab === "profile" && (
          <div className="space-y-6">
            <div className="flex items-center gap-2 mb-6">
              <User className="h-5 w-5 text-muted-foreground" />
              <h2 className="text-lg font-semibold text-foreground">Profile Information</h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="mb-2 block text-sm font-medium text-foreground">
                  Full Name
                </label>
                <input
                  type="text"
                  value={settings.profile.fullName}
                  onChange={(e) => setSettings({
                    ...settings,
                    profile: { ...settings.profile, fullName: e.target.value }
                  })}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:ring-2 focus:ring-primary/20"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-foreground">
                  Email Address
                </label>
                <input
                  type="email"
                  value={settings.profile.email}
                  onChange={(e) => setSettings({
                    ...settings,
                    profile: { ...settings.profile, email: e.target.value }
                  })}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:ring-2 focus:ring-primary/20"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-foreground">
                  Phone Number
                </label>
                <PhoneNumberInput
                  value={settings.profile.phone}
                  onChange={(value) => setSettings({
                    ...settings,
                    profile: { ...settings.profile, phone: value }
                  })}
                  className="border-border"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-foreground">
                  Date of Birth
                </label>
                <input
                  type="date"
                  value={settings.profile.dateOfBirth}
                  onChange={(e) => setSettings({
                    ...settings,
                    profile: { ...settings.profile, dateOfBirth: e.target.value }
                  })}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:ring-2 focus:ring-primary/20"
                />
              </div>
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium text-foreground">
                Address
              </label>
              <textarea
                value={settings.profile.address}
                onChange={(e) => setSettings({
                  ...settings,
                  profile: { ...settings.profile, address: e.target.value }
                })}
                rows={3}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:ring-2 focus:ring-primary/20"
              />
            </div>

            <div className="mt-6 border-t border-border pt-6">
              <h3 className="text-md font-semibold text-foreground mb-4">Emergency Contact</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="mb-2 block text-sm font-medium text-foreground">
                    Contact Name
                  </label>
                  <input
                    type="text"
                    value={settings.profile.emergencyContact.name}
                    onChange={(e) => setSettings({
                      ...settings,
                      profile: {
                        ...settings.profile,
                        emergencyContact: {
                          ...settings.profile.emergencyContact,
                          name: e.target.value
                        }
                      }
                    })}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:ring-2 focus:ring-primary/20"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium text-foreground">
                    Relationship
                  </label>
                  <input
                    type="text"
                    value={settings.profile.emergencyContact.relationship}
                    onChange={(e) => setSettings({
                      ...settings,
                      profile: {
                        ...settings.profile,
                        emergencyContact: {
                          ...settings.profile.emergencyContact,
                          relationship: e.target.value
                        }
                      }
                    })}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:ring-2 focus:ring-primary/20"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium text-foreground">
                    Phone Number
                  </label>
                  <PhoneNumberInput
                    value={settings.profile.emergencyContact.phone}
                    onChange={(value) => setSettings({
                      ...settings,
                      profile: {
                        ...settings.profile,
                        emergencyContact: {
                          ...settings.profile.emergencyContact,
                          phone: value
                        }
                      }
                    })}
                    className="border-border"
                  />
                </div>
              </div>
            </div>

            <div className="mt-6 border-t border-border pt-6">
              <h3 className="text-md font-semibold text-foreground mb-4">Preferences</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="mb-2 block text-sm font-medium text-foreground">
                    Language
                  </label>
                  <select
                    value={settings.preferences.language}
                    onChange={(e) => setSettings({
                      ...settings,
                      preferences: { ...settings.preferences, language: e.target.value }
                    })}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:ring-2 focus:ring-primary/20"
                  >
                    <option value="en">English</option>
                    <option value="es">Spanish</option>
                    <option value="fr">French</option>
                  </select>
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium text-foreground">
                    Theme
                  </label>
                  <select
                    value={settings.preferences.theme}
                    onChange={(e) => setSettings({
                      ...settings,
                      preferences: { ...settings.preferences, theme: e.target.value as any }
                    })}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:ring-2 focus:ring-primary/20"
                  >
                    <option value="light">Light</option>
                    <option value="dark">Dark</option>
                    <option value="auto">Auto</option>
                  </select>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === "notifications" && (
          <div className="space-y-6">
            <div className="flex items-center gap-2 mb-6">
              <Bell className="h-5 w-5 text-muted-foreground" />
              <h2 className="text-lg font-semibold text-foreground">Notification Preferences</h2>
            </div>

            <div className="space-y-6">
              <div>
                <h3 className="font-semibold text-foreground mb-3">Communication Channels</h3>
                <div className="space-y-3">
                  <label className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={settings.notifications.emailNotifications}
                      onChange={(e) => setSettings({
                        ...settings,
                        notifications: {
                          ...settings.notifications,
                          emailNotifications: e.target.checked
                        }
                      })}
                      className="rounded border-border text-primary focus:ring-primary/30"
                    />
                    <div>
                      <span className="font-medium">Email Notifications</span>
                      <p className="text-sm text-muted-foreground">Receive notifications via email</p>
                    </div>
                  </label>

                  <label className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={settings.notifications.smsNotifications}
                      onChange={(e) => setSettings({
                        ...settings,
                        notifications: {
                          ...settings.notifications,
                          smsNotifications: e.target.checked
                        }
                      })}
                      className="rounded border-border text-primary focus:ring-primary/30"
                    />
                    <div>
                      <span className="font-medium">SMS Notifications</span>
                      <p className="text-sm text-muted-foreground">Receive notifications via text message</p>
                    </div>
                  </label>

                  <label className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={settings.notifications.pushNotifications}
                      onChange={(e) => setSettings({
                        ...settings,
                        notifications: {
                          ...settings.notifications,
                          pushNotifications: e.target.checked
                        }
                      })}
                      className="rounded border-border text-primary focus:ring-primary/30"
                    />
                    <div>
                      <span className="font-medium">Push Notifications</span>
                      <p className="text-sm text-muted-foreground">Receive push notifications in browser</p>
                    </div>
                  </label>
                </div>
              </div>

              <div>
                <h3 className="font-semibold text-foreground mb-3">Alert Types</h3>
                <div className="space-y-3">
                  <label className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={settings.notifications.appointmentReminders}
                      onChange={(e) => setSettings({
                        ...settings,
                        notifications: {
                          ...settings.notifications,
                          appointmentReminders: e.target.checked
                        }
                      })}
                      className="rounded border-border text-primary focus:ring-primary/30"
                    />
                    <span className="font-medium">Appointment Reminders</span>
                  </label>

                  <label className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={settings.notifications.vaccinationReminders}
                      onChange={(e) => setSettings({
                        ...settings,
                        notifications: {
                          ...settings.notifications,
                          vaccinationReminders: e.target.checked
                        }
                      })}
                      className="rounded border-border text-primary focus:ring-primary/30"
                    />
                    <span className="font-medium">Vaccination Reminders</span>
                  </label>

                  <label className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={settings.notifications.medicationReminders}
                      onChange={(e) => setSettings({
                        ...settings,
                        notifications: {
                          ...settings.notifications,
                          medicationReminders: e.target.checked
                        }
                      })}
                      className="rounded border-border text-primary focus:ring-primary/30"
                    />
                    <span className="font-medium">Medication Reminders</span>
                  </label>

                  <label className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={settings.notifications.healthCheckReminders}
                      onChange={(e) => setSettings({
                        ...settings,
                        notifications: {
                          ...settings.notifications,
                          healthCheckReminders: e.target.checked
                        }
                      })}
                      className="rounded border-border text-primary focus:ring-primary/30"
                    />
                    <span className="font-medium">Health Check Reminders</span>
                  </label>
                </div>
              </div>

              <div>
                <h3 className="font-semibold text-foreground mb-3">Marketing</h3>
                <label className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={settings.notifications.marketingEmails}
                    onChange={(e) => setSettings({
                      ...settings,
                      notifications: {
                        ...settings.notifications,
                        marketingEmails: e.target.checked
                      }
                    })}
                    className="rounded border-border text-primary focus:ring-primary/30"
                  />
                  <div>
                    <span className="font-medium">Marketing Emails</span>
                    <p className="text-sm text-muted-foreground">Receive emails about new features and health tips</p>
                  </div>
                </label>
              </div>
            </div>
          </div>
        )}

        {activeTab === "privacy" && (
          <div className="space-y-6">
            <div className="flex items-center gap-2 mb-6">
              <Shield className="h-5 w-5 text-muted-foreground" />
              <h2 className="text-lg font-semibold text-foreground">Privacy Settings</h2>
            </div>

            <div className="space-y-6">
              <div>
                <label className="mb-3 block text-sm font-medium text-foreground">
                  Profile Visibility
                </label>
                <div className="space-y-2">
                  <label className="flex items-center gap-3">
                    <input
                      type="radio"
                      name="visibility"
                      value="private"
                      checked={settings.privacy.profileVisibility === "private"}
                      onChange={(e) => setSettings({
                        ...settings,
                        privacy: {
                          ...settings.privacy,
                          profileVisibility: e.target.value as any
                        }
                      })}
                      className="text-primary focus:ring-primary/30"
                    />
                    <div>
                      <span className="font-medium">Private</span>
                      <p className="text-sm text-muted-foreground">Only you can view your profile</p>
                    </div>
                  </label>

                  <label className="flex items-center gap-3">
                    <input
                      type="radio"
                      name="visibility"
                      value="family"
                      checked={settings.privacy.profileVisibility === "family"}
                      onChange={(e) => setSettings({
                        ...settings,
                        privacy: {
                          ...settings.privacy,
                          profileVisibility: e.target.value as any
                        }
                      })}
                      className="text-primary focus:ring-primary/30"
                    />
                    <div>
                      <span className="font-medium">Family Only</span>
                      <p className="text-sm text-muted-foreground">Visible to family members and healthcare providers</p>
                    </div>
                  </label>

                  <label className="flex items-center gap-3">
                    <input
                      type="radio"
                      name="visibility"
                      value="public"
                      checked={settings.privacy.profileVisibility === "public"}
                      onChange={(e) => setSettings({
                        ...settings,
                        privacy: {
                          ...settings.privacy,
                          profileVisibility: e.target.value as any
                        }
                      })}
                      className="text-primary focus:ring-primary/30"
                    />
                    <div>
                      <span className="font-medium">Public</span>
                      <p className="text-sm text-muted-foreground">Visible to all users in the system</p>
                    </div>
                  </label>
                </div>
              </div>

              <div className="space-y-3">
                <label className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={settings.privacy.dataSharing}
                    onChange={(e) => setSettings({
                      ...settings,
                      privacy: {
                        ...settings.privacy,
                        dataSharing: e.target.checked
                      }
                    })}
                    className="rounded border-border text-primary focus:ring-primary/30"
                  />
                  <div>
                    <span className="font-medium">Data Sharing for Research</span>
                    <p className="text-sm text-muted-foreground">Allow anonymized health data to be used for medical research</p>
                  </div>
                </label>

                <label className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={settings.privacy.analyticsTracking}
                    onChange={(e) => setSettings({
                      ...settings,
                      privacy: {
                        ...settings.privacy,
                        analyticsTracking: e.target.checked
                      }
                    })}
                    className="rounded border-border text-primary focus:ring-primary/30"
                  />
                  <div>
                    <span className="font-medium">Analytics Tracking</span>
                    <p className="text-sm text-muted-foreground">Help improve the platform by sharing usage analytics</p>
                  </div>
                </label>
              </div>
            </div>
          </div>
        )}

        {activeTab === "security" && (
          <div className="space-y-6">
            <div className="flex items-center gap-2 mb-6">
              <Key className="h-5 w-5 text-muted-foreground" />
              <h2 className="text-lg font-semibold text-foreground">Security Settings</h2>
            </div>

            <div>
              <h3 className="font-semibold text-foreground mb-4">Change Password</h3>
              <div className="space-y-4 max-w-md">
                <div>
                  <label className="mb-2 block text-sm font-medium text-foreground">
                    Current Password
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      value={passwordForm.currentPassword}
                      onChange={(e) => setPasswordForm({...passwordForm, currentPassword: e.target.value})}
                      className="w-full rounded-xl border border-border bg-background px-3 py-2 pr-10 text-sm text-foreground focus:border-primary focus:ring-2 focus:ring-primary/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 transform -translate-y-1/2"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4 text-muted-foreground" /> : <Eye className="h-4 w-4 text-muted-foreground" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium text-foreground">
                    New Password
                  </label>
                  <input
                    type="password"
                    value={passwordForm.newPassword}
                    onChange={(e) => setPasswordForm({...passwordForm, newPassword: e.target.value})}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:ring-2 focus:ring-primary/20"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium text-foreground">
                    Confirm New Password
                  </label>
                  <input
                    type="password"
                    value={passwordForm.confirmPassword}
                    onChange={(e) => setPasswordForm({...passwordForm, confirmPassword: e.target.value})}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:ring-2 focus:ring-primary/20"
                  />
                </div>

                <button
                  onClick={updatePassword}
                  disabled={saving || !passwordForm.currentPassword || !passwordForm.newPassword || !passwordForm.confirmPassword}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {saving ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Updating...
                    </>
                  ) : (
                    <>
                      <Key className="h-4 w-4" />
                      Update Password
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
