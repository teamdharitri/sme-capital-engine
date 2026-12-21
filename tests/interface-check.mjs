import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const storage = new Map();
globalThis.localStorage = {
  getItem: (key) => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
};
const nodes = [];
const ids = new Map();
const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const css = await readFile(new URL("../src/style.css", import.meta.url), "utf8");
assert.match(css, /:is\(#recordTransactionVoice, #recordChatVoice\)\s*\{\s*--button-icon: var\(--action-mic\)/);
assert.match(css, /:is\(#recordTransactionVoice, #recordChatVoice\)\[aria-pressed="true"\]\s*\{\s*--button-icon: var\(--action-stop\)/);
assert.match(css, /mask: var\(--button-icon\) center \/ contain no-repeat/);
for (const icon of ["mic", "stop", "edit", "check", "close", "sync", "save", "cloud", "download", "login", "logout", "trash", "chart", "plus"]) {
  assert.match(css, new RegExp(`--action-${icon}: url\\("data:image/svg\\+xml,`));
}
for (const [, tag, attributes] of html.matchAll(/<([a-z][a-z0-9]*)\b([^>]*)>/gi)) {
  const attrs = Object.fromEntries([...attributes.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
  const classes = new Set((attrs.class ?? "").split(" "));
  const node = {
    tag, attrs, textContent: "", value: attrs.value ?? "", hidden: /\bhidden\b/.test(attributes),
    dataset: Object.fromEntries(Object.entries(attrs).filter(([key]) => key.startsWith("data-"))
      .map(([key, value]) => [key.slice(5).replace(/-([a-z])/g, (_, char) => char.toUpperCase()), value])),
    classList: {
      toggle(name, enabled) { if (enabled) classes.add(name); else classes.delete(name); },
      contains: (name) => classes.has(name),
    },
    getAttribute: (key) => attrs[key] ?? null,
    setAttribute: (key, value) => { attrs[key] = value; },
    removeAttribute: (key) => { delete attrs[key]; },
    listeners: {},
    addEventListener(name, callback) { this.listeners[name] = callback; },
    focus() { this.focused = true; },
  };
  nodes.push(node);
  if (attrs.id) ids.set(attrs.id, node);
}
const documentMock = {
  body: { dataset: {} },
  documentElement: { lang: "" },
  getElementById: (id) => ids.get(id),
  querySelectorAll(selector) {
    if (selector.startsWith(".")) return nodes.filter((node) => node.classList.contains(selector.slice(1)));
    const key = selector.slice(1, -1);
    return nodes.filter((node) => Object.hasOwn(node.attrs, key));
  },
};
const windowEvents = {};
globalThis.document = documentMock;
globalThis.window = {
  location: { hash: "" }, scrollTo() {},
  addEventListener(name, callback) { windowEvents[name] = callback; },
};
const i18n = await import("../src/i18n.js");
const { initInterface, openView } = await import("../src/interface.js");
assert.equal(i18n.getLanguage(), "bn");
const guideSteps = nodes.filter((node) => node.classList.contains("guide-step"));
assert.equal(guideSteps.length, 6, "The home guide should explain the main user journey in six steps");
const guideLinks = nodes.filter((node) => node.classList.contains("guide-link"));
assert.deepEqual(guideLinks.map((node) => node.attrs.href), ["#ledger", "#loans", "#assistant"]);
assert.ok(nodes.some((node) => node.attrs["data-view"] === "profile"), "The business profile must have a navigation item");
assert.equal(nodes.filter((node) => node.attrs["data-panel"]).length, 5);
for (const node of nodes) {
  for (const [key, value] of Object.entries(node.attrs)) {
    if (key === "data-i18n" || key.startsWith("data-i18n-") && key !== "data-i18n-dynamic") {
      assert.ok(i18n.translations[value], `Missing Bengali copy for ${value}`);
    }
  }
}
let refreshes = 0;
initInterface(() => { refreshes++; });
assert.equal(documentMock.documentElement.lang, "bn");
assert.equal(ids.get("lang").value, "bn", "First AI requests must default to Bengali");
assert.equal(ids.get("homePanel").hidden, false);
assert.equal(ids.get("assistantPanel").hidden, true);
assert.equal(ids.get("languageEn").classList.contains("selected"), false);
const textBefore = "রসিদের আমার নিজের বিবরণ";
ids.get("text").value = textBefore;
i18n.setText(ids.get("message"), "Saved.");
assert.equal(ids.get("message").textContent, "সেভ হয়েছে।");
ids.get("languageToggle").listeners.click();
assert.equal(i18n.getLanguage(), "en");
assert.equal(documentMock.documentElement.lang, "en");
assert.equal(storage.get(i18n.LANGUAGE_KEY), "en");
assert.equal(ids.get("text").value, textBefore, "User input must not be translated or lost");
assert.equal(ids.get("message").textContent, "Saved.");
assert.equal(ids.get("lang").value, "en");
assert.equal(ids.get("chatVoiceLanguage").value, "en-US");
assert.equal(ids.get("languageEn").classList.contains("selected"), true);
assert.equal(ids.get("text").attrs.placeholder, "For example: I paid ৳5,000 in shop rent today");
const reloaded = await import("../src/i18n.js?persisted");
assert.equal(reloaded.getLanguage(), "en", "A reload must remember English");
const reviewState = ids.get("confirm").hidden;
openView("assistant");
assert.equal(ids.get("assistantPanel").hidden, false);
assert.equal(ids.get("homePanel").hidden, true);
assert.equal(ids.get("confirm").hidden, reviewState, "Navigation must not mutate review state");
openView("profile");
assert.equal(ids.get("profilePanel").hidden, false);
assert.equal(ids.get("assistantPanel").hidden, true);
openView("assistant");
const example = nodes.find((node) => node.dataset.question === "Show my business summary");
example.listeners.click();
assert.equal(ids.get("chatQuestion").value, "Show my business summary");
assert.equal(ids.get("chatQuestion").focused, true);
window.location.hash = "#loans";
windowEvents.hashchange();
assert.equal(ids.get("loansPanel").hidden, false);
window.location.hash = "#not-a-view";
windowEvents.hashchange();
assert.equal(ids.get("homePanel").hidden, false);
ids.get("languageToggle").listeners.click();
assert.equal(i18n.getLanguage(), "bn");
assert.equal(ids.get("lang").value, "bn");
assert.equal(ids.get("message").textContent, "সেভ হয়েছে।");
assert.equal(refreshes, 2);
window.location.hash = "#ledger";
const skipLink = nodes.find((node) => node.classList.contains("skip-link"));
let skipped = false;
skipLink.listeners.click({ preventDefault() { skipped = true; } });
assert.equal(skipped, true);
assert.equal(window.location.hash, "#ledger", "Skip link must not switch away from the current screen");
globalThis.localStorage = {
  getItem() { throw new Error("storage blocked"); },
  setItem() { throw new Error("storage blocked"); },
};
const blocked = await import("../src/i18n.js?storage-blocked");
assert.equal(blocked.getLanguage(), "bn");
assert.doesNotThrow(() => blocked.setLanguage("en"));
console.log("PASS Bengali-first UI and AI language, with complete static translation coverage");
console.log("PASS Six-step merchant guide links to the ledger, loan readiness and AI assistant");
console.log("PASS Business profile is available as its own navigation page");
console.log("PASS Persistent English toggle, dynamic status translation and storage-denied fallback");
console.log("PASS Language changes preserve drafts; four-view navigation preserves form state");
console.log("PASS Example questions fill the draft without contacting AI");
console.log("PASS Decorative action icons and microphone/stop states work independently of translated labels");
