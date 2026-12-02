/**
 * The Discord posts, as image cards: a daily recap every morning, the week in review on
 * Sundays (Sunday-to-Saturday weeks) and the month's final standings on the 1st. No lead names.
 */
import { lobbyCard, type CardKind, type Week } from "./cards";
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

const TITLES: Record<CardKind, [string, number]> = {
  daily: ["📺 Open the live board", 0x22d3ee],
  weekly: ["⚡ Week in review · open the live board", 0xfacc15],
  monthly: ["🏆 Monthly final standings · open the live board", 0xec4899],
};

export async function postCard(webhook: string, kind: CardKind, board: Board, week: Week | null, test = false): Promise<void> {
  const png = await (await lobbyCard(kind, board, week)).arrayBuffer();
  const [title, color] = TITLES[kind];
  const file = `ranked-lobby-${kind}.png`;
  const form = new FormData();
  form.set(
    "payload_json",
    JSON.stringify({
      username: "Ranked Lobby",
      content: test ? `🧪 **TEST** · ${kind} post` : "",
      allowed_mentions: { parse: [] },
      embeds: [{ title, url: lobbyLink(), color, image: { url: `attachment://${file}` } }],
    })
  );
  form.set("files[0]", new Blob([png], { type: "image/png" }), file);
  const res = await fetch(webhook, { method: "POST", body: form });
  if (!res.ok) throw new Error(`Discord post failed (${res.status}): ${await res.text()}`);
}
