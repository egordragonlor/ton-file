"use client";

import { AppShell, PageTitle } from "@/components/shell";
import { ProductEditor } from "@/components/product-editor";
import { useT } from "@/lib/client/i18n";

export default function NewProductPage() {
  const t = useT();
  return (
    <AppShell hideNav>
      <PageTitle title={t("editor.newTitle")} />
      <ProductEditor />
    </AppShell>
  );
}
