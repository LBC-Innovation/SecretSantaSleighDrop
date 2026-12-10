// Local testing only: wipe the local game, add test players, and unlock it.
//   npm run seed            (dev server must be running: npm run dev)
// Every test player uses TEST_PIN below. Pick "Tester" on /play to play as yourself.
// Run it again any time to start over with a fresh game.
import { readFileSync } from "fs";

const TEST_PIN = "0416";
const BASE = process.env.SEED_URL || "http://localhost:3000";
const NAMES = ["Tester", "Alex P", "Jordan K", "Sam R", "Taylor M", "Casey W", "Riley B", "Morgan L"];

if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) {
  console.error("Refusing to seed anything but a local dev server.");
  process.exit(1);
}
const env = Object.fromEntries(
  readFileSync(new URL("../.env.local", import.meta.url), "utf8")
    .split("\n")
    .filter((l) => l.includes("="))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]),
);

let cookie = "";
async function post(path, body) {
  const r = await fetch(BASE + path, { method: "POST", headers: { "Content-Type": "application/json", cookie }, body: JSON.stringify(body) });
  const set = r.headers.get("set-cookie");
  if (set) cookie = set.split(";")[0];
  const data = await r.json();
  if (!r.ok) throw new Error(`${path}: ${data.error}`);
  return data;
}

const sample = [
  { vibe: "Foodie", fuel: "Coffee", snackType: "Salty", giftStyle: "Funny / gag gift", gagGifts: "true", giftCard: "false", pets: "true", favColor: "teal", favTreat: "sour gummies", intoNow: "pickleball, The Bear, sourdough", please_no: "candles, mugs" },
  { vibe: "Tech Wizard", fuel: "Energy drinks", snackType: "Spicy", giftStyle: "Something for my desk", gagGifts: "false", giftCard: "true", pets: "false", favColor: "black", favTreat: "Takis", intoNow: "mechanical keyboards, Zelda, hot sauce", please_no: "anything scented", allergies: "peanuts" },
  { vibe: "Cozy Homebody", fuel: "Tea", snackType: "Sweet", giftStyle: "A treat-yo-self indulgence", gagGifts: "false", giftCard: "false", pets: "true", favColor: "sage green", favTreat: "dark chocolate", intoNow: "puzzles, reading, baking", please_no: "gag gifts", wildcard: "My cat is named Biscuit" },
];

await post("/api/admin/login", { password: env.ADMIN_PASSWORD });
await post("/api/admin/action", { action: "wipe" });
for (const [i, name] of NAMES.entries()) await post("/api/register", { name, pin: TEST_PIN, answers: sample[i % sample.length] });
await post("/api/admin/action", { action: "settings", gameUnlocked: true, budget: "$15" });
console.log(`Seeded ${NAMES.length} players and unlocked the game.`);
console.log(`Play: ${BASE}/play  ->  pick "Tester", PIN is TEST_PIN in scripts/seed-test.mjs`);
console.log(`Admin: ${BASE}/admin  (password: ADMIN_PASSWORD in .env.local)`);
