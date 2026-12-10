"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { getProgress } from "@/lib/progress";

type GameState = { registrationOpen: boolean; gameUnlocked: boolean };

export default function Home() {
  // null until we've read this device's progress (avoids a flash of the wrong button)
  const [registered, setRegistered] = useState<boolean | null>(null);
  const [game, setGame] = useState<GameState | null>(null);
  const [forcePlay, setForcePlay] = useState(false);

  useEffect(() => {
    setRegistered(!!getProgress().registered);
    fetch("/api/state", { cache: "no-store" })
      .then((r) => r.json())
      .then((s: GameState) => setGame(s))
      .catch(() => setGame({ registrationOpen: true, gameUnlocked: false }));
  }, []);

  const ready = registered !== null && game !== null;
  // Once registration closes there is nothing left to join: everyone goes to Play.
  const showPlay = ready && (registered || forcePlay || !game.registrationOpen);

  return (
    <main className="wrap center">
      <p className="pixel muted" style={{ fontSize: 10, marginTop: 30 }}>BLUE LINE SOLUTIONS PRESENTS</p>
      <h1 style={{ fontSize: "clamp(28px, 8vw, 54px)" }}>SLEIGH<br />DROP</h1>
      <h2>A Secret Santa Adventure</h2>

      <div className="menu" style={{ minHeight: 150 }}>
        {ready && !showPlay && (
          <>
            <p className="pixel blink" style={{ fontSize: 10, margin: 0, color: "var(--gold)" }}>▼ STEP 1 ▼</p>
            <Link className="btn green big" href="/register">JOIN THE NICE LIST</Link>
            <button type="button" className="link-btn" onClick={() => setForcePlay(true)}>
              Already registered? Click here
            </button>
          </>
        )}
        {ready && showPlay && (
          <>
            <p className="pixel blink" style={{ fontSize: 10, margin: 0, color: "var(--gold)" }}>
              {game.gameUnlocked ? "▼ THE GAME IS OPEN! ▼" : "▼ STEP 2 ▼"}
            </p>
            <Link className="btn green big" href="/play">PLAY</Link>
            {game.registrationOpen ? (
              <Link className="link-btn" href="/register">Haven&apos;t joined yet? Join the Nice List</Link>
            ) : (
              !registered && !forcePlay && <span className="muted">Sign-ups are closed. Missed it? Ask the organizer.</span>
            )}
          </>
        )}
      </div>

      {ready && (
        <p className="muted" style={{ marginTop: 30 }}>
          {showPlay && !game.gameUnlocked
            ? <>You&apos;re on the Nice List! When the organizer opens the game, hit Play,<br />fly the sleigh and drop a present down a chimney to find out who you&apos;re shopping for.</>
            : <>Step 1: fill out your wish card.<br />Step 2: when the organizer opens the game, fly the sleigh<br />and drop a present down a chimney to find out who you&apos;re shopping for.</>}
        </p>
      )}
    </main>
  );
}
