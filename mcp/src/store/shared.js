// দুই ব্যাকএন্ড (memory ও firestore) একই আকৃতির পণ্য তথ্য ফেরত দেয়,
// যাতে অ্যাপ ও চ্যাটবট সবসময় একই কথা বলে।
export function toPublicProduct(product) {
  return {
    id: product.id,
    name: product.name,
    provider: product.provider,
    isDemo: Boolean(product.isDemo),
    minAmount: product.minAmount ?? null,
    maxAmount: product.maxAmount ?? null,
    minBusinessMonths: product.minBusinessMonths ?? null,
    tenureMonthsMax: product.tenureMonthsMax ?? null,
    interestRate: product.interestRate ?? null,
    applicantAgeMin: product.applicantAgeMin ?? null,
    applicantAgeMax: product.applicantAgeMax ?? null,
    requiresTradeLicense: product.requiresTradeLicense ?? null,
    description: product.description ?? "",
    sourceUrl: product.sourceUrl ?? null,
    verifiedOn: product.verifiedOn ?? null,
  };
}

export function normalizeTransaction(input) {
  const amount = Number(input.amount);
  const type = input.type === "income" ? "income" : "expense";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(input.date ?? ""))
    ? String(input.date)
    : new Date().toISOString().slice(0, 10);
  return {
    type,
    category: String(input.category ?? "other"),
    amount: Number.isFinite(amount) ? Math.abs(amount) : 0,
    note: String(input.note ?? "").slice(0, 200),
    date,
  };
}
