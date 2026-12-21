import { t, number, getLanguage } from "./i18n.js";

// Business analysis for one business owner.
// Everything here is derived from that owner's own saved ledger; nothing is
// estimated, exported or sent anywhere. Amounts are cash movements, not
// accrual accounting.

export const MONTH_WINDOW = 6;
export const TOP_CATEGORIES = 5;
const DAY_MS = 86400000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Chart palette: champagne gold first, then muted accents that stay readable
// on the dark theme.
export const SLICE_COLORS = ["#d9bc7a", "#7bd3a3", "#f2a08f", "#8fa6e8", "#c9a0dc", "#8b849c"];

const esc = (value) =>
  String(value).replace(/[&<>"']/g, (char) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]
  ));

const locale = () => (getLanguage() === "bn" ? "bn-BD" : "en-BD");
const money = (value) => `৳ ${number(Math.round(value))}`;
const percent = (value) => `${number(Math.round(value))}%`;

export function isValidDate(iso) {
  if (typeof iso !== "string" || !DATE_RE.test(iso)) return false;
  const [year, month, day] = [Number(iso.slice(0, 4)), Number(iso.slice(5, 7)), Number(iso.slice(8, 10))];
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() + 1 === month && date.getDate() === day;
}

const dateOf = (iso) => {
  const [year, month, day] = [Number(iso.slice(0, 4)), Number(iso.slice(5, 7)), Number(iso.slice(8, 10))];
  return new Date(year, month - 1, day);
};

const toIso = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const addDays = (iso, days) => {
  const date = dateOf(iso);
  date.setDate(date.getDate() + days);
  return toIso(date);
};

const daysBetween = (fromIso, toIsoValue) =>
  Math.round((dateOf(toIsoValue) - dateOf(fromIso)) / DAY_MS);

