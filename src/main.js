import "./style.css";
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from "firebase/auth";
import {
  initDeviceModel,
  parseTransaction,
  explainFinances,
  askWithTools,
  app,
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
import { callMcpTool, connectMcp, mcpUrl, setMcpAuthTokenProvider } from "./mcp-client.js";
import { prepareLedgerForSync } from "./ledger-sync.js";
import { imageFileToInlineData, validatePhotoFile } from "./media-input.js";
import { t, setText, message as m, number, getLanguage } from "./i18n.js";
import { initInterface, openView } from "./interface.js";
import { hasCreditLanguage, hasLoanLanguage, clarificationMessage } from "./transaction-review.js";
import { initDecisionTools } from "./decision-tools.js";
import {
  buildInsights, barChartSvg, surplusLineSvg, donutSvg, categoryLegend,
  monthlyTableRows, scopeText,
} from "./insights.js";
import {
  BUSINESS_PROFILE_FIELDS,
  BUSINESS_PROFILE_KEY,
  EMPTY_BUSINESS_PROFILE,
  normalizeBusinessProfile,
  readLocalBusinessProfile,
  writeLocalBusinessProfile,
} from "./business-profile.js";

const STORAGE_KEY = "sme-ledger-v1";
const CLOUD_LEDGER_SYNC_ALLOWED = import.meta.env.VITE_ENABLE_CLOUD_LEDGER_SYNC === "true";
const CLOUD_PROFILE_STORAGE_ALLOWED =
  import.meta.env.VITE_ENABLE_CLOUD_PROFILE_STORAGE === "true";
const $ = (id) => document.getElementById(id);
let firestoreLedgerApiPromise;
function firestoreLedgerApi() {
  firestoreLedgerApiPromise ??= import("./firestore-ledger.js");
  return firestoreLedgerApiPromise;
}
const auth = getAuth(app);
setMcpAuthTokenProvider(async () => {
  const user = auth.currentUser;
  return user ? user.getIdToken() : null;
});

let activeLedgerStorageKey = STORAGE_KEY;
let ledger = loadLedger(activeLedgerStorageKey);
let activeProfileStorageKey = BUSINESS_PROFILE_KEY;
let businessProfile = readLocalBusinessProfile();
let profileDirty = false;
let cloudSyncEnabled = false;
let syncInProgress = false;
let syncAgain = false;
let syncTimer = null;
let syncRunId = 0;
let ledgerControlsLocked = false;
const selectedPhotos = { transaction: null, chat: null };
let activeSpeechRecognition = null;
let activeSpeechButton = null;
let transactionRequestInProgress = false;
let chatRequestInProgress = false;
if (!CLOUD_LEDGER_SYNC_ALLOWED) $("syncLedger").hidden = true;
if (!CLOUD_PROFILE_STORAGE_ALLOWED) {
  $("profileSignIn").hidden = true;
  $("profileSignOut").hidden = true;
  $("loadProfileCloud").hidden = true;
  $("saveProfileCloud").hidden = true;
}
const decisionTools = initDecisionTools({
  getLedger: () => ledger,
  getProfile: () => businessProfile,
  getProducts: () => LOAN_PRODUCTS,
  today: () => localDate(0),
  getApplicant: () => ({
    amount: $("loanAmount").value.trim() === "" ? null : Number($("loanAmount").value),
    businessMonths: $("businessMonths").value.trim() === "" ? null : Number($("businessMonths").value),
    age: $("applicantAge").value.trim() === "" ? null : Number($("applicantAge").value),
    hasTradeLicense: $("hasTradeLicense").checked ? true : null,
  }),
});

function loadLedger(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function profileValuesFromForm() {
  return Object.fromEntries(BUSINESS_PROFILE_FIELDS.map((field) => [
    field,
    $(`profile${field[0].toUpperCase()}${field.slice(1)}`).value.trim(),
  ]));
}

function fillBusinessProfile(profile) {
  for (const field of BUSINESS_PROFILE_FIELDS) {
    $(`profile${field[0].toUpperCase()}${field.slice(1)}`).value =
      profile[field] ?? EMPTY_BUSINESS_PROFILE[field];
  }
}

function setProfileStatus(key, values = {}, isError = false) {
  const status = $("profileStatus");
  setText(status, key, values);
  status.className = isError ? "error" : "muted";
}

function saveProfileToDevice(profile) {
  const normalized = normalizeBusinessProfile(profile);
  if (!normalized) {
    const missingRequired =
      !profile.businessName?.trim() || !profile.ownerName?.trim() || !profile.businessType?.trim();
    setProfileStatus(
      missingRequired
        ? "Complete the shop name, owner name and business type first."
        : "Profile details are too long or invalid. Please check the fields.",
      {},
      true
    );
    return false;
  }
  try {
    businessProfile = writeLocalBusinessProfile(
      normalized,
      window.localStorage,
      activeProfileStorageKey
    );
    profileDirty = false;
    setProfileStatus("Profile saved on this device.");
    decisionTools.refresh();
    return true;
  } catch {
    setProfileStatus("Could not save this profile on the device.", {}, true);
    return false;
  }
}

function profileApi() {
  return import("./firestore-profile.js");
}

fillBusinessProfile(businessProfile);

$("businessProfileForm").addEventListener("submit", (event) => {
  event.preventDefault();
  saveProfileToDevice(profileValuesFromForm());
});

document.querySelectorAll("#businessProfileForm input, #businessProfileForm textarea, #businessProfileForm select")
  .forEach((field) => {
    field.addEventListener("input", () => { profileDirty = true; });
    field.addEventListener("change", () => { profileDirty = true; });
  });

$("loadProfileCloud").addEventListener("click", async () => {
  if (!CLOUD_PROFILE_STORAGE_ALLOWED) return;
  const user = auth.currentUser;
  if (!user) {
    setProfileStatus("Google sign-in is needed for profile cloud storage.", {}, true);
    return;
  }
  if ((profileDirty || normalizeBusinessProfile(profileValuesFromForm())) &&
      !window.confirm(t("Your local profile will be replaced by the profile from Google. Continue?"))) {
    return;
  }
  const requestUid = user.uid;
  $("loadProfileCloud").disabled = true;
  try {
    const { readFirestoreBusinessProfile } = await profileApi();
    const profile = await readFirestoreBusinessProfile(requestUid);
    if (auth.currentUser?.uid !== requestUid) return;
    if (!profile) {
      setProfileStatus("No profile was found in this Google account.");
      return;
    }
    businessProfile = profile;
    fillBusinessProfile(profile);
    profileDirty = false;
    try {
      window.localStorage.setItem(activeProfileStorageKey, JSON.stringify(profile));
    } catch { /* Keep the retrieved profile available for this session. */ }
    setProfileStatus("Profile loaded from your Google account.");
    decisionTools.refresh();
  } catch {
    if (auth.currentUser?.uid === requestUid) {
      setProfileStatus("Could not access the cloud profile. Check your connection and try again.", {}, true);
    }
  } finally {
    $("loadProfileCloud").disabled = !auth.currentUser;
  }
});

$("saveProfileCloud").addEventListener("click", async () => {
  if (!CLOUD_PROFILE_STORAGE_ALLOWED) return;
  const user = auth.currentUser;
  if (!user) {
    setProfileStatus("Google sign-in is needed for profile cloud storage.", {}, true);
    return;
  }
  const profile = normalizeBusinessProfile(profileValuesFromForm());
  if (!profile) {
    saveProfileToDevice(profileValuesFromForm());
    return;
  }
  if (!window.confirm(t("Your business profile will be saved to the signed-in Google account. Continue?"))) return;
  const requestUid = user.uid;
  $("saveProfileCloud").disabled = true;
  try {
    const { saveFirestoreBusinessProfile } = await profileApi();
    await saveFirestoreBusinessProfile(requestUid, profile);
    if (auth.currentUser?.uid !== requestUid) return;
    businessProfile = profile;
    profileDirty = false;
    try {
      window.localStorage.setItem(activeProfileStorageKey, JSON.stringify(profile));
    } catch { /* Cloud save succeeded; local cache is optional. */ }
    setProfileStatus("Profile saved to your Google account.");
    decisionTools.refresh();
  } catch {
    if (auth.currentUser?.uid === requestUid) {
      setProfileStatus("Could not access the cloud profile. Check your connection and try again.", {}, true);
    }
  } finally {
    $("saveProfileCloud").disabled = !auth.currentUser;
  }
});

function setLedgerSyncStatus(message, isError = false) {
  const status = $("syncStatus");
  if (!status) return;
  setText(status, message);
  status.className = isError ? "error" : "muted";
  const button = $("syncLedger");
  if (button) {
    button.disabled = !auth.currentUser || syncInProgress || ledgerControlsLocked;
    setText(button, cloudSyncEnabled ? "Sync now" : "Merge with Google account");
  }
}

function setLedgerSyncControlsDisabled(disabled) {
  ledgerControlsLocked = disabled;
  for (const id of [
    "syncLedger",
    "addAi",
    "addManual",
    "loadSample",
    "clearAll",
    "confirmBtn",
    "askChat",
    "signOutChat",
  ]) {
    const control = $(id);
    if (control) control.disabled = disabled;
  }
  document.querySelectorAll(".del").forEach((button) => {
    button.disabled = disabled;
  });
}

function queueFirestoreSync() {
  if (!CLOUD_LEDGER_SYNC_ALLOWED || !cloudSyncEnabled || !auth.currentUser) return;
  clearTimeout(syncTimer);
  setLedgerSyncStatus("Saved on this device · syncing account ledger…");
  syncTimer = setTimeout(() => {
    void syncAccountLedger();
  }, 250);
}

async function syncAccountLedger({ enableAfterSuccess = false } = {}) {
  if (!CLOUD_LEDGER_SYNC_ALLOWED) {
    setLedgerSyncStatus("Cloud ledger sync is disabled in this app build.", true);
    return false;
  }
  if (syncInProgress) {
    syncAgain = true;
    return false;
  }
  const user = auth.currentUser;
  if (!user || !activeLedgerStorageKey.endsWith(`:${user.uid}`)) {
    setLedgerSyncStatus("Sign in with the account that owns this ledger.", true);
    return false;
  }

  const runId = ++syncRunId;
  const syncStorageKey = activeLedgerStorageKey;
  syncInProgress = true;
  setLedgerSyncControlsDisabled(true);
  setLedgerSyncStatus("Merging browser and account ledgers…");
  try {
    ledger = prepareLedgerForSync(ledger);
    localStorage.setItem(syncStorageKey, JSON.stringify(ledger));
    const { syncFirestoreLedger } = await firestoreLedgerApi();
    const result = await syncFirestoreLedger(user.uid, ledger);
    if (
      runId !== syncRunId ||
      auth.currentUser?.uid !== user.uid ||
      activeLedgerStorageKey !== syncStorageKey
    ) {
      return false;
    }
    ledger = result.entries;
    localStorage.setItem(syncStorageKey, JSON.stringify(ledger));

    if (enableAfterSuccess) {
      localStorage.setItem(`${STORAGE_KEY}:cloud-sync:${user.uid}`, "enabled");
      cloudSyncEnabled = true;
    }
    render();
    setLedgerSyncStatus(
      m("Synced · {total} total · {upload} uploaded · {downloaded} downloaded", result.counts)
    );
    return true;
  } catch (error) {
    if (runId !== syncRunId) return false;
    console.error("Ledger sync failed", error);
    setLedgerSyncStatus(m("Sync failed: {error}", { error: t(error.message) }), true);
    return false;
  } finally {
    if (runId === syncRunId) {
      syncInProgress = false;
      setLedgerSyncControlsDisabled(false);
      $("syncLedger").disabled = !auth.currentUser || ledgerControlsLocked;
      if (syncAgain && cloudSyncEnabled) {
        syncAgain = false;
        queueFirestoreSync();
      }
    }
  }
}

function saveLedger({ queueSync = true } = {}) {
  try {
    if (cloudSyncEnabled) ledger = prepareLedgerForSync(ledger);
    localStorage.setItem(activeLedgerStorageKey, JSON.stringify(ledger));
  } catch (e) {
    console.error("Could not save ledger", e);
    setLedgerSyncStatus(m("Could not save ledger: {error}", { error: t(e.message) }), true);
    return false;
  }
  if (queueSync) queueFirestoreSync();
  return true;
}

const money = (n) => "৳ " + number(Math.round(n));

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
    rows.push({ id: id++, date: localDate(daysAgo), type, category, amount, note: t(note) });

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
  setText(opt, c);
  $("cCategory").appendChild(opt);
}

function setBadge(source) {
  const badge = $("badge");
  badge.className = "badge";
  if (source === "on_device") {
    setText(badge, "On-device AI (private)");
    badge.classList.add("device");
  } else if (source === "in_cloud") {
    setText(badge, "Cloud AI");
    badge.classList.add("cloud");
  } else {
    setText(badge, "AI: idle");
  }
}

function setMessage(text, isError = false) {
  const el = $("message");
  setText(el, text);
  el.className = isError ? "error" : "muted";
}

function setMediaStatus(kind, text, isError = false) {
  const statusId = kind === "transaction" ? "transactionMediaStatus" : "chatMediaStatus";
  const status = $(statusId);
  setText(status, text);
  status.className = isError ? "error" : "muted";
}

function clearSelectedPhoto(kind, statusText = "") {
  const previewId = kind === "transaction" ? "transactionPhotoPreview" : "chatPhotoPreview";
  const inputId = kind === "transaction" ? "transactionPhotoInput" : "chatPhotoInput";
  const previous = selectedPhotos[kind];
  if (previous?.url) URL.revokeObjectURL(previous.url);
  selectedPhotos[kind] = null;
  $(kind === "transaction" ? "transactionPhotoImage" : "chatPhotoImage").removeAttribute("src");
  $(previewId).classList.add("hidden");
  $(inputId).value = "";
  $(kind === "transaction" ? "transactionCameraInput" : "chatCameraInput").value = "";
  if (statusText) setMediaStatus(kind, statusText);
}

function choosePhoto(kind, inputId = kind === "transaction" ? "transactionPhotoInput" : "chatPhotoInput") {
  if (kind === "transaction" ? transactionRequestInProgress : chatRequestInProgress) return;
  const input = $(inputId);
  const file = input.files?.[0];
  if (!file) return;
  try {
    validatePhotoFile(file);
  } catch (error) {
    clearSelectedPhoto(kind);
    setMediaStatus(kind, error.message, true);
    return;
  }

  const imageId = kind === "transaction" ? "transactionPhotoImage" : "chatPhotoImage";
  const previewId = kind === "transaction" ? "transactionPhotoPreview" : "chatPhotoPreview";
  clearSelectedPhoto(kind);
  const url = URL.createObjectURL(file);
  selectedPhotos[kind] = { file, url };
  $(imageId).src = url;
  $(previewId).classList.remove("hidden");
  setMediaStatus(kind, "Photo selected. Cloud permission will be requested before sending.");
}

function startVoiceInput({ kind, inputId, languageId, buttonId }) {
  if (kind === "transaction" ? transactionRequestInProgress : chatRequestInProgress) return;
  const button = $(buttonId);
  const SpeechRecognition =
    window.SpeechRecognition ?? window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    setMediaStatus(kind, "Voice typing is unavailable in this browser. Try Chrome or type instead.", true);
    return;
  }
  if (activeSpeechRecognition) {
    if (activeSpeechButton === button) {
      activeSpeechRecognition.stop();
    } else {
      setMediaStatus(kind, "Finish the other voice input first.", true);
    }
    return;
  }
  if (
    !window.confirm(t("Your browser or its speech service may process microphone audio. Only the transcript is placed here; nothing goes to app AI until you press Send or Check with AI. Start voice typing?"))
  ) {
    setMediaStatus(kind, "Voice typing cancelled.");
    return;
  }

  const target = $(inputId);
  const originalText = target.value.trim();
  let finalText = "";
  let recognitionError = "";
  const recognition = new SpeechRecognition();
  recognition.lang = $(languageId).value;
  recognition.continuous = false;
  recognition.interimResults = true;
  const sessionUid = auth.currentUser?.uid ?? null;
  activeSpeechRecognition = recognition;
  activeSpeechButton = button;
  setText(button, "Stop");
  button.setAttribute("aria-pressed", "true");
  setMediaStatus(kind, "Listening… Your words will appear here.");

  recognition.onresult = (event) => {
    if (activeSpeechRecognition !== recognition ||
        (auth.currentUser?.uid ?? null) !== sessionUid) return;
    const phrases = [];
    for (let index = 0; index < event.results.length; index += 1) {
      const phrase = event.results[index][0]?.transcript?.trim();
      if (phrase) phrases.push(phrase);
    }
    finalText = phrases.join(" ");
    target.value = [originalText, finalText].filter(Boolean).join(" ");
  };
  recognition.onerror = (event) => {
    const errors = {
      "not-allowed": "Microphone permission is blocked. Allow it in browser settings.",
      "no-speech": "No speech detected. Please try again.",
      network: "Browser speech service has a network problem. You can type instead.",
    };
    recognitionError = errors[event.error] ?? m("Voice input failed: {error}", { error: event.error });
  };
  recognition.onend = () => {
    if (activeSpeechRecognition === recognition) {
      activeSpeechRecognition = null;
      activeSpeechButton = null;
    }
    setText(button, "Speak");
    button.setAttribute("aria-pressed", "false");
    if (recognitionError) {
      setMediaStatus(kind, recognitionError, true);
    } else if (finalText) {
      setMediaStatus(kind, "Review and edit the text before sending.");
    } else {
      setMediaStatus(kind, "No speech detected. Please try again.", true);
    }
  };
  try {
    recognition.start();
  } catch (error) {
    activeSpeechRecognition = null;
    activeSpeechButton = null;
    setText(button, "Speak");
    button.setAttribute("aria-pressed", "false");
    setMediaStatus(kind, m("Voice input failed: {error}", { error: t(error.message) }), true);
  }
}

