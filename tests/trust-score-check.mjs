import assert from "node:assert/strict";
import { benchmarkFor, fieldWarnings, trustScore } from "../src/trust-score.js";

// ----- benchmarkFor ------------------------------------------------------------

assert.deepEqual(benchmarkFor("Grocery shop"), { income: [50000, 350000], expense: [40000, 300000] });
assert.deepEqual(benchmarkFor("Pharmacy"), { income: [80000, 550000], expense: [60000, 450000] });
assert.deepEqual(benchmarkFor("Unknown"), { income: [30000, 350000], expense: [20000, 300000] });
assert.deepEqual(benchmarkFor(undefined), { income: [30000, 350000], expense: [20000, 300000] });

// ----- trustScore basic shape --------------------------------------------------

const ledgerSummary = {
  entries: 12, activeDays: 10, spanDays: 45, income: 90000, expense: 60000,
  profit: 30000, margin: 1/3, expenseRatio: 2/3, fixedRatio: 0.2,
  monthlyProfit: 20000, byCategory: { rent: 12000, salary: 6000 },
};
const profile = {
  businessType: "Grocery shop", tradeLicense: "yes",
  businessMonths: 36, startedYear: "2023",
};

const t1 = trustScore(
  { principal: 100000, monthlyInflow: 60000, monthlyOutflow: 40000 },
  ledgerSummary, profile,
);
assert.equal(typeof t1.score, "number");
assert.ok(t1.score >= 0 && t1.score <= 100, "score must be 0-100");
assert.equal(t1.level, t1.score >= 70 ? "strong" : t1.score >= 40 ? "fair" : "needs-work");
assert.ok(Array.isArray(t1.issues));
assert.equal(t1.breakdown.consistency.weight, 0.35);
assert.equal(t1.breakdown.completeness.weight, 0.20);
assert.equal(t1.breakdown.recency.weight, 0.15);
assert.equal(t1.breakdown.benchmark.weight, 0.20);
assert.equal(t1.breakdown.verification.weight, 0.10);
assert.equal(t1.canSimulate, true);

// ----- inflated income is flagged ---------------------------------------------

const inflated = trustScore(
  { principal: 200000, monthlyInflow: 800000, monthlyOutflow: 5000 },
  ledgerSummary, profile,
);
assert.ok(inflated.issues.some((m) => m.severity === "danger" &&
  m.message.includes("এত বেশি আয়")),
  "huge income relative to ledger should trigger a danger message");
assert.ok(inflated.score < t1.score, "inflated inputs should score lower than realistic ones");
assert.equal(inflated.canSimulate, true, "canSimulate is governed by ledger, not by input realism");

// ----- zero expense is unrealistic -------------------------------------------

const noExpense = trustScore(
  { principal: 100000, monthlyInflow: 60000, monthlyOutflow: 0 },
  ledgerSummary, profile,
);
assert.ok(noExpense.issues.some((m) => m.severity === "danger" &&
  m.message.includes("খরচ ০")),
  "0 expense must trigger a danger message");

// ----- no ledger history locks the simulator ---------------------------------

const noHistory = trustScore(
  { principal: 100000, monthlyInflow: 60000, monthlyOutflow: 40000 },
  null, profile,
);
assert.equal(noHistory.canSimulate, false,
  "without 30 days / 5 entries the simulator must be locked");
assert.ok(noHistory.score < 55,
  "no-history should produce a low trust score even with a strong profile");
assert.equal(noHistory.level, "needs-work",
  "without ledger history, the level should always be needs-work");
const shortHistory = trustScore(
  { principal: 100000, monthlyInflow: 60000, monthlyOutflow: 40000 },
  { entries: 3, activeDays: 3, spanDays: 14, income: 30000, expense: 20000 },
  profile,
);
assert.equal(shortHistory.canSimulate, false);

const longerButPlenty = trustScore(
  { principal: 100000, monthlyInflow: 60000, monthlyOutflow: 40000 },
  { entries: 10, activeDays: 8, spanDays: 45, income: 90000, expense: 60000,
    profit: 30000, margin: 1/3, expenseRatio: 2/3, fixedRatio: 0.2,
    monthlyProfit: 20000, byCategory: {} },
  profile,
);
assert.equal(longerButPlenty.canSimulate, true);

// ----- consistency scoring tiers ---------------------------------------------

function makeLedger(spanDays, entries, income, expense) {
  return { spanDays, entries, activeDays: entries, income, expense,
    profit: income - expense, margin: 0.3, expenseRatio: 0.6, fixedRatio: 0.1,
    monthlyProfit: 10000, byCategory: {} };
}
const ledgerSmall = makeLedger(45, 10, 90000, 60000);
const strong = trustScore(
  { principal: 100000, monthlyInflow: 60000, monthlyOutflow: 40000 },
  ledgerSmall, profile,
);
const drift = trustScore(
  { principal: 100000, monthlyInflow: 90000, monthlyOutflow: 40000 },
  ledgerSmall, profile,
);
const wild = trustScore(
  { principal: 100000, monthlyInflow: 200000, monthlyOutflow: 40000 },
  ledgerSmall, profile,
);
assert.ok(strong.breakdown.consistency.score >= drift.breakdown.consistency.score);
assert.ok(drift.breakdown.consistency.score >= wild.breakdown.consistency.score);
assert.equal(strong.breakdown.consistency.score, 100);

// ----- field warnings ---------------------------------------------------------

const fw1 = fieldWarnings(
  { monthlyInflow: 60000, monthlyOutflow: 40000 }, ledgerSmall, profile,
);
assert.equal(fw1.simInflow?.kind ?? "ok", "ok",
  "matching inflow should not be flagged");
assert.equal(fw1.simOutflow, undefined);

const fw2 = fieldWarnings(
  { monthlyInflow: 0, monthlyOutflow: 40000 }, ledgerSmall, profile,
);
assert.equal(fw2.simInflow.kind, "warning");

const fw3 = fieldWarnings(
  { monthlyInflow: 60000, monthlyOutflow: 0 }, ledgerSmall, profile,
);
assert.equal(fw3.simOutflow.kind, "danger");

const fw4 = fieldWarnings(
  { monthlyInflow: 200000, monthlyOutflow: 40000 }, ledgerSmall, profile,
);
assert.equal(fw4.simInflow.kind, "danger");

// ----- determinism ------------------------------------------------------------

const inputs = { principal: 100000, monthlyInflow: 50000, monthlyOutflow: 35000 };
const a = trustScore(inputs, ledgerSmall, profile);
const b = trustScore(inputs, ledgerSmall, profile);
assert.deepEqual(a, b, "same inputs must always produce the same score");

// ----- profile verification contributes --------------------------------------

const noProfile = trustScore(
  { principal: 100000, monthlyInflow: 60000, monthlyOutflow: 40000 },
  ledgerSmall, null,
);
assert.equal(noProfile.breakdown.verification.score, 0,
  "no profile should contribute zero verification points");
assert.ok(t1.breakdown.verification.score >= 60,
  "profile with trade license + 2+ years should score at least 60");

console.log("PASS Trust score flags inflated income, zero expense, no history, missing verification");
console.log("PASS Field warnings and lockout fire only when correctness is at risk");