const monthKey = (iso) => iso.slice(0, 7);
const monthStart = (key) => `${key}-01`;
const monthEnd = (key) => {
  const [year, month] = [Number(key.slice(0, 4)), Number(key.slice(5, 7))];
  return toIso(new Date(year, month, 0));
};
const shiftMonth = (key, delta) => {
  const [year, month] = [Number(key.slice(0, 4)), Number(key.slice(5, 7))];
  const date = new Date(year, month - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
};

function monthLabelOf(key, style = "short") {
  const date = dateOf(monthStart(key));
  return style === "long"
    ? date.toLocaleDateString(locale(), { month: "long", year: "numeric" })
    : date.toLocaleDateString(locale(), { month: "short" });
}

// Compact axis values: 12 thousand, 1.5 lakh, 2 crore
function axisLabel(value) {
  for (const [base, key] of [[1e7, "crore"], [1e5, "lakh"], [1e3, "thousand"]]) {
    if (value >= base) {
      const scaled = value / base;
      return `${number(scaled < 10 ? Number(scaled.toFixed(1)) : Math.round(scaled))} ${t(key)}`;
    }
  }
  return number(Math.round(value));
}

function niceMax(value) {
  if (!(value > 0)) return 1;
  const exponent = Math.floor(Math.log10(value));
  const base = 10 ** exponent;
  const scaled = value / base;
  const step = scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 2.5 ? 2.5 : scaled <= 5 ? 5 : 10;
  return step * base;
}

// Rows that cannot be read as real cash movements are skipped rather than
// guessed, and every number that reaches a chart is finite.
export function sanitizeEntries(ledger) {
  if (!Array.isArray(ledger)) return [];
  const rows = [];
  for (const entry of ledger) {
    if (!entry || typeof entry !== "object") continue;
    if (!isValidDate(entry.date)) continue;
    if (entry.type !== "income" && entry.type !== "expense") continue;
    if (typeof entry.amount !== "number" || !Number.isFinite(entry.amount) || entry.amount <= 0) continue;
    rows.push({
      date: entry.date,
      type: entry.type,
      amount: entry.amount,
      category: typeof entry.category === "string" && entry.category.trim() ? entry.category.trim() : "other",
    });
  }
  return rows;
}

function emptyModel(todayIso) {
  return {
    hasData: false,
    sparse: false,
    today: todayIso,
    monthKeys: [],
    months: [],
    maxMonthValue: 1,
    categories: [],
    grossExpense: 0,
    totals: { income: 0, expense: 0, surplus: 0, entries: 0, activeDays: 0, bookEntries: 0 },
    ratios: { expensePct: null, savingsPct: null },
    topCategory: null,
    comparison: null,
    kpis: [],
    periodDays: 0,
    periodLabel: "",
  };
}

export function buildInsights(ledger, { todayIso } = {}) {
  const today = isValidDate(todayIso) ? todayIso : toIso(new Date());
  const entries = sanitizeEntries(ledger);
  if (entries.length === 0) return emptyModel(today);

  const latestDate = entries.map((entry) => entry.date).sort().at(-1);
  const currentMonth = monthKey(today);
  let endMonth = currentMonth;

  // If every record is older than the window, show the window that actually
  // contains the newest record instead of an empty chart.
  const monthHasData = (key) => entries.some((entry) => monthKey(entry.date) === key);
  const windowHasData = (lastKey) => {
    for (let step = 0; step < MONTH_WINDOW; step += 1) {
      if (monthHasData(shiftMonth(lastKey, -step))) return true;
    }
    return false;
  };
  if (!windowHasData(endMonth)) endMonth = monthKey(latestDate);

  const monthKeys = Array.from({ length: MONTH_WINDOW }, (_, index) =>
    shiftMonth(endMonth, -(MONTH_WINDOW - 1 - index)));
  const windowStart = monthStart(monthKeys[0]);
  const windowEnd = monthEnd(endMonth);

  const inWindow = entries.filter((entry) => entry.date >= windowStart && entry.date <= windowEnd);
  const buckets = new Map(monthKeys.map((key) => [key, { income: 0, expense: 0, entries: 0 }]));
  const expensesByCategory = new Map();
  const activeDates = new Set();
  let income = 0;
  let expense = 0;

  for (const entry of inWindow) {
    const bucket = buckets.get(monthKey(entry.date));
    if (bucket) {
      bucket.entries += 1;
      bucket[entry.type] += entry.amount;
    }
    activeDates.add(entry.date);
    if (entry.type === "income") {
      income += entry.amount;
    } else {
      expense += entry.amount;
      expensesByCategory.set(entry.category, (expensesByCategory.get(entry.category) ?? 0) + entry.amount);
    }
  }

  const months = monthKeys.map((key) => {
    const bucket = buckets.get(key);
    return {
      key,
      label: monthLabelOf(key, "short"),
      longLabel: monthLabelOf(key, "long"),
      income: bucket.income,
      expense: bucket.expense,
      surplus: bucket.income - bucket.expense,
      entries: bucket.entries,
      isCurrent: key === currentMonth,
    };
  });

  const maxMonthValue = niceMax(
    months.reduce((max, month) => Math.max(max, month.income, month.expense), 0),
  );

  // Expense share by category: biggest first, everything beyond the top five
  // merged into a single "other" slice so percentages still add up.
  const ranked = [...expensesByCategory.entries()].sort((a, b) => b[1] - a[1]);
  const top = ranked.slice(0, TOP_CATEGORIES).map(([key, amount]) => ({ key, amount }));
  const restAmount = ranked.slice(TOP_CATEGORIES).reduce((sum, [, amount]) => sum + amount, 0);
  if (restAmount > 0) {
    const existing = top.find((item) => item.key === "other");
    if (existing) {
      existing.amount += restAmount;
      top.sort((a, b) => b.amount - a.amount);
    } else {
      top.push({ key: "other", amount: restAmount });
    }
  }
  const categories = top.map((item, index) => ({
    ...item,
    color: SLICE_COLORS[index % SLICE_COLORS.length],
    pct: expense > 0 ? (item.amount / expense) * 100 : 0,
  }));

  const lastIndex = months.length - 1;
  const completeIndex = months[lastIndex].isCurrent ? lastIndex - 1 : lastIndex;
  const comparisonMonth = months[completeIndex];
  const previousMonth = months[completeIndex - 1] ?? null;
  const comparison = comparisonMonth
    ? {
      current: comparisonMonth,
      previous: previousMonth,
      changePct: previousMonth && previousMonth.income > 0
        ? ((comparisonMonth.income - previousMonth.income) / previousMonth.income) * 100
        : null,
    }
    : null;

  const periodEnd = today < windowEnd ? today : windowEnd;
  const periodDays = Math.max(1, daysBetween(windowStart, periodEnd) + 1);
  const monthsWithData = months.filter((month) => month.entries > 0).length;
  const surplus = income - expense;

  const model = {
    hasData: true,
    sparse: inWindow.length < 5 || monthsWithData < 2,
    today,
    monthKeys,
    months,
    maxMonthValue,
    categories,
    grossExpense: expense,
    totals: {
      income,
      expense,
      surplus,
      entries: inWindow.length,
      activeDays: activeDates.size,
      bookEntries: entries.length,
    },
    ratios: {
      expensePct: income > 0 ? (expense / income) * 100 : null,
      savingsPct: income > 0 ? (surplus / income) * 100 : null,
    },
    topCategory: categories[0] ?? null,
    comparison,
    periodDays,
    periodLabel: `${months[0].longLabel} – ${months[months.length - 1].longLabel}`,
    kpis: [],
  };
  model.kpis = buildKpis(model);
  return model;
}

function kpi(key, label, value, note, tone = "neutral", barPct = null) {
  return { key, label, value, note, tone, barPct };
}

function buildKpis(model) {
  const rows = [];
  const { ratios, totals, topCategory, comparison, periodDays } = model;

  rows.push(kpi(
    "expense-ratio",
    t("Share of income spent"),
    ratios.expensePct == null ? t("No income recorded") : percent(ratios.expensePct),
    totals.income > 0
      ? t("Expenses {expense} against income {income}.", { expense: money(totals.expense), income: money(totals.income) })
      : t("Add income records to compare with expenses."),
    ratios.expensePct == null ? "neutral" : ratios.expensePct > 100 ? "warn" : "neutral",
    ratios.expensePct == null ? null : Math.min(100, ratios.expensePct),
  ));

  rows.push(kpi(
    "savings-rate",
    t("Share of income kept"),
    ratios.savingsPct == null ? t("No income recorded") : percent(ratios.savingsPct),
    totals.income > 0
      ? t("Cash surplus {surplus} left after expenses.", { surplus: money(totals.surplus) })
      : t("Add income records to see how much cash stays."),
    ratios.savingsPct == null ? "neutral" : ratios.savingsPct < 0 ? "warn" : "good",
    ratios.savingsPct == null ? null : Math.max(0, Math.min(100, ratios.savingsPct)),
  ));

  rows.push(kpi(
    "top-category",
    t("Biggest expense category"),
    topCategory ? t(topCategory.key) : t("No expenses"),
    topCategory
      ? t("{amount} of {total} expenses in this period.", {
        amount: money(topCategory.amount),
        total: money(model.grossExpense),
      })
      : t("Add expense records to see the split."),
    "neutral",
    topCategory ? topCategory.pct : null,
  ));

  rows.push(kpi(
    "daily-income",
    t("Average daily income"),
    money(totals.income / periodDays),
    t("Income spread over {days} days with records.", { days: number(periodDays) }),
    "neutral",
    null,
  ));

  if (comparison) {
    const { current, previous, changePct } = comparison;
    const direction = changePct == null ? null : changePct >= 0 ? "up" : "down";
    rows.push(kpi(
      "month-change",
      t("Last month's income ({month})", { month: current.label }),
      money(current.income),
      changePct == null
        ? (previous ? t("No income was recorded in {month}.", { month: previous.label })
          : t("No earlier month to compare with."))
        : t("{month} was {amount}; the difference is {change}.", {
          month: previous.label,
          amount: money(previous.income),
          change: percent(Math.abs(changePct)),
        }),
      direction === "up" ? "good" : direction === "down" ? "warn" : "neutral",
      null,
      direction,
    ));
  }

  return rows;
}

export function scopeText(model, sourceKey) {
  if (!model.hasData) return "";
  const parts = [
    model.periodLabel,
    t("{count} transactions", { count: number(model.totals.entries) }),
    sourceKey ? t(sourceKey) : "",
  ].filter(Boolean);
  if (model.totals.bookEntries > model.totals.entries) {
    parts.push(t("{count} older transactions are outside this window.", {
      count: number(model.totals.bookEntries - model.totals.entries),
    }));
  }
  if (model.sparse) parts.push(t("Fewer than 5 records: treat these figures as a rough start."));
  return parts.join(" · ");
}

export function barChartSvg(model) {
  const width = 360;
  const height = 210;
  if (!model.hasData) {
    return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(t("No records yet."))}" class="chart-svg"></svg>`;
  }
  const padLeft = 52;
  const padRight = 10;
  const padTop = 26;
  const padBottom = 34;
  const plotWidth = width - padLeft - padRight;
  const plotHeight = height - padTop - padBottom;
  const slot = plotWidth / model.months.length;
  const barWidth = Math.min(18, slot / 2.6);
  const gap = 3;
  const scale = (value) => (value / model.maxMonthValue) * plotHeight;

  const parts = [];
  parts.push(`<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(chartSummary(model))}" class="chart-svg">`);
  for (let step = 0; step <= 4; step += 1) {
    const value = (model.maxMonthValue / 4) * step;
    const y = padTop + plotHeight - scale(value);
    parts.push(`<line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${width - padRight}" y2="${y.toFixed(1)}" stroke="rgba(245,240,230,0.10)" stroke-width="1"/>`);
    parts.push(`<text x="${padLeft - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-size="9" fill="#b9b2c8">${esc(axisLabel(value))}</text>`);
  }
  model.months.forEach((month, index) => {
    const center = padLeft + slot * (index + 0.5);
    const incomeHeight = scale(month.income);
    const expenseHeight = scale(month.expense);
    const opacity = month.isCurrent ? 0.62 : 1;
    const title = `${esc(month.longLabel)}: ${esc(t("Income"))} ${esc(money(month.income))}, ${esc(t("Expenses"))} ${esc(money(month.expense))}`;
    parts.push(`<g><title>${title}</title>`);
    parts.push(`<rect x="${(center - barWidth - gap / 2).toFixed(1)}" y="${(padTop + plotHeight - incomeHeight).toFixed(1)}" width="${barWidth.toFixed(1)}" height="${incomeHeight.toFixed(1)}" rx="3" fill="#7bd3a3" fill-opacity="${opacity}"/>`);
    parts.push(`<rect x="${(center + gap / 2).toFixed(1)}" y="${(padTop + plotHeight - expenseHeight).toFixed(1)}" width="${barWidth.toFixed(1)}" height="${expenseHeight.toFixed(1)}" rx="3" fill="#f2a08f" fill-opacity="${opacity}"/>`);
    parts.push("</g>");
    parts.push(`<text x="${center.toFixed(1)}" y="${height - 12}" text-anchor="middle" font-size="10" fill="#b9b2c8">${esc(month.label)}</text>`);
    if (month.isCurrent) {
      parts.push(`<circle cx="${center.toFixed(1)}" cy="${height - 4}" r="2" fill="#d9bc7a"/>`);
    }
  });
  const legendY = 12;
  parts.push(`<rect x="${padLeft}" y="${legendY - 7}" width="8" height="8" rx="2" fill="#7bd3a3"/>`);
  parts.push(`<text x="${padLeft + 13}" y="${legendY}" font-size="10" fill="#f5f0e6">${esc(t("Income"))}</text>`);
  parts.push(`<rect x="${padLeft + 66}" y="${legendY - 7}" width="8" height="8" rx="2" fill="#f2a08f"/>`);
  parts.push(`<text x="${padLeft + 79}" y="${legendY}" font-size="10" fill="#f5f0e6">${esc(t("Expenses"))}</text>`);
  parts.push("</svg>");
  return parts.join("");
}