function cancelVoiceInput() {
  const recognition = activeSpeechRecognition;
  const button = activeSpeechButton;
  activeSpeechRecognition = null;
  activeSpeechButton = null;
  if (recognition) {
    recognition.onresult = null;
    recognition.onend = null;
    recognition.onerror = null;
    recognition.abort();
  }
  if (button) {
    setText(button, "Speak");
    button.setAttribute("aria-pressed", "false");
  }
}

function canSubmitMediaInput(kind) {
  if (kind === "transaction" ? transactionRequestInProgress : chatRequestInProgress) return false;
  if (syncInProgress || ledgerControlsLocked) return false;
  if (activeSpeechRecognition) {
    setMediaStatus(kind, "Stop voice input and review the text before sending.", true);
    return false;
  }
  return true;
}

function showConfirm(entry, note, clarification = null) {
  $("cType").value = entry?.type ?? "";
  $("cCategory").value = entry?.category ?? "other";
  $("cAmount").value = entry?.amount || "";
  $("cNote").value = note || "";
  $("cPaymentStatus").value = "";
  setText($("transactionClarification"), clarificationMessage(
    clarification?.reason ?? (hasCreditLanguage(note) ? "credit" : "payment_status")
  ));
  $("confirm").classList.remove("hidden");
  openView("home");
  $("cAmount").focus();
}

