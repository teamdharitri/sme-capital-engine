import { normalizeBusinessProfile } from "./business-profile.js";
import { summarize } from "./scores.js";
import { translations } from "./i18n.js";

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function optionalNumber(value, min, max, integer = false) {
  if (value === null || value === undefined || value === "") return null;
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max &&
    (!integer || Number.isInteger(value)) ? value : null;
}

function safeSource(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

export function buildBusinessPassport({ ledger, profile, products, applicant = {}, generatedOn, language = "bn" }) {
  const business = normalizeBusinessProfile(profile);
  if (!business) throw new TypeError("Save a valid business profile before creating a passport.");
  if (!validDate(generatedOn) || !Array.isArray(ledger) || !ledger.length) {
    throw new TypeError("Save at least one valid transaction before creating a passport.");
  }
  const rows = ledger.map((entry) => {
    if (!entry || !["income", "expense"].includes(entry.type) ||
        typeof entry.amount !== "number" || !Number.isFinite(entry.amount) || entry.amount <= 0 ||
        !validDate(entry.date) || entry.date > generatedOn) {
      throw new TypeError("Check invalid or future-dated entries before creating a passport.");
    }
    // Never export transaction descriptions or account identifiers.
    return { type: entry.type, amount: entry.amount, date: entry.date, category: entry.category };
  });
  const summary = summarize(rows);
  if (![summary.income, summary.expense, summary.profit].every(Number.isFinite)) {
    throw new TypeError("Check invalid or future-dated entries before creating a passport.");
  }
  const amount = optionalNumber(applicant.amount, 1, 1e9);
  const months = optionalNumber(applicant.businessMonths, 0, 1200, true);
  const age = optionalNumber(applicant.age, 18, 100, true);
  const license = typeof applicant.hasTradeLicense === "boolean" ? applicant.hasTradeLicense : null;
  const dates = rows.map((entry) => entry.date).sort();
  const check = (key, value, known, fits) => ({
    key, status: !known ? "unknown" : value === null ? "missing" : fits ? "met" : "not_met",
  });
  const loanChecks = products.filter((product) => !product.isDemo).map((product) => ({
    name: product.name,
    provider: product.provider,
    sourceUrl: safeSource(product.sourceUrl),
    reviewedOn: validDate(product.verifiedOn) ? product.verifiedOn : null,
    requirements: {
      minAmount: product.minAmount ?? null, maxAmount: product.maxAmount ?? null,
      minBusinessMonths: product.minBusinessMonths ?? null,
      applicantAgeMin: product.applicantAgeMin ?? null, applicantAgeMax: product.applicantAgeMax ?? null,
      requiresTradeLicense: product.requiresTradeLicense ?? null,
      interestRate: product.interestRate ?? null,
    },
    checks: [
      check("Loan amount", amount, product.minAmount != null || product.maxAmount != null,
        (product.minAmount == null || amount >= product.minAmount) && (product.maxAmount == null || amount <= product.maxAmount)),
      check("Business age", months, product.minBusinessMonths != null, months >= product.minBusinessMonths),
      check("Applicant age", age, product.applicantAgeMin != null || product.applicantAgeMax != null,
        (product.applicantAgeMin == null || age >= product.applicantAgeMin) && (product.applicantAgeMax == null || age <= product.applicantAgeMax)),
      check("Trade license", license, product.requiresTradeLicense != null, !product.requiresTradeLicense || license === true),
    ],
  }));
  return {
    schemaVersion: 1, language: language === "en" ? "en" : "bn", generatedOn,
    business: { businessName: business.businessName, ownerName: business.ownerName, businessType: business.businessType },
    records: {
      from: dates[0], to: dates.at(-1), calendarDays: summary.spanDays, entries: summary.entries,
      income: summary.income, expense: summary.expense, cashSurplus: summary.profit,
    },
    applicant: { amount, businessMonths: months, age, hasTradeLicense: license },
    loanChecks,
    limitations: [
      "Self-reported information, not independently verified. This is not a bank certificate, credit score or loan approval.",
      "Cash surplus is recorded receipts minus payments, not accounting profit or the current bank balance. Historical entries may need review.",
      "Unpaid dues, assets, liabilities and loan principal are not fully tracked. The report does not prove completeness, authenticity or repayment capacity.",
      "Published requirements may have changed. Unknown conditions must be confirmed with the lender; demo products are excluded.",
    ],
  };
}

export function passportText(passport, key, values = {}) {
  const template = passport.language === "bn" ? translations[key] ?? key : key;
  return template.replace(/\{(\w+)\}/g, (match, name) => String(values[name] ?? match));
}

export function passportRows(passport) {
  const locale = passport.language === "bn" ? "bn-BD" : "en-BD";
  const numeric = (value) => value.toLocaleString(locale, { maximumFractionDigits: 2 });
  const money = (value) => `৳ ${numeric(value)}`;
  return [
    ["Shop or business name", passport.business.businessName],
    ["Owner's name", passport.business.ownerName],
    ["Type of business", passport.business.businessType],
    ["Report date", passport.generatedOn],
    ["Record period", `${passport.records.from} – ${passport.records.to}`],
    ["Calendar days covered", numeric(passport.records.calendarDays)],
    ["Recorded entries", numeric(passport.records.entries)],
    ["Total income", money(passport.records.income)],
    ["Total expenses", money(passport.records.expense)],
    ["Cash surplus", money(passport.records.cashSurplus)],
    ["Loan amount", passport.applicant.amount === null ? passportText(passport, "Missing") : money(passport.applicant.amount)],
  ];
}

export function passportProductRows(passport, product) {
  const numeric = (value) => value == null ? passportText(passport, "Not published") :
    Number(value).toLocaleString(passport.language === "bn" ? "bn-BD" : "en-BD");
  const r = product.requirements;
  return [
    ["Minimum loan (৳)", numeric(r.minAmount)], ["Maximum loan (৳)", numeric(r.maxAmount)],
    ["Minimum business age (months)", numeric(r.minBusinessMonths)],
    ["Minimum applicant age", numeric(r.applicantAgeMin)], ["Maximum applicant age", numeric(r.applicantAgeMax)],
    ["Trade license", r.requiresTradeLicense == null ? passportText(passport, "Not published") : passportText(passport, r.requiresTradeLicense ? "Required" : "Not required")],
    ["Interest rate", r.interestRate == null ? passportText(passport, "Not published") : String(r.interestRate)],
  ];
}

export function passportToHtml(passport) {
  const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
  const text = (key, values) => escape(passportText(passport, key, values));
  const statuses = { met: "Declared requirement met", missing: "Missing", unknown: "Not published", not_met: "Requirement not met" };
  const rows = passportRows(passport).map(([key, value]) =>
    `<tr><th scope="row">${text(key)}</th><td>${escape(value)}</td></tr>`).join("");
  const products = passport.loanChecks.map((product) =>
    `<section><h3>${escape(product.name)}</h3><p>${escape(product.provider)}</p><ul>${product.checks.map((check) =>
      `<li>${text(check.key)}: ${text(statuses[check.status])}</li>`).join("")}</ul><dl>${passportProductRows(passport, product).map(([key, value]) => `<dt>${text(key)}</dt><dd>${escape(value)}</dd>`).join("")}</dl><p>${text("Source review date")}: ${escape(product.reviewedOn ?? passportText(passport, "Not published"))}</p>${product.sourceUrl ? `<a href="${escape(product.sourceUrl)}" rel="noopener noreferrer">${text("Official page")}</a>` : ""}</section>`).join("");
  return `<!doctype html><html lang="${passport.language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>${text("Business readiness passport")}</title><style>body{font-family:"Nirmala UI",system-ui,sans-serif;color:#233e34;max-width:850px;margin:auto;padding:32px;line-height:1.75}header{border-bottom:3px solid #174e3b}h1{font-size:28px}h2{font-size:21px}h3{font-size:18px}table{border-collapse:collapse;width:100%}th,td{text-align:left;border-bottom:1px solid #ddd;padding:10px;overflow-wrap:anywhere}section{border:1px solid #ddd;border-radius:12px;padding:18px;margin:16px 0;break-inside:avoid}li,p{overflow-wrap:anywhere}a{color:#174e3b}.notice{background:#fff6df;padding:16px}footer{font-size:12px;color:#465e4d}@media print{body{padding:0;margin:0;max-width:none}a{overflow-wrap:anywhere}a:after{content:" (" attr(href) ")"}}</style></head><body><header><p>SME Capital Engine</p><h1>${text("Business readiness passport")}</h1><p>${text("Self-reported information, not independently verified. This is not a bank certificate, credit score or loan approval.")}</p></header><h2>${text("Business and records")}</h2><table>${rows}</table><h2>${text("Published loan checks")}</h2>${products}<h2>${text("Next steps")}</h2><ul><li>${text("Review missing or unmet items above and confirm all unknown requirements with the lender.")}</li><li>${text("Keep complete dated cash records and prepare the lender's current document checklist.")}</li></ul><div class="notice"><h2>${text("Limits of this report")}</h2><ul>${passport.limitations.map((key) => `<li>${text(key)}</li>`).join("")}</ul></div><footer><p>${text("Generated locally. Phone, address, transaction notes and account identifiers are not included. Protect downloaded files; they are not encrypted.")}</p><p>${text("Open this HTML file in a browser and use Print / Save as PDF if needed.")}</p></footer></body></html>`;
}