export function surplusLineSvg(model) {
  const width = 360;
  const height = 150;
  if (!model.hasData) {
    return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(t("No records yet."))}" class="chart-svg"></svg>`;
  }
  const padLeft = 52;
  const padRight = 10;
  const padTop = 16;
  const padBottom = 30;
  const plotWidth = width - padLeft - padRight;
  const plotHeight = height - padTop - padBottom;
  const values = model.months.map((month) => month.surplus);
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);
  const span = high - low || 1;
  const x = (index) => padLeft + (model.months.length === 1 ? plotWidth / 2 : (plotWidth / (model.months.length - 1)) * index);
  const y = (value) => padTop + plotHeight - ((value - low) / span) * plotHeight;

  const parts = [];
  parts.push(`<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(lineSummary(model))}" class="chart-svg">`);
  const zeroY = y(0).toFixed(1);
  parts.push(`<polygon points="${model.months.map((month, index) => `${x(index).toFixed(1)},${y(month.surplus).toFixed(1)}`).join(" ")} ${x(model.months.length - 1).toFixed(1)},${zeroY} ${x(0).toFixed(1)},${zeroY}" fill="rgba(217,188,122,0.13)"/>`);
  parts.push(`<line x1="${padLeft}" y1="${zeroY}" x2="${width - padRight}" y2="${zeroY}" stroke="rgba(245,240,230,0.28)" stroke-width="1" stroke-dasharray="4 4"/>`);
  parts.push(`<polyline points="${model.months.map((month, index) => `${x(index).toFixed(1)},${y(month.surplus).toFixed(1)}`).join(" ")}" fill="none" stroke="#d9bc7a" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`);
  model.months.forEach((month, index) => {
    const pointY = y(month.surplus);
    const title = `${esc(month.longLabel)}: ${esc(t("Cash surplus"))} ${esc(money(month.surplus))}`;
    parts.push(`<circle cx="${x(index).toFixed(1)}" cy="${pointY.toFixed(1)}" r="3.4" fill="#0f0d1a" stroke="#d9bc7a" stroke-width="2"><title>${title}</title></circle>`);
    parts.push(`<text x="${x(index).toFixed(1)}" y="${height - 11}" text-anchor="middle" font-size="10" fill="#b9b2c8">${esc(month.label)}</text>`);
  });
  parts.push(`<text x="${padLeft - 8}" y="${(y(high) + 3.5).toFixed(1)}" text-anchor="end" font-size="9" fill="#b9b2c8">${esc(axisLabel(high))}</text>`);
  if (low < 0) {
    parts.push(`<text x="${padLeft - 8}" y="${(y(low) + 3.5).toFixed(1)}" text-anchor="end" font-size="9" fill="#f2a08f">${esc(axisLabel(Math.abs(low)))}−</text>`);
  }
  parts.push("</svg>");
  return parts.join("");
}