function hideConfirm() {
  $("confirm").classList.add("hidden");
  $("cPaymentStatus").value = "";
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
    setText($("healthVal"), "–");
    setText($("healthLevel"), "");
    setText($("loanVal"), "–");
    setText($("loanLevel"), "");
    setText($("scoreNote"),
      "Add at least 5 transactions (with some income) to see your scores, or load the sample data.");
    return;
  }
  setText($("healthVal"), m("{score} / 100", { score: number(Math.round(health.score)) }));
  setText($("healthLevel"), health.level);
  setText($("loanVal"), m("{score} / 100", { score: number(Math.round(loan.score)) }));
  setText($("loanLevel"), loan.level);
  setText($("scoreNote"), m("Indicative scores, not a bank decision. Assumes 12% a year over 12 months for {amount} (about {installment}/month). Estimated monthly cash surplus: {profit}; not accounting profit. Simulator assumptions are separate from this score.",
    { amount: money(loanAmount), installment: money(loan.installment), profit: money(s.monthlyProfit) }));
}

// Business analysis for the active account only: every figure below comes
// from this owner's own records, and nothing here leaves the device.
function renderInsights() {
  const model = buildInsights(ledger, { todayIso: localDate(0) });
  const body = $("insightsBody");
  const empty = $("insightsEmpty");
  const scope = $("insightsScope");

  if (!model.hasData) {
    empty.hidden = false;
    body.hidden = true;
    scope.textContent = "";
    return;
  }
  empty.hidden = true;
  body.hidden = false;
  scope.textContent = scopeText(model, cloudSyncEnabled && auth.currentUser
    ? "Based on the records in your signed-in Google account."
    : "Based on the records saved on this device.");

  const kpis = $("insightsKpis");
  kpis.replaceChildren();
  for (const item of model.kpis) {
    const card = document.createElement("article");
    card.className = "kpi";
    const label = document.createElement("span");
    label.className = "kpi-label";
    label.textContent = item.label;
    const value = document.createElement("strong");
    value.className = item.tone === "neutral" ? "kpi-value" : `kpi-value ${item.tone}`;
    value.textContent = item.value;
    card.append(label, value);
    if (item.barPct !== null) {
      const bar = document.createElement("span");
      bar.className = "kpi-bar";
      const fill = document.createElement("span");
      fill.style.width = `${Math.max(2, Math.min(100, item.barPct))}%`;
      bar.appendChild(fill);
      card.appendChild(bar);
    }
    const note = document.createElement("span");
    note.className = "kpi-note";
    note.textContent = item.note;
    card.appendChild(note);
    kpis.appendChild(card);
  }

  $("insightsBars").innerHTML = barChartSvg(model);
  $("insightsLine").innerHTML = surplusLineSvg(model);
  $("insightsDonut").innerHTML = donutSvg(model);
  $("insightsBarsNote").textContent =
    model.months[model.months.length - 1].isCurrent
      ? t("This month is still running, so its bars look smaller.")
      : "";

  const legend = $("insightsLegend");
  legend.replaceChildren();
  for (const row of categoryLegend(model)) {
    const item = document.createElement("li");
    const swatch = document.createElement("span");
    swatch.className = "legend-swatch";
    swatch.style.background = row.color;
    const name = document.createElement("span");
    name.className = "legend-label";
    name.textContent = row.label;
    const amount = document.createElement("span");
    amount.className = "legend-amount";
    amount.textContent = row.amountText;
    const share = document.createElement("span");
    share.className = "legend-pct";
    share.textContent = row.pctText;
    item.append(swatch, name, amount, share);
    legend.appendChild(item);
  }

  // The same numbers in text, so the charts are readable by screen readers,
  // printable and checkable by hand.
  const columns = ["Month", "Entries", "Income", "Expenses", "Cash surplus"];
  const table = document.createElement("table");
  table.setAttribute("role", "table");
  const caption = document.createElement("caption");
  caption.textContent = `${t("Monthly figures")}: ${model.periodLabel}`;
  table.appendChild(caption);
  const head = document.createElement("thead");
  head.setAttribute("role", "rowgroup");
  const headRow = document.createElement("tr");
  headRow.setAttribute("role", "row");
  for (const key of columns) {
    const th = document.createElement("th");
    th.setAttribute("role", "columnheader");
    th.scope = "col";
    th.textContent = t(key);
    headRow.appendChild(th);
  }
  head.appendChild(headRow);
  table.appendChild(head);
  const tbody = document.createElement("tbody");
  tbody.setAttribute("role", "rowgroup");
  for (const cells of monthlyTableRows(model)) {
    const row = document.createElement("tr");
    row.setAttribute("role", "row");
    cells.forEach((text, index) => {
      const cell = document.createElement("td");
      cell.setAttribute("role", "cell");
      cell.setAttribute("data-label", t(columns[index]));
      cell.textContent = text;
      row.appendChild(cell);
    });
    tbody.appendChild(row);
  }
  table.appendChild(tbody);
  $("insightsTable").replaceChildren(table);
}

