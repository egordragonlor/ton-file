import "server-only";

/**
 * Server-side configuration, validated lazily per group so the app can boot and
 * show a "Finish setup" screen listing missing variable NAMES (never values).
 */
export class ConfigError extends Error {
  constructor(public group: string, public missing: string[]) {
    super(`Missing configuration for ${group}: ${missing.join(", ")}`);
    this.name = "ConfigError";
  }
}

function read(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() !== "" ? v.trim() : undefined;
}

function requireGroup<T extends Record<string, string | undefined>>(group: string, values: T) {
  const missing = Object.entries(values).filter(([, v]) => v === undefined).map(([k]) => k);
  if (missing.length) throw new ConfigError(group, missing);
  return values as { [K in keyof T]: string };
}

export const env = {
  appUrl: () => (read("NEXT_PUBLIC_APP_URL") ?? "http://localhost:3000").replace(/\/$/, ""),
  isProd: () => process.env.NODE_ENV === "production",
  /** Bot lives in Telegram's separate test environment (test accounts, test Stars). */
  telegramTestEnv: () => read("TELEGRAM_TEST_ENV") === "true",
  /** Shows demo labels and allows `npm run demo:seed` data to appear in the catalog. */
  demoMode: () => read("NEXT_PUBLIC_DEMO_MODE") === "true",
  /** Local development only: browser login without Telegram. Never in production. */
  devLoginAllowed: () => process.env.NODE_ENV !== "production" && read("ALLOW_DEV_LOGIN") === "true",

  telegram: () =>
    requireGroup("Telegram", {
      TELEGRAM_BOT_TOKEN: read("TELEGRAM_BOT_TOKEN"),
      NEXT_PUBLIC_TELEGRAM_BOT_USERNAME: read("NEXT_PUBLIC_TELEGRAM_BOT_USERNAME"),
    }),
  botToken: () => requireGroup("Telegram", { TELEGRAM_BOT_TOKEN: read("TELEGRAM_BOT_TOKEN") }).TELEGRAM_BOT_TOKEN,
  botUsername: () => read("NEXT_PUBLIC_TELEGRAM_BOT_USERNAME") ?? "",
  appShortName: () => read("NEXT_PUBLIC_TELEGRAM_APP_SHORT_NAME"),
  webhookSecret: () =>
    requireGroup("Telegram webhook", { TELEGRAM_WEBHOOK_SECRET: read("TELEGRAM_WEBHOOK_SECRET") }).TELEGRAM_WEBHOOK_SECRET,

  session: () => {
    const { SESSION_SECRET } = requireGroup("Sessions", { SESSION_SECRET: read("SESSION_SECRET") });
    if (SESSION_SECRET.length < 32) throw new ConfigError("Sessions", ["SESSION_SECRET (min 32 chars)"]);
    return SESSION_SECRET;
  },

  supabase: () =>
    requireGroup("Supabase", {
      SUPABASE_URL: read("SUPABASE_URL"),
      SUPABASE_SERVICE_ROLE_KEY: read("SUPABASE_SERVICE_ROLE_KEY"),
    }),

  /** Cloudflare R2 (S3 API) for large files. Optional: falls back to Supabase Storage. */
  r2: () => {
    const v = {
      accountId: read("R2_ACCOUNT_ID"),
      accessKeyId: read("R2_ACCESS_KEY_ID"),
      secretAccessKey: read("R2_SECRET_ACCESS_KEY"),
      bucket: read("R2_BUCKET"),
    };
    if (!v.accountId || !v.accessKeyId || !v.secretAccessKey || !v.bucket) return null;
    return { accountId: v.accountId, accessKeyId: v.accessKeyId, secretAccessKey: v.secretAccessKey, bucket: v.bucket };
  },

  /** Optional external malware scanner (see docs/SECURITY.md). */
  scanWebhook: () => ({ url: read("SCAN_WEBHOOK_URL"), secret: read("SCAN_WEBHOOK_SECRET") }),

  adminTelegramIds: (): Set<string> =>
    new Set((read("ADMIN_TELEGRAM_IDS") ?? "").split(",").map((s) => s.trim()).filter(Boolean)),
};

export function configStatus() {
  const groups: Record<string, string[]> = {};
  const check = (name: string, fn: () => unknown) => {
    try {
      fn();
      groups[name] = [];
    } catch (e) {
      groups[name] = e instanceof ConfigError ? e.missing : [String(e)];
    }
  };
  check("telegram", env.telegram);
  check("webhook", env.webhookSecret);
  check("sessions", env.session);
  check("supabase", env.supabase);
  const ready = Object.values(groups).every((m) => m.length === 0);
  return {
    ready,
    groups,
    warnings: [
      ...(env.adminTelegramIds().size ? [] : ["ADMIN_TELEGRAM_IDS not set: nobody can open the admin panel"]),
      ...(env.scanWebhook().url ? [] : ["SCAN_WEBHOOK_URL not set: uploads get built-in checks only"]),
      ...(env.r2() ? [] : ["R2_* not set: files are stored in Supabase Storage (50 MB per file on the free plan)"]),
    ],
  };
}
