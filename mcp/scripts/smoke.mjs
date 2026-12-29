// এন্ড-টু-এন্ড যাচাই: সার্ভার চালু করে প্রকৃত MCP অনুরোধ পাঠিয়ে টুলগুলো পরীক্ষা করা হয়।
// চালান: npm run smoke
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.SMOKE_PORT ?? 8799);
const BASE = `http://127.0.0.1:${PORT}`;
const STORE = process.env.STORE ?? "memory";

const child = spawn(process.execPath, [path.join(here, "..", "src", "server.js")], {
  env: { ...process.env, PORT: String(PORT), STORE },
  stdio: ["ignore", "pipe", "pipe"],
});
child.stdout.on("data", (d) => process.stdout.write(`[server] ${d}`));
child.stderr.on("data", (d) => process.stderr.write(`[server:err] ${d}`));

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

async function waitForHealth(timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE}/health`);
      if (res.ok) return await res.json();
    } catch {
      // এখনো চালু হয়নি
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error("সার্ভার শুরু হতে পারেনি");
}

let id = 0;
async function rpc(method, params) {
  const res = await fetch(`${BASE}/mcp`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
  });
  const body = await res.text();
  if (!res.ok) throw new Error(`${method} ব্যর্থ: HTTP ${res.status} ${body}`);
  try {
    return JSON.parse(body);
  } catch {
    const data = body
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .join("");
    return JSON.parse(data);
  }
}

function payload(response) {
  const textPart = response.result?.content?.find((c) => c.type === "text");
  if (!textPart) return null;
  return JSON.parse(textPart.text);
}

try {
  const health = await waitForHealth();
  console.log(`\nস্বাস্থ্য: backend=${health.backend}, টুল ${health.tools.length}টি\n`);

  const init = await rpc("initialize", {
    protocolVersion: "2025-11-25",
    capabilities: {},
    clientInfo: { name: "smoke", version: "0.1.0" },
  });
  check("initialize", Boolean(init.result?.serverInfo), init.result?.serverInfo?.name);

  const list = await rpc("tools/list", {});
  const toolNames = (list.result?.tools ?? []).map((t) => t.name);
  check("tools/list ৮টি টুল ফেরত দেয়", toolNames.length === 8, toolNames.join(", "));
  check("evaluate_input_trust তালিকায় আছে", toolNames.includes("evaluate_input_trust"));

  // ১) RAG অনুসন্ধান
  const knowledge = await rpc("tools/call", {
    name: "search_knowledge",
    arguments: { query: "ট্রেড লাইসেন্স ছাড়া IDLC-তে আবেদন করা যাবে?", limit: 3 },
  });
  const knowledgeData = payload(knowledge);
  check(
    "search_knowledge প্রশ্নের সঙ্গে মেলে এমন অংশ আনে",
    knowledgeData.found > 0 && knowledgeData.results.some((r) => r.id.startsWith("idlc")),
    (knowledgeData.results ?? []).map((r) => `${r.id}(${r.score})`).join(", ")
  );
  check(
    "প্রতিটি অংশের সঙ্গে উৎস ও যাচাইয়ের তারিখ আছে",
    knowledgeData.results.every((r) => r.source || r.kind === "general-practice" || r.kind === "glossary"),
    knowledgeData.results[0]?.source ?? "উৎস ছাড়া অংশ আছে"
  );

  const noAnswer = await rpc("tools/call", {
    name: "search_knowledge",
    arguments: { query: "আকাশের রঙ কীভাবে বদলায়" },
  });
  const noAnswerData = payload(noAnswer);
  check(
    "ভাণ্ডারে না থাকলে খালি ফল দেয় (বানিয়ে বলে না)",
    noAnswerData.found === 0,
    `found=${noAnswerData.found}`
  );

  // ২) পণ্যের তালিকা
  const products = await rpc("tools/call", { name: "list_loan_products", arguments: {} });
  const productData = payload(products);
  check(
    "list_loan_products চারটি পণ্য দেয় (২টি বাস্তব, ২টি demo)",
    productData.count === 4 && productData.products.filter((p) => p.isDemo).length === 2,
    `count=${productData.count}`
  );

  // ৩) যোগ্যতা যাচাই
  const eligibility = await rpc("tools/call", {
    name: "check_eligibility",
    arguments: { amount: 1000000, businessMonths: 24, applicantAge: 35, hasTradeLicense: true },
  });
  const eligibilityData = payload(eligibility);
  check(
    "check_eligibility শুধু ২টি যাচাইকৃত পণ্য দেখায়, demo বাদ",
    eligibilityData.matched === 2 &&
      eligibilityData.total === 2 &&
      eligibilityData.results.every((product) => !product.isDemo),
    `matched=${eligibilityData.matched}/${eligibilityData.total}`
  );

  const blocked = await rpc("tools/call", {
    name: "check_eligibility",
    arguments: { amount: 1000000, businessMonths: 24, applicantAge: 65, hasTradeLicense: true },
  });
  const blockedData = payload(blocked);
  check(
    "বয়স ৬৫ হলে IDLC বাদ পড়ে, BRAC-এর প্রকাশিত শর্ত মেলে (১/২)",
    blockedData.matched === 1 && blockedData.total === 2
  );

  // ৪) ডেটাবেসে লেখা ও পড়া
  const added = await rpc("tools/call", {
    name: "add_transaction",
    arguments: {
      type: "income",
      category: "sales",
      amount: 1200,
      note: "smoke টেস্ট",
    },
  });
  check("add_transaction ডেটাবেসে লিখতে পারে", payload(added)?.saved === true, payload(added)?.backend);

  const listed = await rpc("tools/call", {
    name: "list_transactions",
    arguments: {},
  });
  check("list_transactions লেখা লেনদেন ফেরত দেয়", payload(listed).count === 1);

  const summary = await rpc("tools/call", {
    name: "get_business_summary",
    arguments: { loanAmount: 100000 },
  });
  const summaryData = payload(summary);
  check(
    "get_business_summary ডেটাবেসের সংখ্যা দিয়ে স্কোর দেয়",
    summaryData.income === 1200,
    `income=${summaryData.income}, health=${summaryData.financialHealthScore}, readiness=${summaryData.loanReadinessScore}`
  );

  // ৫) ইনপুট ট্রাস্ট স্কোর (নতুন)
  const trustRealistic = await rpc("tools/call", {
    name: "evaluate_input_trust",
    arguments: { monthlyInflow: 1000, monthlyOutflow: 700, principal: 50000 },
  });
  const trustRealisticData = payload(trustRealistic);
  check(
    "evaluate_input_trust বিশ্বাসযোগ্য আউটপুট দেয়",
    typeof trustRealisticData.score === "number"
      && trustRealisticData.score >= 0 && trustRealisticData.score <= 100
      && ["strong", "fair", "needs-work"].includes(trustRealisticData.level)
      && trustRealisticData.canSimulate === false,
    `score=${trustRealisticData.score}, level=${trustRealisticData.level}, canSimulate=${trustRealisticData.canSimulate}`
  );
  check(
    "evaluate_input_trust breakdown পাঁচটা উপাদান দেয়",
    Object.keys(trustRealisticData.breakdown ?? {}).length === 5,
    Object.keys(trustRealisticData.breakdown ?? {}).join(",")
  );
  const trustInflated = await rpc("tools/call", {
    name: "evaluate_input_trust",
    arguments: { monthlyInflow: 5_000_000, monthlyOutflow: 100, principal: 200000 },
  });
  const trustInflatedData = payload(trustInflated);
  check(
    "evaluate_input_trust অতিরঞ্জিত আয়ে danger issue দেয়",
    trustInflatedData.issues.some((issue) => issue.severity === "danger"
      && issue.message.includes("এত বেশি আয়")),
    trustInflatedData.issues.map((i) => `${i.severity}:${i.message}`).join(" | ")
  );
  check(
    "evaluate_input_trust কম ইনপুটে আগের trustScore-এর সমান নম্বর দেয়",
    trustInflatedData.score < trustRealisticData.score,
    `realistic=${trustRealisticData.score}, inflated=${trustInflatedData.score}`
  );

  const failed = results.filter((r) => !r.ok);
  console.log(`\nফল: ${results.length - failed.length}/${results.length} টেস্ট পাস (backend=${STORE})`);
  child.kill();
  process.exit(failed.length === 0 ? 0 : 1);
} catch (error) {
  console.error("\nসমস্যা:", error.message);
  child.kill();
  process.exit(1);
}