function render() {
  const s = summarize(ledger);
  $("tIncome").textContent = money(s.income);
  $("tExpense").textContent = money(s.expense);
  $("tProfit").textContent = money(s.profit);
  $("ledgerIncome").textContent = money(s.income);
  $("ledgerExpense").textContent = money(s.expense);
  $("ledgerProfit").textContent = money(s.profit);
  setText($("ledgerCount"), m("{count} transactions", { count: number(ledger.length) }));
  renderScores();
  renderInsights();
  decisionTools.refresh();

  const list = $("list");
  list.replaceChildren();

  if (ledger.length === 0) {
    setText($("ledgerPeriodLabel"), "No transactions yet.");
    const empty = document.createElement("p");
    empty.className = "muted empty-ledger";
    setText(empty, "No transactions yet.");
    list.appendChild(empty);
    return;
  }

  const sortedLedger = [...ledger].sort(
    (a, b) => b.date.localeCompare(a.date) || b.id - a.id
  );
  const newestDate = new Date(`${sortedLedger[0].date}T00:00:00`);
  $("ledgerPeriodLabel").textContent = newestDate.toLocaleDateString(
    getLanguage() === "bn" ? "bn-BD" : "en-BD",
    { month: "long", year: "numeric" }
  );

  let currentMonth = "";
  let monthEntries = null;
  const monthCounts = new Map();
  for (const entry of sortedLedger) {
    const key = entry.date.slice(0, 7);
    monthCounts.set(key, (monthCounts.get(key) ?? 0) + 1);
  }
  for (const e of sortedLedger) {
    const monthDate = new Date(`${e.date}T00:00:00`);
    const monthKey = e.date.slice(0, 7);
    if (monthKey !== currentMonth) {
      currentMonth = monthKey;
      const group = document.createElement("section");
      group.className = "ledger-month-group";
      const monthHeading = document.createElement("div");
      monthHeading.className = "ledger-month-heading";
      const monthName = document.createElement("h3");
      monthName.textContent = monthDate.toLocaleDateString(
        getLanguage() === "bn" ? "bn-BD" : "en-BD",
        { month: "long", year: "numeric" }
      );
      const monthCount = document.createElement("span");
      monthCount.className = "muted";
      setText(monthCount, m("{count} transactions", {
        count: number(monthCounts.get(monthKey)),
      }));
      monthHeading.append(monthName, monthCount);
      monthEntries = document.createElement("div");
      monthEntries.className = "ledger-month-entries";
      monthEntries.setAttribute("role", "list");
      group.append(monthHeading, monthEntries);
      list.appendChild(group);
    }

    const item = document.createElement("div");
    item.className = "item";
    item.setAttribute("role", "listitem");

    const info = document.createElement("div");
    info.className = "info";
    const title = document.createElement("span");
    title.className = "entry-title";
    title.textContent = t(e.category);
    info.appendChild(title);
    const date = document.createElement("time");
    date.className = "entry-date";
    date.dateTime = e.date;
    date.textContent = new Date(`${e.date}T00:00:00`).toLocaleDateString(
      getLanguage() === "bn" ? "bn-BD" : "en-BD",
      { day: "numeric", month: "short" }
    );
    info.appendChild(date);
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
    del.className = "del ledger-delete";
    setText(del, "Delete");
    del.setAttribute("aria-label", t("Delete transaction: {description}", {
      description: e.note || t(e.category),
    }));
    del.disabled = syncInProgress;
    del.addEventListener("click", async () => {
      if (syncInProgress) return;
      const cloudEntry = e.cloudSynced !== false;
      if (cloudSyncEnabled && cloudEntry) {
        const user = auth.currentUser;
        if (!user || !e.syncId) {
          setLedgerSyncStatus("This entry is not linked to the signed-in account.", true);
          return;
        }
        if (
          !window.confirm(t("Delete this transaction from this browser and the synced account ledger?"))
        ) {
          return;
        }
      } else if (
        cloudSyncEnabled &&
        !window.confirm(t("Delete this not-yet-synced transaction from this browser?"))
      ) {
        return;
      }

      const previousLedger = ledger;
      ledger = ledger.filter((x) => x.id !== e.id);
      if (!saveLedger({ queueSync: false })) {
        ledger = previousLedger;
        return;
      }

      if (cloudSyncEnabled && cloudEntry) {
        const user = auth.currentUser;
        setLedgerSyncControlsDisabled(true);
        setLedgerSyncStatus("Deleting the account ledger entry…");
        try {
          const { deleteFirestoreTransaction } = await firestoreLedgerApi();
          await deleteFirestoreTransaction(user.uid, e.syncId);
        } catch (error) {
          console.error("Cloud ledger delete failed", error);
          ledger = previousLedger;
          saveLedger({ queueSync: false });
          render();
          setLedgerSyncStatus(m("Cloud delete failed; the entry was restored. {error}", { error: t(error.message) }), true);
          return;
        } finally {
          setLedgerSyncControlsDisabled(false);
        }
      }
      render();
      if (cloudSyncEnabled) {
        setLedgerSyncStatus(
          cloudEntry
            ? "Deleted from this device and account."
            : "Deleted from this device; it had not been uploaded."
        );
      }
    });

    item.append(info, amount, del);
    monthEntries.appendChild(item);
  }
}

// Enable the on-device model (needs a user click)
$("enable").addEventListener("click", () => {
  try {
    const result = initDeviceModel((p) => {
      setText($("status"), m("Downloading model: {progress}", { progress: p }));
    });
    if (result && typeof result.then === "function") {
      result
        .then(() => setText($("status"), "On-device AI is ready."))
        .catch((e) => setText($("status"), m("Error: {error}", { error: t(e.message) })));
    } else {
      setText($("status"), "On-device AI requested.");
    }
  } catch (e) {
    setText($("status"), m("Error: {error}", { error: t(e.message) }));
  }
});

