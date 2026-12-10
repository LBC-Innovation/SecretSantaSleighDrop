import { getStore } from "@/lib/store";
import { checkPlayer, fail, json } from "@/lib/server";
import { startRound } from "@/lib/draw";

export const dynamic = "force-dynamic";

// Checks the PIN. Returning players get their giftee again; new players get
// a fresh set of houses (names stay on the server until a present lands).
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const store = getStore();
  const settings = await store.getSettings();
  if (!settings.gameUnlocked) return fail("The game is locked right now.", 403);
  const c = await checkPlayer(body?.id, body?.pin);
  if (!c.ok) return fail(c.error, c.status);

  const pairings = await store.getPairings();
  const gifteeId = pairings[c.player.id];
  if (gifteeId) {
    const giftee = await store.getParticipant(gifteeId);
    if (!giftee) return fail("Your match could not be found. Tell the organizer.", 500);
    return json({ ok: true, alreadyDrawn: true, giftee: { name: giftee.name, answers: giftee.answers } });
  }
  const houses = await startRound(store, c.player.id);
  if (!houses) return fail("Nobody is left to draw. Tell the organizer.", 409);
  return json({ ok: true, alreadyDrawn: false, houses });
}
