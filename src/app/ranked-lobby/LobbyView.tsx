"use client";

import { useCallback, useEffect, useState } from "react";
import { RankedLobby } from "@/components/lobby/RankedLobby";
import s from "@/components/lobby/lobby.module.css";
import type { Board } from "@/lib/lobby/rules";

export function LobbyView({ k, tv, o }: { k: string; tv: boolean; o: string }) {
  const [board, setBoard] = useState<Board | null>(null);
  const [message, setMessage] = useState("Loading the Ranked Lobby...");
  const url = `/api/lobby?k=${encodeURIComponent(k)}${o ? `&o=${encodeURIComponent(o)}` : ""}`;

  const load = useCallback(async () => {
    try {
      const d = await (await fetch(url, { cache: "no-store" })).json();
      if (d.board) setBoard(d.board);
      else setMessage(d.error ?? "No scores yet. Check back in a few minutes.");
    } catch {
      setMessage("Could not reach the lobby. Retrying...");
    }
  }, [url]);
  useEffect(() => {
    const first = setTimeout(load, 0);
    const id = setInterval(load, 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [load]);

  if (!board) return <div className={`${s.root} ${s.full}`}>{message}</div>;
  return (
    <div onDoubleClick={tv ? () => document.documentElement.requestFullscreen?.() : undefined}>
      <RankedLobby board={board} variant={tv ? "tv" : "page"} />
    </div>
  );
}