$("chooseTransactionPhoto").addEventListener("click", () => {
  $("transactionPhotoInput").click();
});
$("takeTransactionPhoto").addEventListener("click", () => $("transactionCameraInput").click());
$("transactionCameraInput").addEventListener("change", () =>
  choosePhoto("transaction", "transactionCameraInput"));
$("transactionPhotoInput").addEventListener("change", () => choosePhoto("transaction"));
$("removeTransactionPhoto").addEventListener("click", () => {
  clearSelectedPhoto("transaction", "Photo removed.");
});
$("recordTransactionVoice").addEventListener("click", () => {
  startVoiceInput({
    kind: "transaction",
    inputId: "text",
    languageId: "transactionVoiceLanguage",
    buttonId: "recordTransactionVoice",
  });
});

// Add a transaction with AI (runs on the device when possible)
$("addAi").addEventListener("click", async () => {
  if (!canSubmitMediaInput("transaction")) return;
  const text = $("text").value.trim();
  const photo = selectedPhotos.transaction?.file ?? null;
  if (!text && !photo) {
    setMessage("Write a transaction or choose a receipt photo.", true);
    return;
  }
  const agreed = window.confirm(t(
    photo
      ? "Your text and selected receipt photo will go to Gemini cloud AI. Check the result before saving; AI can misread images. Agree? Cancel sends nothing."
      : "AI will try your device first; otherwise your transaction text may go to cloud AI. Agree? Cancel sends nothing; you can add manually."
  ));
  if (!agreed) {
    setMessage("AI request cancelled. Nothing was sent.");
    return;
  }

  transactionRequestInProgress = true;
  const requestUid = auth.currentUser?.uid ?? null;
  $("addAi").disabled = true;
  setMessage(photo ? "Analysing your photo with cloud AI…" : "Reading your text...");
  try {
    const image = photo ? await imageFileToInlineData(photo) : null;
    if ((auth.currentUser?.uid ?? null) !== requestUid) return;
    const { entry, clarification, source } = await parseTransaction(text, image);
    if ((auth.currentUser?.uid ?? null) !== requestUid) return;
    setBadge(source);
    showConfirm(entry, text, clarification);
    if (photo && entry && selectedPhotos.transaction?.file === photo) {
      clearSelectedPhoto("transaction", "Photo analysed. Please review the transaction.");
    } else if (photo && selectedPhotos.transaction?.file === photo) {
      setMediaStatus("transaction", "Keep the photo visible while checking the unclear payment or amount.");
    }
    setMessage("Please check the details and confirm.");
  } catch (e) {
    if ((auth.currentUser?.uid ?? null) !== requestUid) return;
    setMessage(m("Could not read the transaction. You can add it manually. {error}", { error: t(e.message) }), true);
  } finally {
    transactionRequestInProgress = false;
    $("addAi").disabled = syncInProgress || ledgerControlsLocked;
  }
});

$("addManual").addEventListener("click", () => {
  showConfirm({ type: "expense", category: "other", amount: "" }, $("text").value.trim());
  setMessage("");
});

$("confirmBtn").addEventListener("click", () => {
  if (hasLoanLanguage($("cNote").value)) {
    setMessage("Loan principal and borrowing are not supported as cash income or operating expenses. Do not save them in this book.", true);
    return;
  }
  if ($("cPaymentStatus").value !== "paid") {
    setMessage("Confirm a completed payment. Unpaid, partly paid or uncertain entries are not saved in this cash book.", true);
    $("cPaymentStatus").focus();
    return;
  }
  if (!["income", "expense"].includes($("cType").value)) {
    setMessage("Choose whether money was received or paid.", true);
    return;
  }
  const amount = Number($("cAmount").value);
  if (!Number.isFinite(amount) || amount <= 0) {
    setMessage("Please enter a valid amount.", true);
    return;
  }
  if ($("cNote").value.trim().length > 200) {
    setMessage("Keep the transaction note within 200 characters.", true);
    return;
  }
  ledger.push({
    id: Date.now() + ledger.length,
    date: localDate(0),
    type: $("cType").value,
    category: $("cCategory").value,
    amount,
    note: $("cNote").value.trim(),
  });
  saveLedger();
  render();
  hideConfirm();
  clearSelectedPhoto("transaction");
  $("text").value = "";
  setMessage("Saved.");
});

$("cancelBtn").addEventListener("click", () => {
  hideConfirm();
  setMessage("");
});

$("loadSample").addEventListener("click", () => {
  const sample = makeSampleData();
  if (cloudSyncEnabled) {
    if (
      !window.confirm(t(
        "Add 45 days of sample transactions to both synced ledgers? Existing transactions will be kept."
      ))
    ) {
      return;
    }
    ledger = [...ledger, ...sample];
  } else {
    if (ledger.length > 0 && !window.confirm(t("Replace your current ledger with sample data?"))) {
      return;
    }
    ledger = sample;
  }
  saveLedger();
  render();
  setMessage(cloudSyncEnabled ? "Sample data added; syncing to your account." : "Sample data loaded.");
});

$("clearAll").addEventListener("click", () => {
  void clearAllLedgers();
});

$("syncLedger").addEventListener("click", async () => {
  if (!CLOUD_LEDGER_SYNC_ALLOWED) return;
  if (!auth.currentUser) {
    setLedgerSyncStatus("Sign in with Google before merging account ledgers.", true);
    return;
  }
  if (cloudSyncEnabled) {
    await syncAccountLedger();
    return;
  }
  const accepted = window.confirm(t(
    "Merge {count} browser transactions with your Google account? Existing account entries will be kept, matching IDs deduplicated, and conflicts will not be overwritten. Future additions and deletions will sync. Continue?",
    { count: number(ledger.length) }));
  if (accepted) await syncAccountLedger({ enableAfterSuccess: true });
});

async function clearAllLedgers() {
  const firstConfirmation = window.confirm(t("Delete all transactions from this browser?"));
  if (!firstConfirmation) return;
  setLedgerSyncControlsDisabled(true);
  const previousLedger = ledger;
  let cloudEntries = [];
  let user = null;

  if (cloudSyncEnabled) {
    user = auth.currentUser;
    if (!user) {
      setLedgerSyncStatus("Sign in before clearing the synced account ledger.", true);
      setLedgerSyncControlsDisabled(false);
      return;
    }
    try {
      const { readFirestoreLedger } = await firestoreLedgerApi();
      cloudEntries = await readFirestoreLedger(user.uid);
      if (
        !window.confirm(t("This will also delete {count} cloud transactions from your Google account. This cannot be undone. Continue?",
          { count: number(cloudEntries.length) }))
      ) {
        setLedgerSyncControlsDisabled(false);
        return;
      }
    } catch (error) {
      console.error("Cloud ledger clear failed", error);
      setLedgerSyncStatus(m("Could not verify the cloud ledger; nothing was deleted. {error}", { error: t(error.message) }), true);
      setLedgerSyncControlsDisabled(false);
      return;
    }
  }

  ledger = [];
  if (!saveLedger({ queueSync: false })) {
    ledger = previousLedger;
    setLedgerSyncControlsDisabled(false);
    return;
  }
  if (cloudSyncEnabled) {
    setLedgerSyncStatus("Clearing the account ledger…");
    try {
      const { clearFirestoreLedger } = await firestoreLedgerApi();
      await clearFirestoreLedger(
        user.uid,
        cloudEntries.map((entry) => entry.id)
      );
    } catch (error) {
      console.error("Cloud ledger clear failed", error);
      ledger = previousLedger;
      saveLedger({ queueSync: false });
      render();
      const partialDelete =
        Number.isInteger(error.committedCount) && error.committedCount > 0;
      setLedgerSyncStatus(
        partialDelete
          ? m("Cloud clear partially completed ({done}/{total} deleted). Browser records were restored; use Clear all again to finish. {error}",
            { done: number(error.committedCount), total: number(cloudEntries.length), error: t(error.message) })
          : m("Cloud clear failed; the ledger was restored. {error}", { error: t(error.message) }),
        true
      );
      setLedgerSyncControlsDisabled(false);
      return;
    }
  }
  render();
  $("advice").replaceChildren();
  $("privacy").classList.add("hidden");
  setMessage("Ledger cleared.");
  if (cloudSyncEnabled) setLedgerSyncStatus("Cleared from this device and account.");
  setLedgerSyncControlsDisabled(false);
}

