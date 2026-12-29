// অ্যাপের নিজের MCP ক্লায়েন্ট কোড (src/mcp-client.js) প্রকৃত সার্ভারের বিরুদ্ধে পরীক্ষা করা হয়।
// এতে বোঝা যায় ব্রাউজার ঠিক সেই পথেই কথা বলছে। চালান: node scripts/client-check.mjs
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.CLIENT_CHECK_PORT ?? 8798);
const BASE = `http://127.0.0.1:${PORT}`;

const child = spawn(process.execPath, [path.join(here, "..", "src", "server.js")], {
  env: { ...process.env, PORT: String(PORT), STORE: process.env.STORE ?? "memory" },
  stdio: ["ignore", "pipe", "pipe"],
});
child.stdout.on("data", (d) => process.stdout.write(`[server] ${d}`));
child.stderr.on("data", (d) => process.stderr.write(`[server:err] ${d}`));

const results = [];
function check(name, ok, detail) {
  results.push(ok);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

async function waitForHealth(timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE}/health`);
      if (res.ok) return await res.json();
    } catch {
      // এখনো প্রস্তুত নয়
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error("সার্ভার শুরু হতে পারেনি");
}

try {
  const health = await waitForHealth();
  console.log(`\nbackend=${health.backend}, authRequired=${health.authRequired}\n`);

  // অ্যাপের ক্লায়েন্ট কোডটাই ব্যবহার করা হচ্ছে
  process.env.MCP_URL = `${BASE}/mcp`;
  const client = await import("../../src/mcp-client.js");

  const tools = await client.connectMcp();
  check("অ্যাপের ক্লায়েন্ট tools/list আনতে পারে", tools.length === 8, tools.map((t) => t.name).join(", "));
  check(
    "প্রতিটি টুলের ইনপুট স্কিমা এসেছে",
    tools.every((t) => t.inputSchema && typeof t.inputSchema === "object"),
    JSON.stringify(tools.find((t) => t.name === "add_transaction")?.inputSchema)?.slice(0, 120)
  );
  check(
    "ব্যবহারকারীর business ID কোনো tool input-এ নেই",
    tools.every((tool) => !Object.hasOwn(tool.inputSchema?.properties ?? {}, "businessId"))
  );

  const knowledge = await client.callMcpTool("search_knowledge", {
    query: "প্রকৃত সুদের হার কত?",
    limit: 3,
  });
  check(
    "RAG: সুদের হারের প্রশ্নে যাচাইকৃত অংশ ফেরত আসে",
    knowledge.data.found > 0,
    (knowledge.data.results ?? []).map((r) => r.id).join(", ")
  );

  const eligibility = await client.callMcpTool("check_eligibility", {
    amount: 1000000,
    businessMonths: 24,
    applicantAge: 35,
    hasTradeLicense: true,
  });
  check(
    "eligibility: শুধু ২টি যাচাইকৃত পণ্য মেলে, demo বাদ",
    eligibility.data.matched === 2 &&
      eligibility.data.total === 2 &&
      eligibility.data.results.every((product) => !product.isDemo),
    `matched=${eligibility.data.matched}/${eligibility.data.total}`
  );

  const bad = await client.callMcpTool("get_loan_product", { productId: "does-not-exist" });
  check("ভুল id দিলে ত্রুটি ফেরত আসে (লুকিয়ে যায় না)", bad.isError === true);

  const added = await client.callMcpTool("add_transaction", {
    type: "expense",
    category: "rent",
    amount: 5000,
    note: "client check",
  });
  check(
    "ডেটাবেসে লেখা যায়, owner ID ফলাফলে প্রকাশ হয় না",
    added.data?.saved === true && !Object.hasOwn(added.data ?? {}, "businessId"),
    `${added.data?.backend}, owner id hidden`
  );

  const summary = await client.callMcpTool("get_business_summary", {
    loanAmount: 100000,
  });
  check(
    "লেখা লেনদেনই সারসংক্ষেপে ফেরত আসে",
    summary.data.expense === 5000,
    `expense=${summary.data.expense}, health=${summary.data.financialHealthScore}`
  );

  const failed = results.filter((ok) => !ok).length;
  console.log(`\nফল: ${results.length - failed}/${results.length} পাস`);
  child.kill();
  process.exit(failed === 0 ? 0 : 1);
} catch (error) {
  console.error("\nসমস্যা:", error.message);
  child.kill();
  process.exit(1);
}
