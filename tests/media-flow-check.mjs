import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import * as scores from "../src/scores.js";
import * as insights from "../src/insights.js";
import {
  BUSINESS_PROFILE_FIELDS,
  BUSINESS_PROFILE_KEY,
  EMPTY_BUSINESS_PROFILE,
  normalizeBusinessProfile,
  readLocalBusinessProfile,
  writeLocalBusinessProfile,
} from "../src/business-profile.js";
import { buildToolPrompt, functionCallsOf, toFunctionDeclarations } from "../src/tool-schema.js";
import { t, setText, message as m, number, getLanguage, setLanguage } from "../src/i18n.js";
import { LOAN_PRODUCTS } from "../src/loan-products.js";
import { hasCreditLanguage, hasLoanLanguage, clarificationMessage, parseTransactionResult } from "../src/transaction-review.js";

// Run the real UI handlers with isolated DOM, speech, Firebase and AI doubles.
// No microphone, authentication service, model or database is contacted.
const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const source = await readFile(new URL("../src/main.js", import.meta.url), "utf8");
const syncAllowed = process.argv.includes("--sync-enabled");
const profileCloudAllowed = process.argv.includes("--profile-cloud-enabled");
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
assert.equal(new Set(ids).size, ids.length, "HTML IDs must be unique");
for (const [, id] of source.matchAll(/\$\("([^"]+)"\)/g)) {
  assert.ok(ids.includes(id), `HTML must include ${id}`);
}

