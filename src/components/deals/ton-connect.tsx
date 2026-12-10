"use client";

import { useEffect, useRef } from "react";
import { TonConnectUIProvider, useTonAddress, useTonConnectUI, useTonWallet } from "@tonconnect/ui-react";
import { Button } from "@/components/ui/primitives";

/**
 * TON Connect (Telegram Wallet, Tonkeeper, …). Loaded only on the Wallet
 * screen, client-side. When a wallet connects, its address is reported to
 * onAddress; the server validates the format and stores it for payouts.
 */
function Inner({ label, onAddress }: { label: string; onAddress: (address: string, app: string | null) => void }) {
  const [ui] = useTonConnectUI();
  const address = useTonAddress(true);
  const wallet = useTonWallet();
  const reported = useRef<string | null>(null);
  useEffect(() => {
    if (address && reported.current !== address) {
      reported.current = address;
      const app = (wallet as unknown as { name?: string; device?: { appName?: string } } | null)?.name ?? (wallet as unknown as { device?: { appName?: string } } | null)?.device?.appName ?? null;
      onAddress(address, app);
    }
  }, [address, wallet, onAddress]);
  return (
    <Button
      className="w-full"
      onClick={async () => {
        if (ui.connected) await ui.disconnect().catch(() => {});
        reported.current = null;
        ui.openModal();
      }}
      icon={
        <svg viewBox="0 0 24 24" className="size-4" fill="none" aria-hidden>
          <path d="M5 6.5h14L12 19 5 6.5Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
          <path d="M12 6.5V19" stroke="currentColor" strokeWidth="2" />
        </svg>
      }
    >
      {label}
    </Button>
  );
}

export default function TonConnectBlock({ label, onAddress, locale, returnUrl }: { label: string; onAddress: (address: string, app: string | null) => void; locale: "en" | "ru"; returnUrl: string | null }) {
  return (
    <TonConnectUIProvider
      manifestUrl={`${window.location.origin}/tonconnect-manifest.json`}
      language={locale}
      actionsConfiguration={returnUrl ? { twaReturnUrl: returnUrl as `${string}://${string}` } : undefined}
    >
      <Inner label={label} onAddress={onAddress} />
    </TonConnectUIProvider>
  );
}
