import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

export interface TelegramUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  is_premium?: boolean;
  photo_url?: string;
}

export interface ValidatedInitData {
  user: TelegramUser;
  authDate: number;
  startParam: string | null;
  queryId: string | null;
}

/**
 * Validates Telegram Mini App initData exactly as documented in
 * https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 *
 *   data_check_string = sorted "key=value" pairs (excluding hash) joined by "\n"
 *   secret_key        = HMAC_SHA256(key="WebAppData", data=<bot_token>)
 *   valid if hex(HMAC_SHA256(key=secret_key, data=data_check_string)) == hash
 *
 * Also rejects data older than `maxAgeSeconds` (replay protection).
 */
export function validateInitData(
  initData: string,
  botToken: string,
  maxAgeSeconds = 60 * 60 * 24,
): ValidatedInitData {
  if (!initData || initData.length > 8192) throw new Error("initData missing or too long");

  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash || !/^[a-f0-9]{64}$/i.test(hash)) throw new Error("initData hash missing");

  const pairs: string[] = [];
  params.forEach((value, key) => {
    if (key !== "hash") pairs.push(`${key}=${value}`);
  });
  pairs.sort();
  const dataCheckString = pairs.join("\n");

  const secretKey = createHmac("sha256", "WebAppData").update(botToken).digest();
  const computed = createHmac("sha256", secretKey).update(dataCheckString).digest();
  const received = Buffer.from(hash, "hex");

  if (received.length !== computed.length || !timingSafeEqual(received, computed)) {
    throw new Error("initData signature mismatch");
  }

  const authDate = Number(params.get("auth_date"));
  if (!Number.isFinite(authDate) || authDate <= 0) throw new Error("initData auth_date invalid");
  const age = Math.floor(Date.now() / 1000) - authDate;
  if (age > maxAgeSeconds) throw new Error("initData expired");
  if (age < -300) throw new Error("initData auth_date in the future");

  const userRaw = params.get("user");
  if (!userRaw) throw new Error("initData has no user");
  const user = JSON.parse(userRaw) as TelegramUser;
  if (!user || typeof user.id !== "number") throw new Error("initData user invalid");

  return {
    user,
    authDate,
    startParam: params.get("start_param"),
    queryId: params.get("query_id"),
  };
}
