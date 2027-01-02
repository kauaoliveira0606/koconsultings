/** Fees that come off high ticket cash, as a share of the cash. */
export type DealFeeRates = {
  /** Processing: comes off every high ticket dollar collected. */
  processing: number;
  /** A further cut on anything financed (Clarity, Klarna, ...), on top of processing. */
  financing: number;
};

export const DEAL_FEE_RATES = {
  // 2.5% processing, 17.5% in total on a financed deal. Same for both offers.
  bronson: { processing: 0.025, financing: 0.15 },
  aval: { processing: 0.025, financing: 0.15 },
  aaron: { processing: 0.025, financing: 0.15 },
} satisfies Record<string, DealFeeRates>;

/** Processing on webinar VIP purchases: 2.5% of every VIP dollar, both offers. Nothing is financed. */
export const VIP_PROCESSING_RATE = 0.025;

/** Processing on low ticket, the $20 front end and its bumps (user, 2027-01-01). All self checkout, so no commission either. */
export const LOW_TICKET_PROCESSING_RATE = 0.025;

/** Whop's transaction fee on templates and Bronson AI (user, 2026-12-17). Their only cost: no sales commission, no financing. */
export const WHOP_PROCESSING_RATE = 0.024;
