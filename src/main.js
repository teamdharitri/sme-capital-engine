import "./style.css";
import {
  initDeviceModel,
  parseTransaction,
  explainFinances,
  CATEGORIES,
} from "./ai.js";
import {
  summarize,
  hasEnoughData,
  healthScore,
  loanReadiness,
  cloudSummary,
} from "./scores.js";
import { LOAN_PRODUCTS } from "./loan-products.js";

const STORAGE_KEY = "sme-ledger-v1";
const $ = (id) => document.getElementById(id);

let ledger = loadLedger();

function loadLedger() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveLedger() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ledger));
  } catch (e) {
    console.error("Could not save ledger", e);
  }
}

const money = (n) => "৳ " + Math.round(n).toLocaleString("en-US");

// Local date (not UTC), so the date is correct in Bangladesh
function localDate(daysAgo = 0) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// Demo data: about 45 days of a small shop's transactions
function makeSampleData() {
  const rows = [];
  let id = Date.now();
  const add = (daysAgo, type, category, amount, note) =>
    rows.push({ id: id++, date: localDate(daysAgo), type, category, amount, note });

  for (let d = 44; d >= 0; d--) {
    if (d % 7 !== 0) add(d, "income", "sales", 2200 + ((d * 137) % 1800), "Daily sales");
    if (d % 3 === 0) add(d, "expense", "inventory", 1200 + ((d * 91) % 900), "Stock purchase");
    if (d % 15 === 5) add(d, "expense", "transport", 400 + ((d * 53) % 300), "Delivery");
  }
  add(40, "expense", "rent", 12000, "Shop rent");
  add(10, "expense", "rent", 12000, "Shop rent");
  add(38, "expense", "salary", 15000, "Staff salary");
  add(8, "expense", "salary", 15000, "Staff salary");
  add(35, "expense", "utilities", 2500, "Electricity");
  add(5, "expense", "utilities", 2700, "Electricity");
  return rows;
}

// Fill the category dropdown
for (const c of CATEGORIES) {
  const opt = document.createElement("option");
  opt.value = c;
  opt.textContent = c;
  $("cCategory").appendChild(opt);
}

function setBadge(source) {
  const badge = $("badge");
  badge.className = "badge";
  if (source === "on_device") {
    badge.textContent = "On-device AI (private)";
    badge.classList.add("device");
  } else if (source === "in_cloud") {
    badge.textContent = "Cloud AI";
    badge.classList.add("cloud");
  } else {
    badge.textContent = "AI: idle";
  }
}

function setMessage(text, isError = false) {
  const el = $("message");
  el.textContent = text;
  el.className = isError ? "error" : "muted";
}

function showConfirm(entry, note) {
  $("cType").value = entry.type;
  $("cCategory").value = entry.category;
  $("cAmount").value = entry.amount || "";
  $("cNote").value = note || "";
  $("confirm").classList.remove("hidden");
}

function hideConfirm() {
  $("confirm").classList.add("hidden");
}

// Safe rendering of the AI advice (no innerHTML)
function appendInline(parent, text) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  for (const p of parts) {
    if (p.startsWith("**") && p.endsWith("**") && p.length > 4) {
      const s = document.createElement("strong");
      s.textContent = p.slice(2, -2);
      parent.appendChild(s);
    } else if (p) {
      parent.appendChild(document.createTextNode(p));
    }
  }
}

function renderAdvice(el, text) {
  el.replaceChildren();
  let ul = null;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) {
      ul = null;
      continue;
    }
    const m = line.match(/^(?:[-*•]|\d+[.)])\s+(.*)$/);
    if (m) {
      if (!ul) {
        ul = document.createElement("ul");
        el.appendChild(ul);
      }
      const li = document.createElement("li");
      appendInline(li, m[1]);
      ul.appendChild(li);
    } else {
      ul = null;
      const p = document.createElement("p");
      appendInline(p, line);
      el.appendChild(p);
    }
  }
}

function currentScores() {
  const s = summarize(ledger);
  const health = healthScore(s);
  const loanAmount = Number($("loanAmount").value) || 0;
  const loan = loanReadiness(s, health, loanAmount);
  return { s, health, loan, loanAmount };
}

