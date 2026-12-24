import { getIronSession } from "iron-session";
import { cookies } from "next/headers";
import { sessionOptions, SessionData } from "@/lib/session";

export async function requireAuth() {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  return session.isLoggedIn ? session : null;
}

export function todayPH(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
}

/** Parse a numeric form value: "" / null / undefined → null. */
export function num(v: unknown): number | null {
  if (v === "" || v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
