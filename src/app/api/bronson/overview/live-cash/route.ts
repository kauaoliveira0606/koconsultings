import { bronsonCash } from "@/lib/bronson-live-cash";
import { easternDateString } from "@/lib/date-range";

// Polled every minute by the Live Cash Today card; the Airtable walk is shared
// through the 60s table cache, and Cortana is read at most every 5 minutes.
export const dynamic = "force-dynamic";

export async function GET() {
  const date = easternDateString();
  return Response.json({ date, ...(await bronsonCash(date, date)), fetchedAt: new Date().toISOString() });
}
