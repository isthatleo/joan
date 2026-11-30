"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  Pill, Calendar, AlertTriangle, CheckCircle2, RefreshCw,
  Download, MessageSquare, Search, Clock
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/PageHeader";
import { SectionCard } from "@/components/SectionCard";
import { StatCard } from "@/components/StatCard";
import { DashboardDefinitionList, DashboardStatusBadge } from "@/components/zyraos-dashboard";

interface Prescription {
  id: string;
  medication: {
    name: string;
    genericName?: string;
    strength: string;
    form: string;
  };
  prescriber: {
    name: string;
    specialty: string;
  };
  instructions: {
    dosage: string;
    frequency: string;
    duration: string;
    directions: string;
  };
  status: "active" | "completed" | "discontinued" | "expired";
  prescribedDate: string;
  startDate: string;
  endDate?: string;
  refillsRemaining: number;
  totalRefills: number;
  pharmacy?: {
    name: string;
    phone: string;
    address: string;
  };
  notes?: string;
  sideEffects?: string[];
  interactions?: string[];
}

interface RefillRequest {
  prescriptionId: string;
  requestedDate: string;
  status: "pending" | "approved" | "denied" | "ready";
  pharmacyNotes?: string;
}

export default function PrescriptionsPage() {
  const { slug } = useParams();
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [refillRequests, setRefillRequests] = useState<RefillRequest[]>([]);
  const [filteredPrescriptions, setFilteredPrescriptions] = useState<Prescription[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [activeTab, setActiveTab] = useState<"current" | "history">("current");

  // Fetch prescriptions
  const fetchPrescriptions = async () => {
    try {
      setRefreshing(true);
      const [prescriptionsRes, refillsRes] = await Promise.all([
        fetch(`/api/tenant/${slug}/patient/prescriptions`),
        fetch(`/api/tenant/${slug}/patient/prescriptions/refills`),
      ]);

      if (prescriptionsRes.ok) {
        const prescriptionsData = await prescriptionsRes.json();
        setPrescriptions(prescriptionsData);
        setFilteredPrescriptions(prescriptionsData);
      }

      if (refillsRes.ok) setRefillRequests(await refillsRes.json());

      setLoading(false);
    } catch (error) {
      console.error("Failed to fetch prescriptions:", error);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchPrescriptions();
  }, []);

  // Filter prescriptions
  useEffect(() => {
    let filtered = prescriptions;

    // Tab filter
    if (activeTab === "current") {
      filtered = filtered.filter(p => ["active", "pending"].includes(p.status));
    } else {
      filtered = filtered.filter(p => !["active", "pending"].includes(p.status));
    }

    // Search filter
    if (searchTerm) {
      filtered = filtered.filter(p =>
        p.medication.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        p.prescriber.name.toLowerCase().includes(searchTerm.toLowerCase())
      );
    }

    // Status filter
    if (statusFilter !== "all") {
      filtered = filtered.filter(p => p.status === statusFilter);
    }

    setFilteredPrescriptions(filtered);
  }, [prescriptions, searchTerm, statusFilter, activeTab]);

  const handleRefillRequest = async (prescriptionId: string) => {
    try {
      const res = await fetch(`/api/tenant/${slug}/patient/prescriptions/${prescriptionId}/refill`, {
        method: "POST",
      });

      if (res.ok) {
        fetchPrescriptions();
      }
    } catch (error) {
      console.error("Failed to request refill:", error);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-64 items-center justify-center p-4">
        <SectionCard title="Prescriptions" description="Loading your prescriptions...">
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <div className="h-2 w-2 animate-pulse rounded-full bg-primary" />
            <span>Loading your prescriptions...</span>
          </div>
        </SectionCard>
      </div>
    );
  }

  const tabs = [
    { id: "current", label: "Current", count: prescriptions.filter(p => ["active", "pending"].includes(p.status)).length },
    { id: "history", label: "History", count: prescriptions.filter(p => !["active", "pending"].includes(p.status)).length },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Prescriptions"
        title="My Prescriptions"
        subtitle="Manage your medications and refill requests"
        actions={
          <Button variant="outline" size="sm" onClick={fetchPrescriptions} disabled={refreshing}>
            <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        }
      />

      {refillRequests.filter(r => r.status === "ready").length > 0 && (
        <SectionCard
          className="border-emerald-500/30 bg-emerald-500/10"
          actions={<Button size="sm">View Details</Button>}
        >
          <div className="flex min-w-0 items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" />
            <div className="min-w-0">
              <p className="font-semibold text-foreground">
                {refillRequests.filter(r => r.status === "ready").length} Prescription(s) Ready for Pickup
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                Your requested refills are ready at the pharmacy. Please pick them up within 7 days.
              </p>
            </div>
          </div>
        </SectionCard>
      )}

      <SectionCard title="Prescription views" description="Switch between current and completed prescriptions.">
        <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as "current" | "history")}>
          <TabsList variant="line" className="h-auto w-full justify-start overflow-x-auto sm:w-fit">
            {tabs.map((tab) => (
              <TabsTrigger key={tab.id} value={tab.id} className="gap-2 px-4 py-2">
                {tab.label}
                <span className="rounded bg-muted px-2 py-0.5 text-xs text-muted-foreground">{tab.count}</span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </SectionCard>

      <SectionCard title="Prescription filters" description="Narrow the list by medication, prescriber, or status.">
        <div className="grid gap-3 lg:grid-cols-[1fr_220px]">
          <div className="relative min-w-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="text"
              placeholder="Search prescriptions..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10"
            />
          </div>
          <select
            aria-label="Prescription status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-sm text-foreground"
          >
            <option value="all">All Status</option>
            <option value="active">Active</option>
            <option value="completed">Completed</option>
            <option value="discontinued">Discontinued</option>
            <option value="expired">Expired</option>
          </select>
        </div>
      </SectionCard>

      {filteredPrescriptions.length === 0 ? (
        <SectionCard title="No prescriptions found">
          <div className="py-10 text-center">
            <Pill className="mx-auto mb-4 h-12 w-12 text-muted-foreground/50" />
            <p className="font-medium text-muted-foreground">No prescriptions found</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {activeTab === "current"
                ? "You don't have any active prescriptions"
                : "No prescription history found"}
            </p>
          </div>
        </SectionCard>
      ) : (
        <div className="space-y-4">
          {filteredPrescriptions.map((prescription) => (
            <SectionCard
              key={prescription.id}
              title={`${prescription.medication.name}${prescription.medication.genericName ? ` (${prescription.medication.genericName})` : ""}`}
              description={`${prescription.medication.strength} · ${prescription.medication.form}`}
              actions={<DashboardStatusBadge status={prescription.status} />}
            >
              <div className="space-y-5">
                <div className="grid gap-4 lg:grid-cols-2">
                  <DashboardDefinitionList
                    items={[
                      { label: "Strength", value: prescription.medication.strength },
                      { label: "Form", value: prescription.medication.form },
                      { label: "Prescriber", value: `${prescription.prescriber.name}${prescription.prescriber.specialty ? ` - ${prescription.prescriber.specialty}` : ""}` },
                      { label: "Dosage", value: prescription.instructions.dosage },
                      { label: "Frequency", value: prescription.instructions.frequency },
                      { label: "Duration", value: prescription.instructions.duration },
                      { label: "Directions", value: prescription.instructions.directions },
                    ]}
                  />
                  <DashboardDefinitionList
                    items={[
                      { label: "Prescribed", value: new Date(prescription.prescribedDate).toLocaleDateString(), mono: true },
                      { label: "Started", value: new Date(prescription.startDate).toLocaleDateString(), mono: true },
                      ...(prescription.endDate ? [{ label: "Ends", value: new Date(prescription.endDate).toLocaleDateString(), mono: true }] : []),
                      { label: "Refills", value: `${prescription.refillsRemaining} of ${prescription.totalRefills} remaining`, mono: true },
                      { label: "Last updated", value: new Date(prescription.prescribedDate).toLocaleDateString(), mono: true },
                    ]}
                  />
                </div>

                {prescription.pharmacy && (
                  <DashboardDefinitionList
                    items={[
                      { label: "Pharmacy", value: prescription.pharmacy.name },
                      { label: "Phone", value: prescription.pharmacy.phone, mono: true },
                      { label: "Address", value: prescription.pharmacy.address },
                    ]}
                  />
                )}

                {((prescription.sideEffects?.length ?? 0) > 0 || (prescription.interactions?.length ?? 0) > 0) && (
                  <div className="grid gap-4 lg:grid-cols-2">
                    {prescription.sideEffects && prescription.sideEffects.length > 0 && (
                      <div className="min-w-0 rounded-xl border border-border bg-background/70 p-4">
                        <h4 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                          <AlertTriangle className="h-4 w-4 text-primary" />
                          Common Side Effects
                        </h4>
                        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                          {prescription.sideEffects.map((effect, index) => (
                            <li key={index} className="break-words">{effect}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {prescription.interactions && prescription.interactions.length > 0 && (
                      <div className="min-w-0 rounded-xl border border-border bg-background/70 p-4">
                        <h4 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                          <AlertTriangle className="h-4 w-4 text-destructive" />
                          Drug Interactions
                        </h4>
                        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                          {prescription.interactions.map((interaction, index) => (
                            <li key={index} className="break-words">{interaction}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {prescription.notes && (
                  <div className="min-w-0 rounded-xl border border-border bg-background/70 p-4">
                    <p className="text-sm font-semibold text-foreground">Notes</p>
                    <p className="mt-1 break-words text-sm text-muted-foreground">{prescription.notes}</p>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Calendar className="h-4 w-4 text-muted-foreground" />
                    <span className="text-sm text-muted-foreground">Prescribed {new Date(prescription.prescribedDate).toLocaleDateString()}</span>
                    <Clock className="ml-2 h-4 w-4 text-muted-foreground" />
                    <span className="text-sm text-muted-foreground">Started {new Date(prescription.startDate).toLocaleDateString()}</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {prescription.status === "active" && prescription.refillsRemaining > 0 && (
                      <Button onClick={() => handleRefillRequest(prescription.id)}>
                        Request Refill
                      </Button>
                    )}
                    <Button variant="outline" size="icon" aria-label="Download prescription">
                      <Download className="h-4 w-4" />
                    </Button>
                    <Button variant="outline" size="icon" aria-label="Message about prescription">
                      <MessageSquare className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </div>
            </SectionCard>
          ))}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <StatCard
          title="Active Prescriptions"
          value={prescriptions.filter(p => p.status === "active").length}
          icon={Pill}
          tone="success"
        />
        <StatCard
          title="Refills Available"
          value={prescriptions.filter(p => p.refillsRemaining > 0).length}
          icon={RefreshCw}
          tone="info"
        />
        <StatCard
          title="Pending Refills"
          value={refillRequests.filter(r => r.status === "pending").length}
          icon={AlertTriangle}
          tone="warning"
        />
      </div>
    </div>
  );
}
