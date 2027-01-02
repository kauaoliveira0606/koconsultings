import { aaronCash } from "@/lib/aaron-live-cash";
import { easternDateString } from "@/lib/date-range";

// Polled every minute by the Live Cash Today card; the Airtable walk is shared
// through the 60s table cache, and GHL is read at most every 10 minutes.
export const dynamic = "force-dynamic";

export async function GET() {
  const date = easternDateString();
  return Response.json({ date, ...(await aaronCash(date, date)), fetchedAt: new Date().toISOString() });
}
