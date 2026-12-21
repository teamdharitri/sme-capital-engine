function boundedNumber(value, name, min, max, integer = false) {
  if (typeof value !== "number" || !Number.isFinite(value) ||
      value < min || value > max || (integer && !Number.isInteger(value))) {
    throw new TypeError(`Invalid simulator field: ${name}`);
  }
  return value;
}

export function installmentFor(principal, annualRate, months) {
  boundedNumber(principal, "principal", 0, 1e9);
  boundedNumber(annualRate, "annualRate", 0, 100);
  boundedNumber(months, "months", 1, 360, true);
  if (annualRate === 0) return principal / months;
  const monthlyRate = annualRate / 1200;
  return principal * monthlyRate / -Math.expm1(-months * Math.log1p(monthlyRate));
}

// Fixed-payment, reducing-balance illustration. No AI, lending decision or forecast.
export function simulateLoan(candidate) {
  const cash = (value) => Math.round(value * 100) / 100;
  const limits = {
    principal: [1, 1e9], annualRate: [0, 100], months: [1, 360, true],
    monthlyInflow: [0, 1e10], monthlyOutflow: [0, 1e10],
    existingInstallments: [0, 1e10], openingCash: [0, 1e10],
    salesDropPct: [0, 100], costRisePct: [0, 200],
  };
  const input = {};
  for (const [key, range] of Object.entries(limits)) {
    input[key] = boundedNumber(candidate?.[key], key, ...range);
  }
  const horizonMonths = Math.min(12, input.months);
  const payment = cash(installmentFor(input.principal, input.annualRate, input.months));
  const scenarios = [
    ["baseline", 0, 0, input.principal],
    ["sales_drop", input.salesDropPct, 0, input.principal],
    ["cost_rise", 0, input.costRisePct, input.principal],
    ["combined", input.salesDropPct, input.costRisePct, input.principal],
    ["smaller_loan", input.salesDropPct, input.costRisePct, input.principal / 2],
  ].map(([key, drop, rise, principal]) => {
    const monthlyInflow = cash(input.monthlyInflow * (1 - drop / 100));
    const monthlyOutflow = cash(input.monthlyOutflow * (1 + rise / 100));
    const installment = cash(installmentFor(principal, input.annualRate, input.months));
    const monthlyRemaining = cash(monthlyInflow - monthlyOutflow - input.existingInstallments - installment);
    const balances = Array.from({ length: horizonMonths }, (_, index) =>
      cash(input.openingCash + monthlyRemaining * (index + 1)));
    return {
      key, principal, monthlyInflow, monthlyOutflow, installment, monthlyRemaining, balances,
      closingCash: balances.at(-1),
      firstNegativeMonth: balances.findIndex((balance) => balance < 0) < 0
        ? null : balances.findIndex((balance) => balance < 0) + 1,
    };
  });
  return { input, horizonMonths, payment, scenarios };
}
