import { expect, it } from "vitest";
import { isMonthlyPlan, isYearlyPlan } from "./plan";

it("reads the plan whatever tier follows it", () => {
  expect(["Yearly", "Yearly (Base = Starter)", "Yearly (Base = Builder)", "Monthly", "Free Trial 3 Days (Shopify)", null].map(isYearlyPlan)).toEqual([true, true, true, false, false, false]);
  expect(["Monthly", "monthly ", "Yearly", ""].map(isMonthlyPlan)).toEqual([true, true, false, false]);
});
