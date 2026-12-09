import "server-only";

/**
 * Server-side configuration. Each group is validated lazily so the app can
 * boot and show a clear "what is missing" screen instead of crashing.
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
  const missing = Object.entries(values)
    .filter(([, v]) => v === undefined)
    .map(([k]) => k);
  if (missing.length) throw new ConfigError(group, missing);
  return values as { [K in keyof T]: string };
}

export const env = {
  appUrl: () => (read("NEXT_PUBLIC_APP_URL") ?? "http://localhost:3000").replace(/\/$/, ""),
  tonNetwork: (): "mainnet" | "testnet" =>
    read("NEXT_PUBLIC_TON_NETWORK") === "mainnet" ? "mainnet" : "testnet",
  isProd: () => process.env.NODE_ENV === "production",
  devLoginAllowed: () => process.env.NODE_ENV !== "production" && read("ALLOW_DEV_LOGIN") === "true",

  telegram: () =>
    requireGroup("Telegram", {
      TELEGRAM_BOT_TOKEN: read("TELEGRAM_BOT_TOKEN"),
      NEXT_PUBLIC_TELEGRAM_BOT_USERNAME: read("NEXT_PUBLIC_TELEGRAM_BOT_USERNAME"),
    }),
  telegramAppShortName: () => read("NEXT_PUBLIC_TELEGRAM_APP_SHORT_NAME"),
  webhookSecret: () => requireGroup("Telegram webhook", { TELEGRAM_WEBHOOK_SECRET: read("TELEGRAM_WEBHOOK_SECRET") }).TELEGRAM_WEBHOOK_SECRET,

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

  s3: () => {
    const g = requireGroup("Storage (S3)", {
      S3_BUCKET: read("S3_BUCKET"),
      S3_ACCESS_KEY_ID: read("S3_ACCESS_KEY_ID"),
      S3_SECRET_ACCESS_KEY: read("S3_SECRET_ACCESS_KEY"),
    });
    return {
      ...g,
      S3_ENDPOINT: read("S3_ENDPOINT"),
      S3_REGION: read("S3_REGION") ?? "auto",
      S3_FORCE_PATH_STYLE: read("S3_FORCE_PATH_STYLE") === "true",
    };
  },

  toncenterApiKey: () => read("TONCENTER_API_KEY"),
  platformWalletFallback: () => read("PLATFORM_WALLET_ADDRESS"),
  cronSecret: () => requireGroup("Cron", { CRON_SECRET: read("CRON_SECRET") }).CRON_SECRET,

  adminTelegramIds: (): Set<string> =>
    new Set((read("ADMIN_TELEGRAM_IDS") ?? "").split(",").map((s) => s.trim()).filter(Boolean)),
};

/** Status of every config group — used by /api/health and the setup screen. */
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
  check("sessions", env.session);
  check("supabase", env.supabase);
  check("storage", env.s3);
  check("webhook", env.webhookSecret);
  check("cron", env.cronSecret);
  const ready = ["telegram", "sessions", "supabase", "storage"].every((g) => groups[g].length === 0);
  return {
    ready,
    groups,
    warnings: [
      ...(env.toncenterApiKey() ? [] : ["TONCENTER_API_KEY not set: TON Center limits you to 1 request/sec"]),
      ...(env.adminTelegramIds().size ? [] : ["ADMIN_TELEGRAM_IDS not set: nobody can open /admin"]),
    ],
  };
}
