import { expect, test } from "vitest";
import { attributionWaitDays, computeAttributionBuckets } from "./attribution";

const week = [{ key: "w", label: "", start: "2026-12-21", end: "2026-12-27" }];
const sale = (date: string, brand: string) => ({ date, brand, purchases: 1 });
const deal = (date: string, software: string) => ({ date, software });
const run = (sales: ReturnType<typeof sale>[], deals: ReturnType<typeof deal>[], tool: string, through: string) =>
  computeAttributionBuckets(week, sales, deals, [tool], "2026-12-21", through, attributionWaitDays(tool))[0];

test("Base44 never counts another tool's sales or deals", () => {
  const b = run([sale("2026-12-24", "base44"), sale("2026-12-24", "wix")], [deal("2026-12-24", "Base44"), deal("2026-12-24", "Shopify")], "base44", "2026-12-31");
  expect([b.portalPurchases, b.pcnCloses, b.waiting]).toEqual([1, 1, 0]);
});

test("a Shopify sale is matched to the day its deal was logged, 4 days earlier", () => {
  const sales = [sale("2026-12-30", "shopify"), sale("2026-12-31", "shopify"), sale("2026-12-31", "shopify")];
  const deals = ["2026-12-25", "2026-12-26", "2026-12-27", "2026-12-27"].map((d) => deal(d, "Shopify"));
  const b = run(sales, deals, "shopify", "2026-12-31");
  expect([b.portalPurchases, b.pcnCloses, b.rate, b.waiting]).toEqual([3, 4, 0.75, 0]);
});

test("Shopify deals still in the trial wait instead of pulling the rate down", () => {
  const b = run([sale("2026-12-30", "shopify")], [deal("2026-12-26", "Shopify"), deal("2026-12-27", "Shopify")], "shopify", "2026-12-30");
  expect([b.portalPurchases, b.pcnCloses, b.rate, b.waiting]).toEqual([1, 1, 1, 1]);
});
