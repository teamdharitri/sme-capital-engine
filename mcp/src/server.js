// MCP সার্ভার — Streamable HTTP, stateless মোড।
// ব্রাউজারের চ্যাটবট থেকে সরাসরি ডাকা যায়, আবার যেকোনো MCP ক্লায়েন্ট
// (MCP Inspector, Claude Desktop, Cursor) দিয়েও যাচাই করা যায়।
import { timingSafeEqual } from "node:crypto";
import cors from "cors";
import express from "express";
import { getAuth } from "firebase-admin/auth";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createFirebaseAuthMiddleware } from "./auth.js";
import { getAdminApp } from "./admin-app.js";
import { createStore } from "./store/index.js";
import { TOOL_NAMES, registerTools } from "./tools.js";

const PORT = Number(process.env.PORT ?? 8787);
const CLOUD_RUN = Boolean(process.env.K_SERVICE);
const FIRESTORE_STORE = String(process.env.STORE ?? "memory").toLowerCase() === "firestore";
const AUTH_REQUIRED =
  CLOUD_RUN || FIRESTORE_STORE || process.env.REQUIRE_FIREBASE_AUTH === "true";
const HOST = process.env.HOST ?? (CLOUD_RUN ? "0.0.0.0" : "127.0.0.1");
const ORIGINS = String(
  process.env.ALLOWED_ORIGINS ?? "http://localhost:5173,https://sme-capital-engine.web.app"
)
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const HOSTS = String(process.env.ALLOWED_HOSTS ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const store = await createStore();
const auth = createFirebaseAuthMiddleware({
  required: AUTH_REQUIRED,
  verifyIdToken: (token) => getAuth(getAdminApp()).verifyIdToken(token),
});

function buildServer(userId) {
  const server = new McpServer({
    name: "sme-capital-engine-mcp",
    version: "0.1.0",
  });
  registerTools(server, store, { userId });
  return server;
}

const app = express();
app.disable("x-powered-by");
app.use(
  cors({
    origin: ORIGINS.length > 0 ? ORIGINS : true,
    methods: ["GET", "POST", "DELETE", "OPTIONS"],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "mcp-session-id",
      "mcp-protocol-version",
      "last-event-id",
    ],
    exposedHeaders: ["mcp-session-id", "mcp-protocol-version"],
  })
);
app.use(express.json({ limit: "1mb" }));

app.get("/health", (req, res) => {
  res.json({
    ok: true,
    service: "sme-capital-engine-mcp",
    backend: store.backend,
    authRequired: AUTH_REQUIRED,
    tools: TOOL_NAMES,
  });
});

app.get("/", (req, res) => {
  res.type("text/plain").send(
    [
      "SME Capital Engine — MCP সার্ভার",
      `ডেটাবেস: ${store.backend}`,
      `টুল: ${TOOL_NAMES.join(", ")}`,
      "MCP endpoint: POST /mcp  (JSON-RPC 2.0)",
      "স্বাস্থ্য: GET /health",
    ].join("\n")
  );
});

app.post("/mcp", auth, async (req, res) => {
  const body = req.body;
  if (body?.method === "tools/call") {
    // Never log request arguments: they may contain transaction amounts or notes.
    console.log(`[mcp] tools/call ${body.params?.name}`);
  }
  const server = buildServer(req.auth.uid);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
    ...(HOSTS.length > 0
      ? { enableDnsRebindingProtection: true, allowedHosts: HOSTS, allowedOrigins: ORIGINS }
      : {}),
  });
  res.on("close", () => {
    transport.close();
    server.close();
  });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    console.error("[mcp] error", error);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: "2.0",
        error: { code: -32603, message: "Internal error" },
        id: body?.id ?? null,
      });
    }
  }
});

// stateless মোডে GET/DELETE লাগে না
for (const method of ["get", "delete"]) {
  app[method]("/mcp", (req, res) => {
    res.status(405).json({
      jsonrpc: "2.0",
      error: { code: -32000, message: "Method not allowed in stateless mode" },
      id: null,
    });
  });
}

app.listen(PORT, () => {
  console.log(`[mcp] SME Capital Engine MCP সার্ভার চালু হয়েছে — http://${HOST}:${PORT}/mcp`);
  console.log(`[mcp] ডেটাবেস: ${store.backend} | টুল: ${TOOL_NAMES.length}`);
  console.log(`[mcp] Firebase Auth: ${AUTH_REQUIRED ? "প্রয়োজন" : "লোকাল ডেভে ঐচ্ছিক"}`);
});
