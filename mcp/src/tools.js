// MCP টুলগুলো: ডেটাবেস পড়া, RAG অনুসন্ধান, যোগ্যতা যাচাই এবং নতুন লেনদেন লেখা।
// প্রতিটি টুল কেবল যাচাইকৃত ডেটাই ফেরত দেয় — কোনো শর্ত অনুমান করে বানানো হয় না।
import { z } from "zod";
import {
  LOAN_MONTHS,
  LOAN_RATE,
  hasEnoughData,
  healthScore,
  loanReadiness,
  monthlyInstallment,
  summarize,
} from "../../src/scores.js";
import { trustScore } from "../../src/trust-score.js";
import { createRetriever } from "./retrieve.js";

const text = (payload) => ({
  content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
});

function checkApplicantAge(product, age) {
  if (product.applicantAgeMin === null || product.applicantAgeMin === undefined) {
    return { requirement: "applicant_age", status: "unknown", text: "আবেদনকারীর বয়সের শর্ত উৎসে প্রকাশিত নেই।" };
  }
  const range = `${product.applicantAgeMin}–${product.applicantAgeMax} বছর`;
  if (age === null || age === undefined) {
    return { requirement: "applicant_age", status: "missing", text: `আবেদনকারীর বয়স ${range} হতে হবে; ব্যবহারকারীর বয়স দেওয়া হয়নি।` };
  }
  const ok = age >= product.applicantAgeMin && age <= product.applicantAgeMax;
  return { requirement: "applicant_age", status: ok ? "met" : "failed", text: `আবেদনকারীর বয়স ${range} হতে হবে।` };
}

function checkTradeLicense(product, hasLicense) {
  if (product.requiresTradeLicense === null || product.requiresTradeLicense === undefined) {
    return { requirement: "trade_license", status: "unknown", text: "ট্রেড লাইসেন্সের শর্ত উৎসে প্রকাশিত নেই।" };
  }
  if (hasLicense === null || hasLicense === undefined) {
    return { requirement: "trade_license", status: "missing", text: "ট্রেড লাইসেন্স আছে কি না তা জানানো হয়নি।" };
  }
  return {
    requirement: "trade_license",
    status: hasLicense ? "met" : "failed",
    text: "বৈধ ট্রেড লাইসেন্স প্রয়োজন।",
  };
}

export const TOOL_NAMES = [
  "search_knowledge",
  "list_loan_products",
  "get_loan_product",
  "check_eligibility",
  "get_business_summary",
  "evaluate_input_trust",
  "list_transactions",
  "add_transaction",
];

