/** What high ticket commission really costs: the closer's 10%, plus the setter's 5% only on deals that had one. */
type Deal = { setter: string | null; cashCollected: number; closerCommission: number; setterCommission: number };

/** Used only when cash was collected but no deal is logged to read the rate from. */
const FULL_RATE = 0.15;

/** "No Setter", "None", "N/A" or blank: nobody set the deal. */
export const hasNoSetter = (raw: string | null | undefined) => !raw?.trim() || /^(no setter|none$|n\/?a$)/i.test(raw.trim());

/** Commission as a share of the cash collected on these deals, as the Commissions tab pays it (after fees). */
export function highTicketCommissionRate(deals: Deal[]): number {
  const cash = deals.reduce((n, d) => n + d.cashCollected, 0);
  return cash > 0 ? deals.reduce((n, d) => n + d.closerCommission + d.setterCommission, 0) / cash : FULL_RATE;
}

export const noSetterCash = (deals: Deal[]) => deals.reduce((n, d) => n + (d.setter ? 0 : d.cashCollected), 0);