export function donutSvg(model) {
  const size = 200;
  if (!model.hasData) {
    return `<svg viewBox="0 0 ${size} ${size}" role="img" aria-label="${esc(t("No records yet."))}" class="donut-svg"></svg>`;
  }
  const center = size / 2;
  const radius = 68;
  const stroke = 26;
  const circumference = 2 * Math.PI * radius;
  const parts = [];
  parts.push(`<svg viewBox="0 0 ${size} ${size}" role="img" aria-label="${esc(donutSummary(model))}" class="donut-svg">`);
  if (model.categories.length === 0) {
    parts.push(`<circle cx="${center}" cy="${center}" r="${radius}" fill="none" stroke="rgba(245,240,230,0.12)" stroke-width="${stroke}"/>`);
    parts.push(`<text x="${center}" y="${center + 4}" text-anchor="middle" font-size="12" fill="#b9b2c8">${esc(t("No expenses yet."))}</text>`);
  } else {
    let offset = 0;
    model.categories.forEach((category) => {
      const length = (category.pct / 100) * circumference;
      if (!(length > 0)) return;
      const title = `${esc(t(category.key))}: ${esc(money(category.amount))} (${esc(percent(category.pct))})`;
      parts.push(`<circle cx="${center}" cy="${center}" r="${radius}" fill="none" stroke="${category.color}" stroke-width="${stroke}" stroke-dasharray="${length.toFixed(2)} ${(circumference - length).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 ${center} ${center})"><title>${title}</title></circle>`);
      offset += length;
    });
    parts.push(`<text x="${center}" y="${center - 2}" text-anchor="middle" font-size="15" font-weight="600" fill="#f5f0e6">${esc(number(Math.round(model.grossExpense)))}</text>`);
    parts.push(`<text x="${center}" y="${center + 16}" text-anchor="middle" font-size="10" fill="#b9b2c8">${esc(t("Expenses"))} (৳)</text>`);
  }
  parts.push("</svg>");
  return parts.join("");
}

