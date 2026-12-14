const clamp = (x, min, max) => Math.min(max, Math.max(min, x));

function daysBetween(a, b) {
  const ms = new Date(b + "T00:00:00") - new Date(a + "T00:00:00");
  return Math.round(ms / 86400000);
}

export function summarize(ledger) {
  let income = 0;
  let expense = 0;
  const byCategory = {};
  const days = new Set();

  for (const e of ledger) {
    days.add(e.date);
    if (e.type === "income") {
      income += e.amount;
    } else {
      expense += e.amount;
      byCategory[e.category] = (byCategory[e.category] || 0) + e.amount;
    }
  }

  const dates = [...days].sort();
  const spanDays = dates.length
    ? daysBetween(dates[0], dates[dates.length - 1]) + 1
    : 0;

  const profit = income - expense;
  const margin = income > 0 ? profit / income : 0;
  const expenseRatio = income > 0 ? expense / income : expense > 0 ? 1 : 0;
  const fixedCosts = (byCategory.rent || 0) + (byCategory.salary || 0);
  const fixedRatio = income > 0 ? fixedCosts / income : fixedCosts > 0 ? 1 : 0;

  // Short histories are not scaled up: at least 30 days are assumed
  const periodDays = Math.max(30, spanDays);
  const monthlyProfit = (profit / periodDays) * 30;

  return {
    entries: ledger.length,
    activeDays: days.size,
    spanDays,
    income,
    expense,
    profit,
    margin,
    expenseRatio,
    fixedRatio,
    monthlyProfit,
    byCategory,
  };
}

export function hasEnoughData(s) {
  return s.entries >= 5 && s.income > 0;
}

function levelOf(score) {
  if (score >= 75) return "Strong";
  if (score >= 50) return "Fair";
  return "Needs work";
}

// Financial Health Score (0-100), a fixed formula, no AI involved
export function healthScore(s) {
  if (!hasEnoughData(s)) return { score: 0, level: "–" };

  const profitability = clamp(s.margin / 0.3, 0, 1) * 40; // 30%+ margin = full
  const costControl = clamp((1 - s.expenseRatio) / 0.5, 0, 1) * 30; // costs <= 50% of income = full
  const fixedBurden = clamp((0.7 - s.fixedRatio) / 0.4, 0, 1) * 15; // rent+salary <= 30% of income = full
  const consistency = clamp(s.activeDays / 15, 0, 1) * 15; // 15+ active days = full

  const score = profitability + costControl + fixedBurden + consistency;
  return { score, level: levelOf(score) };
}

// Illustrative loan terms (not a real bank offer)
export const LOAN_RATE = 0.12; // 12% per year
export const LOAN_MONTHS = 12;

export function monthlyInstallment(loan) {
  if (loan <= 0) return 0;
  const r = LOAN_RATE / 12;
  return (loan * r) / (1 - Math.pow(1 + r, -LOAN_MONTHS));
}

// Loan Readiness Score (0-100): health 40 + repayment capacity 40 + record history 20
export function loanReadiness(s, health, loanAmount) {
  const installment = monthlyInstallment(loanAmount);
  if (!hasEnoughData(s) || installment <= 0) {
    return { score: 0, level: "–", installment, coverage: 0 };
  }

  const coverage = s.monthlyProfit / installment; // profit per month vs installment
  const capacity = clamp((coverage - 0.5) / 1.0, 0, 1) * 40; // coverage >= 1.5 = full
  const healthPart = (health.score / 100) * 40;
  const history =
    clamp(s.spanDays / 60, 0, 1) * 10 + clamp(s.entries / 30, 0, 1) * 10;

  const score = healthPart + capacity + history;
  return { score, level: levelOf(score), installment, coverage };
}

// Only these aggregated figures are ever sent to the cloud
export function cloudSummary(s, health, loan, loanAmount) {
  const pct = (x) => Math.round(x * 100);
  const breakdown = {};
  for (const [cat, amt] of Object.entries(s.byCategory)) {
    breakdown[cat] = s.expense > 0 ? pct(amt / s.expense) : 0;
  }
  return {
    period_days: Math.max(30, s.spanDays),
    transactions: s.entries,
    income: Math.round(s.income),
    expense: Math.round(s.expense),
    profit: Math.round(s.profit),
    profit_margin_pct: pct(s.margin),
    expense_to_income_pct: pct(s.expenseRatio),
    rent_and_salary_to_income_pct: pct(s.fixedRatio),
    expense_breakdown_pct: breakdown,
    financial_health_score: Math.round(health.score),
    loan_readiness_score: Math.round(loan.score),
    loan_amount_considered: Math.round(loanAmount),
    assumed_loan_rate_pct_per_year: LOAN_RATE * 100,
    assumed_loan_months: LOAN_MONTHS,
    estimated_monthly_installment: Math.round(loan.installment),
    estimated_monthly_profit: Math.round(s.monthlyProfit),
  };
}