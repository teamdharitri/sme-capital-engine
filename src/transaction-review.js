const CATEGORIES = new Set(["sales", "rent", "salary", "inventory", "utilities", "transport", "other"]);
const REASONS = new Set(["payment_status", "amount", "direction", "multiple", "credit"]);

// A conservative prompt for human review, not a debt classifier or accounting model.
export function hasCreditLanguage(text) {
  return /বাকি|বাকী|ধার|দেনা|পাওনা|ঋণ|\b(?:credit|dues?|owed|owing|unpaid|receivable|payable|loan|borrowed|lent|debt)\b/i.test(String(text));
}

export function hasLoanLanguage(text) {
  return /ঋণ|ধার|\b(?:loan|borrowed|borrowing|lent|lending|principal)\b/i.test(String(text));
}

export function clarificationMessage(reason) {
  return ({
    payment_status: "Did money actually change hands? Confirm payment before saving.",
    credit: "Is this paid, partly paid, or on credit? Unpaid dues cannot be saved as cash.",
    amount: "The amount is unclear. Enter only the money actually paid or received.",
    direction: "Did your business receive or pay money? Choose the direction.",
    multiple: "There may be several transactions. Review and save one cash movement at a time.",
  })[reason] ?? "Did money actually change hands? Confirm payment before saving.";
}

export function parseTransactionResult(raw) {
  const cleaned = String(raw).replace(/```json|```/gi, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("The AI reply did not contain a transaction.");
  const data = JSON.parse(cleaned.slice(start, end + 1));
  const clarify = (reason) => ({ entry: null, clarification: { reason } });
  if (data.status === "needs_clarification") {
    return clarify(REASONS.has(data.reason) ? data.reason : "payment_status");
  }
  // Older/partial responses are not evidence that a cash payment happened.
  if (data.status !== "ready" || data.paymentStatus !== "paid") return clarify("payment_status");
  if (data.type !== "income" && data.type !== "expense") return clarify("direction");
  if (typeof data.amount !== "number" || !Number.isFinite(data.amount) || data.amount <= 0) {
    return clarify("amount");
  }
  return {
    entry: { type: data.type, category: CATEGORIES.has(data.category) ? data.category : "other", amount: data.amount },
    clarification: null,
  };
}
