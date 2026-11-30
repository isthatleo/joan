"use client";

import { ChangeEvent, useMemo, useRef, useState } from "react";
import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { AlertTriangle, ArrowLeft, Camera, CheckCircle2, Heart, Loader2, Phone, Save, ShieldCheck, User } from "lucide-react";
import { PhoneNumberInput } from "@/components/forms/PhoneNumberInput";
import { useTenantPath } from "@/hooks/useTenantPath";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/PageHeader";
import { SectionCard } from "@/components/SectionCard";
import { DashboardDefinitionList } from "@/components/zyraos-dashboard";

type PatientFormData = {
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  gender: string;
  isChildPatient: boolean;
  phone: string;
  email: string;
  address: {
    street: string;
    city: string;
    state: string;
    zipCode: string;
  };
  emergencyContact: {
    name: string;
    relationship: string;
    phone: string;
  };
  guardian: {
    isParentGuardian: boolean;
    isExistingPatient: boolean;
    name: string;
    relationship: string;
    phone: string;
    email: string;
  };
  insurance: {
    paymentMethod: string;
    provider: string;
    policyNumber: string;
    groupNumber: string;
    primaryInsured: string;
    saveAsDefault: boolean;
  };
  medicalHistory: {
    allergies: string;
    medications: string;
    conditions: string;
    surgeries: string;
  };
  preferences: {
    language: string;
    communicationMethod: string;
  };
};

const defaultForm: PatientFormData = {
  firstName: "",
  lastName: "",
  dateOfBirth: "",
  gender: "",
  isChildPatient: false,
  phone: "",
  email: "",
  address: { street: "", city: "", state: "", zipCode: "" },
  emergencyContact: { name: "", relationship: "", phone: "" },
  guardian: { isParentGuardian: false, isExistingPatient: false, name: "", relationship: "parent", phone: "", email: "" },
  insurance: { paymentMethod: "cash", provider: "", policyNumber: "", groupNumber: "", primaryInsured: "", saveAsDefault: false },
  medicalHistory: { allergies: "", medications: "", conditions: "", surgeries: "" },
  preferences: { language: "English", communicationMethod: "phone" },
};

const steps = [
  { id: 1, title: "Basic Information", icon: User },
  { id: 2, title: "Contact Details", icon: Phone },
  { id: 3, title: "Guardian Access", icon: User },
  { id: 4, title: "Billing & Coverage", icon: ShieldCheck },
  { id: 5, title: "Medical History", icon: Heart },
  { id: 6, title: "Review & Submit", icon: CheckCircle2 },
];

