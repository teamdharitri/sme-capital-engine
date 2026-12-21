// MCP টুলের স্কিমা → Gemini function declaration ঠিকভাবে তৈরি হচ্ছে কি না, তা যাচাই।
// চালান: node scripts/declaration-check.mjs
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.DECL_PORT ?? 8797);
const BASE = `http://127.0.0.1:${PORT}`;

const child = spawn(process.execPath, [path.join(here, "..", "src", "server.js")], {
  env: { ...process.env, PORT: String(PORT), STORE: "memory" },
  stdio: ["ignore", "pipe", "pipe"],
});
child.stderr.on("data", (d) => process.stderr.write(`[server:err] ${d}`));

async function waitForHealth(timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE}/health`);
      if (res.ok) return await res.json();
    } catch {
      // অপেক্ষা
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error("সার্ভার শুরু হতে পারেনি");
}

function validate(schema, trail, problems) {
  if (!schema || typeof schema !== "object") {
    problems.push(`${trail}: স্কিমা নেই`);
    return;
  }
  if (!schema.type) problems.push(`${trail}: type নেই`);
  if (schema.type === "OBJECT" && schema.properties) {
    for (const [key, value] of Object.entries(schema.properties)) {
      validate(value, `${trail}.${key}`, problems);
    }
    for (const key of schema.required ?? []) {
      if (!schema.properties[key]) problems.push(`${trail}: required "${key}" অথচ property নেই`);
    }
  }
  if (schema.type === "ARRAY" && !schema.items) problems.push(`${trail}: items নেই`);
  const allowed = new Set(["type", "description", "properties", "required", "items", "enum"]);
  for (const key of Object.keys(schema)) {
    if (!allowed.has(key)) problems.push(`${trail}: অপ্রত্যাশিত কী "${key}"`);
  }
}

try {
  await waitForHealth();
  process.env.MCP_URL = `${BASE}/mcp`;
  const client = await import("../../src/mcp-client.js");
  const tools = await client.connectMcp();
  const { toFunctionDeclarations } = await import("../../src/tool-schema.js");

  console.log("\n--- সার্ভার যেভাবে স্কিমা দেয় (search_knowledge) ---");
  console.log(JSON.stringify(tools.find((t) => t.name === "search_knowledge").inputSchema, null, 2));

  const declarations = toFunctionDeclarations(tools);
  console.log("\n--- Gemini-কে যা পাঠানো হবে (search_knowledge) ---");
  console.log(JSON.stringify(declarations.find((d) => d.name === "search_knowledge"), null, 2));

  const problems = [];
  for (const declaration of declarations) {
    if (declaration.parameters) {
      validate(declaration.parameters, declaration.name, problems);
    }
  }

  console.log("\n--- সব ডিক্লারেশন ---");
  for (const declaration of declarations) {
    const props = Object.keys(declaration.parameters?.properties ?? {});
    const required = declaration.parameters?.required ?? [];
    console.log(
      `  ${declaration.name}: props=[${props.join(", ")}] required=[${required.join(", ")}]` +
        (declaration.parameters ? "" : " (ইনপুট নেই)")
    );
  }

  if (problems.length > 0) {
    console.log("\nসমস্যা:");
    for (const problem of problems) console.log("  ✗ " + problem);
  } else {
    console.log("\nস্কিমায় কোনো সমস্যা পাওয়া যায়নি।");
  }
  child.kill();
  process.exit(problems.length === 0 ? 0 : 1);
} catch (error) {
  console.error("সমস্যা:", error.message);
  child.kill();
  process.exit(1);
}
