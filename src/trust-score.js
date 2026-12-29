// Trust Score: how believable are the numbers the user typed into the
// loan simulator? Compares simulator inputs against the user's own ledger
// and against conservative Bangladesh SME industry ranges. Deterministic;
// no AI, no network, no Date.now()-dependent logic. Same inputs always
// produce the same score.

const clamp = (x, min, max) => Math.min(max, Math.max(min, x));

// Conservative monthly ranges (BD Taka) for common SME categories.
// These are illustrative estimate ranges used only as reality-check
// guard rails — they are NOT published loan terms and are NOT sent to AI.
const INDUSTRY_BENCHMARKS = {
  "Tea stall": { income: [20000, 90000], expense: [12000, 70000] },
  "Grocery shop": { income: [50000, 350000], expense: [40000, 300000] },
  "Clothing / Boutique": { income: [60000, 450000], expense: [45000, 400000] },
  "Restaurant": { income: [100000, 700000], expense: [80000, 600000] },
  "Pharmacy": { income: [80000, 550000], expense: [60000, 450000] },
  "Electronics / Mobile shop": { income: [80000, 650000], expense: [60000, 550000] },
  "Barber / Salon": { income: [25000, 130000], expense: [15000, 90000] },
  "Tailor": { income: [25000, 160000], expense: [15000, 120000] },
  "Bakery / Confectionery": { income: [50000, 320000], expense: [35000, 260000] },
  "Footwear": { income: [40000, 280000], expense: [30000, 230000] },
  "Stationery / Book shop": { income: [30000, 220000], expense: [20000, 180000] },
  "Hardware / Construction": { income: [100000, 900000], expense: [80000, 800000] },
  "Other retail": { income: [40000, 320000], expense: [30000, 280000] },
  "Other service": { income: [30000, 280000], expense: [20000, 230000] },
};

const GENERIC_BENCHMARK = { income: [30000, 350000], expense: [20000, 300000] };

// Live personal-expense floor: even a tiny shop has living costs.
const PERSONAL_COST_FLOOR = 12000;

export function benchmarkFor(businessType) {
  if (!businessType || typeof businessType !== "string") return GENERIC_BENCHMARK;
  const key = businessType.trim();
  return INDUSTRY_BENCHMARKS[key] || GENERIC_BENCHMARK;
}

// Monthlyized values from ledger summary. Returns null when not enough
// data has been recorded yet.
function ledgerMonthly(ledgerSummary) {
  if (!ledgerSummary || !ledgerSummary.entries) return null;
  if (ledgerSummary.entries < 5 || ledgerSummary.spanDays < 30) return null;
  const days = Math.max(30, ledgerSummary.spanDays);
  return {
    income: ledgerSummary.income * 30 / days,
    expense: ledgerSummary.expense * 30 / days,
    profit: (ledgerSummary.income - ledgerSummary.expense) * 30 / days,
  };
}

function ratioPercent(numerator, denominator) {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) ||
      denominator <= 0) return null;
  return numerator / denominator;
}

// Categorize how close the simulator's monthly inflow is to the ledger's
// monthly income average. Returns { score, severity, message }.
function checkConsistency(inflow, ledger) {
  if (!ledger || !Number.isFinite(inflow) || inflow <= 0) {
    return { score: 50, severity: "info",
      message: "লেজারের সাথে মিল চেক করতে আগে কিছুদিনের আয়-ব্যয় লিখুন।" };
  }
  const ratio = ratioPercent(inflow, ledger.income);
  if (ratio === null) return { score: 50, severity: "info", message: null };
  if (ratio >= 0.85 && ratio <= 1.15) {
    return { score: 100, severity: "ok", message: null };
  }
  if (ratio >= 0.7 && ratio <= 1.4) {
    return { score: 75, severity: "info",
      message: "সিমুলেটরের আয় আপনার লেজারের গড়ের কাছাকাছি।" };
  }
  if (ratio >= 0.5 && ratio <= 2) {
    return { score: 35, severity: "warning",
      message: "সিমুলেটরের আয় আপনার লেজারের গড় থেকে অনেক আলাদা।" };
  }
  return { score: 0, severity: "danger",
    message: "সিমুলেটরের আয় লেজারের সাথে প্রায় মেলে না।" };
}

