"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertTriangle, ArrowUpRight, X } from "lucide-react";

type PlanUsage = {
  plan: { name: string; code: string };
  limits: { staff: number; clients: number; storageGb: number };
  usage: { staff: number; clients: number; storageGb: number };
  overLimit: { staff: boolean; clients: boolean; storage: boolean };
  warnings: string[];
  upgrade: { required: boolean; url: string; contactUrl: string };
};

export function PlanLimitBanner({ slug }: { slug: string }) {
  const [usage, setUsage] = useState<PlanUsage | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/tenant/${slug}/plan-usage`, { credentials: "include", cache: "no-store" })
      .then(async (res) => (res.ok ? res.json() : null))
      .then((data) => { if (!cancelled && data) setUsage(data); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [slug]);

  if (dismissed || !usage?.upgrade?.required) return null;

  return (
    <div className="mx-3 mt-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-950 shadow-sm lg:mx-6">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-600" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Plan limit reached</p>
          <p className="mt-0.5 text-sm text-amber-900/90">
            {usage.warnings[0] || "A plan limit has been reached. You can continue working; consider upgrading for more capacity."}
          </p>
          <div className="mt-2 flex flex-wrap gap-3 text-xs font-semibold">
            <Link href={`/tenant/${slug}/billing#plan`} className="inline-flex items-center gap-1 text-amber-800 hover:text-amber-950">
              Request upgrade <ArrowUpRight className="size-3.5" />
            </Link>
            <Link href="/contact" className="text-amber-800/80 hover:text-amber-950">Contact</Link>
          </div>
        </div>
        <button type="button" aria-label="Dismiss plan warning" onClick={() => setDismissed(true)} className="rounded-md p-1 text-amber-700 hover:bg-amber-100">
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}
