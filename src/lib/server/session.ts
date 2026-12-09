import "server-only";
import { SignJWT, jwtVerify } from "jose";
import { env } from "./env";
import { db } from "./supabase";
import { forbidden, unauthorized } from "./http";

const ISSUER = "ton-file";
const AUDIENCE = "ton-file-app";
const TTL_SECONDS = 60 * 60 * 12;

export type Role = "user" | "moderator" | "admin";
const RANK: Record<Role, number> = { user: 0, moderator: 1, admin: 2 };

export interface SessionUser {
  profileId: string;
  telegramId: number;
  role: Role;
}

const key = () => new TextEncoder().encode(env.session());

export async function issueSession(user: { profileId: string; telegramId: number }) {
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

/** Effective role: DB role, upgraded to admin for ids in ADMIN_TELEGRAM_IDS (bootstrap). */
export function effectiveRole(dbRole: Role, telegramId: number): Role {
  return env.adminTelegramIds().has(String(telegramId)) ? "admin" : dbRole;
}

async function verifyToken(req: Request) {
  const header = req.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) return null;
  try {
    const { payload } = await jwtVerify(header.slice(7), key(), { issuer: ISSUER, audience: AUDIENCE, algorithms: ["HS256"] });
    if (!payload.sub || typeof payload.tg !== "number") return null;
    return { profileId: payload.sub, telegramId: payload.tg };
  } catch {
    return null;
  }
}

/** Session if present and the account is active; otherwise null. Role is re-read from the DB on every request. */
export async function getSession(req: Request): Promise<SessionUser | null> {
  const t = await verifyToken(req);
  if (!t) return null;
  const { data } = await db().from("profiles").select("role, is_suspended").eq("id", t.profileId).maybeSingle();
  if (!data || data.is_suspended) return null;
  return { ...t, role: effectiveRole(data.role as Role, t.telegramId) };
}

export async function requireUser(req: Request): Promise<SessionUser> {
  const t = await verifyToken(req);
  if (!t) throw unauthorized();
  const { data } = await db().from("profiles").select("role, is_suspended").eq("id", t.profileId).maybeSingle();
  if (!data) throw unauthorized("Profile not found");
  if (data.is_suspended) throw forbidden("Account suspended");
  return { ...t, role: effectiveRole(data.role as Role, t.telegramId) };
}

export function hasRole(s: SessionUser, min: Role) {
  return RANK[s.role] >= RANK[min];
}

export async function requireRole(req: Request, min: Role): Promise<SessionUser> {
  const s = await requireUser(req);
  if (!hasRole(s, min)) throw forbidden(min === "admin" ? "Admins only" : "Staff only");
  return s;
}
