import assert from "node:assert/strict";
import { hasCreditLanguage, hasLoanLanguage, parseTransactionResult, clarificationMessage } from "../src/transaction-review.js";

const ready = { status: "ready", paymentStatus: "paid", type: "expense", category: "rent", amount: 500 };
assert.deepEqual(parseTransactionResult(JSON.stringify(ready)).entry, { type: "expense", category: "rent", amount: 500 });
for (const text of ["বাকি দিলাম", "বাকী রইল", "ধার নিলাম", "unpaid sale", "sold on credit", "loan principal"]) {
  assert.equal(hasCreditLanguage(text), true);
}
assert.equal(hasCreditLanguage("ভাড়া ৫০০ টাকা দিলাম"), false);
assert.equal(hasLoanLanguage("ঋণ নিলাম ৫০০০ টাকা"), true);
assert.equal(hasLoanLanguage("borrowed 5000"), true);
assert.equal(hasLoanLanguage("cash received from a customer"), false);
for (const [change, reason] of [
  [{ status: undefined }, "payment_status"],
  [{ paymentStatus: "credit" }, "payment_status"],
  [{ amount: "500" }, "amount"],
  [{ amount: 0 }, "amount"],
  [{ amount: -1 }, "amount"],
  [{ type: "sale" }, "direction"],
  [{ status: "needs_clarification", reason: "multiple" }, "multiple"],
  [{ status: "needs_clarification", reason: "<script>bad</script>" }, "payment_status"],
]) {
  const result = parseTransactionResult(JSON.stringify({ ...ready, ...change }));
  assert.equal(result.entry, null);
  assert.equal(result.clarification.reason, reason);
  assert.ok(clarificationMessage(reason));
}
assert.throws(() => parseTransactionResult("not JSON"));
console.log("PASS Strict transaction parsing clarifies unknown payments, amounts and directions without inventing entries");
