import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { initDecisionTools } from "../src/decision-tools.js";
import { LOAN_PRODUCTS } from "../src/loan-products.js";
import { setLanguage } from "../src/i18n.js";

function node(tag = "div", value = "") {
  return {
    tag, value, textContent: "", children: [], listeners: {}, hidden: false, attributes: {},
    appendChild(child) { this.children.push(child); return child; },
    replaceChildren(...children) { this.children = children; },
    addEventListener(event, callback) { (this.listeners[event] ??= []).push(callback); },
    setAttribute(key, value) { this.attributes[key] = value; },
    click() { this.clicked = true; },
    remove() { this.removed = true; },
  };
}
const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const nodes = {};
for (const [, tag, attrs] of html.matchAll(/<(\w+)\b([^>]*)>/g)) {
  const id = attrs.match(/\bid="([^"]+)"/)?.[1];
  if (id) nodes[id] = node(tag, attrs.match(/\bvalue="([^"]*)"/)?.[1] ?? "");
}
const created = [];
globalThis.document = {
  body: node("body"), documentElement: {},
  getElementById: (id) => nodes[id],
  createElement: (tag) => { const value = node(tag); created.push(value); return value; },
  querySelectorAll: () => [],
};
let consent = false;
globalThis.window = { confirm: () => consent };
const blobs = [];
const revoked = [];
globalThis.URL.createObjectURL = (blob) => { blobs.push(blob); return `blob:report-${blobs.length}`; };
globalThis.URL.revokeObjectURL = (url) => { revoked.push(url); };
let ledger = [
  { type: "income", amount: 10000, category: "sales", date: "2026-11-01" },
  { type: "expense", amount: 1000, category: "rent", date: "2026-11-11" },
  { type: "expense", amount: 1000, category: "rent", date: "2026-11-21" },
  { type: "income", amount: 10000, category: "sales", date: "2026-12-01" },
  { type: "expense", amount: 1000, category: "rent", date: "2026-12-22" },
];
let profile = { businessName: "Shop A", ownerName: "Owner A", businessType: "Grocery" };
const control = initDecisionTools({
  getLedger: () => ledger, getProfile: () => profile, getProducts: () => LOAN_PRODUCTS,
  getApplicant: () => ({ amount: 1000000, businessMonths: 24, age: 35, hasTradeLicense: true }),
  today: () => "2026-12-22",
});
const trigger = (id, event = "click") => nodes[id].listeners[event].forEach((fn) => fn({ preventDefault() {} }));
trigger("simForm", "submit");
assert.equal(control.getSimulation(), null, "Empty inputs must not silently become zero assumptions");
for (const [id, value] of Object.entries({
  simPrincipal: "12000", simAnnualRate: "0", simMonths: "12",
  simInflow: "10000", simOutflow: "6000", simExisting: "1000", simOpening: "1000",
  simSalesDrop: "20", simCostRise: "10",
})) nodes[id].value = value;
trigger("simForm", "submit");
assert.equal(control.getSimulation().payment, 1000);
assert.equal(nodes.simResults.children[0].tag, "table");
assert.equal(nodes.simResults.children[0].children[2].children.length, 5);
nodes.simSalesDrop.value = "50";
trigger("simSalesDrop", "input");
assert.equal(control.getSimulation().input.salesDropPct, 50);
assert.equal(nodes.simSalesDropValue.textContent, "৫০%");
setLanguage("en");
control.refresh();
assert.equal(nodes.simSalesDropValue.textContent, "50%");
assert.match(nodes.simStatus.textContent, /first becomes negative/);
trigger("simUseRecords");
assert.equal(nodes.simInflow.value, String(Math.round(20000 * 30 / 52)));
trigger("passportBuild");
assert.equal(nodes.passportDownloads.hidden, false);
trigger("passportJson");
assert.equal(blobs.length, 0, "Download consent must be honored");
consent = true;
trigger("passportJson");
assert.equal(blobs.length, 1);
assert.equal(JSON.parse(await blobs[0].text()).business.businessName, "Shop A");
trigger("passportHtml");
assert.match(await blobs[1].text(), /Business readiness passport/);
profile = { businessName: "Shop B", ownerName: "Owner B", businessType: "Tailor" };
nodes.businessMonths.value = "24";
nodes.applicantAge.value = "35";
nodes.hasTradeLicense.checked = true;
control.reset();
assert.equal(nodes.passportDownloads.hidden, true);
assert.equal(nodes.passportPreview.children.length, 0);
assert.equal(control.getSimulation(), null);
assert.equal(nodes.businessMonths.value, "");
assert.equal(nodes.applicantAge.value, "");
assert.equal(nodes.hasTradeLicense.checked, false, "Application details must not carry across accounts");
trigger("passportJson");
assert.equal(JSON.parse(await blobs[2].text()).business.businessName, "Shop B", "An export must rebuild using the current owner, never cached preview data");
profile = {};
trigger("passportBuild");
assert.equal(nodes.passportDownloads.hidden, true);
ledger = [];
control.reset();
trigger("simUseRecords");
assert.match(nodes.simStatus.textContent, /At least 30 days/);
console.log("PASS Simulator and passport UI handlers validate inputs, refresh stress scenarios, honor download consent, and reset account-specific output");
