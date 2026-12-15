"use client";

/** The Ranked Lobby on the Sales Team tab, with the admin controls under it. */
import { useEffect, useState } from "react";
import { POINT_LABELS, SPIFF_METRICS, type Board, type Points, type Settings } from "@/lib/lobby/rules";
import type { LogLine } from "@/lib/lobby/score";
import { RankedLobby } from "./RankedLobby";
import s from "./lobby.module.css";

/** Visitors without the admin login get only the board and the link. */
type Data = {
  admin?: boolean; board: Board | null; log: LogLine[]; settings: Settings; link: string; preview: string; error?: string;
  /** After a refresh on an offer whose stages are read by name: what each GoHighLevel stage counts as. */
  ghlStages?: { stages: Record<string, string[]>; pipelines: { id: string; name: string; stages: { id: string; name: string }[] }[] };
};

export function LobbyPanel({ offer = "aaron" }: { offer?: "aaron" | "bronson" }) {
  const api = `/api/${offer}/lobby`;
  const [data, setData] = useState<Data | null>(null);
  const [draft, setDraft] = useState<Settings | null>(null);
  const [aliases, setAliases] = useState("");
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  function take(d: Data) {
    setData(d);
    setDraft(d.settings ?? null);
    setAliases(Object.entries(d.settings?.aliases ?? {}).map(([a, b]) => `${a} = ${b}`).join("\n"));
  }
  useEffect(() => {
    fetch(api)
      .then((r) => r.json())
      .then((d: Data) => (d.link ? take(d) : setStatus(d.error ?? "Could not load the lobby.")))
      .catch(() => setStatus("Could not load the lobby."));
  }, [api]);

  async function send(body: Record<string, unknown>) {
    const res = await fetch(api, { method: "POST", body: JSON.stringify(body) });
    return (await res.json()) as Data;
  }
  async function act(action: "save" | "refresh", extra: Record<string, unknown> = {}) {
    setBusy(true);
    setStatus(action === "save" ? "Saving and re-scoring (about a minute)..." : "Re-scoring from GoHighLevel (about a minute)...");
    const d = await send({ action, ...extra }).catch(() => null);
    if (d?.settings) {
      take(d);
      setStatus("Done.");
    } else setStatus(d?.error ?? "That failed. Try again.");
    setBusy(false);
  }
  if (!data) return <div className={`${s.root} ${s.flat}`}>{status || "Loading the Ranked Lobby..."}</div>;
  const boardView = data.board ? <RankedLobby board={data.board} variant="panel" /> : null;
  const tvLink = (
    <a className={`${s.btn} ${s.ghost}`} href={`${data.link}&tv=1`} target="_blank" rel="noreferrer">TV mode</a>
  );
  if (!data.admin || !draft) {
    return (
      <div>
        <div className={`${s.root} ${s.flat}`} style={{ marginBottom: 16 }}>{tvLink}</div>
        {boardView ?? <div className={`${s.root} ${s.flat}`}>No scores yet.</div>}
      </div>
    );
  }
  const set = (patch: Partial<Settings>) => setDraft({ ...draft, ...patch });
  const save = () => {
    const map = Object.fromEntries(aliases.split("\n").map((l) => l.split("=").map((x) => x.trim())).filter((x) => x.length === 2 && x[0] && x[1]));
    act("save", { settings: { ...draft, aliases: map } });
  };

  return (
    <div>
      <div className={`${s.root} ${s.flat}`} style={{ marginBottom: 16, display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
        <button type="button" className={s.btn} disabled={busy} onClick={() => act("refresh")}>Refresh now</button>
        {tvLink}
        <button type="button" className={`${s.btn} ${s.ghost}`} onClick={() => setOpen(!open)}>{open ? "Hide admin" : "Admin controls"}</button>
        <span className={s.sub}>{status}</span>
      </div>

      {open && (
        <div className={`${s.root} ${s.flat}`} style={{ marginBottom: 20 }}>
          <div className={`${s.card} ${s.alert}`}><b>Rules are frozen for the December 2026 cycle.</b> <span className={s.sub}>Changing a value re-scores the whole cycle for everyone.</span></div>
          <div className={s.form}>
            {(Object.keys(POINT_LABELS) as (keyof Points)[]).map((k) => (
              <label key={k}>{POINT_LABELS[k]}
                <input className={s.input} type="number" min={0} value={draft.points[k]} onChange={(e) => set({ points: { ...draft.points, [k]: Number(e.target.value) } })} />
              </label>
            ))}
          </div>
          <div className={s.form}>
            <label>Cycle start (blank = calendar month)<input className={s.input} type="date" value={draft.cycleStart} onChange={(e) => set({ cycleStart: e.target.value })} /></label>
            <label>Cycle end<input className={s.input} type="date" value={draft.cycleEnd} onChange={(e) => set({ cycleEnd: e.target.value })} /></label>
            <label>Weekly bonuses start (blank = not started)<input className={s.input} type="date" value={draft.weeklyBonusStart} onChange={(e) => set({ weeklyBonusStart: e.target.value })} /></label>
            <label>Weekly spiff tracks
              <select className={s.input} value={draft.spiffMetric} onChange={(e) => set({ spiffMetric: e.target.value as Settings["spiffMetric"] })}>
                <option value="">Nothing</option>
                {Object.entries(SPIFF_METRICS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label>Spiff text<input className={s.input} value={draft.spiffText} onChange={(e) => set({ spiffText: e.target.value })} /></label>
            <label>Quarterly reward text<input className={s.input} value={draft.rewardText} onChange={(e) => set({ rewardText: e.target.value })} /></label>
            <label>CRM note required on every connected lead
              <select className={s.input} value={draft.requireNotes ? "yes" : "no"} onChange={(e) => set({ requireNotes: e.target.value === "yes" })}>
                <option value="yes">Yes</option><option value="no">No</option>
              </select>
            </label>
          </div>
          <div className={s.form}>
            <label>Name matching, one per line (form name = GoHighLevel name)<textarea className={s.input} rows={3} value={aliases} onChange={(e) => setAliases(e.target.value)} /></label>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button type="button" className={s.btn} disabled={busy} onClick={save}>Save and re-score</button>
            <button type="button" className={`${s.btn} ${s.ghost}`} disabled={busy} onClick={() => act("refresh", { recheck: true })}>Re-check every day&apos;s CRM compliance</button>
          </div>
          {data.ghlStages && data.ghlStages.pipelines.length > 0 && (
            <>
              <div className={s.label} style={{ marginTop: 18 }}>GoHighLevel stages the scoring uses (read by stage name)</div>
              <div className={s.pre}>
                {data.ghlStages.pipelines
                  .map((p) => `${p.name}\n` + p.stages.map((st) => {
                    const role = Object.entries(data.ghlStages!.stages).find(([, ids]) => ids.includes(st.id))?.[0];
                    return `  ${st.name}${role ? `  ->  ${role}` : ""}`;
                  }).join("\n"))
                  .join("\n\n")}
              </div>
            </>
          )}
          <div className={s.label} style={{ marginTop: 18 }}>Next Discord morning post (preview)</div>
          <div className={s.pre}>{data.preview || "Refresh once to build it."}</div>
          <div className={s.label} style={{ marginTop: 18 }}>Scoring log (connections are totaled on the board)</div>
          <div className={s.pre}>{data.log.map((l) => `${l.day}  ${l.rep}  +${l.points}  ${l.what}`).join("\n") || "Nothing yet."}</div>
        </div>
      )}

      {boardView ?? <div className={`${s.root} ${s.flat}`}>No scores yet. Press Refresh now.</div>}
    </div>
  );
}
