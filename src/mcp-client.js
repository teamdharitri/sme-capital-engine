// অ্যাপের দিকের ছোট MCP ক্লায়েন্ট: JSON-RPC 2.0 দিয়ে MCP সার্ভারের সঙ্গে কথা বলে।
// Streamable HTTP, stateless — প্রতিটি অনুরোধ আলাদা, সেশন ধরে রাখার দরকার নেই।
const env = import.meta.env ?? {};
const nodeEnv = globalThis.process?.env ?? {};
const MCP_URL = env.VITE_MCP_URL ?? nodeEnv.MCP_URL ?? "http://127.0.0.1:8787/mcp";
let authTokenProvider = async () => null;

let nextId = 1;

export function setMcpAuthTokenProvider(provider) {
  authTokenProvider = typeof provider === "function" ? provider : async () => null;
}

async function headers() {
  const token = await authTokenProvider();
  return {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    ...(token ? { authorization: `Bearer ${token}` } : {}),
  };
}

function parseBody(text) {
  try {
    return JSON.parse(text);
  } catch {
    // SSE আকারে এলে data: লাইনগুলো জোড়া লাগানো হয়
    const data = text
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .join("");
    return JSON.parse(data || "{}");
  }
}

async function rpc(method, params, { timeoutMs = 20000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(MCP_URL, {
      method: "POST",
      headers: await headers(),
      body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params }),
      signal: controller.signal,
    });
    const body = await res.text();
    if (!res.ok) {
      if (res.status === 401) {
        throw new Error("Google sign-in প্রয়োজন বা মেয়াদ শেষ। আবার sign in করুন।");
      }
      throw new Error(`MCP ${method} ব্যর্থ (HTTP ${res.status})`);
    }
    const parsed = parseBody(body);
    if (parsed.error) {
      throw new Error(parsed.error.message ?? `MCP ${method} ত্রুটি`);
    }
    return parsed.result;
  } finally {
    clearTimeout(timer);
  }
}

export function mcpUrl() {
  return MCP_URL;
}

// সার্ভারের সঙ্গে হাত মিলিয়ে টুলের তালিকা আনা হয়
export async function connectMcp() {
  await rpc("initialize", {
    protocolVersion: "2025-11-25",
    capabilities: {},
    clientInfo: { name: "sme-capital-engine-web", version: "0.1.0" },
  });
  const listed = await rpc("tools/list", {});
  return listed.tools ?? [];
}

// টুল চালিয়ে তার JSON ফল ফেরত দেয়
export async function callMcpTool(name, args = {}) {
  const result = await rpc("tools/call", { name, arguments: args });
  const textPart = (result.content ?? []).find((part) => part.type === "text");
  if (!textPart) return { raw: result, data: null };
  let data = null;
  try {
    data = JSON.parse(textPart.text);
  } catch {
    data = { text: textPart.text };
  }
  return { data, isError: Boolean(result.isError) };
}
