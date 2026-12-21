import assert from "node:assert/strict";
import { buildBusinessPassport, passportRows, passportToHtml } from "../src/business-passport.js";
import { LOAN_PRODUCTS } from "../src/loan-products.js";

const input = {
  generatedOn: "2026-12-22", language: "en",
  profile: {
    businessName: 'Shop <script>alert("x")</script>', ownerName: "Owner", businessType: "Grocery",
    phone: "secret-phone", address: "secret-address",
  },
  ledger: [
    { id: "secret-id", type: "income", amount: 1000, category: "sales", date: "2026-12-01", note: "secret-note" },
    { type: "expense", amount: 200, category: "rent", date: "2026-12-22" },
  ],
  products: LOAN_PRODUCTS,
  applicant: { amount: 1000000, businessMonths: 24, age: 35, hasTradeLicense: true },
};
const passport = buildBusinessPassport(input);
assert.equal(passport.records.cashSurplus, 800);
assert.equal(passport.records.calendarDays, 22);
assert.equal(passport.loanChecks.length, 2, "Fictional products must not enter a readiness passport");
assert.equal(passport.loanChecks[1].checks.every((check) => check.status === "met"), true);
assert.equal(passport.loanChecks[0].checks.find((check) => check.key === "Business age").status, "unknown");
const serialized = JSON.stringify(passport);
for (const secret of ["secret-phone", "secret-address", "secret-id", "secret-note"]) assert.equal(serialized.includes(secret), false);
const html = passportToHtml(passport);
assert.equal(html.includes("<script>"), false);
assert.match(html, /&lt;script&gt;/);
assert.match(html, /default-src 'none'/);
assert.match(html, /not a bank certificate/);
assert.equal(html.includes("Demo Small Business Loan"), false);
assert.match(html, /https:\/\/idlc.com\/sme-loan/);
assert.equal(passportRows(passport).some(([key, value]) => key === "Cash surplus" && value === "৳ 800"), true);
const missing = buildBusinessPassport({ ...input, applicant: {} });
assert.equal(missing.loanChecks[1].checks.filter((check) => check.status === "missing").length, 4);
const outside = buildBusinessPassport({ ...input, applicant: { amount: 60000000, businessMonths: 1, age: 19, hasTradeLicense: false } });
assert.equal(outside.loanChecks[1].checks.every((check) => check.status === "not_met"), true);
const unsafeSource = buildBusinessPassport({ ...input, products: [{ ...LOAN_PRODUCTS[0], sourceUrl: "javascript:alert(1)" }] });
assert.equal(unsafeSource.loanChecks[0].sourceUrl, null);
assert.equal(passportToHtml(unsafeSource).includes("javascript:"), false);
const bnHtml = passportToHtml(buildBusinessPassport({ ...input, language: "bn" }));
assert.match(bnHtml, /ব্যবসার প্রস্তুতি পাসপোর্ট/);
assert.match(bnHtml, /নগদ উদ্বৃত্ত/);
for (const patch of [
  { ledger: [] }, { profile: {} }, { generatedOn: "not-a-date" },
  { ledger: [{ ...input.ledger[0], amount: Infinity }] },
  { ledger: [{ ...input.ledger[0], date: "2027-01-01" }] },
  { ledger: [{ ...input.ledger[0], date: "2026-02-30" }] },
]) assert.throws(() => buildBusinessPassport({ ...input, ...patch }));
assert.equal(input.ledger[0].note, "secret-note", "Reports must not mutate original records");
console.log("PASS Business passport uses real aggregates, distinguishes missing/unknown/unmet checks, excludes demo products and sensitive fields, and escapes offline HTML");
