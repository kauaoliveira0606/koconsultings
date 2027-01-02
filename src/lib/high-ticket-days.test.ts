import { expect, it } from "vitest";
import { highTicketDays, typedTooSmall, type HighTicketEntry } from "./high-ticket-days";

const entry = (o: Partial<HighTicketEntry>): HighTicketEntry => ({ date: "2027-01-02", cash: null, revenue: null, closed: false, paid: false, ...o });

it("adds closes, deposits and installments per day, split paid and organic", () => {
  const days = highTicketDays(
    [
      entry({ cash: 1000, revenue: 3500, closed: true, paid: true }),
      entry({ cash: 250, revenue: 250 }), // deposit
      entry({ cash: 500 }), // installment
      entry({ cash: 900, closed: true, date: "2026-12-30" }), // before the switch
      entry({ date: "2027-01-03" }), // no show
      entry({ date: null, cash: 100 }),
    ],
    "2026-12-31",
  );
  expect([...days.keys()]).toEqual(["2027-01-02"]);
  expect(days.get("2027-01-02")).toEqual({
    "High ticket cash collected (Paid)": 1000, "High ticket revenue (Paid)": 3500, "High Ticket Deals Closed (Paid)": 1,
    "Cash collected (High Ticket)": 750, "Revenue (High Ticket)": 250, "High Ticket Deals Closed": 0,
  });
});

it("counts only payments over the minimum when there is one", () => {
  const small = [entry({ cash: 47 }), entry({ cash: 100, closed: true })];
  expect(highTicketDays(small, "2026-12-31", 100).size).toBe(0);
  expect(highTicketDays(small, "2026-12-31").size).toBe(1);
  expect(highTicketDays([entry({ cash: 101 })], "2026-12-31", 100).size).toBe(1);
});

it("drops a typed day at or under $100, only since the switch", () => {
  const typed = { "High ticket cash collected (Paid)": 47 };
  expect(typedTooSmall(typed, "2026-12-31", "2026-12-31")).toBe(true);
  expect(typedTooSmall(typed, "2026-12-30", "2026-12-31")).toBe(false);
  expect(typedTooSmall({ "Cash collected (High Ticket)": 500 }, "2026-12-31", "2026-12-31")).toBe(false);
  expect(typedTooSmall({}, "2026-12-31", "2026-12-31")).toBe(false);
});