function renderScores() {
  const { s, health, loan, loanAmount } = currentScores();
  if (!hasEnoughData(s)) {
    $("healthVal").textContent = "–";
    $("healthLevel").textContent = "";
    $("loanVal").textContent = "–";
    $("loanLevel").textContent = "";
    $("scoreNote").textContent =
      "Add at least 5 transactions (with some income) to see your scores, or load the sample data.";
    return;
  }
  $("healthVal").textContent = Math.round(health.score) + " / 100";
  $("healthLevel").textContent = health.level;
  $("loanVal").textContent = Math.round(loan.score) + " / 100";
  $("loanLevel").textContent = loan.level;
  $("scoreNote").textContent =
    "Indicative scores from a simple formula, not a bank's credit decision. Assumes a 12% yearly rate over 12 months for " +
    money(loanAmount) +
    " (about " +
    money(loan.installment) +
    " per month). Estimated monthly profit: " +
    money(s.monthlyProfit) +
    ".";
}

function render() {
  const s = summarize(ledger);
  $("tIncome").textContent = money(s.income);
  $("tExpense").textContent = money(s.expense);
  $("tProfit").textContent = money(s.profit);
  renderScores();

  const list = $("list");
  list.replaceChildren();

  if (ledger.length === 0) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "No transactions yet.";
    list.appendChild(empty);
    return;
  }

    for (const e of [...ledger].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)) {
    const item = document.createElement("div");
    item.className = "item";

    const info = document.createElement("div");
    info.className = "info";
    const title = document.createElement("span");
    title.textContent = e.category + " · " + e.date;
    info.appendChild(title);
    if (e.note) {
      const note = document.createElement("span");
      note.className = "note";
      note.textContent = e.note;
      info.appendChild(note);
    }

    const amount = document.createElement("span");
    amount.className = "amount " + e.type;
    amount.textContent = (e.type === "income" ? "+ " : "- ") + money(e.amount);

    const del = document.createElement("button");
    del.className = "del";
    del.textContent = "Delete";
    del.addEventListener("click", () => {
      ledger = ledger.filter((x) => x.id !== e.id);
      saveLedger();
      render();
    });

    item.append(info, amount, del);
    list.appendChild(item);
  }
}

// Enable the on-device model (needs a user click)
$("enable").addEventListener("click", () => {
  try {
    const result = initDeviceModel((p) => {
      $("status").textContent = "Downloading model: " + p;
    });
    if (result && typeof result.then === "function") {
      result
        .then(() => ($("status").textContent = "On-device AI is ready."))
        .catch((e) => ($("status").textContent = "Error: " + e.message));
    } else {
      $("status").textContent = "On-device AI requested.";
    }
  } catch (e) {
    $("status").textContent = "Error: " + e.message;
  }
});

// Add a transaction with AI (runs on the device when possible)
$("addAi").addEventListener("click", async () => {
  const text = $("text").value.trim();
  if (!text) {
    setMessage("Please write a transaction first.", true);
    return;
  }
  const agreed = window.confirm(
  "AI প্রথমে আপনার ডিভাইসে লেনদেনটি বোঝার চেষ্টা করবে। " +
  "তা সম্ভব না হলে আপনার লেখা সম্পূর্ণ লেনদেন ক্লাউড AI-তে পাঠানো হতে পারে। " +
  "আপনি কি এতে সম্মত? Cancel করলে কিছু পাঠানো হবে না; Add manually ব্যবহার করতে পারবেন।"
);

if (!agreed) {
  setMessage("AI ব্যবহার বাতিল হয়েছে। Add manually দিয়ে যোগ করতে পারেন।");
  return;
}

  $("addAi").disabled = true;
  setMessage("Reading your text...");
  try {
    const { entry, source } = await parseTransaction(text);
    setBadge(source);
    showConfirm(entry, text);
    setMessage("Please check the details and confirm.");
  } catch (e) {
    setMessage(e.message + " You can add it manually instead.", true);
  } finally {
    $("addAi").disabled = false;
  }
});

$("addManual").addEventListener("click", () => {
  showConfirm({ type: "expense", category: "other", amount: "" }, $("text").value.trim());
  setMessage("");
});

$("confirmBtn").addEventListener("click", () => {
  const amount = Number($("cAmount").value);
  if (!Number.isFinite(amount) || amount <= 0) {
    setMessage("Please enter a valid amount.", true);
    return;
  }
  ledger.push({
    id: Date.now(),
    date: localDate(0),
    type: $("cType").value,
    category: $("cCategory").value,
    amount,
    note: $("cNote").value.trim(),
  });
  saveLedger();
  render();
  hideConfirm();
  $("text").value = "";
  setMessage("Saved.");
});

$("cancelBtn").addEventListener("click", () => {
  hideConfirm();
  setMessage("");
});

