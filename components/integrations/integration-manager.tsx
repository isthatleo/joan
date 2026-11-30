"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  ExternalLink,
  Loader2,
  Plus,
  TestTube2,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { SectionCard, Skeleton, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui";
import { DashboardDefinitionList, DashboardStatusBadge } from "@/components/zyraos-dashboard";

type ProviderField = {
  key: string;
  label: string;
  type: "text" | "password" | "url";
  required?: boolean;
  placeholder?: string;
  help?: string;
};

type Provider = {
  id: string;
  name: string;
  category: string;
  description: string;
  docsUrl: string;
  fields: ProviderField[];
};

type Integration = {
  id: string;
  provider: string;
  isActive: boolean;
  status: string;
  accountName: string | null;
  lastTestedAt: string | null;
  testError: string | null;
  config: Record<string, unknown>;
  apiKeyMasked?: string;
  apiSecretMasked?: string;
};

type IntegrationsResponse = {
  providers: Provider[];
  integrations: Integration[];
};

export function IntegrationManager({
  slug,
  title = "Connected Integrations",
  description = "Manage secure third-party service credentials and tenant-wide defaults.",
  initialCategory = "all",
  allowedCategories,
  onChange,
}: {
  slug?: string;
  title?: string;
  description?: string;
  initialCategory?: string;
  allowedCategories?: string[];
  onChange?: (payload: IntegrationsResponse) => void;
}) {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [integrations, setIntegrations] = useState<Integration[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState(initialCategory);
  const [activeProvider, setActiveProvider] = useState<Provider | null>(null);
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});

  async function load() {
    if (!slug) return;
    setLoading(true);
    try {
      const response = await fetch(`/api/tenant/${slug}/integrations`);
      const payload = (await response.json()) as IntegrationsResponse;
      if (!response.ok) {
        throw new Error((payload as any).error || "Failed to load integrations");
      }
      setProviders(payload.providers || []);
      setIntegrations(payload.integrations || []);
      onChange?.(payload);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to load integrations");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [slug]);

  const configuredMap = useMemo(
    () => new Map(integrations.map((integration) => [integration.provider, integration])),
    [integrations]
  );

  const visibleProviders = useMemo(() => {
    const pool = allowedCategories?.length
      ? providers.filter((provider) => allowedCategories.includes(provider.category))
      : providers;
    return selectedCategory === "all"
      ? pool
      : pool.filter((provider) => provider.category === selectedCategory);
  }, [allowedCategories, providers, selectedCategory]);

  const categories = useMemo(() => {
    const pool = allowedCategories?.length
      ? providers.filter((provider) => allowedCategories.includes(provider.category))
      : providers;
    return ["all", ...Array.from(new Set(pool.map((provider) => provider.category)))];
  }, [allowedCategories, providers]);

  function openProvider(provider: Provider) {
    const existing = configuredMap.get(provider.id);
    const nextValues: Record<string, string> = {};
    for (const field of provider.fields) {
      nextValues[field.key] =
        field.type === "password" ? "" : String(existing?.config?.[field.key] ?? "");
    }
    setFieldValues(nextValues);
    setActiveProvider(provider);
  }

  async function saveProvider() {
    if (!activeProvider || !slug) return;
    setSaving(true);
    try {
      const response = await fetch(`/api/tenant/${slug}/integrations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: activeProvider.id,
          fields: fieldValues,
          isActive: true,
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || "Failed to save integration");
      }

      setActiveProvider(null);
      toast.success(`${activeProvider.name} saved`);
      await load();
      if (payload.integration?.id) {
        await testConnection(payload.integration.id);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to save integration");
    } finally {
      setSaving(false);
    }
  }

  async function testConnection(id: string) {
    if (!slug) return;
    setTesting(id);
    try {
      const response = await fetch(`/api/tenant/${slug}/integrations/${id}/test`, { method: "POST" });
      const payload = await response.json();
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || payload.message || "Connection test failed");
      }
      toast.success(payload.message || "Connection verified");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Connection test failed");
      await load();
    } finally {
      setTesting(null);
    }
  }

  async function removeIntegration(id: string, name: string) {
    if (!slug || !confirm(`Remove ${name} integration?`)) return;
    try {
      const response = await fetch(`/api/tenant/${slug}/integrations/${id}`, { method: "DELETE" });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || "Failed to remove integration");
      }
      toast.success(`${name} removed`);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to remove integration");
    }
  }

  async function toggleIntegration(id: string, isActive: boolean) {
    if (!slug) return;
    try {
      const response = await fetch(`/api/tenant/${slug}/integrations/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive }),
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || "Failed to update integration");
      }
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update integration");
    }
  }

  return (
    <div className="space-y-4">
      <SectionCard
        title={title}
        description={description}
        actions={
          <Badge variant="outline" className="font-mono text-[11px] tabular-nums">
            {integrations.filter((integration) => integration.isActive).length} active
          </Badge>
        }
      >
        <Tabs value={selectedCategory} onValueChange={setSelectedCategory} className="gap-4">
          <TabsList
            variant="line"
            className="h-auto w-full flex-wrap justify-start gap-1 rounded-none border-b border-border bg-transparent p-0"
          >
            {categories.map((category) => (
              <TabsTrigger key={category} value={category} className="rounded-full px-3 py-1.5 capitalize">
                {category}
              </TabsTrigger>
            ))}
          </TabsList>

          <TabsContent value={selectedCategory} forceMount className="mt-0">
            {loading ? (
              <div className="max-w-xl space-y-3">
                {[1, 2, 3, 4].map((entry) => (
                  <Skeleton key={entry} className="h-20 w-full rounded-2xl" />
                ))}
              </div>
            ) : visibleProviders.length === 0 ? (
              <Card className="items-center border border-dashed px-4 py-10 text-center shadow-none">
                <CardContent className="px-2">
                  <p className="font-medium text-foreground">No providers in this category</p>
                  <p className="mt-1 text-sm text-muted-foreground">Choose another category to review available providers.</p>
                </CardContent>
              </Card>
            ) : (
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                {visibleProviders.map((provider) => {
                  const integration = configuredMap.get(provider.id);
                  return (
                    <Card key={provider.id} className="min-w-0 gap-0 rounded-2xl border border-border bg-card py-0 shadow-sm">
                      <CardHeader className="border-b border-border bg-muted/20 px-4 py-3">
                        <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex min-w-0 flex-wrap items-center gap-2">
                              <CardTitle className="truncate text-sm font-semibold">{provider.name}</CardTitle>
                              {integration ? (
                                <DashboardStatusBadge status={integration.status || "inactive"} />
                              ) : null}
                            </div>
                            <CardDescription className="mt-1 text-xs">{provider.description}</CardDescription>
                          </div>
                          <Badge variant="outline" className="shrink-0 capitalize">
                            {provider.category}
                          </Badge>
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-3 px-4 py-4">
                        {integration ? (
                          <DashboardDefinitionList
                            items={[
                              ...(integration.accountName
                                ? [{ label: "Account", value: integration.accountName }]
                                : []),
                              ...(integration.apiKeyMasked
                                ? [{ label: "Key", value: integration.apiKeyMasked, mono: true }]
                                : []),
                              ...(integration.testError
                                ? [{ label: "Last test", value: integration.testError }]
                                : []),
                            ]}
                          />
                        ) : (
                          <p className="text-xs text-muted-foreground">Not connected</p>
                        )}

                        <div className="flex flex-wrap items-center gap-2">
                          <Button type="button" size="sm" variant="outline" onClick={() => openProvider(provider)}>
                            {integration ? "Edit" : <><Plus className="mr-1 h-3 w-3" />Connect</>}
                          </Button>
                          {integration ? (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => testConnection(integration.id)}
                                disabled={testing === integration.id}
                              >
                                {testing === integration.id ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <TestTube2 className="h-3 w-3" />
                                )}
                              </Button>
                              <Switch
                                checked={integration.isActive}
                                onCheckedChange={(checked) => toggleIntegration(integration.id, checked)}
                              />
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => removeIntegration(integration.id, provider.name)}
                              >
                                <Trash2 className="h-3 w-3 text-destructive" />
                              </Button>
                            </>
                          ) : null}
                          <a
                            href={provider.docsUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground hover:underline"
                          >
                            docs
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </SectionCard>

      <SectionCard title="Connection overview" description="Configured providers and their current status">
        {loading ? (
          <Skeleton className="h-16 w-full rounded-xl" />
        ) : integrations.length === 0 ? (
          <p className="text-sm text-muted-foreground">No integrations have been configured for this workspace.</p>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {integrations.map((integration) => (
              <Card key={integration.id} className="min-w-0 gap-1 rounded-xl border border-border py-3 shadow-none">
                <CardContent className="px-4">
                  <div className="flex min-w-0 items-center justify-between gap-2">
                    <p className="truncate text-sm font-medium text-foreground">
                      {providers.find((provider) => provider.id === integration.provider)?.name || integration.provider}
                    </p>
                    <DashboardStatusBadge status={integration.status || "inactive"} />
                  </div>
                  <p className="mt-1 truncate font-mono text-[11px] text-muted-foreground">{integration.provider}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </SectionCard>

      <Dialog open={!!activeProvider} onOpenChange={(open) => !open && setActiveProvider(null)}>
        <DialogContent className="rounded-2xl border border-border bg-card sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">Connect {activeProvider?.name}</DialogTitle>
            <DialogDescription>
              Credentials are encrypted before storage and reused by the tenant-wide communication and automation flows.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            {activeProvider?.fields.map((field) => (
              <div key={field.key} className="space-y-1">
                <Label>
                  {field.label}
                  {field.required ? <span className="ml-1 text-destructive">*</span> : null}
                </Label>
                <Input
                  type={field.type === "password" ? "password" : "text"}
                  placeholder={field.placeholder}
                  value={fieldValues[field.key] || ""}
                  onChange={(event) =>
                    setFieldValues((current) => ({ ...current, [field.key]: event.target.value }))
                  }
                />
                {field.help ? <p className="text-xs text-muted-foreground">{field.help}</p> : null}
              </div>
            ))}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setActiveProvider(null)}>
              Cancel
            </Button>
            <Button type="button" onClick={saveProvider} disabled={saving}>
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Save & test
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default IntegrationManager;
