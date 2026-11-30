"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type DashboardDataOptions<T> = {
  fallback: T;
  cacheKey?: string;
  timeoutMs?: number;
  enabled?: boolean;
  transform?: (payload: any) => T;
};

/**
 * Shared client-side loader for role dashboards. It keeps the credentialed,
 * no-store request pattern used by the master dashboard, but does not cache
 * tenant payloads unless a caller explicitly supplies a cache key.
 */
export function useDashboardData<T>(url: string, options: DashboardDataOptions<T>) {
  const {
    fallback,
    cacheKey,
    timeoutMs = 15000,
    enabled = true,
    transform = (payload: any) => payload as T,
  } = options;

  const [data, setData] = useState<T>(fallback);
  const [isLoading, setIsLoading] = useState(enabled);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const transformRef = useRef(transform);
  transformRef.current = transform;

  const load = useCallback(
    async (refresh = false) => {
      if (!enabled) return;
      if (refresh) setIsRefreshing(true);

      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

      try {
        const response = await fetch(url, {
          cache: "no-store",
          credentials: "include",
          signal: controller.signal,
        });
        let payload: any = {};
        try {
          payload = await response.json();
        } catch {
          payload = { error: response.statusText || "Invalid server response" };
        }
        if (!response.ok) {
          throw new Error(
            payload?.error || payload?.errorMessage || response.statusText || `Server returned ${response.status}`
          );
        }
        const nextData = transformRef.current(payload);
        if (mountedRef.current) {
          setData(nextData);
          setError(null);
        }
        if (cacheKey && typeof window !== "undefined") {
          try {
            window.sessionStorage.setItem(cacheKey, JSON.stringify(payload));
          } catch {}
        }
      } catch (caught) {
        if (!mountedRef.current) return;
        if (caught instanceof DOMException && caught.name === "AbortError") {
          setError("Dashboard data request timed out. Try refreshing the page.");
        } else if (caught instanceof Error) {
          setError(caught.message || "Failed to load dashboard data");
        } else {
          setError("Failed to load dashboard data");
        }
      } finally {
        window.clearTimeout(timeoutId);
        if (mountedRef.current) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [cacheKey, enabled, timeoutMs, url]
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!enabled) {
      setIsLoading(false);
      return;
    }
    if (cacheKey && typeof window !== "undefined") {
      try {
        const cached = window.sessionStorage.getItem(cacheKey);
        if (cached) {
          setData(transformRef.current(JSON.parse(cached)));
          setIsLoading(false);
        }
      } catch {}
    }
    void load();
  }, [cacheKey, enabled, load]);

  return { data, isLoading, isRefreshing, error, reload: load };
}
