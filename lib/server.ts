import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getStore, type Participant } from "./store";

const ADMIN_COOKIE = "ss_admin";
const MAX_PIN_FAILS = 5;

function secret() {
  const s = process.env.SESSION_SECRET || process.env.ADMIN_PASSWORD;
  if (!s) throw new Error("ADMIN_PASSWORD is not set");
  return s;
}

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}
export function fail(error: string, status = 400) {
  return json({ error }, status);
}

export function newId() {
  return randomBytes(6).toString("hex");
}

export function hashPin(id: string, pin: string) {
  return createHash("sha256").update(`${id}:${pin}:${secret()}`).digest("hex");
}

function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export function isValidPin(pin: unknown): pin is string {
  return typeof pin === "string" && /^\d{4}$/.test(pin);
}

/** Verify a player's PIN with a lockout after repeated failures. */
export async function checkPlayer(
  id: unknown,
  pin: unknown,
): Promise<{ ok: true; player: Participant } | { ok: false; error: string; status: number }> {
  if (typeof id !== "string" || !isValidPin(pin)) return { ok: false, error: "Enter your 4-digit PIN", status: 400 };
  const store = getStore();
  const player = await store.getParticipant(id);
  if (!player) return { ok: false, error: "Player not found", status: 404 };
  if ((await store.getFailedPins(id)) >= MAX_PIN_FAILS) {
    return { ok: false, error: "Too many wrong PINs. Wait 10 minutes or ask the organizer to reset it.", status: 429 };
  }
  if (!safeEqual(hashPin(id, pin), player.pinHash)) {
    const n = await store.failedPin(id);
    const left = Math.max(0, MAX_PIN_FAILS - n);
    return { ok: false, error: left ? `Wrong PIN. ${left} tries left.` : "Too many wrong PINs. Wait 10 minutes.", status: 401 };
  }
  await store.clearFailedPins(id);
  return { ok: true, player };
}

// ---------- admin session ----------
function adminToken() {
  return createHmac("sha256", secret()).update("secret-santa-admin-v1").digest("hex");
}
export function checkAdminPassword(pw: unknown) {
  const real = process.env.ADMIN_PASSWORD;
  return typeof pw === "string" && !!real && safeEqual(pw, real);
}
export async function setAdminCookie() {
  (await cookies()).set(ADMIN_COOKIE, adminToken(), {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });
}
export async function clearAdminCookie() {
  (await cookies()).delete(ADMIN_COOKIE);
}
export async function isAdmin() {
  if (!process.env.ADMIN_PASSWORD) return false;
  const v = (await cookies()).get(ADMIN_COOKIE)?.value;
  return !!v && safeEqual(v, adminToken());
}
