import assert from "node:assert/strict";
import { exportJWK, generateKeyPair, SignJWT, createLocalJWKSet } from "jose";
import { createFirestoreRestStore } from "../worker/firestore-rest.js";
import { verifyFirebaseIdToken } from "../worker/firebase-auth.js";
import { createWorker } from "../worker/index.js";

const projectId = "sme-capital-engine";
const verifiedUid = "firebase-user-123";
const requests = [];

const { privateKey, publicKey } = await generateKeyPair("RS256");
const jwk = await exportJWK(publicKey);
jwk.kid = "worker-check-key";
jwk.alg = "RS256";
jwk.use = "sig";
const localJwkSet = createLocalJWKSet({ keys: [jwk] });
const signedFirebaseToken = await new SignJWT({
  auth_time: Math.floor(Date.now() / 1000),
})
  .setProtectedHeader({ alg: "RS256", kid: jwk.kid })
  .setIssuer(`https://securetoken.google.com/${projectId}`)
  .setAudience(projectId)
  .setSubject(verifiedUid)
  .setIssuedAt()
  .setExpirationTime("5m")
  .sign(privateKey);
assert.deepEqual(
  await verifyFirebaseIdToken(signedFirebaseToken, projectId, localJwkSet),
  { uid: verifiedUid }
);
await assert.rejects(
  () => verifyFirebaseIdToken(signedFirebaseToken, "different-project", localJwkSet)
);

const product = {
  name: { stringValue: "IDLC SME Term Loan" },
  provider: { stringValue: "IDLC Finance PLC" },
  isDemo: { booleanValue: false },
  maxAmount: { integerValue: "50000000" },
};

const chunks = [
  {
    name: `projects/${projectId}/databases/(default)/documents/knowledge_chunks/idlc-term-2`,
    fields: {
      title: { stringValue: "IDLC SME Term Loan — eligibility" },
      text: { stringValue: "বয়স ২০–৬০, ব্যবসা ২৪ মাস, বৈধ ট্রেড লাইসেন্স।" },
      tags: { arrayValue: { values: [{ stringValue: "idlc" }, { stringValue: "eligibility" }] } },
      sourceName: { stringValue: "IDLC Finance PLC" },
      source: { stringValue: "https://idlc.com/sme-loan" },
      verifiedOn: { stringValue: "2026-12-03" },
      kind: { stringValue: "product" },
    },
  },
];

async function fakeFirestoreFetch(url, options = {}) {
  requests.push({ url: String(url), ...options });
  const parsed = new URL(url);
  if (parsed.pathname.endsWith("/knowledge_chunks")) {
    return Response.json({ documents: chunks });
  }
  if (parsed.pathname.endsWith("/loan_products")) {
    return Response.json({
      documents: [
        {
          name: `projects/${projectId}/databases/(default)/documents/loan_products/idlc-term`,
          fields: product,
        },
      ],
    });
  }
  if (parsed.pathname.endsWith("/profile/details")) {
    return Response.json({ error: { message: "not found" } }, { status: 404 });
  }
  if (parsed.pathname.endsWith("/transactions")) {
    return Response.json({
      name: `projects/${projectId}/databases/(default)/documents/businesses/${verifiedUid}/transactions/test-1`,
    });
  }
  if (parsed.pathname.endsWith(":runQuery")) {
    return Response.json([
      {
        document: {
          name: `projects/${projectId}/databases/(default)/documents/businesses/${verifiedUid}/transactions/test-1`,
          fields: {
            type: { stringValue: "expense" },
            category: { stringValue: "rent" },
            amount: { integerValue: "1" },
            note: { stringValue: "test" },
            date: { stringValue: "2026-12-17" },
          },
        },
      },
    ]);
  }
  return Response.json({ error: { message: "not found" } }, { status: 404 });
}

async function parseMcpResponse(response) {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    const data = text
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .join("");
    return JSON.parse(data || "{}");
  }
}

