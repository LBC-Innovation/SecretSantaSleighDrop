import Link from "next/link";

export default function Home() {
  return (
    <main className="wrap center">
      <p className="pixel muted" style={{ fontSize: 10, marginTop: 30 }}>THE OFFICE PRESENTS</p>
      <h1 style={{ fontSize: "clamp(28px, 8vw, 54px)" }}>SLEIGH<br />DROP</h1>
      <h2>A Secret Santa Adventure</h2>
      <div className="menu">
        <Link className="btn green big" href="/register">1. JOIN THE NICE LIST</Link>
        <Link className="btn big" href="/play">2. PLAY</Link>
      </div>
      <p className="muted" style={{ marginTop: 40 }}>
        Step 1: fill out your wish card.<br />Step 2: when the organizer opens the game, fly the sleigh<br />
        and drop a present down a chimney to find out who you're shopping for.
      </p>
      <p className="pixel blink" style={{ fontSize: 10, marginTop: 30, color: "var(--gold)" }}>PRESS START</p>
    </main>
  );
}
