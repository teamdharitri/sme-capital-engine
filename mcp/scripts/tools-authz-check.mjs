import assert from "node:assert/strict";
import { registerTools } from "../src/tools.js";

const ownerUid = "verified-firebase-user";
const calls = [];
const handlers = {};
const store = {
  backend: "test",
  async getChunks() {
    return [];
  },
  async listProducts() {
    return [];
  },
  async getProduct() {
    return null;
  },
  async getProfile(businessId) {
    calls.push({ name: "getProfile", businessId });
    return null;
  },
  async listTransactions(businessId, options) {
    calls.push({ name: "listTransactions", businessId, options });
    return [];
  },
  async addTransaction(businessId, input) {
    calls.push({ name: "addTransaction", businessId, input });
    return { id: "transaction-1", businessId, ...input };
  },
};

registerTools(
  {
    registerTool(name, _definition, handler) {
      handlers[name] = handler;
    },
  },
  store,
  { userId: ownerUid }
);

await handlers.get_business_summary({ loanAmount: 100000 });
await handlers.list_transactions({ limit: 10 });
const trust = await handlers.evaluate_input_trust({
  principal: 100000, monthlyInflow: 60000, monthlyOutflow: 40000,
  businessId: "attacker-selected-owner",
  businessMonths: 24,
});
const saved = await handlers.add_transaction({
  businessId: "attacker-selected-owner",
  type: "expense",
  category: "rent",
  amount: 500,
});

assert.deepEqual(
  calls.map(({ name, businessId }) => ({ name, businessId })),
  [
    { name: "listTransactions", businessId: ownerUid },
    { name: "listTransactions", businessId: ownerUid },
    { name: "listTransactions", businessId: ownerUid },
    { name: "getProfile", businessId: ownerUid },
    { name: "addTransaction", businessId: ownerUid },
  ]
);
assert.equal(saved.content[0].text.includes(ownerUid), false);
assert.equal(saved.content[0].text.includes("attacker-selected-owner"), false);
const trustText = trust.content[0].text;
assert.equal(trustText.includes(ownerUid), false);
assert.equal(trustText.includes("attacker-selected-owner"), false);
console.log("PASS  every ledger read/write uses the verified Firebase UID");
console.log("PASS  caller-provided business IDs are ignored and not returned");
console.log("PASS  evaluate_input_trust never echoes the verified UID or caller-provided owner id");
