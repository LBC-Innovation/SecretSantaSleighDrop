import { getStore } from "@/lib/store";
import { json } from "@/lib/server";

export const dynamic = "force-dynamic";

// Public game state. Names are only listed once the game is unlocked.
export async function GET() {
  const store = getStore();
  const [settings, people] = await Promise.all([store.getSettings(), store.listParticipants()]);
  return json({
    registrationOpen: settings.registrationOpen,
    gameUnlocked: settings.gameUnlocked,
    budget: settings.budget,
    count: people.length,
    players: settings.gameUnlocked ? people.map((p) => ({ id: p.id, name: p.name })) : [],
  });
}
