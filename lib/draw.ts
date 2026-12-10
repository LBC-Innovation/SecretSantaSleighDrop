import "server-only";
import { randomInt } from "crypto";
import type { Participant, Store } from "./store";

function shuffle<T>(a: T[]): T[] {
  const out = [...a];
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Who this giver may still draw: anyone not yet taken, except themselves.
 * Deadlock guard: when only two people are left to play and the other one hasn't
 * been picked yet, this giver MUST pick them. Otherwise the last player could be
 * left with only their own name.
 */
export function eligibleFor(giverId: string, people: Participant[], pairings: Record<string, string>): string[] {
  const taken = new Set(Object.values(pairings));
  const untaken = people.map((p) => p.id).filter((id) => !taken.has(id));
  const leftToPlay = people.map((p) => p.id).filter((id) => !pairings[id]);
  const eligible = untaken.filter((id) => id !== giverId);
  if (leftToPlay.length === 2) {
    const other = leftToPlay.find((id) => id !== giverId);
    if (other && eligible.includes(other)) return [other];
  }
  return eligible;
}

/**
 * One house per player. Remaining names are spread evenly across them:
 * 13 houses with 2 names left -> 7 of one, 6 of the other, shuffled.
 */
export function makeRound(houseCount: number, eligible: string[]): string[] {
  if (!eligible.length) return [];
  const names = shuffle(eligible);
  return shuffle(Array.from({ length: houseCount }, (_, i) => names[i % names.length]));
}

export async function startRound(store: Store, giverId: string) {
  const [people, pairings] = await Promise.all([store.listParticipants(), store.getPairings()]);
  const eligible = eligibleFor(giverId, people, pairings);
  const houses = makeRound(people.length, eligible);
  await store.setRound(giverId, houses);
  return houses.length;
}

/** Resolve which person the hit house belongs to and record the match. */
export async function drawHouse(store: Store, giverId: string, house: number): Promise<string> {
  const release = await store.lock();
  try {
    const pairings = await store.getPairings();
    if (pairings[giverId]) return pairings[giverId];
    const people = await store.listParticipants();
    const eligible = eligibleFor(giverId, people, pairings);
    if (!eligible.length) throw new Error("Nobody is left to draw. Tell the organizer.");
    const round = (await store.getRound(giverId)) ?? [];
    let pick = round[house];
    if (!pick || !eligible.includes(pick)) {
      // Someone else grabbed this name while you were flying: pick another from your houses, else any eligible.
      const fromRound = round.filter((id) => eligible.includes(id));
      const pool = fromRound.length ? fromRound : eligible;
      pick = pool[randomInt(pool.length)];
    }
    if (!(await store.claim(giverId, pick))) throw new Error("That name was just taken. Please try again.");
    return pick;
  } finally {
    await release();
  }
}
