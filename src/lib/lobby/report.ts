/**
 * The Discord posts, as image cards: a daily recap every morning, the week in review on
 * Sundays (Sunday-to-Saturday weeks) and the month's final standings on the 1st. No lead names.
 */
import { cardPages, lobbyCard, type CardKind, type Week } from "./cards";
import { type Board } from "./rules";
import { addDays } from "./score";

export function lobbyLink(): string {
  return `https://www.koconsultings.com/ranked-lobby?k=${process.env.AARON_LOBBY_KEY ?? ""}`;
}

/** Yesterday, kept inside the board's cycle. */
export function reportDay(board: Board): string {
  const yesterday = addDays(board.today, -1);
  return yesterday < board.cycle.start ? board.today : yesterday > board.cycle.end ? board.cycle.end : yesterday;
}

/** What goes out on `today` (YYYY-MM-DD, Eastern). */
export function postsFor(today: string): CardKind[] {
  const kinds: CardKind[] = ["daily"];
  if (new Date(`${today}T12:00:00Z`).getUTCDay() === 0) kinds.push("weekly");
  if (today.endsWith("-01")) kinds.push("monthly");
  return kinds;
}

/** Plain attachments, no embed: Discord shows them larger that way. */
export async function postCard(webhook: string, kind: CardKind, board: Board, week: Week | null): Promise<void> {
  for (let page = 0; page < cardPages(kind, board); page++) {
    const png = await (await lobbyCard(kind, board, week, page)).arrayBuffer();
    const file = `ranked-lobby-${kind}-${page + 1}.png`;
    const form = new FormData();
    form.set("payload_json", JSON.stringify({ username: "Ranked Lobby", allowed_mentions: { parse: [] } }));
    form.set("files[0]", new Blob([png], { type: "image/png" }), file);
    const res = await fetch(webhook, { method: "POST", body: form });
    if (!res.ok) throw new Error(`Discord post failed (${res.status}): ${await res.text()}`);
  }
}