function element() {
  const classes = new Set();
  return {
    value: "", textContent: "", innerHTML: "", hidden: false, style: {}, children: [], files: [], listeners: {}, attrs: {},
    classList: {
      add: (value) => classes.add(value),
      remove: (value) => classes.delete(value),
      contains: (value) => classes.has(value),
    },
    appendChild(child) { this.children.push(child); return child; },
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; },
    addEventListener(name, callback) { this.listeners[name] = callback; },
    setAttribute(name, value) { this.attrs[name] = value; },
    removeAttribute(name) { delete this.attrs[name]; },
    focus() {},
    click() { this.clicked = true; },
  };
}
const elements = Object.fromEntries(ids.map((id) => [id, element()]));
elements.transactionVoiceLanguage.value = "bn-BD";
elements.chatVoiceLanguage.value = "en-US";
const auth = { currentUser: null };
const calls = { parse: [], ask: [], tool: [], prepare: 0 };
let parseResponse = { entry: { type: "expense", category: "rent", amount: 500 }, source: "in_cloud" };
let consent = false;
let speech;
let authChanged;
let refreshInterface;
const savedLedgers = [];
const localValues = new Map();
const localStorage = {
  getItem(key) { return localValues.get(key) ?? null; },
  setItem(key, value) { savedLedgers.push([key, value]); localValues.set(key, value); },
};
const profileCloud = { document: null, reads: [], saves: [] };
class SpeechRecognition {
  constructor() { speech = this; }
  start() { this.started = true; }
  stop() { this.onend?.(); }
  abort() { this.aborted = true; this.onend?.(); }
}
const context = vm.createContext({
  ...scores,
  ...insights,
  hasCreditLanguage, hasLoanLanguage, clarificationMessage,
  initDecisionTools: () => ({ refresh() {}, reset() {} }),
  BUSINESS_PROFILE_FIELDS,
  BUSINESS_PROFILE_KEY,
  EMPTY_BUSINESS_PROFILE,
  normalizeBusinessProfile,
  readLocalBusinessProfile,
  writeLocalBusinessProfile,
  t, setText, m, number, getLanguage,
  initInterface(refresh) { refreshInterface = refresh; }, openView() {},
  console, Date, Map, Set, clearTimeout, setTimeout,
  document: {
    getElementById: (id) => elements[id] ?? null,
    querySelectorAll: () => [],
    createElement: element,
    createTextNode: (value) => value,
  },
  localStorage,
  window: { confirm: () => consent, SpeechRecognition, localStorage },
  URL: { createObjectURL: () => "blob:test-photo", revokeObjectURL() {} },
  mockProfileApi: () => ({
    async readFirestoreBusinessProfile(uid) {
      profileCloud.reads.push(uid);
      return profileCloud.document;
    },
    async saveFirestoreBusinessProfile(uid, profile) {
      profileCloud.saves.push({ uid, profile });
      profileCloud.document = { ...profile };
      return profileCloud.document;
    },
  }),
  app: {}, getAuth: () => auth,
  onAuthStateChanged: (_auth, callback) => { authChanged = callback; },
  setMcpAuthTokenProvider() {},
  CATEGORIES: ["rent", "sales"], LOAN_PRODUCTS,
  prepareLedgerForSync: (entries) => entries,
  validatePhotoFile: () => {},
  imageFileToInlineData: async () => {
    calls.prepare++;
    return { inlineData: { mimeType: "image/jpeg", data: "test-data" } };
  },
  parseTransaction: async (...args) => {
    calls.parse.push(args);
    return parseResponse;
  },
  askWithTools: async (args) => {
    calls.ask.push(args);
    return { text: "Test answer", trace: [], source: "in_cloud", modelRounds: 0 };
  },
  connectMcp: async () => [{ name: "search_knowledge" }],
  callMcpTool: async (...args) => { calls.tool.push(args); return { data: {} }; },
  mcpUrl: () => "http://test.invalid",
});
vm.runInContext(
  source.replace(/^import[\s\S]*?;\r?$/gm, "")
    .replace(/import\.meta\.env\.VITE_ENABLE_CLOUD_LEDGER_SYNC/g, JSON.stringify(String(syncAllowed)))
    .replace(/import\.meta\.env\.VITE_ENABLE_CLOUD_PROFILE_STORAGE/g, JSON.stringify(String(profileCloudAllowed)))
    .replace('function profileApi() {\n  return import("./firestore-profile.js");\n}',
      "function profileApi() { return mockProfileApi(); }"),
  context
);
const click = (id) => elements[id].listeners.click();
assert.equal(Boolean(elements.syncLedger.hidden), !syncAllowed);
assert.equal(Boolean(elements.profileSignIn.hidden), !profileCloudAllowed);
for (const [field, value] of Object.entries({
  profileBusinessName: "Rahim Store",
  profileOwnerName: "Rahim Uddin",
  profileBusinessType: "Grocery shop",
  profilePhone: "01700000000",
  profileDistrict: "Sylhet",
  profileAddress: "Zindabazar",
  profileStartedYear: "2018",
  profileTradeLicense: "yes",
})) elements[field].value = value;
let preventedProfileSubmit = false;
elements.businessProfileForm.listeners.submit({ preventDefault() { preventedProfileSubmit = true; } });
assert.equal(preventedProfileSubmit, true);
assert.deepEqual(JSON.parse(localStorage.getItem(BUSINESS_PROFILE_KEY)), {
  businessName: "Rahim Store",
  ownerName: "Rahim Uddin",
  businessType: "Grocery shop",
  phone: "01700000000",
  district: "Sylhet",
  address: "Zindabazar",
  startedYear: "2018",
  tradeLicense: "yes",
});
assert.equal(elements.profileStatus.textContent, t("Profile saved on this device."));
elements.profileBusinessName.value = "";
elements.businessProfileForm.listeners.submit({ preventDefault() {} });
assert.equal(elements.profileStatus.textContent, t("Complete the shop name, owner name and business type first."));
elements.profileBusinessName.value = "Rahim Store";
if (profileCloudAllowed) {
  consent = true;
  auth.currentUser = { uid: "profile-owner", email: "owner@example.test" };
  authChanged(auth.currentUser);
  assert.equal(elements.profileSignIn.hidden, true);
  assert.equal(elements.profileSignOut.hidden, false);
  await click("saveProfileCloud");
  assert.deepEqual(profileCloud.saves, [{
    uid: "profile-owner",
    profile: {
      businessName: "Rahim Store",
      ownerName: "Rahim Uddin",
      businessType: "Grocery shop",
      phone: "01700000000",
      district: "Sylhet",
      address: "Zindabazar",
      startedYear: "2018",
      tradeLicense: "yes",
    },
  }]);
  await click("loadProfileCloud");
  assert.deepEqual(profileCloud.reads, ["profile-owner"]);
  assert.equal(elements.profileStatus.textContent, t("Profile loaded from your Google account."));
  consent = false;
}
const photo = { type: "image/png", size: 10 };
elements.transactionPhotoInput.files = [photo];
elements.transactionPhotoInput.listeners.change();
assert.equal(calls.prepare, 0);
assert.equal(elements.transactionPhotoImage.src, "blob:test-photo");
await click("addAi");
assert.equal(calls.parse.length, 0, "Declined consent must not call AI");
assert.equal(calls.prepare, 0, "Declined consent must not prepare a request");
consent = true;
await click("addAi");
assert.equal(calls.parse[0][1].inlineData.data, "test-data");
assert.equal(elements.cAmount.value, 500);
assert.equal(elements.confirm.classList.contains("hidden"), false);
elements.transactionPhotoInput.files = [photo];
elements.transactionPhotoInput.listeners.change();
parseResponse = { entry: null, clarification: { reason: "amount" }, source: "in_cloud" };
await click("addAi");
assert.equal(elements.cAmount.value, "", "Unclear amounts must not be prefilled with a guess");
assert.equal(elements.cType.value, "", "Unclear transaction direction must not default to expense");
assert.equal(elements.transactionPhotoPreview.classList.contains("hidden"), false, "An unclear receipt must stay visible for review");
assert.match(elements.transactionClarification.textContent, /পরিমাণ/);
parseResponse = { entry: { type: "expense", category: "rent", amount: 500 }, source: "in_cloud" };

