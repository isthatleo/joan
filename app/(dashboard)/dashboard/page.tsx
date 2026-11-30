"use client";

import { redirect } from "next/navigation";
import { ROLE_HOME, type AppRole } from "@/lib/rbac";
import { useAuthStore } from "@/stores/auth";

export default function Dashboard() {
  const { user, isLoading } = useAuthStore();

  if (isLoading || !user?.role) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-sm text-muted-foreground">
        Loading dashboard...
      </div>
    );
  }

  const role = user.role as AppRole;
  const home = ROLE_HOME[role];
  if (!home) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-sm text-muted-foreground">
        No dashboard available for this role.
      </div>
    );
  }

  redirect(home);
}
