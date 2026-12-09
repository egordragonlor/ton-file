export const metadata = { title: "Privacy policy — TON FILE" };

export default function Page() {
  return (
    <main className="mx-auto max-w-lg px-5 py-10 text-sm leading-relaxed text-white/70">
      <h1 className="font-display mb-6 text-2xl font-semibold text-white">Privacy policy</h1>
       <p className="mb-4">We store your Telegram ID, name, username and profile photo URL (provided by Telegram when you open the app), the wallet address you set for payouts, your uploads and purchase records.</p>
      <p className="mb-4">Files are kept in private storage and are accessible only to their creator and to buyers with a confirmed payment, through short-lived signed links. Download events (time, IP address, user agent) are logged to prevent abuse.</p>
      <p className="mb-4">Payments happen on the public TON blockchain, where transactions are visible to anyone.</p>
      <p>Replace this page with your own privacy policy before launching on mainnet.</p>
    </main>
  );
}