export function monthlyTableRows(model) {
  return model.months.map((month) => [
    month.longLabel,
    month.entries === 0 ? t("No records") : number(month.entries),
    money(month.income),
    money(month.expense),
    money(month.surplus),
  ]);
}

export function categoryTableRows(model) {
  if (model.categories.length === 0) return [];
  return model.categories.map((category) => [
    t(category.key),
    money(category.amount),
    percent(category.pct),
  ]);
}

export function chartSummary(model) {
  if (!model.hasData) return t("No records yet.");
  const rows = model.months
    .map((month) => `${month.longLabel}: ${t("Income")} ${money(month.income)}, ${t("Expenses")} ${money(month.expense)}`)
    .join(". ");
  return `${t("Income and expenses by month.")} ${rows}.`;
}

export function lineSummary(model) {
  const rows = model.months
    .map((month) => `${month.longLabel}: ${t("Cash surplus")} ${money(month.surplus)}`)
    .join(". ");
  return `${t("Cash surplus by month.")} ${rows}.`;
}

export function donutSummary(model) {
  if (model.categories.length === 0) return t("No expenses yet.");
  const rows = model.categories
    .map((category) => `${t(category.key)} ${percent(category.pct)}`)
    .join(", ");
  return `${t("Share of expenses by category.")} ${rows}.`;
}

// Legend rows for the expense donut. Labels are already translated and the
// colours match the ring exactly.
export function categoryLegend(model) {
  return model.categories.map((category) => ({
    key: category.key,
    label: t(category.key),
    amountText: money(category.amount),
    pctText: percent(category.pct),
    pct: category.pct,
    color: category.color,
  }));
}
