# 🛷 Sleigh Drop: Secret Santa

A PS1-style Secret Santa game. Players fill out a wish card. On game day they fly
Santa's sleigh over a snowy town and drop a present down a chimney to find out who
they're shopping for.

| Page        | What it does |
|-------------|--------------|
| `/register` | Name, 4-digit PIN, and a 13-question wish card |
| `/play`     | Locked until you unlock it. Then: pick your name → PIN → play → reveal card |
| `/admin`    | Lock/unlock, open/close registration, set budget, see everyone's answers and who drew who |

## How the draw works

There is one house per player. Each house is decorated differently (14 themes plus one
Grinch house), and the decorations are re-randomized every game. Players drop a present
down the chimney of their favorite house. Steer up and down to dodge hot-air balloons,
banner planes and storm clouds; a crash drops the present and sends Santa back to the start.
Grab a golden **Turbo Bell** to go ~2.4× faster for 5 seconds, smashing through anything in
the way, to an original chiptune "Carol of the Bells" (the 1916 melody is public domain).
Presents can be dropped every half second.

- **Names behind houses:** the names still left to draw are spread evenly across all
  the houses (13 houses with 2 names left = 7 + 6). Already-drawn names, and the
  player's own name, are never behind a house.
- **No peeking:** which name sits behind which house stays on the server. The browser only
  learns the name after a present lands.
- **No dead-ends:** when only two people are left to play and one of them hasn't been
  drawn yet, the other one is guaranteed to draw them, so the last player is never left
  holding only their own name.
- **No double-picks:** draws go through a lock, so two people delivering at the same
  moment can't get the same person.

Unlocking the game closes registration. Deleting a player who already drew (or was
drawn) resets all draws.

## Deploy to Vercel (about 5 minutes)

1. Push this folder to a GitHub repo, then **Import** it at vercel.com/new.
2. In the Vercel project: **Storage → Create Database → Upstash (Redis)** → free plan →
   connect it to the project. This adds the `KV_REST_API_URL` / `KV_REST_API_TOKEN`
   env vars automatically.
3. **Settings → Environment Variables**: add `ADMIN_PASSWORD` (anything you like).
   Optionally add `SESSION_SECRET` (any long random string).
4. **Redeploy** so the new env vars are picked up.
5. Visit `/admin`, log in, set the budget, and share the `/register` link.
6. On game day, press **UNLOCK GAME** and share the `/play` link.

Controls: ▲/▼ (or W/S, arrow keys, or the on-screen buttons) to fly, SPACE/tap/DROP to drop.

## Run locally

```bash
npm install
```

```bash
echo "ADMIN_PASSWORD=pick-something" > .env.local
```

```bash
npm run dev
```

Without Upstash env vars, data is saved to `.data/db.json`.

**Quick test:** with the dev server running, `npm run seed` wipes the local game, adds 8
test players (including "Tester" for you) and unlocks it. The test PIN is at the top of
`scripts/seed-test.mjs`. Run it again any time to start fresh. It only works against localhost.

## Changing the questions

Edit `lib/questions.ts`. The registration form, admin page and reveal card all read
from it. Change questions **before** people register, since answers are stored by question `id`.

## Code map

- `game/SleighGame.ts`: the Three.js game (sleigh, steering, physics, crashes, reveal)
- `game/houses.ts`: house themes, lights and the Grinch house
- `game/obstacles.ts`: balloons, planes and storm clouds
- `lib/draw.ts`: which names hide behind which houses, and the no-dead-end rule
- `game/ps1.ts`: PS1 look (vertex wobble, warpy textures, low-res + dither)
- `game/textures.ts`: procedural pixel-art textures and yard signs
- `game/sfx.ts`: chiptune sound effects and a Jingle Bells loop
- `lib/store.ts`: Upstash Redis or local JSON storage
- `lib/server.ts`: PINs, admin session, match making
- `app/api/*`: API routes
