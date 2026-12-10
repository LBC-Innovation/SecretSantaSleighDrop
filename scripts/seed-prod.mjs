// Adds clearly-labelled test players to a DEPLOYED game, without wiping anything.
//   npm run seed:prod -- https://your-app.vercel.app [count]
// Real sign-ups are left alone. It never logs in as admin, never unlocks, never deletes.
// All test players share one random PIN, printed once in your terminal.
// Clean up afterwards on /admin: RESET ALL DRAWS, then delete each "Test Elf".
import { randomInt } from "crypto";

const base = (process.argv[2] || "").replace(/\/$/, "");
const count = Math.min(15, Math.max(1, Number(process.argv[3]) || 6));
if (!/^https:\/\/[\w.-]+$/.test(base)) {
  console.error("Usage: npm run seed:prod -- https://your-app.vercel.app [count]");
  process.exit(1);
}

const state = await (await fetch(base + "/api/state")).json();
if (!state.registrationOpen) {
  console.error("Registration is closed on that site. Lock the game on /admin to reopen it, then try again.");
  process.exit(1);
}

const pin = String(randomInt(0, 10000)).padStart(4, "0");
const answers = { vibe: "Foodie", fuel: "Coffee", snackType: "Salty", giftStyle: "Surprise me!", gagGifts: "true", giftCard: "false", pets: "true", favColor: "teal", favTreat: "test treat", intoNow: "testing the game", please_no: "nothing, I'm a test player" };

let added = 0;
for (let i = 1; added < count && i <= 40; i++) {
  const r = await fetch(base + "/api/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: `Test Elf ${i}`, pin, answers }),
  });
  const data = await r.json();
  if (r.ok) { added++; console.log(`  added ${data.name}`); }
  else if (!/already/i.test(data.error || "")) { console.error(`  stopped: ${data.error}`); break; }
}
console.log(`\nAdded ${added} test players to ${base}. Their shared test PIN: ${pin}`);
console.log(`Next: unlock on ${base}/admin, play at ${base}/play as any "Test Elf".`);
