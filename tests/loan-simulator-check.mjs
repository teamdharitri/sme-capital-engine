import assert from "node:assert/strict";
import { installmentFor, simulateLoan } from "../src/loan-simulator.js";

assert.equal(installmentFor(12000, 0, 12), 1000);
assert.ok(Math.abs(installmentFor(100000, 12, 12) - 8884.8788678) < 0.001);
const input = {
  principal: 12000, annualRate: 0, months: 12, monthlyInflow: 10000,
  monthlyOutflow: 6000, existingInstallments: 1000, openingCash: 1000,
  salesDropPct: 20, costRisePct: 10,
};
const result = simulateLoan(input);
assert.equal(result.payment, 1000);
assert.equal(result.scenarios[0].monthlyRemaining, 2000);
assert.equal(result.scenarios[1].monthlyRemaining, 0);
assert.equal(result.scenarios[2].monthlyRemaining, 1400);
assert.ok(Math.abs(result.scenarios[3].monthlyRemaining + 600) < 0.00001);
assert.equal(result.scenarios[3].firstNegativeMonth, 2);
assert.equal(result.scenarios[4].installment, 500);
assert.ok(result.scenarios[4].closingCash > result.scenarios[3].closingCash);
assert.equal(input.principal, 12000, "Simulation must not mutate source inputs");
assert.equal(simulateLoan({ ...input, months: 1 }).horizonMonths, 1);
assert.ok(Number.isFinite(installmentFor(1000, 0.00000001, 12)));
assert.equal(simulateLoan({
  ...input, monthlyInflow: 8600, monthlyOutflow: 6000, salesDropPct: 0,
}).scenarios[3].firstNegativeMonth, null, "Floating-point dust must not create a false cash deficit");
for (const patch of [
  { openingCash: "" }, { principal: NaN }, { principal: Infinity }, { principal: 0 },
  { annualRate: -1 }, { months: 1.2 }, { months: 0 }, { months: 361 },
  { salesDropPct: 101 }, { existingInstallments: -1 }, { monthlyInflow: null },
]) assert.throws(() => simulateLoan({ ...input, ...patch }));
console.log("PASS Transparent loan scenarios handle zero interest, stress, existing debt and negative cash without forecasting or mutating records");