$("loadSample").addEventListener("click", () => {
  if (ledger.length > 0 && !window.confirm("Replace your current ledger with sample data?")) {
    return;
  }
  ledger = makeSampleData();
  saveLedger();
  render();
  setMessage("Sample data loaded.");
});

$("clearAll").addEventListener("click", () => {
  if (!window.confirm("Delete all transactions?")) return;
  ledger = [];
  saveLedger();
  render();
  $("advice").replaceChildren();
  $("privacy").classList.add("hidden");
  setMessage("Ledger cleared.");
});

$("loanAmount").addEventListener("input", renderScores);

// Cloud advice on aggregated figures only
$("analyze").addEventListener("click", async () => {
  const { s, health, loan, loanAmount } = currentScores();
  if (!hasEnoughData(s)) {
    $("adviceStatus").textContent = "Add at least 5 transactions (with some income) first.";
    return;
  }
  const summary = cloudSummary(s, health, loan, loanAmount);
  $("analyze").disabled = true;
  $("adviceStatus").textContent = "Asking the cloud AI...";
  try {
    const { text, source } = await explainFinances(summary, $("lang").value);
    renderAdvice($("advice"), text);
    $("sentData").textContent = JSON.stringify(summary, null, 2);
    $("privacy").classList.remove("hidden");
    setBadge(source);
    $("adviceStatus").textContent = "";
  } catch (e) {
    $("adviceStatus").textContent = "Error: " + e.message;
  } finally {
    $("analyze").disabled = false;
  }
});

render();

// Checks published limits only; this is not credit approval.
function clearLoanMatches() {
  $("loanMatches").replaceChildren();
  $("loanMatchStatus").textContent = "";
}

function addText(parent, tag, text, className) {
  const el = document.createElement(tag);
  el.textContent = text;
  if (className) el.className = className;
  parent.appendChild(el);
  return el;
}

function checkApplicantAge(product, age) {
  if (product.applicantAgeMin === null) {
    return { status: "unknown", text: "আবেদনকারীর বয়সের শর্ত উৎসে প্রকাশিত নেই।" };
  }
  const range = `${product.applicantAgeMin}–${product.applicantAgeMax} বছর`;
  if (age === null) {
    return {
      status: "missing",
      text: `আবেদনকারীর বয়স ${range} হতে হবে; আপনার বয়স দেওয়া হয়নি।`,
    };
  }
  const ok = age >= product.applicantAgeMin && age <= product.applicantAgeMax;
  return { status: ok ? "met" : "failed", text: `আবেদনকারীর বয়স ${range} হতে হবে।` };
}

function checkTradeLicense(product, hasLicense) {
  if (product.requiresTradeLicense === null) {
    return { status: "unknown", text: "ট্রেড লাইসেন্সের শর্ত উৎসে প্রকাশিত নেই।" };
  }
  return {
    status: hasLicense ? "met" : "failed",
    text: "বৈধ ট্রেড লাইসেন্স প্রয়োজন।",
  };
}

const CHECK_LABELS = {
  met: "✓ পূরণ হয়েছে:",
  failed: "✗ পূরণ হয়নি:",
  missing: "? তথ্য দিন:",
  unknown: "–",
};

