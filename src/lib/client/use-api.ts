"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import { useSession } from "./session";

/** Fetches once the session is settled (ready, or "outside" for public data). */
export function useApi<T>(path: string | null, opts: { public?: boolean } = {}) {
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

  const canLoad = status === "ready" || (opts.public && status === "outside");
  useEffect(() => {
    if (canLoad && path) {
      setLoading(true);
      reload();
    }
  }, [canLoad, path, reload]);

  return { data, error, loading: loading && !data, reload, setData };
}
