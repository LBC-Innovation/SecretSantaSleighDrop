import { getStore } from "@/lib/store";
import { fail, isAdmin, json } from "@/lib/server";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await isAdmin())) return fail("Not logged in", 401);
  const store = getStore();
  const [settings, people, pairings, drawn] = await Promise.all([
    store.getSettings(),
    store.listParticipants(),
    store.getPairings(),
    store.getDrawn(),
  ]);
  return json({
    settings,
    participants: people.map(({ pinHash: _pinHash, ...p }) => ({ ...p, drawnAt: drawn[p.id] ?? null })),
    pairings,
  });
}