function checkCompleteness(ledgerSummary) {
  if (!ledgerSummary) return { score: 0, severity: "info", message: null };
  const coverage = clamp(ledgerSummary.spanDays / 60, 0, 1) * 50 +
    clamp(ledgerSummary.entries / 30, 0, 1) * 50;
  const score = Math.round(coverage);
  if (score >= 80) return { score, severity: "ok",
    message: "লেজারে যথেষ্ট দীর্ঘ ও ঘন হিসাব আছে।" };
  if (score >= 40) return { score, severity: "info",
    message: "লেজারে আরো কিছুদিন লিখলে আস্থা স্কোর বাড়বে।" };
  return { score, severity: "warning",
    message: "লেজারে এখনো বেশি হিসাব দরকার।" };
}

function checkRecency(ledgerSummary) {
  if (!ledgerSummary || ledgerSummary.entries < 3) {
    return { score: 0, severity: "info", message: null };
  }
  const score = Math.round(clamp(ledgerSummary.activeDays / 15, 0, 1) * 100);
  if (score >= 70) return { score, severity: "ok",
    message: "লেজার নিয়মিত লেখা হচ্ছে।" };
  if (score >= 30) return { score, severity: "info",
    message: "প্রায় প্রতিদিন লিখলে আস্থা স্কোর আরো ভালো হবে।" };
  return { score, severity: "warning",
    message: "কয়েকটা দিন পরপর লেখা হচ্ছে — প্রতিদিনের চেয়ে দুর্বল।" };
}

function checkBenchmark(inflow, outflow, benchmark) {
  const [incMin, incMax] = benchmark.income;
  const [outMin, outMax] = benchmark.expense;

  let score = 100;
  let severity = "ok";
  let message = null;

  if (inflow > 0 && inflow > incMax * 2) {
    score = 10; severity = "danger";
    message = "এই ধরনের ব্যবসায় সাধারণত এত বেশি আয় হয় না।";
  } else if (inflow > 0 && inflow > incMax * 1.3) {
    score = 50; severity = "warning";
    message = "এই ব্যবসায় সাধারণত সর্বোচ্চ এতটুকু আয় হয়।";
  } else if (inflow > 0 && inflow < incMin * 0.5) {
    score = 70; severity = "info";
    message = "এই ব্যবসায় সাধারণত আরো বেশি আয় হয়ে থাকে।";
  }

  if (outflow === 0 && inflow > 0) {
    const floor = Math.max(PERSONAL_COST_FLOOR, outMin);
    score = Math.min(score, 20);
    severity = "danger";
    message = `খরচ ০ দেখানো অবাস্তব। ন্যূনতম জীবনযাত্রার খরচ ৳${floor.toLocaleString("bn-BD")}+ ধরুন।`;
  } else if (outflow > 0 && outflow > outMax * 2 && inflow > 0) {
    score = Math.min(score, 50);
    severity = "warning";
    message = "এই ব্যবসায় সাধারণত এত বেশি খরচ হয় না।";
  }

  return { score, severity, message };
}

function checkVerification(profile) {
  let score = 0;
  const reasons = [];
  if (profile && typeof profile === "object") {
    if (profile.tradeLicense === "yes") {
      score += 60; reasons.push("ট্রেড লাইসেন্স আছে।");
    } else if (profile.tradeLicense === "no") {
      reasons.push("ট্রেড লাইসেন্স নাই — লেন্ডার যাচাই করতে পারে।");
    }
    if (profile.startedYear &&
        Number.isFinite(profile.businessMonths) &&
        profile.businessMonths >= 24) {
      score += 40; reasons.push("ব্যবসার বয়স ২ বছরের বেশি।");
    } else if (profile.businessMonths !== undefined) {
      reasons.push("ব্যবসা নতুন — লেন্ডার বেশি ঋণ দিতে চাইবে না।");
    }
  }
  let severity = "info";
  if (score >= 80) severity = "ok";
  else if (score >= 40) severity = "info";
  else severity = "warning";
  return {
    score,
    severity,
    message: reasons.length
      ? `যাচাইয়ের অবস্থা: ${reasons.join(" ")}`
      : "যাচাইয়ের তথ্য যোগ করলে স্কোর বাড়বে।",
  };
}

function levelOf(score) {
  if (score >= 70) return "strong";
  if (score >= 40) return "fair";
  return "needs-work";
}

function uniqueIssues(parts) {
  const seen = new Set();
  const out = [];
  for (const part of parts) {
    if (!part || !part.message) continue;
    if (seen.has(part.message)) continue;
    seen.add(part.message);
    out.push(part);
  }
  return out;
}

