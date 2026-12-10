import "server-only";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { ConfigError } from "./env";

export class HttpError extends Error {
  constructor(public status: number, public code: string, message?: string) {
    super(message ?? code);
  }
}

export const badRequest = (code: string, msg?: string) => new HttpError(400, code, msg);
export const unauthorized = (msg = "Unauthorized") => new HttpError(401, "unauthorized", msg);
export const forbidden = (msg = "Forbidden") => new HttpError(403, "forbidden", msg);
export const notFound = (msg = "Not found") => new HttpError(404, "not_found", msg);
export const conflict = (code: string, msg?: string) => new HttpError(409, code, msg);
export const tooMany = (msg = "Too many requests") => new HttpError(429, "rate_limited", msg);

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

/** Wraps a route handler with uniform error handling. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (e) {
      if (e instanceof HttpError) {
        const info = (e as HttpError & { info?: Record<string, unknown> }).info;
        return NextResponse.json({ error: e.code, message: e.message, ...(info ? { info } : {}) }, { status: e.status });
      }
      if (e instanceof ZodError) {
        return NextResponse.json(
          { error: "validation_error", message: e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") },
          { status: 400 },
        );
      }
      if (e instanceof ConfigError) {
        console.error("[config]", e.message);
        return NextResponse.json(
          { error: "not_configured", message: e.message, group: e.group, missing: e.missing },
          { status: 503 },
        );
      }
      console.error("[api] unhandled error", e);
      return NextResponse.json({ error: "internal_error", message: "Something went wrong" }, { status: 500 });
    }
  };
}

export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw badRequest("invalid_json", "Request body must be JSON");
  }
}

export function clientIp(req: Request): string | null {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? req.headers.get("x-real-ip");
}
