"use client";
import Link from "next/link";
import { Fragment, useCallback, useEffect, useState } from "react";
import { QUESTIONS } from "@/lib/questions";
import AnswerList from "@/components/AnswerList";

type Person = { id: string; name: string; answers: Record<string, string>; createdAt: number; drawnAt: number | null };
type Data = {
  settings: { registrationOpen: boolean; gameUnlocked: boolean; budget: string };
  participants: Person[];
  pairings: Record<string, string>;
};

export default function AdminPage() {
  const [data, setData] = useState<Data | null>(null);
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [budget, setBudget] = useState("");
  const [showMatches, setShowMatches] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch("/api/admin/data", { cache: "no-store" });
    if (r.status === 401) return setAuthed(false);
    const d = (await r.json()) as Data;
    setAuthed(true);
    setData(d);
    setBudget(d.settings.budget);
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(() => document.visibilityState === "visible" && load(), 10000);
    return () => clearInterval(t);
  }, [load]);

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const r = await fetch("/api/admin/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) });
    if (!r.ok) return setError((await r.json()).error);
    setPassword("");
    load();
  }

  async function act(body: Record<string, unknown>, confirmMsg?: string) {
    if (confirmMsg && !confirm(confirmMsg)) return;
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/admin/action", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await r.json();
      if (!r.ok) setError(d.error);
      await load();
    } finally {
      setBusy(false);
    }
  }

  if (authed === null) return <main className="wrap center"><p className="pixel blink">LOADING...</p></main>;

  if (!authed) {
    return (
      <main className="wrap">
        <h1>ELF HQ</h1>
        <form className="panel" onSubmit={login}>
          <label className="q">
            <span className="q-label">Admin password</span>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
          </label>
          {error && <p className="error">{error}</p>}
          <button className="btn green">LOG IN</button>
        </form>
      </main>
    );
  }
  if (!data) return null;

  const { settings, participants, pairings } = data;
  const byId = Object.fromEntries(participants.map((p) => [p.id, p]));
  const drawnCount = participants.filter((p) => p.drawnAt).length;
  const hasPairings = Object.keys(pairings).length > 0;

  return (
    <main className="wrap wide">
      <div className="row">
        <h1 style={{ margin: 0 }}>ELF HQ</h1>
        <span className="spacer" />
        <Link className="btn ghost small" href="/">TITLE</Link>
        <button className="btn ghost small" onClick={async () => { await fetch("/api/admin/login", { method: "DELETE" }); setAuthed(false); }}>LOG OUT</button>
      </div>
      {error && <p className="error">✖ {error}</p>}

      <section className="panel">
        <h2>CONTROLS</h2>
        <div className="switch">
          <span className={`tag ${settings.gameUnlocked ? "on" : "off"}`}>{settings.gameUnlocked ? "UNLOCKED" : "LOCKED"}</span>
          <span style={{ flex: 1 }}>Game: players {settings.gameUnlocked ? "can" : "can't"} play right now.</span>
          <button
            className={`btn small ${settings.gameUnlocked ? "" : "green"}`}
            disabled={busy}
            onClick={() =>
              settings.gameUnlocked
                ? act({ action: "settings", gameUnlocked: false })
                : act({ action: "settings", gameUnlocked: true }, `Unlock the game for ${participants.length} players?\n\nThis closes registration so the house count stays fixed.`)
            }
          >
            {settings.gameUnlocked ? "LOCK GAME" : "UNLOCK GAME"}
          </button>
        </div>
        <div className="switch">
          <span className={`tag ${settings.registrationOpen ? "on" : "off"}`}>{settings.registrationOpen ? "OPEN" : "CLOSED"}</span>
          <span style={{ flex: 1 }}>Registration</span>
          <button className="btn small ghost" disabled={busy} onClick={() => act({ action: "settings", registrationOpen: !settings.registrationOpen })}>
            {settings.registrationOpen ? "CLOSE" : "OPEN"}
          </button>
        </div>
        <div className="switch">
          <span style={{ flex: "0 0 auto" }}>Recommended gift budget</span>
          <input type="text" value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="e.g. $25" style={{ maxWidth: 200 }} maxLength={60} />
          <button className="btn small ghost" disabled={busy || budget === settings.budget} onClick={() => act({ action: "settings", budget })}>SAVE</button>
        </div>
        <p className="muted" style={{ marginBottom: 0 }}>
          {participants.length} registered · {drawnCount} played · {participants.length - drawnCount} still to play
        </p>
      </section>

      <section className="panel">
        <h2>PLAYERS ({participants.length})</h2>
        {participants.length === 0 ? (
          <p className="muted">Nobody yet. Share the /register link.</p>
        ) : (
          <div className="tbl-scroll">
            <table className="tbl">
              <thead><tr><th>NAME</th><th>JOINED</th><th>PLAYED</th><th></th></tr></thead>
              <tbody>
                {participants.map((p) => (
                  <Fragment key={p.id}>
                    <tr>
                      <td><button className="choice" style={{ fontSize: 20 }} onClick={() => setOpen(open === p.id ? null : p.id)}>{open === p.id ? "▼" : "▶"} {p.name}</button></td>
                      <td className="muted">{new Date(p.createdAt).toLocaleString()}</td>
                      <td>{p.drawnAt ? <span className="tag on">YES</span> : <span className="tag wait">NOT YET</span>}</td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        <button className="btn small ghost" disabled={busy} onClick={() => {
                          const pin = prompt(`New 4-digit PIN for ${p.name}:`);
                          if (pin) act({ action: "resetPin", id: p.id, pin });
                        }}>PIN</button>{" "}
                        <button className="btn small" disabled={busy} onClick={() => act({ action: "delete", id: p.id }, `Remove ${p.name}?\n\nIf they already drew someone (or were drawn), ALL draws are reset and everyone plays again.`)}>✖</button>
                      </td>
                    </tr>
                    {open === p.id && (
                      <tr><td colSpan={4}><div className="card" style={{ margin: "8px 0 16px", maxWidth: "none" }}><AnswerList answers={p.answers} /></div></td></tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel">
        <div className="row">
          <h2 style={{ margin: 0 }}>WHO DREW WHO</h2>
          <span className="spacer" />
          {hasPairings && <button className="btn small ghost" onClick={() => setShowMatches(!showMatches)}>{showMatches ? "HIDE" : "SHOW"} MATCHES</button>}
        </div>
        {!hasPairings ? (
          <p className="muted">Nobody has played yet. Matches appear here as people deliver their presents.</p>
        ) : (
          <>
            <p className="muted">Hidden by default in case someone's looking over your shoulder.</p>
            {showMatches && (
              <div className="tbl-scroll">
                <table className="tbl">
                  <thead><tr><th>SANTA</th><th></th><th>GIFTEE</th><th>STATUS</th></tr></thead>
                  <tbody>
                    {participants.map((p) => (
                      <tr key={p.id}>
                        <td>{p.name}</td>
                        <td>🎁→</td>
                        <td>{pairings[p.id] ? byId[pairings[p.id]]?.name ?? <span className="error">missing</span> : <span className="muted">?</span>}</td>
                        <td>{p.drawnAt ? <span className="tag on">DREW {new Date(p.drawnAt).toLocaleString()}</span> : <span className="tag wait">NOT YET</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
        <div className="row" style={{ marginTop: 16 }}>
          <button className="btn small ghost" disabled={busy || !hasPairings} onClick={() => act({ action: "resetDraws" }, "Erase ALL draws? Everyone will have to play again and may get someone different.")}>RESET ALL DRAWS</button>
          <span className="spacer" />
          <button className="btn small" disabled={busy} onClick={() => act({ action: "wipe" }, "DELETE EVERYTHING? All players, answers and matches. This can't be undone.")}>WIPE ALL DATA</button>
        </div>
      </section>

      <section className="panel">
        <h2>THE QUESTIONNAIRE</h2>
        <p className="muted">Edit these in <code>lib/questions.ts</code> and redeploy.</p>
        <ol style={{ paddingLeft: 26, margin: 0 }}>
          {QUESTIONS.map((q) => (
            <li key={q.id} style={{ marginBottom: 10 }}>
              {q.label} {q.required ? "" : <span className="muted">(optional)</span>}
              <br />
              <span className="tag wait">{q.type === "choice" ? "MULTIPLE CHOICE" : q.type === "truefalse" ? "TRUE / FALSE" : "FREE TEXT"}</span>{" "}
              {q.type === "choice" && <span className="muted">{q.options.join(" · ")}</span>}
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
