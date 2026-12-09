export const metadata = { title: "Terms of sale — TON FILE" };

export default function Page() {
  return (
    <main className="mx-auto max-w-lg px-5 py-10 text-sm leading-relaxed text-white/70">
      <h1 className="font-display mb-6 text-2xl font-semibold text-white">Terms of sale</h1>
      <h2 className="mb-2 mt-6 font-semibold text-white">1. Marketplace</h2>
      <p>TON FILE is a marketplace where independent creators sell digital products. Creators are responsible for their listings and must own or be licensed to sell everything they upload.</p>
      <h2 className="mb-2 mt-6 font-semibold text-white">2. Payment</h2>
      <p>All purchases are paid in Telegram Stars through Telegram&apos;s payment interface. Access is granted only after Telegram confirms the payment to our bot.</p>
      <h2 className="mb-2 mt-6 font-semibold text-white">3. Delivery</h2>
      <p>Files are delivered instantly in your Library through personal, short-lived download links. Purchases remain available in your Library unless removed for legal reasons.</p>
      <h2 className="mb-2 mt-6 font-semibold text-white">4. Refunds &amp; support</h2>
      <p>If a file is broken, missing or materially different from its description, send <code>/paysupport</code> to the bot within 14 days with your order number. Approved refunds are returned in Stars. Telegram support cannot help with purchases made in this bot.</p>
      <h2 className="mb-2 mt-6 font-semibold text-white">5. Prohibited content</h2>
      <p>Illegal content, malware, and content that infringes third-party rights are prohibited. Report it from any product page. We remove violating products and may suspend accounts.</p>
      <h2 className="mb-2 mt-6 font-semibold text-white">6. Creator earnings</h2>
      <p>Creator shares are recorded in an earnings ledger. Telegram Stars cannot be transferred to users automatically; settlements are made by the operator manually under separately agreed terms. No payout is guaranteed by these terms.</p>
      <p className="mt-8 text-xs text-white/40">Replace this template with your reviewed legal text before going live.</p>
    </main>
  );
}
