/** The PCN's "Plan?" answer. Yearly carries its tier, e.g. "Yearly (Base = Starter)", so only the first word counts. */
export const isYearlyPlan = (plan: string | null | undefined) => /^yearly\b/i.test((plan ?? "").trim());
export const isMonthlyPlan = (plan: string | null | undefined) => /^monthly\b/i.test((plan ?? "").trim());
