import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

globalThis.localStorage = {
  getItem: () => null,
  setItem: () => {},
};

// i18n.setLanguage repaints the page, so the module needs a minimal document.
globalThis.document = {
  documentElement: { lang: "" },
  querySelectorAll: () => [],
};
globalThis.window = { location: { hash: "" } };

const i18n = await import("../src/i18n.js");
i18n.setLanguage("en");

const {
  buildInsights, sanitizeEntries, isValidDate, monthlyTableRows, categoryTableRows,
  categoryLegend, barChartSvg, surplusLineSvg, donutSvg, chartSummary, lineSummary,
  donutSummary, MONTH_WINDOW, TOP_CATEGORIES,
} = await import("../src/insights.js");

const entry = (date, type, amount, category) => ({
  id: `${date}-${type}-${amount}`,
  date,
  type,
  amount,
  category: category ?? (type === "income" ? "sales" : "inventory"),
  note: "test row",
});

function assertAllFinite(value, path = "model") {
  if (value === null || value === undefined) return;
  if (typeof value === "number") {
    assert.ok(Number.isFinite(value), `${path} must be a finite number, got ${value}`);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertAllFinite(item, `${path}[${index}]`));
    return;
  }
  if (typeof value === "object") {
    for (const [key, item] of Object.entries(value)) assertAllFinite(item, `${path}.${key}`);
  }
}

function assertCleanSvg(svg, label) {
  assert.match(svg, /^<svg /, `${label} must be an svg element`);
  assert.match(svg, /viewBox="0 0 \d+ \d+"/, `${label} needs a viewBox`);
  assert.match(svg, /role="img"/, `${label} needs an image role`);
  assert.match(svg, /aria-label="[^"]+"/, `${label} needs a text alternative`);
  assert.ok(!svg.includes("NaN"), `${label} must not contain NaN`);
  assert.ok(!svg.includes("undefined"), `${label} must not contain undefined`);
  assert.ok(!svg.includes("Infinity"), `${label} must not contain Infinity`);
}

// ---- date handling -------------------------------------------------------
assert.equal(isValidDate("2024-02-29"), true, "Leap day must be accepted");
assert.equal(isValidDate("2026-02-31"), false, "Impossible day must be rejected");
assert.equal(isValidDate("2026-13-01"), false, "Impossible month must be rejected");
assert.equal(isValidDate("2026-1-01"), false, "Unpadded month must be rejected");
assert.equal(isValidDate("2026-01-1"), false, "Unpadded day must be rejected");
assert.equal(isValidDate(""), false);
assert.equal(isValidDate(null), false);
assert.equal(isValidDate("2026-12-22"), true);

// ---- row sanitising -----------------------------------------------------
const junk = sanitizeEntries([
  null, "row", 42, {},
  entry("not-a-date", "income", 500),
  entry("2026-02-31", "income", 500),
  entry("2026-05-01", "transfer", 500),
  entry("2026-05-01", "income", 0),
  entry("2026-05-01", "income", -20),
  entry("2026-05-01", "income", Number.NaN),
  entry("2026-05-01", "income", Number.POSITIVE_INFINITY),
  entry("2026-05-01", "income", "500"),
  entry("2026-05-02", "expense", 250, ""),
  entry("2026-05-03", "income", 700),
]);
assert.equal(junk.length, 2, "Only real cash rows may pass through");
assert.equal(junk[0].category, "other", "A blank category falls back to other");
assert.equal(junk[1].amount, 700);
assert.deepEqual(sanitizeEntries("not an array"), []);

// ---- empty input --------------------------------------------------------
const empty = buildInsights([], { todayIso: "2026-12-22" });
assert.equal(empty.hasData, false);
assert.deepEqual(empty.months, []);
assert.deepEqual(empty.kpis, []);
assert.equal(empty.totals.income, 0);
assertAllFinite(empty);
assertCleanSvg(barChartSvg(empty), "empty bar chart");
assertCleanSvg(surplusLineSvg(empty), "empty line chart");
assertCleanSvg(donutSvg(empty), "empty donut");
assert.equal(barChartSvg(empty).includes("<rect"), false, "An empty model draws no bars");
assert.equal(chartSummary(empty), "No records yet.");
assert.equal(donutSummary(empty), "No expenses yet.");

