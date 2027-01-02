import { expect, it } from "vitest";
import { hasNoSetter, highTicketCommissionRate, noSetterCash } from "./high-ticket-commission";

it("drops the setter's 5% on deals with no setter", () => {
  expect(["No Setter/Unresponsive", "none", "N/A", "", null].map(hasNoSetter)).toEqual([true, true, true, true, true]);
  expect(["Ewan", "Nathan", "Nona"].map(hasNoSetter)).toEqual([false, false, false]);
  const withSetter = { setter: "Ewan", cashCollected: 1000, closerCommission: 97.5, setterCommission: 48.75 };
  const without = { setter: null, cashCollected: 1000, closerCommission: 97.5, setterCommission: 0 };
  expect(highTicketCommissionRate([withSetter])).toBeCloseTo(0.14625);
  expect(highTicketCommissionRate([without])).toBeCloseTo(0.0975);
  expect(highTicketCommissionRate([withSetter, without])).toBeCloseTo(0.121875);
  expect(highTicketCommissionRate([])).toBe(0.15);
  expect(noSetterCash([withSetter, without])).toBe(1000);
});
