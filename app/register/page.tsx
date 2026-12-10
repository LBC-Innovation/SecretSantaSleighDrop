"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { markRegistered } from "@/lib/progress";
import { QUESTIONS, type Question } from "@/lib/questions";

type State = { registrationOpen: boolean; budget: string } | null;

export default function RegisterPage() {
  const [state, setState] = useState<State>(null);
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/state").then((r) => r.json()).then(setState).catch(() => setState({ registrationOpen: true, budget: "" }));
  }, []);

  const set = (id: string, v: string) => setAnswers((a) => ({ ...a, [id]: v }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!/^\d{4}$/.test(pin)) return setError("Your PIN must be exactly 4 digits.");
    if (pin !== pin2) return setError("The two PINs don't match.");
    for (const q of QUESTIONS) {
      if (q.required && !answers[q.id]?.trim()) return setError(`Please answer: "${q.label}"`);
    }
    setBusy(true);
    try {
      const r = await fetch("/api/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, pin, answers }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Something went wrong");
      setDone(d.name);
      markRegistered(d.name);
      window.scrollTo(0, 0);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <main className="wrap center">
        <h1>YOU'RE ON<br />THE NICE LIST!</h1>
        <div className="panel">
          <p style={{ fontSize: 26 }}>Thanks, {done}! Your wish card is with the elves.</p>
          <p className="pixel" style={{ fontSize: 12, color: "var(--gold)", lineHeight: 1.8 }}>
            REMEMBER YOUR PIN: <span style={{ color: "var(--snow)" }}>{pin}</span>
          </p>
          <p className="muted">You'll need it on game day. Come back when the organizer opens the game.</p>
        </div>
        <Link className="btn ghost" href="/">BACK TO TITLE</Link>
      </main>
    );
  }

  if (state && !state.registrationOpen) {
    return (
      <main className="wrap center">
        <h1>REGISTRATION<br />CLOSED</h1>
        <div className="panel"><p>The sleigh is already packed. Ask the organizer if you still want in.</p></div>
        <Link className="btn ghost" href="/">BACK</Link>
      </main>
    );
  }

  return (
    <main className="wrap">
      <Link href="/" className="pixel" style={{ fontSize: 10 }}>◀ TITLE</Link>
      <h1 style={{ marginTop: 18 }}>WISH CARD</h1>
      <p className="muted">Help your Secret Santa pick the perfect gift. Takes about 2 minutes.
        {state?.budget ? <> Recommended gift budget: <b style={{ color: "var(--gold)" }}>{state.budget}</b>.</> : null}</p>

      <form onSubmit={submit}>
        <div className="panel">
          <h2>PLAYER 1</h2>
          <label className="q">
            <span className="q-label">Your name <span className="req">*</span></span>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="First name + last initial" autoComplete="name" />
          </label>
          <div className="row" style={{ alignItems: "flex-start" }}>
            <label className="q" style={{ flex: "1 1 200px" }}>
              <span className="q-label">Make a 4-digit PIN <span className="req">*</span></span>
              <input type="password" inputMode="numeric" pattern="\d{4}" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} className="pin-input" autoComplete="off" />
            </label>
            <label className="q" style={{ flex: "1 1 200px" }}>
              <span className="q-label">Type it again <span className="req">*</span></span>
              <input type="password" inputMode="numeric" pattern="\d{4}" maxLength={4} value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, ""))} className="pin-input" autoComplete="off" />
            </label>
          </div>
          <p className="muted" style={{ marginTop: -8 }}>You'll use this PIN to play, so nobody can draw as you.</p>
        </div>

        <div className="panel">
          <h2>THE QUESTIONS</h2>
          {QUESTIONS.map((q, i) => (
            <QuestionField key={q.id} q={q} n={i + 1} value={answers[q.id] ?? ""} onChange={(v) => set(q.id, v)} />
          ))}
        </div>

        {error && <p className="error">✖ {error}</p>}
        <div className="center">
          <button className="btn green big" disabled={busy}>{busy ? "SENDING..." : "SEND TO THE NORTH POLE ▶"}</button>
        </div>
      </form>
    </main>
  );
}

function QuestionField({ q, n, value, onChange }: { q: Question; n: number; value: string; onChange: (v: string) => void }) {
  const label = (
    <span className="q-label">
      <span className="q-num">{String(n).padStart(2, "0")}</span>
      {q.label} {q.required && <span className="req">*</span>}
    </span>
  );
  if (q.type === "text") {
    return (
      <label className="q">
        {label}
        {q.long ? (
          <textarea value={value} onChange={(e) => onChange(e.target.value)} placeholder={q.placeholder} maxLength={500} />
        ) : (
          <input type="text" value={value} onChange={(e) => onChange(e.target.value)} placeholder={q.placeholder} maxLength={500} />
        )}
      </label>
    );
  }
  const opts = q.type === "truefalse" ? [["true", "TRUE"], ["false", "FALSE"]] : q.options.map((o) => [o, o]);
  return (
    <div className="q" role="group" aria-label={q.label} style={{ marginBottom: 22 }}>
      {label}
      <div className="choices">
        {opts.map(([v, text]) => (
          <button type="button" key={v} className="choice" aria-pressed={value === v} onClick={() => onChange(v)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}
