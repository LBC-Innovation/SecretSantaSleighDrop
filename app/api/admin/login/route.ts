import { checkAdminPassword, clearAdminCookie, fail, json, setAdminCookie } from "@/lib/server";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!process.env.ADMIN_PASSWORD) return fail("ADMIN_PASSWORD is not set on the server.", 500);
  const body = await req.json().catch(() => null);
  if (!checkAdminPassword(body?.password)) return fail("Wrong password", 401);
  await setAdminCookie();
  return json({ ok: true });
}

export async function DELETE() {
  await clearAdminCookie();
  return json({ ok: true });
}
