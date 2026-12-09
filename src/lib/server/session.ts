import "server-only";
import { SignJWT, jwtVerify } from "jose";
import { env } from "./env";
import { db } from "./supabase";
import { forbidden, unauthorized } from "./http";

const ISSUER = "ton-file";
const AUDIENCE = "ton-file-app";
const TTL_SECONDS = 60 * 60 * 12;

export interface SessionUser {
  profileId: string;
  telegramId: number;
}

function key() {
  return new TextEncoder().encode(env.session());
}

export async function issueSession(user: SessionUser) {
  const token = await new SignJWT({ tg: user.telegramId })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.profileId)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${TTL_SECONDS}s`)
    .sign(key());
  return { token, expiresIn: TTL_SECONDS };
}

/** Reads `Authorization: Bearer <token>`. Telegram webviews block third-party cookies, so we use headers. */
export async function getSession(req: Request): Promise<SessionUser | null> {
  const header = req.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) return null;
  try {
    const { payload } = await jwtVerify(header.slice(7), key(), {
      issuer: ISSUER,
      audience: AUDIENCE,
      algorithms: ["HS256"],
    });
    if (!payload.sub || typeof payload.tg !== "number") return null;
    return { profileId: payload.sub, telegramId: payload.tg };
  } catch {
    return null;
  }
}

export async function requireUser(req: Request): Promise<SessionUser> {
  const s = await getSession(req);
  if (!s) throw unauthorized();
  const { data } = await db().from("profiles").select("is_banned").eq("id", s.profileId).maybeSingle();
  if (!data) throw unauthorized("Profile not found");
  if (data.is_banned) throw forbidden("Account suspended");
  return s;
}

export function isAdmin(s: SessionUser) {
  return env.adminTelegramIds().has(String(s.telegramId));
}

export async function requireAdmin(req: Request): Promise<SessionUser> {
  const s = await requireUser(req);
  if (!isAdmin(s)) throw forbidden("Admins only");
  return s;
}