$("loanAmount").addEventListener("input", renderScores);

// Cloud advice on aggregated figures only
$("analyze").addEventListener("click", async () => {
  const { s, health, loan, loanAmount } = currentScores();
  if (!hasEnoughData(s)) {
    setText($("adviceStatus"), "Add at least 5 transactions (with some income) first.");
    return;
  }
  const summary = cloudSummary(s, health, loan, loanAmount);
  $("analyze").disabled = true;
  setText($("adviceStatus"), "Asking the cloud AI...");
  try {
    const { text, source } = await explainFinances(summary, $("lang").value);
    renderAdvice($("advice"), text);
    $("sentData").textContent = JSON.stringify(summary, null, 2);
    $("privacy").classList.remove("hidden");
    setBadge(source);
    setText($("adviceStatus"), "");
  } catch (e) {
    setText($("adviceStatus"), m("Error: {error}", { error: t(e.message) }));
  } finally {
    $("analyze").disabled = false;
  }
});

render();

// Checks published limits only; this is not credit approval.
function clearLoanMatches() {
  $("loanMatches").replaceChildren();
  setText($("loanMatchStatus"), "");
  loanMatchesVisible = false;
}

function addText(parent, tag, text, className) {
  const el = document.createElement(tag);
  setText(el, text);
  if (className) el.className = className;
  parent.appendChild(el);
  return el;
}

function checkApplicantAge(product, age) {
  if (product.applicantAgeMin === null) {
    return { status: "unknown", text: t("Applicant age is not published by the source.") };
  }
  const values = { min: number(product.applicantAgeMin), max: number(product.applicantAgeMax) };
  if (age === null) {
    return {
      status: "missing",
      text: t("Applicant must be {min}–{max} years old; your age is missing.", values),
    };
  }
  const ok = age >= product.applicantAgeMin && age <= product.applicantAgeMax;
  return { status: ok ? "met" : "failed", text: t("Applicant must be {min}–{max} years old.", values) };
}

function checkTradeLicense(product, hasLicense) {
  if (product.requiresTradeLicense === null) {
    return { status: "unknown", text: t("Trade-license requirements are not published by the source.") };
  }
  return {
    status: hasLicense ? "met" : "failed",
    text: t("A valid trade license is required."),
  };
}

const CHECK_LABELS = {
  met: "Met:",
  failed: "Not met:",
  missing: "Missing:",
  unknown: "–",
};

let loanMatchesVisible = false;
function renderLoanMatches() {
  clearLoanMatches();
  loanMatchesVisible = true;

  const amountText = $("loanAmount").value.trim();
  const ageText = $("businessMonths").value.trim();
  const applicantText = $("applicantAge").value.trim();
  const amount = Number(amountText);
  const months = Number(ageText);
  const applicantAge = applicantText === "" ? null : Number(applicantText);
  const hasLicense = $("hasTradeLicense").checked;

  if (!amountText || !Number.isFinite(amount) || amount <= 0) {
    setText($("loanMatchStatus"), "Enter a valid loan amount above.");
    return;
  }

  if (!ageText || !Number.isInteger(months) || months < 0) {
    setText($("loanMatchStatus"), "Enter business age in completed months (for example, 24 for two years).");
    return;
  }

  if (
    applicantAge !== null &&
    (!Number.isInteger(applicantAge) || applicantAge < 18 || applicantAge > 100)
  ) {
    setText($("loanMatchStatus"), "Enter an applicant age from 18 to 100, or leave it empty.");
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
      product.provider.replace(" (আর্থিক প্রতিষ্ঠান)", "") + (product.isDemo ? t(" (fictional demo)") : ""),
      "muted"
    );
    addText(
      card,
      "p",
      t("Loan limit: {range}", { range: product.minAmount === null
        ? t("Up to {max}; minimum not published.", { max: money(product.maxAmount) })
        : t("{min} to {max}", { min: money(product.minAmount), max: money(product.maxAmount) }) })
    );

    addText(
      card,
      "p",
      ageKnown
        ? t("Minimum business age: {months} months.", { months: number(product.minBusinessMonths) })
        : t("Minimum business age is not published.")
    );
    if (product.tenureMonthsMax) {
      addText(card, "p", t("Maximum term: {months} months.", { months: number(product.tenureMonthsMax) }));
    }
    addText(
      card,
      "p",
      t("Interest rate: {rate}", { rate: product.interestRate ?? t("Not published") })
    );
    const descriptions = {
      "brac-anonno": "Unsecured term loan for working capital and fixed assets.",
      "idlc-sme-term-loan": "Term: 13–60 months. No collateral required up to ৳35 lakh.",
      "demo-small-business": "Fictional small-business loan, for demos only.",
      "demo-business-growth": "Fictional business-growth loan, for demos only.",
    };
    addText(card, "p", descriptions[product.id] ?? product.description);

    if (checks.length > 0) {
      addText(card, "p", "Readiness checklist");
      const list = document.createElement("ul");
      for (const check of checks) {
        addText(list, "li", `${t(CHECK_LABELS[check.status])} ${check.text}`);
      }
      card.appendChild(list);
    }

    let resultText;
    if (!fits) {
      resultText = t("Requirements not met: {reasons}.", { reasons: [
        !amountFits ? t("loan amount outside the limits") : "",
        !ageFits ? t("business is too new") : "",
        checksFailed ? t("some checklist items are not met") : "",
      ].filter(Boolean).join("; ") });
    } else if (somethingUnclear) {
      resultText = "No published conflicts found, but some information is unknown or missing. Check with the lender. This is not approval.";
    } else {
      resultText = "Published requirements met. This is not loan approval.";
    }
    addText(card, "p", resultText);

    if (product.sourceUrl) {
      const source = addText(card, "p", "Source: ", "muted");
      const link = document.createElement("a");
      link.href = product.sourceUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      setText(link, "Official page");
      source.append(
        link,
        t(" Verified: {date}. Check the latest terms and documents before applying.", { date: product.verifiedOn })
      );
    } else {
      addText(card, "p", "Fictional demo product, not a real lender offer.", "muted");
    }

    $("loanMatches").appendChild(card);
  }

  setText($("loanMatchStatus"), m("{matched} of {total} products have no conflicts with the information you provided.",
    { matched: number(matches), total: number(LOAN_PRODUCTS.length) }));
}
$("matchLoans").addEventListener("click", renderLoanMatches);

$("loanAmount").addEventListener("input", clearLoanMatches);
$("businessMonths").addEventListener("input", clearLoanMatches);
$("applicantAge").addEventListener("input", clearLoanMatches);
$("hasTradeLicense").addEventListener("change", clearLoanMatches);

// ---- Ask the app: MCP সার্ভারের টুল দিয়ে চ্যাট ----
let chatTools = null;
let chatConsented = false;
let activeChatUid = null;
let lastChatResult = null;

function setChatStatus(text, isError = false) {
  const el = $("chatStatus");
  setText(el, text);
  el.className = isError ? "error" : "muted";
}

