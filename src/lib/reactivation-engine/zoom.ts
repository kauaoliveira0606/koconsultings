import type { MasterclassOffer } from "./show-rate";
import { zoomRegister, zoomSessions } from "@/lib/zoom";

/**
 * The masterclass sessions (Bronson's recurring Zoom webinar) and registering someone in one of them, so the
 * no-show engine can save their seat for the next one. Aval is off the platform (offboarded 2026-11-10).
 */

export type WjSchedule = { id: string; startsAt: number };

function onlyBronson(offer: MasterclassOffer) {
  if (offer !== "bronsonMasterclass") throw new Error(`${offer} has no Zoom webinar`);
}

/** Every upcoming session of the webinar, oldest first. */
export async function schedules(offer: MasterclassOffer): Promise<WjSchedule[]> {
  onlyBronson(offer);
  return (await zoomSessions()).filter((s) => !s.ended).map((s) => ({ id: s.id, startsAt: s.startsAt }));
}

/** Registers them for one session. Zoom needs a phone and an email. */
export async function register(
  offer: MasterclassOffer,
  person: { firstName: string; lastName?: string; email: string; phone: string },
  scheduleId: string,
): Promise<void> {
  onlyBronson(offer);
  await zoomRegister(person, scheduleId);
}
