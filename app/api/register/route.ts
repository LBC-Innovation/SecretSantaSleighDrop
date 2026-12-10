import { getStore } from "@/lib/store";
import { validateAnswers } from "@/lib/questions";
import { fail, hashPin, isValidPin, json, newId } from "@/lib/server";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body) return fail("Bad request");
  const store = getStore();
  const settings = await store.getSettings();
  if (!settings.registrationOpen) return fail("Registration is closed.", 403);

  const name = typeof body.name === "string" ? body.name.trim().replace(/\s+/g, " ") : "";
  if (name.length < 2 || name.length > 40) return fail("Enter your name (2–40 characters).");
  if (!isValidPin(body.pin)) return fail("Your PIN must be exactly 4 digits.");
  const v = validateAnswers(body.answers);
  if (!v.ok) return fail(v.error);

  const people = await store.listParticipants();
  if (people.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
    return fail("Someone with that name already registered. Add a last initial?");
  }
  const id = newId();
  await store.saveParticipant({ id, name, pinHash: hashPin(id, body.pin), answers: v.answers, createdAt: Date.now() });
  return json({ ok: true, name });
}
