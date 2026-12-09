"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Copy, Share2, ExternalLink } from "lucide-react";
import { AppShell, PageTitle } from "@/components/shell";
import { Button, Card, Field, Input, Skeleton, Textarea } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { useApi } from "@/lib/client/use-api";
import { useT } from "@/lib/client/i18n";
import { api } from "@/lib/client/api";
import { haptic, shareLink } from "@/lib/client/telegram";
import { copyText } from "@/lib/client/format";

interface CreatorData { creator: { handle: string; display_name: string; bio: string | null }; store_url: string }

export default function StoreSettingsPage() {
  const t = useT();
  const toast = useToast();
  const { data, loading, setData } = useApi<CreatorData>("/api/me/creator");
  const [form, setForm] = useState({ handle: "", display_name: "", bio: "" });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (data) setForm({ handle: data.creator.handle, display_name: data.creator.display_name, bio: data.creator.bio ?? "" });
  }, [data]);

  async function save() {
    setSaving(true);
    try {
      const r = await api<CreatorData>("/api/me/creator", { method: "PUT", json: { ...form, bio: form.bio || null } });
      setData(r);
      haptic.success();
      toast(t("editor.saved"), "success");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell hideNav>
      <PageTitle title={t("storeEdit.title")} />
      {loading || !data ? (
        <Skeleton className="h-80" />
      ) : (
        <div className="space-y-5">
          <Field label={t("storeEdit.handle")} hint="a–z, 0–9, _ · 3–32">
            <div className="relative">
              <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-white/35">@</span>
              <Input className="pl-8" value={form.handle} maxLength={32} onChange={(e) => setForm({ ...form, handle: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "") })} />
            </div>
          </Field>
          <Field label={t("storeEdit.name")}>
            <Input value={form.display_name} maxLength={64} onChange={(e) => setForm({ ...form, display_name: e.target.value })} />
          </Field>
          <Field label={t("storeEdit.bio")}>
            <Textarea value={form.bio} maxLength={500} onChange={(e) => setForm({ ...form, bio: e.target.value })} />
          </Field>
          <Button className="w-full" loading={saving} onClick={save}>{t("common.save")}</Button>
          <Card className="p-4">
            <p className="mb-2 text-xs text-white/45">{t("storeEdit.link")}</p>
            <p className="break-all rounded-xl bg-black/50 px-3 py-2.5 font-mono text-xs text-violet-200">{data.store_url}</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button variant="secondary" icon={<Copy className="size-4" />} onClick={async () => { await copyText(data.store_url); toast(t("common.copied"), "success"); }}>{t("common.copy")}</Button>
              <Button icon={<Share2 className="size-4" />} onClick={() => shareLink(data.store_url, data.creator.display_name)}>{t("common.share")}</Button>
            </div>
            <Link href={`/s/${data.creator.handle}`} className="mt-3 flex items-center justify-center gap-1 text-xs text-white/45">{t("editor.preview")} <ExternalLink className="size-3" /></Link>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