// Compute a Trust Score (0–100) for the user's loan-simulator inputs.
// `simulatorInputs` mirrors the candidate object accepted by simulateLoan
// (must include monthlyInflow, monthlyOutflow, principal).
// `ledgerSummary` is the output of summarize(ledger) or null.
// `profile` is the normalized business profile from business-profile.js
// or null — may include businessType, tradeLicense, businessMonths.
export function trustScore(simulatorInputs, ledgerSummary, profile) {
  const inflow = Number(simulatorInputs?.monthlyInflow) || 0;
  const outflow = Number(simulatorInputs?.monthlyOutflow) || 0;

  const ledgerMonthlyAvg = ledgerMonthly(ledgerSummary);
  const benchmark = benchmarkFor(profile?.businessType);

  const consistency = checkConsistency(inflow, ledgerMonthlyAvg);
  const completeness = checkCompleteness(ledgerSummary);
  const recency = checkRecency(ledgerSummary);
  const bench = checkBenchmark(inflow, outflow, benchmark);
  const verification = checkVerification(profile);

  const breakdown = {
    consistency: { score: consistency.score, weight: 0.35, severity: consistency.severity },
    completeness: { score: completeness.score, weight: 0.20, severity: completeness.severity },
    recency: { score: recency.score, weight: 0.15, severity: recency.severity },
    benchmark: { score: bench.score, weight: 0.20, severity: bench.severity },
    verification: { score: verification.score, weight: 0.10, severity: verification.severity },
  };
  const score = Math.round(
    breakdown.consistency.score * breakdown.consistency.weight +
    breakdown.completeness.score * breakdown.completeness.weight +
    breakdown.recency.score * breakdown.recency.weight +
    breakdown.benchmark.score * breakdown.benchmark.weight +
    breakdown.verification.score * breakdown.verification.weight,
  );

  const summary = {
    score, level: levelOf(score), breakdown,
    issues: uniqueIssues([
      consistency, completeness, recency, bench, verification,
    ]),
    ledger: ledgerMonthlyAvg,
    benchmark,
  };

  // Hard gate: zero-loan inputs or zero ledger history cannot produce a
  // trustworthy simulation. The UI uses this to disable the Calculate
  // button and show a friendly explanation.
  summary.canSimulate = Boolean(ledgerSummary &&
    ledgerSummary.entries >= 5 &&
    ledgerSummary.spanDays >= 30 &&
    inflow > 0);
  if (!summary.canSimulate) {
    // Without a ledger there is nothing to compare against; cap the level
    // so that the trust score never claims "Strong" or even "Fair" while
    // the simulator is locked.
    summary.level = "needs-work";
  }

  return summary;
}

// Field-level flags for inline warning chips next to each input.
// Returns { simInflow: { kind, message }, simOutflow: {...}, ... }
// `kind` is one of: ok | info | warning | danger.
export function fieldWarnings(simulatorInputs, ledgerSummary, profile) {
  const inflow = Number(simulatorInputs?.monthlyInflow) || 0;
  const outflow = Number(simulatorInputs?.monthlyOutflow) || 0;
  const monthly = ledgerMonthly(ledgerSummary);
  const benchmark = benchmarkFor(profile?.businessType);

  const warnings = {};
  if (inflow <= 0) {
    warnings.simInflow = { kind: "warning",
      message: "মাসিক আয় ০ হলে লোনের যোগ্যতা যাচাই করা যায় না।" };
  } else if (monthly) {
    const ratio = inflow / monthly.income;
    if (ratio > 1.5) warnings.simInflow = { kind: "danger",
      message: `লেজারের গড় ৳${Math.round(monthly.income).toLocaleString("bn-BD")} — সিমুলেটরের আয় এর ${Math.round(ratio * 100)}%।` };
    else if (ratio < 0.5) warnings.simInflow = { kind: "warning",
      message: `লেজারের গড়ের চেয়ে সিমুলেটরে অনেক কম আয় দেখানো হয়েছে।` };
  }
  if (inflow > 0 && outflow === 0) {
    warnings.simOutflow = { kind: "danger",
      message: "খরচ ০ রাখলে লেন্ডার অবাস্তব মনে করবে।" };
  } else if (inflow > 0 && outflow > 0 && outflow > inflow) {
    warnings.simOutflow = { kind: "warning",
      message: "খরচ আয়ের চেয়ে বেশি — মাস শেষে লোভ হবে।" };
  }
  if (inflow > 0 && benchmark) {
    const [, incMax] = benchmark.income;
    if (inflow > incMax * 2) {
      warnings.simInflow = warnings.simInflow || { kind: "danger", message: null };
      warnings.simInflow.kind = "danger";
      warnings.simInflow.message =
        `এই ব্যবসায় সাধারণত সর্বোচ্চ ৳${incMax.toLocaleString("bn-BD")}/মাস আয় হয়।`;
    }
  }
  return warnings;
}