function calculateAge(dateOfBirth?: string) {
  if (!dateOfBirth) return null;
  const dob = new Date(dateOfBirth);
  if (Number.isNaN(dob.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const monthDelta = today.getMonth() - dob.getMonth();
  if (monthDelta < 0 || (monthDelta === 0 && today.getDate() < dob.getDate())) age -= 1;
  return age;
}

function getEligibleOn(dateOfBirth: string, adultAge: number) {
  const dob = new Date(dateOfBirth);
  if (Number.isNaN(dob.getTime())) return "";
  dob.setFullYear(dob.getFullYear() + adultAge);
  return dob.toISOString();
}

export default function PatientRegistrationPage() {
  const { slug } = useParams();
  const tenantSlug = String(slug || "");
  const router = useRouter();
  const toTenantPath = useTenantPath();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [currentStep, setCurrentStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [photoName, setPhotoName] = useState("");
  const [photoPreview, setPhotoPreview] = useState("");
  const [formData, setFormData] = useState<PatientFormData>(defaultForm);
  const [paymentMethods, setPaymentMethods] = useState<string[]>(["cash", "card", "insurance", "bank_transfer"]);
  const [insuranceProviders, setInsuranceProviders] = useState<string[]>([]);
  const [adultAge, setAdultAge] = useState(18);
  const [tenantCountry, setTenantCountry] = useState("");

  const patientAge = useMemo(() => calculateAge(formData.dateOfBirth), [formData.dateOfBirth]);
  const isUnderLegalAge = patientAge !== null && patientAge < adultAge;
  const eligibleOn = useMemo(() => formData.dateOfBirth ? getEligibleOn(formData.dateOfBirth, adultAge) : "", [adultAge, formData.dateOfBirth]);

  useEffect(() => {
    if (!tenantSlug) return;
    Promise.all([
      fetch(`/api/tenant/${tenantSlug}/receptionist/payment-options`, { cache: "no-store" }).then((response) => response.json()).catch(() => null),
      fetch(`/api/tenant/${tenantSlug}/receptionist/patients/register`, { cache: "no-store" }).then((response) => response.json()).catch(() => null),
    ])
      .then(([payload, policy]) => {
        if (Number(policy?.adultAge)) setAdultAge(Number(policy.adultAge));
        if (policy?.country) setTenantCountry(String(policy.country));
        return payload;
      })
      .then((payload) => {
        if (Array.isArray(payload?.methods) && payload.methods.length) {
          setPaymentMethods(payload.methods);
          setFormData((current) => ({
            ...current,
            insurance: {
              ...current.insurance,
              paymentMethod: current.insurance.paymentMethod || payload.methods[0],
            },
          }));
        }
        if (Array.isArray(payload?.insuranceProviders)) {
          setInsuranceProviders(payload.insuranceProviders);
        }
      })
      .catch(() => null);
  }, [tenantSlug]);

  useEffect(() => {
    setFormData((current) => ({
      ...current,
      isChildPatient: isUnderLegalAge,
      guardian: {
        ...current.guardian,
        isParentGuardian: isUnderLegalAge ? true : current.guardian.isParentGuardian,
      },
    }));
  }, [isUnderLegalAge]);

  const setRootField = (field: "firstName" | "lastName" | "dateOfBirth" | "gender" | "phone" | "email", value: string) => {
    setFormData((current) => ({ ...current, [field]: value }));
  };

  const setNestedField = <T extends keyof PatientFormData>(section: T, field: keyof PatientFormData[T], value: unknown) => {
    setFormData((current) => ({
      ...current,
      [section]: {
        ...(current[section] as Record<string, unknown>),
        [field]: value,
      },
    }));
  };

  const validateStep = (step: number) => {
    if (step === 1) return Boolean(formData.firstName && formData.lastName && formData.dateOfBirth && formData.gender);
    if (step === 2) {
      const baseValid = Boolean(formData.phone && formData.email && formData.address.street && formData.address.city);
      return baseValid;
    }
    if (step === 3) {
      if (!isUnderLegalAge && !formData.guardian.isParentGuardian) return true;
      if (!formData.guardian.name || !formData.guardian.relationship) return false;
      return Boolean(formData.guardian.phone || formData.guardian.email);
    }
    if (step === 4) {
      if (!formData.insurance.paymentMethod) return false;
      if (formData.insurance.paymentMethod !== "insurance") return true;
      return Boolean(formData.insurance.provider && formData.insurance.policyNumber);
    }
    return true;
  };

  const summary = useMemo(
    () => [
      { label: "Patient", value: `${formData.firstName} ${formData.lastName}`.trim() || "Not entered" },
      { label: "DOB / Age", value: `${formData.dateOfBirth || "Not entered"}${patientAge !== null ? ` (${patientAge} years)` : ""}` },
      { label: "Legal age policy", value: `${adultAge}+${tenantCountry ? ` in ${tenantCountry}` : ""}` },
      { label: "Patient type", value: isUnderLegalAge ? `Under-aged - patient portal deferred until ${eligibleOn ? new Date(eligibleOn).toLocaleDateString() : "legal age"}` : "Adult - patient credentials issued" },
      { label: "Phone", value: formData.phone || "Not entered" },
      { label: "Parent/Guardian", value: formData.guardian.isParentGuardian ? `${formData.guardian.name || "Not entered"}${formData.guardian.isExistingPatient ? " (existing patient)" : " (new/linked guardian account)"}` : "No guardian captured" },
      { label: "Payment", value: formData.insurance.paymentMethod || "Not selected" },
      { label: "Insurance", value: formData.insurance.paymentMethod === "insurance" ? formData.insurance.provider || "Not entered" : "Not applicable" },
      { label: "Allergies", value: formData.medicalHistory.allergies || "None recorded" },
      { label: "Contact Preference", value: formData.preferences.communicationMethod || "phone" },
    ],
    [adultAge, eligibleOn, formData, isUnderLegalAge, patientAge, tenantCountry],
  );

  const handlePhotoSelected = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setPhotoName(file.name);
    const reader = new FileReader();
    reader.onload = () => setPhotoPreview(String(reader.result || ""));
    reader.readAsDataURL(file);
  };

  const handleSubmit = async () => {
    try {
      setLoading(true);
      const response = await fetch(`/api/tenant/${tenantSlug}/receptionist/patients/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...formData,
          isChildPatient: isUnderLegalAge,
          paymentPreference: {
            paymentMethod: formData.insurance.paymentMethod,
            saveAsDefault: formData.insurance.saveAsDefault,
          },
        }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.patientId) {
        throw new Error(payload?.error || "Failed to register patient");
      }
      if (payload?.access) {
        const notice =
          payload.access.delivery === "email"
            ? `Patient portal access was sent by email. Login URL: ${payload.access.loginUrl}`
            : payload.access.delivery === "sms"
              ? `Patient portal access was sent by SMS. Login URL: ${payload.access.loginUrl}`
              : payload.access.delivery === "deferred"
                ? `Patient portal access is deferred until the patient reaches the configured adult age of ${payload.access.adultAge}. Eligible on: ${payload.access.eligibleOn ? new Date(payload.access.eligibleOn).toLocaleDateString() : "Not available"}.`
              : `Patient portal login created. Login ID: ${payload.access.loginIdentifier}. Login URL: ${payload.access.loginUrl}`;
        const guardianAccess = payload?.guardianLink?.access;
        const guardianNotice = payload?.guardianLink?.linked
          ? guardianAccess
            ? ` Parent/guardian dashboard created. Login ID: ${guardianAccess.loginIdentifier}. Temporary password: ${guardianAccess.temporaryPassword}. Login URL: ${guardianAccess.loginUrl}.`
            : " The parent/guardian was also linked to this child profile."
          : "";
        window.alert(`${notice}${guardianNotice}`);
      }
      router.push(toTenantPath(`/patients/${payload.patientId}?registered=true`));
    } catch (error) {
      console.error("Registration failed:", error);
      alert(error instanceof Error ? error.message : "Failed to register patient. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Front Desk Intake"
        title="New Patient Registration"
        subtitle="Capture demographic, contact, insurance, and clinical context before the patient enters the visit workflow."
        actions={
          <Button variant="outline" size="sm" onClick={() => router.back()}>
            <ArrowLeft className="h-4 w-4" />
            Back
          </Button>
        }
      />

      <SectionCard title="Registration steps" description="Move between sections to complete the intake record.">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {steps.map((step) => (
            <button
              key={step.id}
              onClick={() => setCurrentStep(step.id)}
              className={`min-w-0 rounded-xl border p-4 text-left transition-colors ${
                currentStep === step.id ? "border-primary bg-primary/10" : "border-border bg-background/70 hover:bg-muted/40"
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <step.icon className={`h-5 w-5 shrink-0 ${currentStep === step.id ? "text-primary" : "text-muted-foreground"}`} />
                {currentStep > step.id ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" /> : null}
              </div>
              <p className="mt-3 break-words text-sm font-semibold text-foreground">{step.title}</p>
              <p className="text-xs text-muted-foreground">Step {step.id}</p>
            </button>
          ))}
        </div>
      </SectionCard>

      <div className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
        <div className="space-y-6">
          {currentStep === 1 ? (
            <SectionCard title="Basic Information" description="Record the patient identity that all downstream workflows rely on.">
              <div className="space-y-5">
                <div className="grid gap-4 lg:grid-cols-2">
                  <Input value={formData.firstName} onChange={(event) => setRootField("firstName", event.target.value)} placeholder="First name" className="h-11" />
                  <Input value={formData.lastName} onChange={(event) => setRootField("lastName", event.target.value)} placeholder="Last name" className="h-11" />
                  <Input value={formData.dateOfBirth} onChange={(event) => setRootField("dateOfBirth", event.target.value)} type="date" className="h-11" />
                  <select
                    aria-label="Gender"
                    value={formData.gender}
                    onChange={(event) => setRootField("gender", event.target.value)}
                    className="h-11 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-sm text-foreground"
                  >
                    <option value="">Select gender</option>
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                    <option value="other">Other</option>
                    <option value="prefer-not-to-say">Prefer not to say</option>
                  </select>
                  <div className={`min-w-0 rounded-lg border p-3 text-sm lg:col-span-2 ${isUnderLegalAge ? "border-amber-300 bg-amber-50 text-amber-900" : "border-emerald-300 bg-emerald-50 text-emerald-900"}`}>
                    {patientAge === null
                      ? `Enter DOB to evaluate legal adult status. Tenant legal adult age is ${adultAge}${tenantCountry ? ` in ${tenantCountry}` : ""}.`
                      : isUnderLegalAge
                        ? `Under legal adult age (${patientAge}/${adultAge}). Parent/guardian registration is required and patient portal credentials will be deferred until ${eligibleOn ? new Date(eligibleOn).toLocaleDateString() : "their birthday"}.`
                        : `Adult patient (${patientAge}/${adultAge}). Patient dashboard credentials will be issued after registration.`}
                  </div>
                </div>
                <div className="rounded-2xl border border-dashed border-border bg-background/70 p-5 text-center">
                  {photoPreview ? <img src={photoPreview} alt="Patient preview" className="mx-auto h-24 w-24 rounded-full object-cover" /> : <Camera className="mx-auto h-10 w-10 text-muted-foreground" />}
                  <p className="mt-3 text-sm font-medium text-foreground">{photoName ? "Photo selected" : "Patient photo is optional"}</p>
                  <p className="text-xs text-muted-foreground">Local upload only. This supports identity confirmation at check-in.</p>
                  <input ref={fileInputRef} type="file" accept="image/*" onChange={handlePhotoSelected} className="hidden" />
                  <Button variant="outline" className="mt-4" onClick={() => fileInputRef.current?.click()}>
                    Choose File
                  </Button>
                </div>
              </div>
            </SectionCard>
          ) : null}

          {currentStep === 2 ? (
            <SectionCard title="Contact Details" description="Front desk, billing, and clinical staff use this information for communication and follow-up.">
              <div className="space-y-5">
                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="min-w-0 lg:col-span-2">
                    <PhoneNumberInput value={formData.phone} onChange={(value) => setRootField("phone", value || "")} placeholder="Patient phone number" />
                  </div>
                  <Input value={formData.email} onChange={(event) => setRootField("email", event.target.value)} placeholder="Email address" aria-label="Email address" className="lg:col-span-2" />
                  <Input value={formData.address.street} onChange={(event) => setNestedField("address", "street", event.target.value)} placeholder="Street address" aria-label="Street address" className="lg:col-span-2" />
                  <Input value={formData.address.city} onChange={(event) => setNestedField("address", "city", event.target.value)} placeholder="City" aria-label="City" />
                  <Input value={formData.address.state} onChange={(event) => setNestedField("address", "state", event.target.value)} placeholder="State" aria-label="State" />
                  <Input value={formData.address.zipCode} onChange={(event) => setNestedField("address", "zipCode", event.target.value)} placeholder="Postal code" aria-label="Postal code" />
                </div>

                <SectionCard title="Emergency Contact" description="Who should be reached if the patient cannot be contacted directly.">
                  <div className="grid gap-4 lg:grid-cols-3">
                    <Input value={formData.emergencyContact.name} onChange={(event) => setNestedField("emergencyContact", "name", event.target.value)} placeholder="Contact name" aria-label="Emergency contact name" />
                    <Input value={formData.emergencyContact.relationship} onChange={(event) => setNestedField("emergencyContact", "relationship", event.target.value)} placeholder="Relationship" aria-label="Emergency contact relationship" />
                    <div className="min-w-0">
                      <PhoneNumberInput value={formData.emergencyContact.phone} onChange={(value) => setNestedField("emergencyContact", "phone", value || "")} placeholder="Emergency phone number" />
                    </div>
                  </div>
                </SectionCard>

                <SectionCard title="Parent or Guardian" description="Capture the accompanying adult for guardian dashboard access and future scheduling.">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <p className="min-w-0 text-sm text-muted-foreground">If the accompanying adult is the child's parent or guardian, capture them here for guardian dashboard access and future scheduling.</p>
                    <label className="flex min-w-0 items-center gap-2 text-sm text-foreground">
                      <input type="checkbox" checked={formData.guardian.isParentGuardian} onChange={(event) => setNestedField("guardian", "isParentGuardian", event.target.checked)} />
                      This patient is attending with a parent/guardian
                    </label>
                  </div>
                  {formData.guardian.isParentGuardian ? (
                    <div className="mt-4 grid gap-4 lg:grid-cols-2">
                      <Input value={formData.guardian.name} onChange={(event) => setNestedField("guardian", "name", event.target.value)} placeholder="Parent/guardian name" aria-label="Parent or guardian name" />
                      <Input value={formData.guardian.relationship} onChange={(event) => setNestedField("guardian", "relationship", event.target.value)} placeholder="Relationship" aria-label="Parent or guardian relationship" />
                      <div className="min-w-0">
                        <PhoneNumberInput value={formData.guardian.phone} onChange={(value) => setNestedField("guardian", "phone", value || "")} placeholder="Parent/guardian phone" />
                      </div>
                      <Input value={formData.guardian.email} onChange={(event) => setNestedField("guardian", "email", event.target.value)} placeholder="Parent/guardian email" aria-label="Parent or guardian email" />
                      <label className="flex min-w-0 items-center gap-2 text-sm text-foreground lg:col-span-2">
                        <input type="checkbox" checked={formData.guardian.isExistingPatient} onChange={(event) => setNestedField("guardian", "isExistingPatient", event.target.checked)} />
                        This parent/guardian is already a patient in this hospital
                      </label>
                      {formData.guardian.isExistingPatient ? (
                        <div className="rounded-xl border border-border bg-background/70 p-4 text-sm text-muted-foreground lg:col-span-2">
                          Reception will try to match this parent/guardian to an existing patient account using the phone number or email entered above and link them to the child profile automatically.
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </SectionCard>
              </div>
            </SectionCard>
          ) : null}

          {currentStep === 3 ? (
            <SectionCard
              title="Parent/Guardian Access"
              description={isUnderLegalAge
                ? "This patient is under the tenant legal adult age. Register or link a parent/guardian before continuing."
                : "Guardian access is optional for adult patients, but can still be linked if needed."}
            >
              <SectionCard title="Guardian Dashboard Account" description="New guardians receive credentials; existing guardians are matched by phone or email.">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <p className="min-w-0 text-sm text-muted-foreground">New guardians receive credentials for the guardian dashboard. Existing guardians are matched by phone or email.</p>
                  <label className="flex min-w-0 items-center gap-2 text-sm text-foreground">
                    <input type="checkbox" checked={formData.guardian.isParentGuardian} disabled={isUnderLegalAge} onChange={(event) => setNestedField("guardian", "isParentGuardian", event.target.checked)} />
                    Link parent/guardian
                  </label>
                </div>
                {formData.guardian.isParentGuardian ? (
                  <div className="mt-4 grid gap-4 lg:grid-cols-2">
                    <Input value={formData.guardian.name} onChange={(event) => setNestedField("guardian", "name", event.target.value)} placeholder="Parent/guardian full name" aria-label="Parent or guardian full name" />
                    <select
                      aria-label="Guardian relationship"
                      value={formData.guardian.relationship}
                      onChange={(event) => setNestedField("guardian", "relationship", event.target.value)}
                      className="h-11 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-sm text-foreground"
                    >
                      <option value="parent">Parent</option>
                      <option value="guardian">Legal guardian</option>
                      <option value="caregiver">Caregiver</option>
                      <option value="other">Other</option>
                    </select>
                    <div className="min-w-0">
                      <PhoneNumberInput value={formData.guardian.phone} onChange={(value) => setNestedField("guardian", "phone", value || "")} placeholder="Parent/guardian phone" />
                    </div>
                    <Input value={formData.guardian.email} onChange={(event) => setNestedField("guardian", "email", event.target.value)} placeholder="Parent/guardian email" aria-label="Parent or guardian email" />
                    <label className="flex min-w-0 items-center gap-2 text-sm text-foreground lg:col-span-2">
                      <input type="checkbox" checked={formData.guardian.isExistingPatient} onChange={(event) => setNestedField("guardian", "isExistingPatient", event.target.checked)} />
                      Match this guardian to an existing patient/guardian account if phone or email already exists
                    </label>
                    <div className="rounded-xl border border-border bg-background/70 p-4 text-sm text-muted-foreground lg:col-span-2">
                      For under-aged patients, the child remains linked to the guardian dashboard. Patient credentials are automatically deferred until the configured birthday threshold.
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-border bg-background/70 p-4 text-sm text-muted-foreground">No guardian will be linked for this adult patient.</div>
                )}
              </SectionCard>
            </SectionCard>
          ) : null}

          {currentStep === 4 ? (
            <SectionCard title="Insurance" description="Collect payer details early so the accountant and billing teams do not have to backfill missing information.">
              <div className="space-y-5">
                <div className="grid gap-4 lg:grid-cols-2">
                  <select
                    aria-label="Payment method"
                    value={formData.insurance.paymentMethod}
                    onChange={(event) => setNestedField("insurance", "paymentMethod", event.target.value)}
                    className="h-11 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-sm text-foreground lg:col-span-2"
                  >
                    {paymentMethods.map((method) => (
                      <option key={method} value={method}>{method.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase())}</option>
                    ))}
                  </select>
                  {formData.insurance.paymentMethod === "insurance" ? (
                    <>
                      {insuranceProviders.length > 0 ? (
                        <select
                          aria-label="Insurance provider"
                          value={formData.insurance.provider}
                          onChange={(event) => setNestedField("insurance", "provider", event.target.value)}
                          className="h-11 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-sm text-foreground"
                        >
                          <option value="">Select insurance provider</option>
                          {insuranceProviders.map((provider) => (
                            <option key={provider} value={provider}>{provider}</option>
                          ))}
                        </select>
                      ) : (
                        <Input value={formData.insurance.provider} onChange={(event) => setNestedField("insurance", "provider", event.target.value)} placeholder="Insurance provider" aria-label="Insurance provider" />
                      )}
                      <Input value={formData.insurance.policyNumber} onChange={(event) => setNestedField("insurance", "policyNumber", event.target.value)} placeholder="Policy number" aria-label="Policy number" />
                      <Input value={formData.insurance.groupNumber} onChange={(event) => setNestedField("insurance", "groupNumber", event.target.value)} placeholder="Group number" aria-label="Group number" />
                      <Input value={formData.insurance.primaryInsured} onChange={(event) => setNestedField("insurance", "primaryInsured", event.target.value)} placeholder="Primary insured" aria-label="Primary insured" />
                    </>
                  ) : (
                    <div className="rounded-xl border border-border bg-background/70 p-4 text-sm text-muted-foreground lg:col-span-2">
                      This patient will check out using {formData.insurance.paymentMethod.replace(/_/g, " ")} unless reception changes it for a specific visit.
                    </div>
                  )}
                </div>
                <label className="flex min-w-0 items-center gap-2 text-sm text-foreground">
                  <input type="checkbox" checked={formData.insurance.saveAsDefault} onChange={(event) => setNestedField("insurance", "saveAsDefault", event.target.checked)} />
                  Save this as the patient's default payment preference
                </label>
              </div>
            </SectionCard>
          ) : null}

          {currentStep === 5 ? (
            <SectionCard title="Medical History Snapshot" description="Capture safety-critical information that should be visible before the clinician starts care.">
              <div className="grid gap-4 lg:grid-cols-2">
                <Textarea value={formData.medicalHistory.allergies} onChange={(event) => setNestedField("medicalHistory", "allergies", event.target.value)} placeholder="Allergies (comma separated)" aria-label="Allergies" className="min-h-24 lg:col-span-2" />
                <Textarea value={formData.medicalHistory.medications} onChange={(event) => setNestedField("medicalHistory", "medications", event.target.value)} placeholder="Current medications" aria-label="Current medications" className="min-h-24 lg:col-span-2" />
                <Textarea value={formData.medicalHistory.conditions} onChange={(event) => setNestedField("medicalHistory", "conditions", event.target.value)} placeholder="Known conditions (comma separated)" aria-label="Known conditions" className="min-h-24 lg:col-span-2" />
                <Textarea value={formData.medicalHistory.surgeries} onChange={(event) => setNestedField("medicalHistory", "surgeries", event.target.value)} placeholder="Relevant surgeries or procedures" aria-label="Relevant surgeries or procedures" className="min-h-24 lg:col-span-2" />
              </div>
            </SectionCard>
          ) : null}

          {currentStep === 6 ? (
            <SectionCard title="Review & Submit" description="Confirm the intake data before creating the patient record.">
              <div className="space-y-5">
                <DashboardDefinitionList items={summary} />
                <SectionCard className="border-amber-500/30 bg-amber-500/10">
                  <div className="flex min-w-0 items-start gap-3">
                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                    <p className="min-w-0 text-sm text-foreground">
                      Submitting this intake creates the patient record immediately. Insurance and medical history details can still be expanded later from the patient profile.
                    </p>
                  </div>
                </SectionCard>
              </div>
            </SectionCard>
          ) : null}
        </div>

        <aside className="space-y-4">
          <SectionCard title="Registration Guidance" description="Intake quality checks before submission.">
            <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">
              <li>Use the exact legal identity shown on the patient document where possible.</li>
              <li>Phone and email should match the preferred communication channel used for reminders and follow-up.</li>
              <li>Allergies and critical conditions should be entered even if the full history is not yet available.</li>
            </ul>
          </SectionCard>
          <SectionCard title="Current Step" description={steps.find((step) => step.id === currentStep)?.title}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button
                variant="outline"
                onClick={() => setCurrentStep((value) => Math.max(1, value - 1))}
                disabled={currentStep === 1}
              >
                Previous
              </Button>
              {currentStep < 6 ? (
                <Button
                  onClick={() => setCurrentStep((value) => Math.min(6, value + 1))}
                  disabled={!validateStep(currentStep)}
                >
                  Next
                </Button>
              ) : (
                <Button
                  onClick={handleSubmit}
                  disabled={loading}
                  className="bg-emerald-600 text-white hover:bg-emerald-700"
                >
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  Complete Registration
                </Button>
              )}
            </div>
          </SectionCard>
        </aside>
      </div>
    </div>
  );
}