export function registerTools(server, store, { userId = "local-development" } = {}) {
  let retriever = null;
  let retrieverChunks = 0;

  async function getRetriever() {
    const chunks = await store.getChunks();
    // কর্পাস বদলালে সূচি নতুন করে বানানো হয়
    if (!retriever || chunks.length !== retrieverChunks) {
      retriever = createRetriever(chunks);
      retrieverChunks = chunks.length;
    }
    return retriever;
  }

  server.registerTool(
    "search_knowledge",
    {
      title: "যাচাইকৃত জ্ঞানভাণ্ডার থেকে খোঁজা (RAG)",
      description:
        "Search the verified knowledge base (loan product terms, documents, how the scores work, privacy) and return the most relevant passages with their source links and verification dates. Always call this before answering any question about loan terms or eligibility, and answer only from what it returns.",
      inputSchema: {
        query: z.string().min(1).describe("The owner's question, in Bangla or English"),
        limit: z.number().int().min(1).max(10).optional().describe("How many passages to return (default 4)"),
      },
    },
    async ({ query, limit }) => {
      const search = await getRetriever();
      const results = search(query, limit ?? 4);
      return text({
        query,
        found: results.length,
        note:
          results.length === 0
            ? "এই প্রশ্নের উত্তর যাচাইকৃত ভাণ্ডারে নেই। ব্যবহারকারীকে স্পষ্টভাবে বলুন যে তথ্য নেই, অনুমান করবেন না।"
            : "শুধু নিচের অংশগুলোর তথ্য দিয়ে উত্তর দিন, এবং উৎস উল্লেখ করুন।",
        results,
      });
    }
  );

  server.registerTool(
    "list_loan_products",
    {
      title: "যাচাইকৃত ঋণপণ্যের তালিকা",
      description:
        "List every verified loan product with its published limits, tenure, applicant age, trade licence requirement, source link and verification date. Fields that are null mean the source does not publish that requirement.",
      inputSchema: {},
    },
    async () => {
      const products = await store.listProducts();
      return text({ count: products.length, products });
    }
  );

  server.registerTool(
    "get_loan_product",
    {
      title: "একটি ঋণপণ্যের বিস্তারিত",
      description: "Get one verified loan product by its id.",
      inputSchema: { productId: z.string().min(1) },
    },
    async ({ productId }) => {
      const product = await store.getProduct(productId);
      if (!product) {
        return { content: [{ type: "text", text: JSON.stringify({ error: "product_not_found", productId }) }], isError: true };
      }
      return text(product);
    }
  );

  server.registerTool(
    "check_eligibility",
    {
      title: "প্রকাশিত শর্তের সঙ্গে মিলিয়ে দেখা",
      description:
        "Compare a business against the published requirements of verified loan products only; exclude demo products. Returns, per product, whether the amount, business age, applicant age and trade licence match. status values: met, failed, missing (user did not provide it), unknown (the source does not publish it).",
      inputSchema: {
        amount: z.number().positive().describe("Loan amount in Taka"),
        businessMonths: z.number().int().min(0).describe("Business age in completed months"),
        applicantAge: z.number().int().min(0).max(120).optional().describe("Applicant age in years, if the owner gave it"),
        hasTradeLicense: z.boolean().optional().describe("Whether the owner has a valid trade licence"),
      },
    },
    async ({ amount, businessMonths, applicantAge = null, hasTradeLicense = null }) => {
      const products = (await store.listProducts()).filter((product) => !product.isDemo);
      const results = products.map((product) => {
        const amountFits =
          (product.minAmount === null || amount >= product.minAmount) && amount <= product.maxAmount;
        const ageKnown = product.minBusinessMonths !== null;
        const ageFits = !ageKnown || businessMonths >= product.minBusinessMonths;
        const checks = [checkApplicantAge(product, applicantAge), checkTradeLicense(product, hasTradeLicense)];
        const checksFailed = checks.some((c) => c.status === "failed");
        const somethingUnclear =
          !ageKnown || checks.some((c) => c.status === "missing" || c.status === "unknown");
        return {
          productId: product.id,
          name: product.name,
          provider: product.provider,
          isDemo: product.isDemo,
          amountFits,
          businessAgeFits: ageFits,
          somethingUnclear,
          fitsAllPublishedRequirements: amountFits && ageFits && !checksFailed,
          checks,
          sourceUrl: product.sourceUrl,
          verifiedOn: product.verifiedOn,
        };
      });
      return text({
        input: { amount, businessMonths, applicantAge, hasTradeLicense },
        matched: results.filter((r) => r.fitsAllPublishedRequirements).length,
        total: results.length,
        results,
        reminder: "এটি ঋণ অনুমোদন নয়; চূড়ান্ত সিদ্ধান্ত সংশ্লিষ্ট প্রতিষ্ঠানের।",
      });
    }
  );

  server.registerTool(
    "get_business_summary",
    {
      title: "ব্যবসার হিসাবের সারসংক্ষেপ",
      description:
        "Read the signed-in owner's business ledger from the database and return income, expenses, profit and the Financial Health and Loan Readiness scores (the same fixed formulas the app uses). The server automatically scopes data to the authenticated owner; never request or provide a business ID. Use this before giving any advice about the business.",
      inputSchema: {
        loanAmount: z.number().positive().optional().describe("Loan amount being considered (default 100000)"),
      },
    },
    async ({ loanAmount = 100000 }) => {
      const businessId = userId;
      const transactions = await store.listTransactions(businessId, { limit: 500 });
      const summary = summarize(transactions);
      const health = healthScore(summary);
      const readiness = loanReadiness(summary, health, loanAmount);
      return text({
        transactions: summary.entries,
        activeDays: summary.activeDays,
        periodDays: summary.spanDays,
        income: Math.round(summary.income),
        expense: Math.round(summary.expense),
        profit: Math.round(summary.profit),
        monthlyProfit: Math.round(summary.monthlyProfit),
        expenseByCategory: summary.byCategory,
        enoughDataForScores: hasEnoughData(summary),
        financialHealthScore: Math.round(health.score),
        loanAmountConsidered: loanAmount,
        loanReadinessScore: Math.round(readiness.score),
        estimatedMonthlyInstallment: Math.round(monthlyInstallment(loanAmount)),
        assumedRatePercentPerYear: LOAN_RATE * 100,
        assumedMonths: LOAN_MONTHS,
        note: "স্কোর ও কিস্তি সূচক — এগুলো কোনো ব্যাংকের সিদ্ধান্ত নয়।",
      });
    }
  );

  server.registerTool(
    "evaluate_input_trust",
    {
      title: "লোন ইনপুটের আস্থা স্কোর যাচাই",
      description:
        "Compare the owner's self-reported loan-simulator numbers (monthly inflow, outflow, proposed principal) against their own recorded ledger and conservative Bangladesh SME industry ranges. Returns a 0-100 trust score, level (strong / fair / needs-work), a list of issues with severities (ok / info / warning / danger), and whether the simulator may proceed (canSimulate). Deterministic — same inputs always produce the same score, no AI involved. Call this whenever the owner asks whether their self-reported numbers would convince a lender, or when you must explain why a calculated loan readiness might be unrealistic. Source: same fixed formula the home-screen Trust Score card uses; consistency 35%, completeness 20%, recency 15%, benchmark 20%, verification 10%.",
      inputSchema: {
        monthlyInflow: z.number().min(0).describe("Owner's expected average monthly cash collections in BDT"),
        monthlyOutflow: z.number().min(0).describe("Owner's expected average monthly operating costs in BDT (excluding debt payments)"),
        principal: z.number().min(0).describe("Proposed loan principal in BDT"),
        businessMonths: z.number().int().min(0).optional()
          .describe("Business age in completed months, only if the owner entered it; omitted when unknown"),
      },
    },
    async ({ monthlyInflow, monthlyOutflow, principal, businessMonths }) => {
      const businessId = userId;
      const [transactions, profile] = await Promise.all([
        store.listTransactions(businessId, { limit: 500 }),
        store.getProfile ? store.getProfile(businessId) : Promise.resolve(null),
      ]);
      const summary = summarize(transactions);
      const result = trustScore(
        { monthlyInflow, monthlyOutflow, principal },
        summary,
        {
          ...(profile || {}),
          businessMonths: Number.isFinite(businessMonths) ? businessMonths : undefined,
        },
      );
      const breakdown = Object.fromEntries(
        Object.entries(result.breakdown).map(([key, entry]) => [key, {
          score: entry.score, weight: entry.weight, severity: entry.severity,
        }])
      );
      return text({
        score: result.score,
        level: result.level,
        canSimulate: result.canSimulate,
        issues: result.issues,
        breakdown,
        ledger: result.ledger
          ? {
              income: Math.round(result.ledger.income),
              expense: Math.round(result.ledger.expense),
              profit: Math.round(result.ledger.profit),
            }
          : null,
        profileFound: Boolean(profile),
        note: "এটি একটি সহায়ক স্কোর; চূড়ান্ত সিদ্ধান্ত সংশ্লিষ্ট ব্যাংকের।",
      });
    }
  );

  server.registerTool(
    "list_transactions",
    {
      title: "লেনদেনের তালিকা",
      description:
        "Read the signed-in owner's ledger entries from the database, optionally between two dates (YYYY-MM-DD). The server automatically scopes data to the authenticated owner; never request or provide a business ID.",
      inputSchema: {
        from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        limit: z.number().int().min(1).max(500).optional(),
      },
    },
    async ({ from, to, limit }) => {
      const businessId = userId;
      const transactions = await store.listTransactions(businessId, { from, to, limit: limit ?? 50 });
      return text({ count: transactions.length, transactions });
    }
  );

  server.registerTool(
    "add_transaction",
    {
      title: "নতুন লেনদেন ডেটাবেসে লেখা",
      description:
        "Write one ledger entry to the signed-in owner's database. The server automatically scopes the write to the authenticated owner; never request or provide a business ID. Only call this after the owner has confirmed the type, category and amount in the conversation. Never guess an amount.",
      inputSchema: {
        type: z.enum(["income", "expense"]),
        category: z.string().min(1),
        amount: z.number().positive(),
        note: z.string().max(200).optional(),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      },
    },
    async (input) => {
      const businessId = userId;
      const { businessId: _ignored, ...rest } = input;
      const saved = await store.addTransaction(businessId, rest);
      const { businessId: _ownerId, ...transaction } = saved;
      return text({ saved: true, backend: store.backend, transaction });
    }
  );
}