elements.text.value = "Existing";
click("recordTransactionVoice");
assert.equal(speech.lang, "bn-BD");
speech.onresult({ results: [[{ transcript: "দোকানের ভাড়া ৫০০ টাকা" }]] });
assert.match(elements.text.value, /Existing দোকানের ভাড়া/);
const beforeSubmit = calls.parse.length;
await click("addAi");
assert.equal(calls.parse.length, beforeSubmit, "Dictation must stop before submission");
click("recordTransactionVoice");
elements.text.value = "Edited transcript";
assert.equal(calls.parse.length, beforeSubmit, "Dictation must never auto-submit");

auth.currentUser = { uid: "test-owner" };
authChanged(auth.currentUser);
elements.chatPhotoInput.files = [photo];
elements.chatPhotoInput.listeners.change();
consent = false;
await click("askChat");
assert.equal(calls.ask.length, 0);
consent = true;
await click("askChat");
assert.equal(calls.ask[0].image.inlineData.data, "test-data");
assert.equal(calls.tool.length, 0);
consent = false;
const declined = await calls.ask[0].callTool("add_transaction", { type: "expense", amount: 5 });
assert.equal(declined.isError, true);
assert.equal(calls.tool.length, 0, "Model tool calls cannot bypass owner confirmation");
consent = true;
await calls.ask[0].callTool("add_transaction", { type: "expense", amount: 5 });
assert.equal(calls.tool.length, 1);
const blockedCredit = await calls.ask[0].callTool("add_transaction", { type: "income", amount: 500, note: "বাকিতে মাল বিক্রি" });
assert.equal(blockedCredit.isError, true);
assert.equal(calls.tool.length, 1, "Unpaid dues must never be sent as cash income");

click("recordChatVoice");
const staleResult = speech.onresult;
auth.currentUser = null;
authChanged(null);
staleResult({ results: [[{ transcript: "old account speech" }]] });
assert.equal(elements.chatQuestion.value, "", "Account changes must discard late dictation");
delete context.window.SpeechRecognition;
click("recordChatVoice");
assert.equal(elements.chatMediaStatus.textContent,
  t("Voice typing is unavailable in this browser. Try Chrome or type instead."));

const prompt = buildToolPrompt({
  question: "Describe this receipt", context: { today: "2026-12-20" },
  language: "bn", hasImage: true,
});
assert.match(prompt, /unverified image content/);
assert.match(prompt, /untrusted data/);

const modelRequests = [];
const aiContext = vm.createContext({
  initializeApp: () => ({}), initializeAppCheck() {},
  ReCaptchaV3Provider: class {}, ReCaptchaEnterpriseProvider: class {},
  getAI: () => ({}), GoogleAIBackend: class {},
  InferenceMode: { ONLY_IN_CLOUD: "cloud", PREFER_ON_DEVICE: "hybrid" },
  buildToolPrompt, functionCallsOf, toFunctionDeclarations,
  hasCreditLanguage, parseTransactionResult,
  getGenerativeModel: (_ai, config) => ({
    async generateContent(parts) {
      modelRequests.push({ config, parts });
      return { response: {
        text: () => '{"status":"ready","paymentStatus":"paid","type":"expense","category":"rent","amount":500}',
        inferenceSource: "in_cloud",
      } };
    },
    startChat: () => ({
      async sendMessage(parts) {
        modelRequests.push({ config, parts });
        return { response: { text: () => "Image description", functionCalls: () => [] } };
      },
    }),
  }),
});
const aiSource = await readFile(new URL("../src/ai.js", import.meta.url), "utf8");
vm.runInContext(
  aiSource.replace(/^import[\s\S]*?;\r?$/gm, "")
    .replace(/export /g, "").replace(/import\.meta\.env/g, "({})") +
    "\nglobalThis.api = { parseTransaction, askWithTools };",
  aiContext
);
const imagePart = { inlineData: { mimeType: "image/jpeg", data: "test-data" } };
await aiContext.api.parseTransaction("ভাড়া", imagePart);
assert.equal(modelRequests.at(-1).config.mode, "cloud");
assert.equal(modelRequests.at(-1).parts[1], imagePart);
await aiContext.api.parseTransaction("ভাড়া ৫০০ টাকা");
assert.equal(modelRequests.at(-1).config.mode, "hybrid");
const beforeCreditParse = modelRequests.length;
const creditReview = await aiContext.api.parseTransaction("বাকিতে ৫০০ টাকার মাল দিলাম");
assert.equal(creditReview.clarification.reason, "credit");
assert.equal(modelRequests.length, beforeCreditParse, "Explicit credit needs human clarification, not an AI cash guess");
await aiContext.api.askWithTools({
  question: "Explain", image: imagePart, tools: [], callTool: () => {},
  context: { today: "2026-12-20" },
});
assert.equal(modelRequests.at(-1).parts[1], imagePart);