const restStore = createFirestoreRestStore({
  projectId,
  idToken: "unit-test-id-token",
  fetchImpl: fakeFirestoreFetch,
});
const readChunks = await restStore.getChunks();
assert.equal(readChunks[0].id, "idlc-term-2");
assert.deepEqual(readChunks[0].tags, ["idlc", "eligibility"]);
assert.equal(readChunks[0].sourceName, "IDLC Finance PLC");
const readProducts = await restStore.listProducts();
assert.equal(readProducts[0].id, "idlc-term");
assert.equal(readProducts[0].maxAmount, 50000000);
const readTransactions = await restStore.listTransactions(verifiedUid, { limit: 25 });
assert.equal(readTransactions[0].id, "test-1");
assert.equal(readTransactions[0].amount, 1);
const queryRequest = requests.find((request) => request.url.includes(":runQuery"));
assert.ok(queryRequest.url.includes(`/businesses/${verifiedUid}:runQuery`));
assert.equal(JSON.parse(queryRequest.body).structuredQuery.limit, 25);
const savedDirect = await restStore.addTransaction(verifiedUid, {
  type: "expense",
  category: "rent",
  amount: 1,
  note: "test",
  date: "2026-12-17",
});
assert.equal(savedDirect.id, "test-1");
assert.ok(requests.every((request) => request.headers.authorization === "Bearer unit-test-id-token"));
const post = requests.find(
  (request) =>
    request.method === "POST" && new URL(request.url).pathname.endsWith("/transactions")
);
assert.ok(post.url.includes(`/businesses/${verifiedUid}/transactions`));
assert.equal(JSON.parse(post.body).fields.amount.integerValue, "1");

const verifiedTokens = [];
const worker = createWorker({
  verifyIdToken: async (token, audience) => {
    verifiedTokens.push({ token, audience });
    if (token !== "valid-test-id-token" || audience !== projectId) throw new Error("invalid token");
    return { uid: verifiedUid };
  },
  fetchImpl: fakeFirestoreFetch,
});
const env = {
  FIREBASE_PROJECT_ID: projectId,
  ALLOWED_ORIGINS: "http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174",
};

async function callTool(id, name, args) {
  const response = await worker.fetch(
    new Request("http://127.0.0.1:8787/mcp", {
      method: "POST",
      headers: {
        host: "127.0.0.1:8787",
        authorization: "Bearer valid-test-id-token",
        origin: "http://localhost:5173",
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id,
        method: "tools/call",
        params: { name, arguments: args },
      }),
    }),
    env
  );
  const body = await parseMcpResponse(response);
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.equal(body.result?.isError, undefined, JSON.stringify(body));
  const textContent = body.result?.content?.find((part) => part.type === "text")?.text;
  assert.ok(textContent, `Missing text result for ${name}`);
  return JSON.parse(textContent);
}

const unauthorized = await worker.fetch(
  new Request("https://mcp.example.workers.dev/mcp", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
  }),
  env
);
assert.equal(unauthorized.status, 401);

