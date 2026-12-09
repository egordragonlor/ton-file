"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import { useSession } from "./session";

/** Small data hook: fetches once the session is ready, exposes reload(). */
export function useApi<T>(path: string | null) {
  const { status } = useSession();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    if (!path) return;
    try {
      setError(null);
      setData(await api<T>(path));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    if (status === "ready" && path) reload();
  }, [status, path, reload]);

  return { data, error, loading: loading && !data, reload, setData };
}
