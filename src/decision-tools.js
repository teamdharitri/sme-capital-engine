import { summarize } from "./scores.js";
import { simulateLoan } from "./loan-simulator.js";
import { t, setText, number, getLanguage } from "./i18n.js";
import { buildBusinessPassport, passportRows, passportProductRows, passportToHtml } from "./business-passport.js";
import { trustScore, fieldWarnings } from "./trust-score.js";

const FIELDS = {
  principal: "simPrincipal", annualRate: "simAnnualRate", months: "simMonths",
  monthlyInflow: "simInflow", monthlyOutflow: "simOutflow",
  existingInstallments: "simExisting", openingCash: "simOpening",
  salesDropPct: "simSalesDrop", costRisePct: "simCostRise",
};
const SCENARIOS = {
  baseline: "Your assumptions", sales_drop: "Lower collections", cost_rise: "Higher costs",
  combined: "Both stresses", smaller_loan: "Both stresses, half the loan",
};

export function initDecisionTools({ getLedger, getProfile, getProducts, getApplicant, today }) {
  const $ = (id) => document.getElementById(id);
  const money = (value) => `৳ ${number(Math.round(value))}`;
  let simulation = null;
  let calculated = false;
  let passportVisible = false;
  let pendingFieldWarnings = {};
  let trustSummary = null;

  function profileForTrust() {
    const base = getProfile() || {};
    const monthsRaw = Number($("businessMonths")?.value);
    return {
      ...base,
      businessMonths: Number.isFinite(monthsRaw) ? monthsRaw : undefined,
    };
  }

  function readSimulatorInputs() {
    const input = {};
    for (const [key, id] of Object.entries(FIELDS)) {
      const text = $(id).value.trim();
      input[key] = text === "" ? NaN : Number(text);
    }
    return input;
  }

  function clearFieldWarning(id) {
    const label = $(id)?.closest?.("label");
    if (!label || typeof label.querySelector !== "function") return;
    const existing = label.querySelector(".field-warn");
    if (existing && typeof existing.remove === "function") existing.remove();
  }

  function paintFieldWarnings(warnings) {
    if (!warnings) warnings = {};
    for (const id of Object.keys(FIELDS)) clearFieldWarning(id);
    for (const [id, info] of Object.entries(warnings)) {
      const input = $(id);
      if (!input) continue;
      const label = input.closest && input.closest("label");
      if (!label || !label.appendChild) continue;
      const badge = document.createElement("small");
      const kind = info.kind || "info";
      badge.className = `field-warn warn-${kind}`;
      badge.textContent = info.message || "";
      label.appendChild(badge);
    }
  }

  function renderTrust() {
    const ledger = getLedger();
    const summary = ledger.length ? summarize(ledger) : null;
    const inputs = readSimulatorInputs();
    trustSummary = trustScore(inputs, summary, profileForTrust());
    pendingFieldWarnings = fieldWarnings(inputs, summary, profileForTrust());

    const card = $("simTrustCard");
    if (!card) return;
    card.hidden = false;
    $("simTrustNumber").textContent = String(trustSummary.score);
    const levelEl = $("simTrustLevel");
    levelEl.className = `trust-card-level lvl-${trustSummary.level}`;
    if (!trustSummary.canSimulate) {
      levelEl.textContent = t("Locked — record at least 30 days of income & expenses first");
    } else if (trustSummary.level === "strong") {
      levelEl.textContent = t("Strong — lenders will likely take this seriously");
    } else if (trustSummary.level === "fair") {
      levelEl.textContent = t("Fair — a few gaps you can close before applying");
    } else {
      levelEl.textContent = t("Needs work — apply the suggestions, then borrow");
    }

    const issueList = $("simTrustIssues");
    issueList.replaceChildren();
    for (const issue of trustSummary.issues) {
      const li = document.createElement("li");
      const sev = ["ok", "info", "warning", "danger"].includes(issue.severity)
        ? issue.severity : "info";
      li.className = `sev-${sev}`;
      li.textContent = issue.message || "";
      issueList.appendChild(li);
    }
    if (!trustSummary.issues.length) {
      const li = document.createElement("li");
      li.className = "sev-ok";
      li.textContent = trustSummary.canSimulate
        ? t("Trust ledger check passes.")
        : t("Build the trust score by recording at least 30 days and 5 entries in your ledger.");
      issueList.appendChild(li);
    }

    const ledgerEl = $("simTrustLedger");
    if (trustSummary.ledger && Number.isFinite(trustSummary.ledger.income)) {
      ledgerEl.textContent = t(
        "Trust ledger check: ledger average monthly income is around ৳{income}; outflow ৳{expense}; profit ৳{profit}.",
        {
          income: number(Math.round(trustSummary.ledger.income)),
          expense: number(Math.round(trustSummary.ledger.expense)),
          profit: number(Math.round(trustSummary.ledger.profit)),
        },
      );
    } else {
      ledgerEl.textContent = "";
    }

    paintFieldWarnings(pendingFieldWarnings);

    const btn = $("simCalculate");
    if (btn) {
      const validNumber = (v) => Number.isFinite(v) && v >= 0;
      const simOk = validNumber(inputs.monthlyInflow) && inputs.monthlyInflow > 0;
      btn.disabled = !(trustSummary.canSimulate && simOk);
      btn.title = btn.disabled ? t("Calculator is locked while your trust score is below the threshold. {message}",
        { message: levelEl.textContent }) : "";
    }
  }

  function renderSimulation() {
    $("simResults").replaceChildren();
    if (!simulation) return;
    const table = document.createElement("table");
    table.setAttribute("role", "table");
    const caption = document.createElement("caption");
    caption.textContent = t("Illustrative scenarios over {months} months. Annual rate {rate}%; term {term} months; collections fall {drop}%; costs rise {rise}%.", {
      months: number(simulation.horizonMonths), rate: number(simulation.input.annualRate),
      term: number(simulation.input.months), drop: number(simulation.input.salesDropPct),
      rise: number(simulation.input.costRisePct),
    });
    table.appendChild(caption);
    const head = document.createElement("thead");
    head.setAttribute("role", "rowgroup");
    const header = document.createElement("tr");
    header.setAttribute("role", "row");
    const headings = ["Scenario", "New monthly instalment", "Monthly remaining cash", "Closing cash"];
    for (const key of headings) {
      const cell = document.createElement("th");
      cell.scope = "col";
      cell.setAttribute("role", "columnheader");
      cell.textContent = t(key);
      header.appendChild(cell);
    }
    head.appendChild(header);
    table.appendChild(head);
    const body = document.createElement("tbody");
    body.setAttribute("role", "rowgroup");
    for (const scenario of simulation.scenarios) {
      const row = document.createElement("tr");
      row.setAttribute("role", "row");
      const title = document.createElement("th");
      title.scope = "row";
      title.setAttribute("role", "rowheader");
      title.textContent = t(SCENARIOS[scenario.key]);
      row.appendChild(title);
      for (const [index, value] of [scenario.installment, scenario.monthlyRemaining, scenario.closingCash].entries()) {
        const cell = document.createElement("td");
        cell.setAttribute("role", "cell");
        cell.setAttribute("data-label", t(headings[index + 1]));
        cell.textContent = money(value);
        if (value < 0) cell.className = "negative-cash";
        row.appendChild(cell);
      }
      body.appendChild(row);
    }
    table.appendChild(body);
    $("simResults").appendChild(table);
    const combined = simulation.scenarios.find((scenario) => scenario.key === "combined");
    setText($("simStatus"), combined.firstNegativeMonth === null
      ? "No month-end cash deficit in this illustration. This is not a guarantee of affordability."
      : "Under both stresses, month-end cash first becomes negative in month {month}.",
    { month: number(combined.firstNegativeMonth) });
    $("simStatus").className = combined.firstNegativeMonth ? "error" : "muted";
  }

  function calculate() {
    const input = readSimulatorInputs();
    try {
      simulation = simulateLoan(input);
      renderSimulation();
      return true;
    } catch {
      simulation = null;
      $("simResults").replaceChildren();
      setText($("simStatus"), "Complete all simulator fields with valid numbers. Enter 0 where appropriate.");
      $("simStatus").className = "error";
      return false;
    }
  }
  $("simForm").addEventListener("submit", (event) => {
    event.preventDefault();
    calculated = true;
    renderTrust();
    calculate();
  });
  for (const id of Object.values(FIELDS)) {
    $(id).addEventListener("input", () => {
      renderSliders();
      renderTrust();
      if (calculated) calculate();
    });
  }
  function renderSliders() {
    $("simSalesDropValue").textContent = `${number(Number($("simSalesDrop").value))}%`;
    $("simCostRiseValue").textContent = `${number(Number($("simCostRise").value))}%`;
  }
  renderSliders();
  const businessMonthsEl = $("businessMonths");
  if (businessMonthsEl) {
    businessMonthsEl.addEventListener("input", () => {
      renderTrust();
      if (passportVisible) renderPassport();
    });
  }
  renderTrust();
  $("simUseRecords").addEventListener("click", () => {
    const entries = getLedger();
    const s = summarize(entries);
    if (!Number.isFinite(s.spanDays) || !Number.isFinite(s.income) || !Number.isFinite(s.expense) ||
        s.spanDays < 30 || s.entries < 5) {
      setText($("simStatus"), "At least 30 days and 5 recorded entries are needed to copy a monthly average. You may enter your own assumptions.");
      return;
    }
    const days = Math.max(30, s.spanDays);
    $("simInflow").value = String(Math.round(s.income * 30 / days));
    $("simOutflow").value = String(Math.round(s.expense * 30 / days));
    setText($("simRecordsNote"), "Copied 30-day averages from {days} calendar days of records, including days without entries. Verify missing records; exclude debt payments already entered before adding them again.",
      { days: number(s.spanDays) });
    renderTrust();
    if (calculated) calculate();
  });
  function currentPassport() {
    return buildBusinessPassport({
      ledger: getLedger(), profile: getProfile(), products: getProducts(),
      applicant: getApplicant(), generatedOn: today(), language: getLanguage(),
    });
  }
  function textNode(parent, tag, value) {
    const node = document.createElement(tag);
    node.textContent = value;
    parent.appendChild(node);
    return node;
  }
  function clearPassport() {
    $("passportPreview").replaceChildren();
    $("passportDownloads").hidden = true;
  }
  function renderPassport() {
    clearPassport();
    try {
      const passport = currentPassport();
      const box = $("passportPreview");
      textNode(box, "h3", t("Business and records"));
      const list = document.createElement("dl");
      list.className = "passport-facts";
      for (const [key, value] of passportRows(passport)) {
        textNode(list, "dt", t(key));
        textNode(list, "dd", value);
      }
      box.appendChild(list);
      textNode(box, "h3", t("Published loan checks"));
      const statuses = { met: "Declared requirement met", missing: "Missing", unknown: "Not published", not_met: "Requirement not met" };
      for (const product of passport.loanChecks) {
        const card = document.createElement("article");
        card.className = "passport-product";
        textNode(card, "h4", product.name);
        textNode(card, "p", product.provider);
        const checks = document.createElement("ul");
        for (const check of product.checks) {
          textNode(checks, "li", `${t(check.key)}: ${t(statuses[check.status])}`);
        }
        card.appendChild(checks);
        const requirements = document.createElement("dl");
        requirements.className = "passport-facts";
        for (const [key, value] of passportProductRows(passport, product)) {
          textNode(requirements, "dt", t(key));
          textNode(requirements, "dd", value);
        }
        card.appendChild(requirements);
        textNode(card, "p", t("Source review date") + ": " + (product.reviewedOn ?? t("Not published")));
        if (product.sourceUrl) {
          const link = textNode(card, "a", t("Official page"));
          link.href = product.sourceUrl;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
        }
        box.appendChild(card);
      }
      textNode(box, "h3", t("Next steps"));
      textNode(box, "p", t("Review missing or unmet items above and confirm all unknown requirements with the lender."));
      textNode(box, "p", t("Keep complete dated cash records and prepare the lender's current document checklist."));
      for (const note of passport.limitations) textNode(box, "p", t(note));
      $("passportDownloads").hidden = false;
      setText($("passportStatus"), "Passport ready. Review it before downloading; files include self-reported business and application details.");
      $("passportStatus").className = "muted";
      return passport;
    } catch (error) {
      setText($("passportStatus"), error.message);
      $("passportStatus").className = "error";
      return null;
    }
  }
  $("passportBuild").addEventListener("click", () => {
    passportVisible = true;
    renderPassport();
  });
  for (const id of ["loanAmount", "businessMonths", "applicantAge", "hasTradeLicense"]) {
    $(id).addEventListener(id === "hasTradeLicense" ? "change" : "input", () => {
      if (passportVisible) renderPassport();
    });
  }
  function downloadPassport(format) {
    // Rebuild from the current account rather than exporting an old preview.
    const passport = renderPassport();
    if (!passport || !window.confirm(t(
      "Download your self-reported business passport? It contains owner/business names, financial totals and loan-application details. The downloaded file is not encrypted. Keep it private."
    ))) return;
    const type = format === "html" ? "text/html;charset=utf-8" : "application/json;charset=utf-8";
    const content = format === "html" ? passportToHtml(passport) : JSON.stringify(passport, null, 2);
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `sme-business-passport-${passport.generatedOn}.${format}`;
    document.body.appendChild(link);
    try { link.click(); } finally {
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    setText($("passportStatus"), "Passport download requested. No data was sent to a server.");
  }
  $("passportHtml").addEventListener("click", () => downloadPassport("html"));
  $("passportJson").addEventListener("click", () => downloadPassport("json"));
  return {
    refresh() {
      renderSliders();
      renderTrust();
      if (calculated) calculate();
      if (passportVisible) renderPassport();
    },
    reset() {
      simulation = null;
      calculated = false;
      const defaults = { simPrincipal: "100000", simAnnualRate: "12", simMonths: "12", simSalesDrop: "20", simCostRise: "10" };
      for (const id of Object.values(FIELDS)) $(id).value = defaults[id] ?? "";
      $("loanAmount").value = "100000";
      $("businessMonths").value = "";
      $("applicantAge").value = "";
      $("hasTradeLicense").checked = false;
      renderSliders();
      $("simResults").replaceChildren();
      setText($("simStatus"), "");
      setText($("simRecordsNote"), "");
      passportVisible = false;
      clearPassport();
      setText($("passportStatus"), "");
      renderTrust();
      const card = $("simTrustCard");
      if (card) card.hidden = true;
    },
    getSimulation: () => simulation,
  };
}