// ---- window, bucketing and totals --------------------------------------
const today = "2026-12-22";
const windowRows = [
  entry("2026-07-05", "income", 10000),
  entry("2026-07-06", "expense", 6000, "rent"),
  entry("2026-12-01", "income", 5000),
  entry("2026-01-15", "income", 999),
];
const model = buildInsights(windowRows, { todayIso: today });
assert.deepEqual(model.monthKeys, ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
assert.equal(model.months.length, MONTH_WINDOW);
assert.equal(model.totals.income, 15000);
assert.equal(model.totals.expense, 6000);
assert.equal(model.totals.surplus, 9000);
assert.equal(model.totals.entries, 3, "January is outside the six-month window");
assert.equal(model.totals.bookEntries, 4);
assert.equal(model.totals.activeDays, 3);
assert.equal(model.months[0].income, 10000);
assert.equal(model.months[0].expense, 6000);
assert.equal(model.months[0].surplus, 4000);
assert.equal(model.months[5].income, 5000);
assert.equal(model.months[5].isCurrent, true);
assert.equal(model.months[4].isCurrent, false);
assert.equal(model.ratios.expensePct, 40);
assert.equal(model.ratios.savingsPct, 60);
assert.equal(model.topCategory.key, "rent");
assert.equal(model.topCategory.pct, 100);
assertAllFinite(model);

// every month bucket must exist exactly once and cover all six labels
assert.equal(new Set(model.months.map((month) => month.key)).size, MONTH_WINDOW);
assert.ok(model.months.every((month) => month.label.length > 0));

// ---- months without records --------------------------------------------
const gapped = buildInsights([
  entry("2026-07-01", "income", 1000),
  entry("2026-12-01", "income", 1000),
], { todayIso: today });
assert.equal(gapped.months[1].entries, 0);
assert.equal(gapped.months[1].income, 0);
assert.equal(gapped.months[1].surplus, 0);
assert.equal(gapped.sparse, true, "Few records and few months must be flagged as sparse");
assertAllFinite(gapped);

// ---- records that are all older than the window ------------------------
const old = buildInsights([
  entry("2026-01-10", "income", 4000),
  entry("2026-01-20", "expense", 1500, "utilities"),
], { todayIso: today });
assert.equal(old.hasData, true, "Old records must still produce a chart");
assert.deepEqual(old.monthKeys, ["2025-08", "2025-09", "2025-10", "2025-11", "2025-12", "2026-01"]);
assert.equal(old.totals.income, 4000);
assert.equal(old.months[5].isCurrent, false);
assert.equal(old.comparison.current.key, "2026-01");
assert.equal(old.comparison.previous.key, "2025-12");
assert.equal(old.comparison.changePct, null, "No income in December means no percentage");
assertAllFinite(old);

// ---- expenses only -----------------------------------------------------
const expensesOnly = buildInsights([
  entry("2026-12-02", "expense", 900, "inventory"),
  entry("2026-12-03", "expense", 100, "transport"),
], { todayIso: today });
assert.equal(expensesOnly.ratios.expensePct, null, "No income means no ratio");
assert.equal(expensesOnly.ratios.savingsPct, null);
assert.equal(expensesOnly.totals.surplus, -1000);
const expensesOnlyKpis = expensesOnly.kpis.map((item) => item.value);
assert.ok(expensesOnlyKpis.includes("No income recorded"), "The ratio cards must explain the missing income");
assert.equal(expensesOnly.topCategory.pct, 90);
assertAllFinite(expensesOnly);

// ---- category ranking and merging --------------------------------------
const manyCategories = buildInsights([
  entry("2026-12-01", "expense", 500, "rent"),
  entry("2026-12-02", "expense", 400, "salary"),
  entry("2026-12-03", "expense", 300, "inventory"),
  entry("2026-12-04", "expense", 200, "utilities"),
  entry("2026-12-05", "expense", 100, "transport"),
  entry("2026-12-06", "expense", 50, "other"),
  entry("2026-12-07", "expense", 25, "misc-one"),
  entry("2026-12-08", "expense", 25, "misc-two"),
], { todayIso: today });
assert.equal(manyCategories.categories.length, TOP_CATEGORIES + 1, "Five named slices plus one merged slice");
assert.equal(manyCategories.grossExpense, 1600);
const mergedOthers = manyCategories.categories.find((item) => item.key === "other");
assert.equal(mergedOthers.amount, 100, "Smaller categories merge into other (50 + 25 + 25)");
const pctSum = manyCategories.categories.reduce((sum, item) => sum + item.pct, 0);
assert.ok(Math.abs(pctSum - 100) < 0.001, `Category percentages must add up, got ${pctSum}`);
assert.deepEqual(
  manyCategories.categories.map((item) => item.amount),
  [500, 400, 300, 200, 100, 100],
  "Slices must be ordered biggest first, with the merged slice last",
);
const legend = categoryLegend(manyCategories);
assert.equal(legend.length, manyCategories.categories.length);
assert.ok(legend.every((row) => row.label && row.amountText.startsWith("৳") && row.pctText.endsWith("%")));
assert.deepEqual(legend.map((row) => row.color), manyCategories.categories.map((item) => item.color));
assert.equal(new Set(legend.map((row) => row.color)).size, legend.length, "Slice colours must be distinct");
assertAllFinite(manyCategories);

// a genuine "other" row already in the top five keeps its own amount plus the tail
const otherInTop = buildInsights([
  entry("2026-12-01", "expense", 900, "rent"),
  entry("2026-12-02", "expense", 800, "salary"),
  entry("2026-12-03", "expense", 700, "inventory"),
  entry("2026-12-04", "expense", 600, "utilities"),
  entry("2026-12-05", "expense", 500, "other"),
  entry("2026-12-06", "expense", 40, "misc"),
], { todayIso: today });
assert.equal(otherInTop.categories.length, TOP_CATEGORIES);
assert.equal(otherInTop.categories.find((item) => item.key === "other").amount, 540);
assert.equal(otherInTop.categories[4].key, "other", "The merged slice sorts by its combined amount");
assertAllFinite(otherInTop);

// ---- month over month comparison ---------------------------------------
const compared = buildInsights([
  entry("2026-10-05", "income", 10000),
  entry("2026-10-06", "expense", 4000, "inventory"),
  entry("2026-11-05", "income", 15000),
  entry("2026-11-06", "expense", 5000, "inventory"),
  entry("2026-12-02", "income", 3000),
], { todayIso: today });
assert.equal(compared.comparison.current.key, "2026-11", "The running month must be skipped");
assert.equal(compared.comparison.previous.key, "2026-10");
assert.equal(compared.comparison.changePct, 50, "(15000 - 10000) / 10000 = +50%");
const changeKpi = compared.kpis.find((item) => item.key === "month-change");
assert.ok(changeKpi, "A month comparison card must exist");
assert.equal(changeKpi.tone, "good");
assert.match(changeKpi.note, /50%/, "The note must state the change");

const declined = buildInsights([
  entry("2026-10-05", "income", 20000),
  entry("2026-11-05", "income", 10000),
], { todayIso: today });
assert.equal(declined.comparison.changePct, -50);
assert.equal(declined.kpis.find((item) => item.key === "month-change").tone, "warn");

// ---- KPI list ----------------------------------------------------------
assert.deepEqual(
  model.kpis.map((item) => item.key),
  ["expense-ratio", "savings-rate", "top-category", "daily-income", "month-change"],
);
for (const kpi of model.kpis) {
  assert.ok(kpi.label.length > 0, "Every KPI needs a label");
  assert.ok(kpi.value.length > 0, "Every KPI needs a value");
  assert.ok(kpi.note.length > 0, "Every KPI needs an explanation");
  assert.ok(["good", "warn", "neutral"].includes(kpi.tone));
  if (kpi.barPct !== null) {
    assert.ok(kpi.barPct >= 0 && kpi.barPct <= 100, "Bars must stay within 0-100%");
  }
}
assert.equal(model.kpis[0].value, "40%");
assert.equal(model.kpis[1].value, "60%");
assert.match(model.kpis[3].value, /^৳ /, "Average daily income must be money");

// ---- charts ------------------------------------------------------------
const barSvg = barChartSvg(model);
assertCleanSvg(barSvg, "bar chart");
assert.equal((barSvg.match(/<rect /g) ?? []).length, 2 + MONTH_WINDOW * 2, "Two bars per month plus the legend swatches");
assert.equal((barSvg.match(/<title>/g) ?? []).length, MONTH_WINDOW, "Every month needs a tooltip");

const lineSvg = surplusLineSvg(model);
assertCleanSvg(lineSvg, "line chart");
assert.equal((lineSvg.match(/<circle /g) ?? []).length, MONTH_WINDOW, "One point per month");
assert.match(lineSvg, /<polyline /);

const donutSvgText = donutSvg(manyCategories);
assertCleanSvg(donutSvgText, "donut");
assert.equal((donutSvgText.match(/<circle /g) ?? []).length, manyCategories.categories.length);
assert.match(donutSvgText, /stroke-dasharray/);
const singleSlice = donutSvg(model);
assertCleanSvg(singleSlice, "single slice donut");
assert.equal((singleSlice.match(/<circle /g) ?? []).length, 1, "One category is one full ring");

// a chart with all-negative months must still be finite
const negative = buildInsights([
  entry("2026-11-01", "expense", 5000, "rent"),
  entry("2026-12-01", "expense", 3000, "rent"),
], { todayIso: today });
assertCleanSvg(surplusLineSvg(negative), "negative line chart");
assertCleanSvg(barChartSvg(negative), "negative bar chart");
assertAllFinite(negative);

// ---- tables and summaries ---------------------------------------------
const monthlyRows = monthlyTableRows(model);
assert.equal(monthlyRows.length, MONTH_WINDOW);
assert.equal(monthlyRows[0][0], model.months[0].longLabel);
assert.match(monthlyRows[0][2], /^৳ /);
assert.equal(monthlyRows[1][1], "No records");
assert.equal(categoryTableRows(model).length, model.categories.length);
assert.deepEqual(categoryTableRows(model)[0].slice(1), ["৳ 6,000", "100%"]);
assert.match(chartSummary(model), /Income and expenses by month\./);
assert.match(lineSummary(model), /Cash surplus by month\./);
assert.match(donutSummary(manyCategories), /Share of expenses by category\./);

// ---- scope text -------------------------------------------------------
const { scopeText } = await import("../src/insights.js");
const scope = scopeText(model, "Based on the records saved on this device.");
assert.match(scope, /Based on the records saved on this device\./);
assert.match(scope, /3 transactions/);
assert.match(scope, /1 older transactions are outside this window\./);
assert.ok(!scopeText(empty, "Based on the records saved on this device."), "No scope text without data");

// ---- large book -------------------------------------------------------
const bigBook = [];
for (let index = 0; index < 400; index += 1) {
  const day = String((index % 28) + 1).padStart(2, "0");
  const month = String((index % 6) + 7).padStart(2, "0");
  bigBook.push(entry(`2026-${month}-${day}`, index % 3 === 0 ? "expense" : "income", 500 + index, index % 3 === 0 ? "inventory" : "sales"));
}
const bigModel = buildInsights(bigBook, { todayIso: today });
assertAllFinite(bigModel);
assert.equal(bigModel.totals.entries, bigBook.length);
assert.equal(bigModel.sparse, false);
assertCleanSvg(barChartSvg(bigModel), "large book bar chart");

// ---- copy coverage -----------------------------------------------------
// Bengali is the default language, so every string the module asks for must
// exist, otherwise the screen would silently fall back to English.
const insightsSource = await readFile(new URL("../src/insights.js", import.meta.url), "utf8");
const askedKeys = new Set(
  [...insightsSource.matchAll(/\bt\("((?:[^"\\]|\\.)*)"/g)].map((match) => match[1]),
);
assert.ok(askedKeys.size > 20, `Expected the module to ask for its copy through the translator, found ${askedKeys.size}`);
const missingCopy = [...askedKeys].filter((key) => !i18n.translations[key]);
assert.deepEqual(missingCopy, [], `Missing Bengali copy for: ${missingCopy.join(" | ")}`);

i18n.setLanguage("bn");
const BENGALI = /[\u0980-\u09ff]/;
const bengaliModel = buildInsights(windowRows, { todayIso: today });
assert.match(bengaliModel.kpis[0].value, /[\u09e6-\u09ef]/, "Percentages must use Bengali digits by default");
assert.match(bengaliModel.kpis[3].value, /৳ [\u09e6-\u09ef]/, "Money must use Bengali digits by default");
assert.ok(bengaliModel.kpis.every((kpi) => BENGALI.test(kpi.label)), "Every KPI label must be translated");
assert.ok(bengaliModel.kpis.every((kpi) => BENGALI.test(kpi.note)), "Every KPI note must be translated");
assert.ok(BENGALI.test(barChartSvg(bengaliModel)), "Chart labels must be translated");
assert.ok(BENGALI.test(scopeText(bengaliModel, "Based on the records saved on this device.")));
i18n.setLanguage("en");

console.log("PASS Insights use only the owner's own valid rows and never invent data");
console.log("PASS Six-month window, month buckets and stale-window fallback are correct");
console.log("PASS Percentages, category ranking, merging and month comparison are correct");
console.log("PASS Charts, tables and summaries stay finite, labelled and escape-free");