$("matchLoans").addEventListener("click", () => {
  clearLoanMatches();

  const amountText = $("loanAmount").value.trim();
  const ageText = $("businessMonths").value.trim();
  const applicantText = $("applicantAge").value.trim();
  const amount = Number(amountText);
  const months = Number(ageText);
  const applicantAge = applicantText === "" ? null : Number(applicantText);
  const hasLicense = $("hasTradeLicense").checked;

  if (!amountText || !Number.isFinite(amount) || amount <= 0) {
    $("loanMatchStatus").textContent =
      "Business health অংশে ঋণের সঠিক পরিমাণ লিখুন।";
    return;
  }

  if (!ageText || !Number.isInteger(months) || months < 0) {
    $("loanMatchStatus").textContent =
      "ব্যবসার বয়স পূর্ণ মাসে লিখুন, যেমন দুই বছর হলে 24।";
    return;
  }

  if (
    applicantAge !== null &&
    (!Number.isInteger(applicantAge) || applicantAge < 18 || applicantAge > 100)
  ) {
    $("loanMatchStatus").textContent =
      "আবেদনকারীর বয়স সঠিকভাবে লিখুন (১৮–১০০), অথবা ঘরটি খালি রাখুন।";
    return;
  }

  let matches = 0;

  for (const product of LOAN_PRODUCTS) {
    const amountFits =
      (product.minAmount === null || amount >= product.minAmount) &&
      amount <= product.maxAmount;
    const ageKnown = product.minBusinessMonths !== null;
    const ageFits = !ageKnown || months >= product.minBusinessMonths;

    // Demo products are fictional, so they get no readiness checklist.
    const checks = product.isDemo
      ? []
      : [
          checkApplicantAge(product, applicantAge),
          checkTradeLicense(product, hasLicense),
        ];
    const checksFailed = checks.some((c) => c.status === "failed");
    const somethingUnclear =
      !ageKnown ||
      checks.some((c) => c.status === "missing" || c.status === "unknown");

    const fits = amountFits && ageFits && !checksFailed;
    if (fits) matches++;

    const card = document.createElement("article");
    card.className = "score";

    addText(card, "h3", product.name);
    addText(
      card,
      "p",
      product.provider + (product.isDemo ? " (কাল্পনিক demo)" : ""),
      "muted"
    );
    addText(
      card,
      "p",
      product.minAmount === null
        ? `ঋণের সীমা: সর্বোচ্চ ${money(product.maxAmount)} (ন্যূনতম প্রকাশিত নেই)।`
        : `ঋণের সীমা: ${money(product.minAmount)} থেকে ${money(product.maxAmount)}।`
    );

    addText(
      card,
      "p",
      ageKnown
        ? `ব্যবসার ন্যূনতম বয়স: ${product.minBusinessMonths} মাস।`
        : "ব্যবসার ন্যূনতম বয়স: উৎসে প্রকাশিত নেই।"
    );
    if (product.tenureMonthsMax) {
      addText(card, "p", `সর্বোচ্চ মেয়াদ: ${product.tenureMonthsMax} মাস।`);
    }
    addText(
      card,
      "p",
      "সুদের হার: " + (product.interestRate ?? "উৎসে প্রকাশিত নেই") + "।"
    );
    addText(card, "p", product.description);

    if (checks.length > 0) {
      addText(card, "p", "প্রস্তুতির চেকলিস্ট:");
      const list = document.createElement("ul");
      for (const check of checks) {
        addText(list, "li", `${CHECK_LABELS[check.status]} ${check.text}`);
      }
      card.appendChild(list);
    }

    let resultText;
    if (!fits) {
      resultText =
        "শর্ত মেলেনি: " +
        [
          !amountFits ? "ঋণের পরিমাণ সীমার বাইরে" : "",
          !ageFits ? "ব্যবসার বয়স প্রয়োজনের চেয়ে কম" : "",
          checksFailed ? "চেকলিস্টের কিছু শর্ত পূরণ হয়নি" : "",
        ].filter(Boolean).join("; ") +
        "।";
    } else if (somethingUnclear) {
      resultText =
        "প্রকাশিত শর্তের সঙ্গে সাংঘর্ষিক কিছু পাওয়া যায়নি, তবে কিছু শর্ত " +
        "অজানা বা তথ্য বাকি। প্রতিষ্ঠানের কাছে জেনে নিন। এটি ঋণ অনুমোদন নয়।";
    } else {
      resultText = "সব প্রকাশিত শর্ত মিলেছে। এটি ঋণ অনুমোদন নয়।";
    }
    addText(card, "p", resultText);

    if (product.sourceUrl) {
      const source = addText(card, "p", "উৎস: ", "muted");
      const link = document.createElement("a");
      link.href = product.sourceUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "অফিসিয়াল পাতা";
      source.append(
        link,
        `। যাচাইয়ের তারিখ: ${product.verifiedOn}। আবেদনের আগে সর্বশেষ শর্ত ও প্রয়োজনীয় কাগজপত্র জেনে নিন।`
      );
    } else {
      addText(card, "p", "কাল্পনিক demo পণ্য। বাস্তব ব্যাংকের অফার নয়।", "muted");
    }

    $("loanMatches").appendChild(card);
  }

  $("loanMatchStatus").textContent =
    `${LOAN_PRODUCTS.length}টি পণ্যের মধ্যে ${matches}টির প্রকাশিত শর্ত ` +
    "আপনার দেওয়া তথ্যের সঙ্গে সাংঘর্ষিক নয়।";
});

$("loanAmount").addEventListener("input", clearLoanMatches);
$("businessMonths").addEventListener("input", clearLoanMatches);
$("applicantAge").addEventListener("input", clearLoanMatches);
$("hasTradeLicense").addEventListener("change", clearLoanMatches);
