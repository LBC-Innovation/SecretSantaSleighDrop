import { getStore } from "@/lib/store";
import { fail, hashPin, isAdmin, isValidPin, json } from "@/lib/server";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!(await isAdmin())) return fail("Not logged in", 401);
  const body = await req.json().catch(() => null);
  if (!body || typeof body.action !== "string") return fail("Bad request");
  const store = getStore();

  switch (body.action) {
    case "settings": {
      const s = await store.getSettings();
      const next = { ...s };
      if (typeof body.registrationOpen === "boolean") next.registrationOpen = body.registrationOpen;
      if (typeof body.budget === "string") next.budget = body.budget.slice(0, 60);
      if (typeof body.gameUnlocked === "boolean") next.gameUnlocked = body.gameUnlocked;
      if (next.gameUnlocked && !s.gameUnlocked) {
        const people = await store.listParticipants();
        if (people.length < 3) return fail("You need at least 3 players before unlocking.");
        next.registrationOpen = false; // no late sign-ups once drawing starts
      }
      await store.saveSettings(next);
      return json({ ok: true });
    }
    case "resetDraws": {
      await store.resetDraws();
      return json({ ok: true });
    }
    case "delete": {
      if (typeof body.id !== "string") return fail("Missing id");
      const pairings = await store.getPairings();
      const involved = !!pairings[body.id] || Object.values(pairings).includes(body.id);
      await store.deleteParticipant(body.id);
      if (involved) await store.resetDraws();
      return json({ ok: true, drawsReset: involved });
    }
    case "resetPin": {
      if (typeof body.id !== "string" || !isValidPin(body.pin)) return fail("PIN must be 4 digits");
      const p = await store.getParticipant(body.id);
      if (!p) return fail("Not found", 404);
      await store.saveParticipant({ ...p, pinHash: hashPin(p.id, body.pin) });
      await store.clearFailedPins(p.id);
      return json({ ok: true });
    }
    case "wipe": {
      await store.wipeAll();
      return json({ ok: true });
    }
    default:
      return fail("Unknown action");
  }
}
