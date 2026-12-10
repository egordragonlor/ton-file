"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { PackageOpen, Plus } from "lucide-react";
import { AppShell, PageTitle } from "@/components/shell";
import { Button, Empty, Skeleton } from "@/components/ui/primitives";
import { Tabs } from "@/components/ui/tabs";
import { DeliveryRow } from "@/components/delivery-card";
import { useApi } from "@/lib/client/use-api";
import { useT } from "@/lib/client/i18n";
import type { Delivery, DeliveryStatus } from "@/lib/client/types";

type Tab = "all" | "awaiting" | "paid" | "drafts" | "closed";
const GROUPS: Record<Exclude<Tab, "all">, DeliveryStatus[]> = {
  awaiting: ["awaiting_payment"],
  paid: ["paid", "delivered"],
  drafts: ["draft", "processing"],
  closed: ["expired", "archived"],
};

export default function DeliveriesPage() {
  const t = useT();
  const { data, loading, reload } = useApi<{ deliveries: Delivery[] }>("/api/studio/deliveries");
  const [tab, setTab] = useState<Tab>("all");
  const list = useMemo(() => {
    const all = data?.deliveries ?? [];
    return tab === "all" ? all : all.filter((d) => GROUPS[tab].includes(d.delivery_status));
  }, [data, tab]);
  const count = (k: Exclude<Tab, "all">) => (data?.deliveries ?? []).filter((d) => GROUPS[k].includes(d.delivery_status)).length;

  return (
    <AppShell>
      <PageTitle
        title={t("dl.title")}
        subtitle={t("dl.subtitle")}
        action={
          <Link href="/deliveries/new" aria-label={t("nd.title")}>
            <Button size="sm" className="whitespace-nowrap" icon={<Plus className="size-4" />}>{t("nd.title")}</Button>
          </Link>
        }
      />
      <Tabs
        id="deliveries"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "all", label: t("dl.tab.all"), count: data?.deliveries.length },
          { value: "awaiting", label: t("dl.tab.awaiting"), count: count("awaiting") },
          { value: "paid", label: t("dl.tab.paid"), count: count("paid") },
          { value: "drafts", label: t("dl.tab.drafts"), count: count("drafts") },
          { value: "closed", label: t("dl.tab.closed"), count: count("closed") },
        ]}
      />
      {loading ? (
        <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[118px]" />)}</div>
      ) : list.length ? (
        <div className="space-y-2">{list.map((d, i) => <DeliveryRow key={d.id} d={d} index={i} onChanged={reload} />)}</div>
      ) : tab === "all" ? (
        <Empty
          icon={<PackageOpen className="size-6" />}
          title={t("dash.empty")}
          text={t("dash.emptyText")}
          action={<Link href="/deliveries/new"><Button icon={<Plus className="size-4" />}>{t("dash.upload")}</Button></Link>}
        />
      ) : (
        <Empty icon={<PackageOpen className="size-6" />} title={t("dl.empty")} text={t("dl.emptyText")} />
      )}
    </AppShell>
  );
}