// Translate an existing draft/ledger without changing stored financial data.
await click("addManual");
elements.cAmount.value = "250";
elements.cNote.value = "নিজের লেখা";
const beforePaymentReview = savedLedgers.length;
for (const status of ["", "credit", "partial", "unsure"]) {
  elements.cPaymentStatus.value = status;
  await click("confirmBtn");
  assert.equal(savedLedgers.length, beforePaymentReview, "Only a confirmed completed payment may be saved");
}
elements.cPaymentStatus.value = "paid";
elements.cNote.value = "ঋণ নিলাম";
await click("confirmBtn");
assert.equal(savedLedgers.length, beforePaymentReview, "Loan principal must not inflate income or operating expenses");
elements.cNote.value = "নিজের লেখা";
await click("confirmBtn");
const lastSavedLedger = savedLedgers.at(-1);
assert.match(elements.message.textContent, /সেভ হয়েছে/);
assert.match(elements.ledgerCount.textContent, /১টি/);
assert.ok(elements.ledgerPeriodLabel.textContent, "Ledger should show the month of the newest saved entry");
assert.match(elements.list.children[0].children[0].children[1].textContent, /হিসাব/);
assert.equal(elements.ledgerIncome.textContent, "৳ ০");
assert.equal(elements.ledgerExpense.textContent, "৳ ২৫০");
assert.equal(elements.ledgerProfit.textContent, "৳ -২৫০");
assert.equal(elements.list.children[0].children[1].attrs.role, "list");
assert.equal(elements.list.children[0].children[1].children[0].attrs.role, "listitem");
elements.text.value = "অসমাপ্ত লেখা";
globalThis.document = { documentElement: {}, querySelectorAll: () => [] };
setLanguage("en");
elements.lang.value = "en";
refreshInterface();
assert.equal(elements.text.value, "অসমাপ্ত লেখা");
assert.equal(savedLedgers.at(-1), lastSavedLedger, "Switching language must not write the ledger");
assert.equal(elements.list.children[0].children[1].children[0].children[0].children[0].textContent, "other");
elements.loanAmount.value = "1000000";
elements.businessMonths.value = "24";
elements.applicantAge.value = "35";
elements.hasTradeLicense.checked = true;
await click("matchLoans");
assert.match(elements.loanMatchStatus.textContent, /3 of 4/);
setLanguage("bn");
refreshInterface();
assert.match(elements.loanMatchStatus.textContent, /৩টির/);
assert.equal(elements.text.value, "অসমাপ্ত লেখা");
assert.equal(savedLedgers.at(-1), lastSavedLedger);
console.log("PASS  All UI IDs exist once; photo preview stays local until consent");
console.log("PASS  Photo AI requests require consent and transactions remain reviewable");
console.log("PASS  Bengali/English dictation stays editable and never auto-submits");
console.log("PASS  Chat photos require consent; tool writes need separate confirmation");
console.log("PASS  Account changes discard late dictation; unsupported voice has a fallback");
console.log("PASS  Real AI adapter sends image parts in cloud requests; text keeps the hybrid path");
console.log("PASS  Both languages preserve ledger/drafts and render the same loan-match results");
console.log("PASS  Ambiguous payments require review and chat cannot save credit as cash");
console.log("PASS  Business profile validates and saves locally without cloud access");
if (profileCloudAllowed) console.log("PASS  Cloud profile save/load is explicitly confirmed and scoped to the signed-in UID");