const invalidToken = await worker.fetch(
  new Request("https://mcp.example.workers.dev/mcp", {
    method: "POST",
    headers: {
      authorization: "Bearer invalid-test-id-token",
      origin: "http://localhost:5173",
      "content-type": "application/json",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
  }),
  env
);
assert.equal(invalidToken.status, 401);

const badOrigin = await worker.fetch(
  new Request("https://mcp.example.workers.dev/mcp", {
    method: "POST",
    headers: {
      host: "127.0.0.1:8787",
      authorization: "Bearer valid-test-id-token",
      origin: "https://evil.example",
      "content-type": "application/json",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
  }),
  env
);
assert.equal(badOrigin.status, 403);

const fallbackPortPreflight = await worker.fetch(
  new Request("http://127.0.0.1:8787/mcp", {
    method: "OPTIONS",
    headers: {
      host: "127.0.0.1:8787",
      origin: "http://localhost:5174",
      "access-control-request-method": "POST",
    },
  }),
  env
);
assert.equal(fallbackPortPreflight.status, 204);
assert.equal(
  fallbackPortPreflight.headers.get("access-control-allow-origin"),
  "http://localhost:5174"
);

const init = await worker.fetch(
  new Request("http://127.0.0.1:8787/mcp", {
    method: "POST",
    headers: {
      host: "127.0.0.1:8787",
      authorization: "Bearer valid-test-id-token",
      origin: "http://localhost:5173",
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 2,
      method: "initialize",
      params: {
        protocolVersion: "2025-11-25",
        capabilities: {},
        clientInfo: { name: "worker-check", version: "1.0.0" },
      },
    }),
  }),
  env
);
const initBody = await parseMcpResponse(init);
assert.equal(init.status, 200);
assert.equal(initBody.result?.serverInfo?.name, "sme-capital-engine-mcp");

const list = await worker.fetch(
  new Request("http://127.0.0.1:8787/mcp", {
    method: "POST",
    headers: {
      host: "127.0.0.1:8787",
      authorization: "Bearer valid-test-id-token",
      origin: "http://localhost:5173",
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/list", params: {} }),
  }),
  env
);
const listBody = await parseMcpResponse(list);
const toolNames = listBody.result?.tools?.map((tool) => tool.name) ?? [];
assert.equal(list.status, 200);
assert.equal(toolNames.length, 8);
assert.ok(toolNames.includes("evaluate_input_trust"));
assert.ok(verifiedTokens.some((entry) => entry.token === "valid-test-id-token"));
assert.ok(verifiedTokens.every((entry) =>
  ["valid-test-id-token", "invalid-test-id-token"].includes(entry.token)
));

const search = await callTool(4, "search_knowledge", { query: "IDLC loan eligibility" });
assert.ok(search.found >= 1);
assert.equal(search.results[0].source, "https://idlc.com/sme-loan");
const eligibility = await callTool(5, "check_eligibility", {
  amount: 1000000,
  businessMonths: 24,
  applicantAge: 35,
  hasTradeLicense: true,
});
assert.equal(eligibility.total, 1);
assert.equal(eligibility.matched, 1);
const ledger = await callTool(6, "list_transactions", { limit: 10 });
assert.equal(ledger.count, 1);
assert.equal(ledger.transactions[0].amount, 1);
const add = await callTool(7, "add_transaction", {
  businessId: "attacker-selected-owner",
  type: "expense",
  category: "rent",
  amount: 1,
  note: "test",
  date: "2026-12-17",
});
assert.equal(add.saved, true);
assert.equal(add.transaction.businessId, undefined);
const transactionWrite = requests.find(
  (request) =>
    request.headers.authorization === "Bearer valid-test-id-token" &&
    request.method === "POST" &&
    request.url.includes("/transactions")
);
assert.ok(transactionWrite.url.includes(`/businesses/${verifiedUid}/transactions`));
assert.equal(transactionWrite.url.includes("attacker-selected-owner"), false);
assert.ok(
  requests
    .filter((request) => request.headers.authorization === "Bearer valid-test-id-token")
    .every((request) => request.url.includes(`/businesses/${verifiedUid}`) || !request.url.includes("transactions"))
);

const trust = await callTool(8, "evaluate_input_trust", {
  principal: 100000,
  monthlyInflow: 60_000,
  monthlyOutflow: 40_000,
  businessMonths: 36,
});
assert.equal(typeof trust.score, "number");
assert.ok(trust.score >= 0 && trust.score <= 100, `trust score out of range: ${trust.score}`);
assert.ok(["strong", "fair", "needs-work"].includes(trust.level), `unexpected level: ${trust.level}`);
assert.equal(trust.canSimulate, false,
  "mock ledger has only 1 entry on 1 day, so canSimulate must be false");
assert.equal(trust.profileFound, false, "mock profile path returns 404 in the stub");
assert.equal(Object.keys(trust.breakdown ?? {}).length, 5, "breakdown must contain all 5 components");
const trustProfileRequest = requests.find(
  (request) =>
    request.headers.authorization === "Bearer valid-test-id-token" &&
    request.method === "GET" &&
    request.url.includes("/profile/details")
);
assert.ok(trustProfileRequest, "evaluate_input_trust must read the owner's profile path");

console.log("PASS  REST store encodes/decodes Firestore values and forwards only the ID token");
console.log("PASS  Worker rejects missing/invalid tokens and disallowed origins");
console.log("PASS  Worker MCP RAG, eligibility, owner-scoped ledger reads and writes");
console.log("PASS  Worker MCP evaluate_input_trust uses owner-scoped profile + ledger");