// চ্যাট যখন ডেটাবেসে লেনদেন লেখে, তখন সেটি ডিভাইসের হিসাবেও যোগ করা হয়
function mirrorChatWrites(trace) {
  let changed = false;
  for (const step of trace) {
    const saved = step.name === "add_transaction" ? step.data?.transaction : null;
    if (!saved) continue;
    ledger.push({
      id: Date.now() + ledger.length,
      date: saved.date,
      type: saved.type,
      category: saved.category,
      amount: saved.amount,
      note: saved.note ?? "",
      syncId: saved.id,
      cloudSynced: true,
    });
    changed = true;
  }
  if (changed) {
    saveLedger();
    render();
  }
}

function chatContext() {
  const summary = summarize(ledger);
  const health = healthScore(summary);
  const loanAmount = Number($("loanAmount").value) || 100000;
  const loan = loanReadiness(summary, health, loanAmount);
  return {
    today: localDate(0),
    ledger_on_device: {
      transactions: summary.entries,
      income: Math.round(summary.income),
      expense: Math.round(summary.expense),
      profit: Math.round(summary.profit),
      financial_health_score: Math.round(health.score),
      loan_amount_considered: loanAmount,
      loan_readiness_score: Math.round(loan.score),
    },
    note: "The server scopes database access to the signed-in Google account. The numbers listed above are the owner's device ledger.",
  };
}

function chipText(step) {
  const data = step.data ?? {};
  if (step.name === "search_knowledge") return `${t("Knowledge search")} · ${number(data.found ?? 0)}`;
  if (step.name === "check_eligibility") return `${t("Eligibility check")} · ${data.matched ?? "?"}/${data.total ?? "?"}`;
  if (step.name === "add_transaction") return `${t("Save transaction")} · ${t(data.saved ? "Saved" : "Failed")}`;
  if (step.name === "get_business_summary") return `${t("Business summary")} · ${number(data.transactions ?? 0)}`;
  if (step.name === "list_loan_products") return `${t("Loan products")} · ${number(data.count ?? 0)}`;
  if (step.name === "list_transactions") return `${t("Transaction list")} · ${number(data.count ?? 0)}`;
  return step.name;
}

function renderTrace(trace) {
  const box = $("chatTrace");
  box.textContent = "";
  for (const step of trace) {
    const chip = document.createElement("span");
    chip.className = step.isError ? "chip chip-error" : "chip";
    chip.textContent = (step.isError ? "✗ " : "✓ ") + chipText(step);
    box.appendChild(chip);
  }
}

function escapeHtml(value) {
  return String(value).replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]
  );
}

function sourcesFrom(trace) {
  const seen = new Map();
  for (const step of trace) {
    const results = step.name === "search_knowledge" ? step.data?.results : null;
    if (!Array.isArray(results)) continue;
    for (const result of results) {
      if (!seen.has(result.id)) {
        seen.set(result.id, {
          name: result.sourceName ?? result.title,
          url: result.source,
          verifiedOn: result.verifiedOn,
        });
      }
    }
  }
  return [...seen.values()];
}

function renderChatAnswer(text, trace) {
  const box = $("chatAnswer");
  box.textContent = "";

  const body = document.createElement("p");
  body.className = "chat-text";
  body.innerHTML = escapeHtml(text)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\n/g, "<br>");
  box.appendChild(body);

  const sources = sourcesFrom(trace);
  if (sources.length > 0) {
    const line = document.createElement("p");
    line.className = "chat-sources";
    line.append(t("Source: "));
    sources.forEach((source, index) => {
      if (index > 0) line.append(" · ");
      if (source.url) {
        const link = document.createElement("a");
        link.href = source.url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = source.name;
        line.appendChild(link);
      } else {
        line.append(source.name);
      }
      if (source.verifiedOn) line.append(t(" (verified {date})", { date: source.verifiedOn }));
    });
    box.appendChild(line);
  }
}

$("chooseChatPhoto").addEventListener("click", () => {
  $("chatPhotoInput").click();
});
$("takeChatPhoto").addEventListener("click", () => $("chatCameraInput").click());
$("chatCameraInput").addEventListener("change", () => choosePhoto("chat", "chatCameraInput"));
$("chatPhotoInput").addEventListener("change", () => choosePhoto("chat"));
$("removeChatPhoto").addEventListener("click", () => {
  clearSelectedPhoto("chat", "Photo removed.");
});
$("recordChatVoice").addEventListener("click", () => {
  startVoiceInput({
    kind: "chat",
    inputId: "chatQuestion",
    languageId: "chatVoiceLanguage",
    buttonId: "recordChatVoice",
  });
});

async function askChat() {
  if (!canSubmitMediaInput("chat")) return;
  const photo = selectedPhotos.chat?.file ?? null;
  const question = $("chatQuestion").value.trim() ||
    (photo ? t("Describe this photo and answer using its visible information.") : "");
  if (!photo && question.length < 3) {
    setChatStatus("Write a question first, or choose a photo.", true);
    $("chatQuestion").focus();
    return;
  }

  if (!auth.currentUser) {
    setChatStatus("Sign in with Google before using the assistant.", true);
    return;
  }

  if (photo || !chatConsented) {
    const agreed = window.confirm(t(photo
      ? "Your question, business summary and selected photo will go to Gemini cloud AI. The image file is not stored in Firestore; extracted information may be sent to MCP tools for searches. Ledger writes need separate confirmation. Agree?"
      : "Your question and business summary (income, expenses, profit and scores) go to cloud AI. Individual ledger entries and notes are not included in the summary. Confirmed chat transactions are saved to your signed-in account. Continue?"));
    if (!agreed) {
      setChatStatus("You did not give permission. Nothing was sent.");
      return;
    }
    chatConsented = true;
  }

  chatRequestInProgress = true;
  const requestUid = auth.currentUser.uid;
  const requestContext = chatContext();
  $("askChat").disabled = true;
  try {
    const image = photo ? await imageFileToInlineData(photo) : null;
    if (auth.currentUser?.uid !== requestUid) return;
    if (!chatTools) {
      setChatStatus("Connecting to the assistant…");
      chatTools = await connectMcp();
    }
    if (auth.currentUser?.uid !== requestUid) return;
    setChatStatus("Preparing your answer…");
    const result = await askWithTools({
      question,
      image,
      tools: chatTools,
      callTool: async (name, args) => {
        if (auth.currentUser?.uid !== requestUid) throw new Error(t("Account changed; ask again."));
        if (name === "add_transaction" && hasCreditLanguage(`${question} ${args.note ?? ""}`)) {
          return { isError: true, data: { error: "Payment needs clarification. Do not save credit, loans or dues as cash income/expense. Ask the owner to review the actual cash payment in the transaction form." } };
        }
        if (name === "add_transaction" && !window.confirm(
          t("Confirm that this money was actually paid or received, not an unpaid due or loan. Save to your Google-account cash ledger?\nType: {type}\nCategory: {category}\nAmount: {amount}\nDate: {date}\nNote: {note}",
            { type: t(args.type === "income" ? "Income" : "Expense"), category: t(args.category),
              amount: money(args.amount), date: args.date ?? "", note: args.note ?? "" })
        )) {
          return { isError: true, data: { error: "Owner declined the transaction." } };
        }
        return callMcpTool(name, args);
      },
      context: requestContext,
      language: $("lang").value,
    });
    if (auth.currentUser?.uid !== requestUid) return;
    lastChatResult = result;
    renderTrace(result.trace);
    renderChatAnswer(result.text, result.trace);
    mirrorChatWrites(result.trace);
    setBadge(result.source);
    if (photo && selectedPhotos.chat?.file === photo) clearSelectedPhoto("chat", "Photo analysed.");
    setChatStatus(
      m("Answer ready · {count} tool calls · {rounds} AI rounds", { count: result.trace.length, rounds: result.modelRounds })
    );
  } catch (error) {
    if (auth.currentUser?.uid !== requestUid) return;
    console.error(error);
    setChatStatus(m("Could not answer: {error}", { error: t(error.message) }), true);
  } finally {
    chatRequestInProgress = false;
    $("askChat").disabled = syncInProgress || ledgerControlsLocked;
  }
}

