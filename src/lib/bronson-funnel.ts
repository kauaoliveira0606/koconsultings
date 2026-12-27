import type { BookingRow } from "@/lib/airtable/tables";

/**
 * Bronson's funnel, by date. Masterclasses stopped (last opt-ins 2026-12-14) and
 * the business went back to low ticket (Base44) -> high ticket on 2026-12-15.
 * From that day the daily form's "Leads (Paid / Organic)" and "Opt In Rate
 * (Webinar)" are Base44 opt-ins, not webinar registrations.
 */
export const BRONSON_BASE44_FROM = "2026-12-15";

/** First day opt-ins carried the "Base44 Paid" / "Base44 Organic" GHL tags. */
const BASE44_TAGS_FROM = "2026-09-20";
/** From here to BRONSON_BASE44_FROM the connected calls collector only kept masterclass leads. */
const MASTERCLASS_CALLS_FROM = "2026-10-19";

/** Days whose connected calls can be put over Base44 opt-ins. */
export const base44CallsTracked = (date: string): boolean =>
  date >= BASE44_TAGS_FROM && (date < MASTERCLASS_CALLS_FROM || date >= BRONSON_BASE44_FROM);

/**
 * High ticket calls now book through the regular Calendly event, saved with
 * Funnel = VSL, which booking stats otherwise skip in favour of the masterclass event.
 */
export const highTicketBookings = (bookings: BookingRow[]): BookingRow[] =>
  bookings.map((b) =>
    b.funnel === "VSL" && !!b.bookedDate && b.bookedDate >= BRONSON_BASE44_FROM ? { ...b, funnel: null } : b,
  );

/** Monthly / yearly is a Base44 plan choice; GoHighLevel and Shopify closes don't count toward the split. */
export const isBase44Close = (r: { software: string | null }): boolean =>
  !r.software || r.software.toLowerCase().replace(/[^a-z0-9]/g, "").includes("base44");
