import { getStore } from "@/lib/store";
import { checkPlayer, fail, json } from "@/lib/server";
import { drawHouse } from "@/lib/draw";

export const dynamic = "force-dynamic";

// Called when the present lands in a chimney. `house` is which house was hit.
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const store = getStore();
  const settings = await store.getSettings();
  if (!settings.gameUnlocked) return fail("The game is locked right now.", 403);
  const c = await checkPlayer(body?.id, body?.pin);
  if (!c.ok) return fail(c.error, c.status);
  const house = Number.isInteger(body?.house) ? (body.house as number) : -1;

  try {
    const gifteeId = await drawHouse(store, c.player.id, house);
    const giftee = await store.getParticipant(gifteeId);
    if (!giftee) return fail("Your match could not be found. Tell the organizer.", 500);
    return json({ ok: true, giftee: { name: giftee.name, answers: giftee.answers } });
  } catch (e) {
    return fail((e as Error).message, 409);
  }
}
