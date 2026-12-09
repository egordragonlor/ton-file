export const metadata = { title: "Privacy policy — TON FILE" };

export default function Page() {
  return (
    <main className="mx-auto max-w-lg px-5 py-10 text-sm leading-relaxed text-white/70">
      <h1 className="font-display mb-6 text-2xl font-semibold text-white">Privacy policy</h1>
      <p className="mb-4">We process the Telegram data provided when you open the Mini App (user ID, name, username, language, profile photo URL), your products, orders and Telegram payment identifiers needed for delivery, refunds and accounting.</p>
      <p className="mb-4">Paid files are stored in private storage and accessible only to their creator and to buyers with a confirmed payment via short-lived links. Download events (time, IP address, user agent) are logged to prevent abuse.</p>
      <p className="mb-4">Payments are processed by Telegram. We never receive card details.</p>
      <p className="mb-4">You can request deletion of your data via <code>/paysupport</code>, except records we must keep for accounting and fraud prevention.</p>
      <p className="mt-8 text-xs text-white/40">Replace this template with your reviewed privacy policy before going live.</p>
    </main>
  );
}