$("signInChat").addEventListener("click", async () => {
  try {
    await signInWithPopup(auth, new GoogleAuthProvider());
  } catch (error) {
    console.error("Google sign-in failed", error.code);
    setChatStatus(
      error.code === "auth/operation-not-allowed"
        ? "Enable the Google sign-in provider in Firebase Console."
        : "Google sign-in failed. Please try again.",
      true
    );
  }
});

$("profileSignIn").addEventListener("click", async () => {
  if (!CLOUD_PROFILE_STORAGE_ALLOWED) return;
  try {
    await signInWithPopup(auth, new GoogleAuthProvider());
  } catch (error) {
    console.error("Profile Google sign-in failed", error.code);
    setProfileStatus(
      error.code === "auth/operation-not-allowed"
        ? "Enable the Google sign-in provider in Firebase Console."
        : "Google sign-in failed. Please try again.",
      {},
      true
    );
  }
});

$("profileSignOut").addEventListener("click", async () => {
  if (!CLOUD_PROFILE_STORAGE_ALLOWED) return;
  try {
    await signOut(auth);
  } catch (error) {
    console.error("Profile Google sign-out failed", error.code);
    setProfileStatus("Sign out failed. Please try again.", {}, true);
  }
});

$("signOutChat").addEventListener("click", async () => {
  try {
    await signOut(auth);
    chatTools = null;
  } catch (error) {
    console.error("Google sign-out failed", error.code);
    setChatStatus("Sign out failed. Please try again.", true);
  }
});

onAuthStateChanged(auth, (user) => {
  const uid = user?.uid ?? null;
  if (uid !== activeChatUid) {
    const previousUid = activeChatUid;
    const previousProfile = profileDirty ? profileValuesFromForm() : businessProfile;
    const previousProfileDraft = profileDirty;
    cancelVoiceInput();
    hideConfirm();
    $("text").value = "";
    decisionTools.reset();
    clearLoanMatches();
    clearSelectedPhoto("transaction");
    syncRunId += 1;
    syncInProgress = false;
    syncAgain = false;
    clearTimeout(syncTimer);
    setLedgerSyncControlsDisabled(false);
    chatTools = null;
    chatConsented = false;
    lastChatResult = null;
    $("chatQuestion").value = "";
    clearSelectedPhoto("chat");
    $("chatTrace").textContent = "";
    $("chatAnswer").textContent = "";
    activeChatUid = uid;
    activeProfileStorageKey = uid ? `${BUSINESS_PROFILE_KEY}:${uid}` : BUSINESS_PROFILE_KEY;
    if (uid) {
      let accountProfileExists = false;
      try {
        accountProfileExists = Boolean(window.localStorage.getItem(activeProfileStorageKey));
      } catch { /* Storage may be unavailable. */ }
      const mayCarryDeviceProfile = previousUid === null && !accountProfileExists &&
        (previousProfileDraft || normalizeBusinessProfile(previousProfile));
      if (mayCarryDeviceProfile && window.confirm(t(
        "Use the profile on this device for this signed-in Google account? It will not be uploaded unless you separately choose Save to Google."
      ))) {
        businessProfile = previousProfile;
        profileDirty = true;
      } else {
        businessProfile = readLocalBusinessProfile(window.localStorage, activeProfileStorageKey);
        profileDirty = false;
        if (mayCarryDeviceProfile) {
          setProfileStatus("The profile on this device was kept separate from your Google account.");
        }
      }
    } else {
      businessProfile = readLocalBusinessProfile(window.localStorage, BUSINESS_PROFILE_KEY);
      profileDirty = false;
    }
    fillBusinessProfile(businessProfile);
    activeLedgerStorageKey = STORAGE_KEY;
    if (uid) {
      const accountLedgerKey = `${STORAGE_KEY}:${uid}`;
      const migrationChoiceKey = `${STORAGE_KEY}:migration-choice:${uid}`;
      try {
        const legacyLedger = localStorage.getItem(STORAGE_KEY);
        const accountLedger = localStorage.getItem(accountLedgerKey);
        const migrationChoice = localStorage.getItem(migrationChoiceKey);
        if (legacyLedger && !accountLedger && !migrationChoice) {
          const migrate = window.confirm(t("Keep this browser's existing local records with this Google account? They will stay on this device until you enable sync, and will not appear in another account."));
          localStorage.setItem(migrationChoiceKey, migrate ? "accepted" : "declined");
          if (migrate) localStorage.setItem(accountLedgerKey, legacyLedger);
        }
      } catch {
        // Storage may be disabled; continue with an empty account ledger.
      }
      activeLedgerStorageKey = accountLedgerKey;
      if (CLOUD_LEDGER_SYNC_ALLOWED) {
        try {
          cloudSyncEnabled =
            localStorage.getItem(`${STORAGE_KEY}:cloud-sync:${uid}`) === "enabled";
        } catch {
          cloudSyncEnabled = false;
        }
      }
    } else {
      cloudSyncEnabled = false;
    }
    ledger = loadLedger(activeLedgerStorageKey);
    render();
  }
  if (!CLOUD_LEDGER_SYNC_ALLOWED) {
    setLedgerSyncStatus("Cloud ledger sync is not enabled yet.");
  } else if (cloudSyncEnabled && user) {
    setLedgerSyncStatus("Signed in · refreshing the account ledger…");
    void syncAccountLedger();
  } else if (user) {
    setLedgerSyncStatus("Signed in · click Merge with Google account to combine ledgers.");
  } else {
    setLedgerSyncStatus("Sign in with Google to merge ledgers.");
  }
  $("signInChat").hidden = Boolean(user);
  $("signOutChat").hidden = !user;
  $("profileSignIn").hidden = Boolean(user) || !CLOUD_PROFILE_STORAGE_ALLOWED;
  $("profileSignOut").hidden = !user || !CLOUD_PROFILE_STORAGE_ALLOWED;
  $("loadProfileCloud").hidden = !CLOUD_PROFILE_STORAGE_ALLOWED;
  $("saveProfileCloud").hidden = !CLOUD_PROFILE_STORAGE_ALLOWED;
  if (!CLOUD_PROFILE_STORAGE_ALLOWED) {
    setText($("profileAccountInfo"), "Google profile storage is not enabled in this app version. Your profile will stay on this device.");
  } else if (user?.email) {
    setText($("profileAccountInfo"), m("Google account: {email}", { email: user.email }));
  } else {
    setText($("profileAccountInfo"), "Sign in only if you want to save or load this profile from your Google account.");
  }
  if (user) {
    setChatStatus("Signed in. You can enable account sync from the Ledger tab.");
  } else {
    setChatStatus("Sign in with Google to ask questions.");
  }
});

$("askChat").addEventListener("click", askChat);
$("chatQuestion").addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    askChat();
  }
});

initInterface(() => {
  cancelVoiceInput();
  render();
  if (loanMatchesVisible) renderLoanMatches();
  if (lastChatResult) {
    renderTrace(lastChatResult.trace);
    renderChatAnswer(lastChatResult.text, lastChatResult.trace);
  }
});
setBadge("idle");
