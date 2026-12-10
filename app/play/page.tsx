"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import GameCanvas from "@/components/GameCanvas";
import AnswerList from "@/components/AnswerList";
import { sfx } from "@/game/sfx";

type Player = { id: string; name: string };
type PublicState = { gameUnlocked: boolean; budget: string; count: number; players: Player[] };
type Giftee = { name: string; answers: Record<string, string> };
type Step = "loading" | "locked" | "pick" | "pin" | "intro" | "game" | "reveal" | "error";

export default function PlayPage() {
  const [step, setStep] = useState<Step>("loading");
  const [state, setState] = useState<PublicState | null>(null);
  const [me, setMe] = useState<Player | null>(null);
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [giftee, setGiftee] = useState<Giftee | null>(null);
  const [houses, setHouses] = useState(0);
  const [fun, setFun] = useState(false);
  const pinRef = useRef("");

  const loadState = useCallback(async () => {
    try {
      const s = (await (await fetch("/api/state", { cache: "no-store" })).json()) as PublicState;
      setState(s);
      setStep((cur) => (cur === "loading" || cur === "locked" ? (s.gameUnlocked ? "pick" : "locked") : cur));
    } catch {
      setStep((cur) => (cur === "loading" ? "error" : cur));
    }
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  // While locked, check every 15s so people can wait on the page.
  useEffect(() => {
    if (step !== "locked") return;
    const t = setInterval(loadState, 15000);
    return () => clearInterval(t);
  }, [step, loadState]);

  async function submitPin(e: React.FormEvent) {
    e.preventDefault();
    if (!me) return;
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/play/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: me.id, pin }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      pinRef.current = pin;
      if (d.alreadyDrawn) {
        setGiftee(d.giftee);
        setStep("reveal");
      } else {
        setHouses(d.houses);
        setStep("intro");
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const onDelivered = useCallback(async (house: number) => {
    const r = await fetch("/api/play/draw", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: me!.id, pin: pinRef.current, house }) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || "Couldn't reach the North Pole");
    setGiftee(d.giftee);
    return d.giftee.name as string;
  }, [me]);

  // Just-for-fun replays never call the server: the draw is already locked in.
  const FUN_SIGNS = ["HO HO HO!", "NICE SHOT!", "BULLSEYE!", "JOLLY GOOD!", "SLEIGH QUEEN", "SLEIGH KING", "ELF-TASTIC!"];
  const onFunDelivered = useCallback(async () => FUN_SIGNS[Math.floor(Math.random() * FUN_SIGNS.length)], []); // eslint-disable-line react-hooks/exhaustive-deps

  function playForFun() {
    sfx.unlock();
    setFun(true);
    setStep("game");
  }

  const others = state?.players.filter((p) => p.id !== me?.id) ?? [];

  if (step === "game") {
    return (
      <GameCanvas
        forFun={fun}
        houseCount={fun ? Math.max(3, state?.count ?? 8) : houses}
        onDelivered={fun ? onFunDelivered : onDelivered}
        onFinished={() => setStep("reveal")}
        onError={(m) => {
          setError(m);
          setStep("error");
        }}
      />
    );
  }

  return (
    <main className="wrap">
      {step === "loading" && <p className="pixel center blink" style={{ marginTop: 80 }}>LOADING...</p>}

      {step === "error" && (
        <div className="center">
          <h1>UH OH!</h1>
          <div className="panel">
            <p className="error">{error || "Couldn't reach the North Pole."}</p>
            <p className="muted">Try again in a moment. If it keeps happening, tell the organizer.</p>
          </div>
          <button className="btn" onClick={() => location.reload()}>TRY AGAIN</button>
        </div>
      )}

      {step === "locked" && (
        <div className="center">
          <h1 style={{ marginTop: 30 }}>GAME<br />LOCKED</h1>
          <div className="panel">
            <p style={{ fontSize: 26 }}>The elves are still loading the sleigh.</p>
            <p className="muted">{state?.count ?? 0} players on the Nice List so far. This page checks again every 15 seconds.</p>
            <p className="pixel blink" style={{ fontSize: 12, color: "var(--gold)" }}>INSERT COIN LATER</p>
          </div>
          <Link className="btn ghost" href="/">BACK</Link>
        </div>
      )}

      {step === "pick" && state && (
        <>
          <Link href="/" className="pixel" style={{ fontSize: 10 }}>◀ TITLE</Link>
          <h1 style={{ marginTop: 18 }}>WHO ARE YOU?</h1>
          <p className="muted">Pick your own name to start.</p>
          <div className="panel">
            <div className="names-grid">
              {state.players.map((p) => (
                <button key={p.id} className="name-btn" onClick={() => { setMe(p); setPin(""); setError(""); setStep("pin"); }}>{p.name}</button>
              ))}
            </div>
            {state.players.length === 0 && <p className="muted">Nobody registered yet.</p>}
          </div>
        </>
      )}

      {step === "pin" && me && (
        <div className="center">
          <h1 style={{ marginTop: 30 }}>HI, {me.name.toUpperCase()}!</h1>
          <form className="panel" onSubmit={submitPin}>
            <p className="q-label">Enter your 4-digit PIN</p>
            <input
              className="pin-input"
              type="password"
              inputMode="numeric"
              autoFocus
              maxLength={4}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
              style={{ margin: "8px auto 16px", display: "block" }}
            />
            {error && <p className="error">{error}</p>}
            <div className="row" style={{ justifyContent: "center" }}>
              <button type="button" className="btn ghost" onClick={() => setStep("pick")}>◀ NOT ME</button>
              <button className="btn green" disabled={busy || pin.length !== 4}>{busy ? "..." : "OK ▶"}</button>
            </div>
            <p className="muted" style={{ marginBottom: 0 }}>Forgot it? The organizer can reset it.</p>
          </form>
        </div>
      )}

      {step === "intro" && me && (
        <div className="center">
          <h1 style={{ marginTop: 20 }}>TONIGHT&apos;S ROUTE</h1>
          <div className="panel" style={{ textAlign: "left" }}>
            <h2>THE NICE LIST</h2>
            <p className="muted" style={{ marginTop: -6 }}>
              Somewhere on the route, each of these people is waiting. The snow has covered every house sign,
              so you won&apos;t know whose house is whose until your present lands.
            </p>
            <div className="names-grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))" }}>
              {others.map((p) => (
                <div key={p.id} style={{ fontSize: 24 }}>🏠 {p.name}</div>
              ))}
            </div>
          </div>
          <div className="panel" style={{ textAlign: "left" }}>
            <h2>HOW TO PLAY</h2>
            <p style={{ fontSize: 26, color: "var(--gold)", margin: "0 0 12px" }}>
              🎁 Drop a present down the chimney of your favorite house!
            </p>
            <ul style={{ margin: 0, paddingLeft: 22, lineHeight: 1.35 }}>
              <li>Every house is decorated differently. Pick the one you like best (maybe not the Grinch&apos;s...).</li>
              <li>Fly up and down with <b>▲ ▼</b> (or <b>W</b>/<b>S</b> or the arrow keys).</li>
              <li>Drop with <b>DROP</b>, a tap, or <b>SPACE</b>. Presents keep moving forward as they fall, so drop early!</li>
              <li><b style={{ color: "#ff8a8a" }}>Dodge the balloons, planes and storm clouds.</b> If Santa crashes, the present falls and you start over.</li>
            </ul>
          </div>
          <button className="btn green big" onClick={() => { sfx.unlock(); setStep("game"); }}>START ▶</button>
        </div>
      )}

      {step === "reveal" && giftee && (
        <>
          <div className="card">
            <h2>YOU&apos;RE SECRET SANTA FOR</h2>
            <div className="name">{giftee.name}</div>
            {state?.budget && <div className="budget">RECOMMENDED BUDGET: {state.budget}</div>}
            <AnswerList answers={giftee.answers} />
          </div>
          <div className="panel center">
            <p style={{ margin: "0 0 8px" }}>🤫 Keep it secret! Take a screenshot if you like.</p>
            <p className="muted" style={{ margin: 0 }}>Come back anytime with your PIN to see this card again.</p>
          </div>
          <div className="panel center">
            <h2 style={{ marginBottom: 6 }}>PLAY AGAIN FOR FUN</h2>
            <p className="muted" style={{ marginTop: 0 }}>
              Fly the route again just for fun. Your match is locked in and won&apos;t change.
            </p>
            <button className="btn green" onClick={playForFun}>{fun ? "ONE MORE RUN ▶" : "PLAY FOR FUN ▶"}</button>
          </div>
          <div className="center"><Link className="btn ghost" href="/">DONE</Link></div>
        </>
      )}
    </main>
  );
}
