import { countVisitor } from "@/lib/front-end";

export const dynamic = "force-dynamic";

const ORIGINS = new Map<string, "bronson" | "aaron">([
  ["https://www.ecom-mba.com", "bronson"],
  ["https://ecom-mba.com", "bronson"],
  ["https://remotesaleshq.io", "aaron"],
  ["https://www.remotesaleshq.io", "aaron"],
]);
const BOT = /bot|crawl|spider|facebookexternalhit|preview|headless|lighthouse/i;

/** ecom-mba.com/ai and remotesaleshq.io/remote call this once per browser per day, and again with ?step=checkout when the checkout opens. It stores a daily count, nothing about the person. */
export async function POST(request: Request) {
  const offer = ORIGINS.get(request.headers.get("origin") ?? "");
  if (!offer) return new Response(null, { status: 403 });
  if (BOT.test(request.headers.get("user-agent") ?? "")) return new Response(null, { status: 204 });
  try {
    await countVisitor(offer, new URL(request.url).searchParams.get("step") === "checkout" ? "Checkouts" : "Visitors");
  } catch (e) {
    console.error("front end visitor", e);
    return new Response(null, { status: 502 });
  }
  return new Response(null, { status: 204 });
}
