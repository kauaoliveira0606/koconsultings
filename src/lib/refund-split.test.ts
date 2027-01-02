import { expect, test } from "vitest";
import { splitRefunds } from "./refund-split";

const cash = [
  { date: "2027-01-01", paid: 600, organic: 200 },
  { date: "2027-01-05", paid: 100, organic: 100 },
];
const refund = (date: string, refundDollars: number | null, chargebackDollars: number | null = null) => ({ date, refundDollars, chargebackDollars });

test("refunds and chargebacks are split like the whole month's cash", () => {
  expect(splitRefunds([refund("2027-01-05", 60, 40)], cash, (d) => d === "2027-01-05")).toEqual({ paid: 70, organic: 30 });
});

test("days outside the range are left out, and a month with no cash goes on paid", () => {
  expect(splitRefunds([refund("2027-01-02", 50), refund("2027-02-01", 20)], cash, (d) => d >= "2027-02-01")).toEqual({ paid: 20, organic: 0 });
});
