import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";
import { registerTools } from "../src/tools.js";
import { createFirestoreRestStore } from "./firestore-rest.js";
import { verifyFirebaseIdToken } from "./firebase-auth.js";

const DEFAULT_ORIGINS = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "https://sme-capital-engine.web.app",
];

function allowedOrigins(env) {
  const configured = String(env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  return configured.length > 0 ? configured : DEFAULT_ORIGINS;
}

function applyCors(response, origin) {
  if (!origin) return response;
  const headers = new Headers(response.headers);
  headers.set("access-control-allow-origin", origin);
  headers.set("access-control-allow-methods", "POST, OPTIONS");
  headers.set(
    "access-control-allow-headers",
    "Authorization, Content-Type, Accept, MCP-Protocol-Version, MCP-Session-Id, Last-Event-ID"
  );
  headers.set("access-control-expose-headers", "MCP-Session-Id, MCP-Protocol-Version");
  headers.append("vary", "Origin");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function jsonResponse(payload, status, origin) {
  return applyCors(
    new Response(JSON.stringify(payload), {
      status,
      headers: { "content-type": "application/json; charset=utf-8" },
    }),
    origin
  );
}

function buildServer({ uid, idToken, env, fetchImpl }) {
  const server = new McpServer({
    name: "sme-capital-engine-mcp",
    version: "0.2.0",
  });
  const store = createFirestoreRestStore({
    projectId: env.FIREBASE_PROJECT_ID,
    idToken,
    fetchImpl,
  });
  const adapter = {
    registerTool(name, config, handler) {
      server.registerTool(
        name,
        { ...config, inputSchema: z.object(config.inputSchema) },
        handler
      );
    },
  };
  registerTools(adapter, store, { userId: uid });
  return server;
}

export function createWorker({
  verifyIdToken = verifyFirebaseIdToken,
  fetchImpl = fetch,
} = {}) {
  return {
    async fetch(request, env = {}, ctx) {
      const url = new URL(request.url);
      const origins = allowedOrigins(env);
      const origin = request.headers.get("origin") ?? "";
      if (origin && !origins.includes(origin)) {
        return jsonResponse({ error: "origin_not_allowed" }, 403);
      }

      if (url.pathname === "/health" && request.method === "GET") {
        return jsonResponse(
          { ok: true, service: "sme-capital-engine-mcp", backend: "firestore-rest", authRequired: true },
          200,
          origin
        );
      }
      if (url.pathname !== "/mcp") {
        return jsonResponse({ error: "not_found" }, 404, origin);
      }
      if (request.method === "OPTIONS") {
        return applyCors(new Response(null, { status: 204 }), origin);
      }
      if (request.method !== "POST") {
        return jsonResponse({ error: "method_not_allowed" }, 405, origin);
      }

      const authorization = String(request.headers.get("authorization") ?? "");
      const match = authorization.match(/^Bearer\s+(.+)$/i);
      if (!match) {
        return jsonResponse({ error: "unauthorized" }, 401, origin);
      }

      const projectId = String(env.FIREBASE_PROJECT_ID ?? "");
      let identity;
      try {
        identity = await verifyIdToken(match[1].trim(), projectId);
      } catch {
        return jsonResponse({ error: "unauthorized" }, 401, origin);
      }
      if (!identity?.uid) return jsonResponse({ error: "unauthorized" }, 401, origin);

      const hostnames = origins.map((allowed) => new URL(allowed).hostname);
      const handler = createMcpHandler(
        ({ authInfo }) => {
          const uid = String(authInfo?.extra?.uid ?? "");
          if (!uid) throw new Error("Authenticated Firebase UID missing from MCP context");
          return buildServer({
            uid,
            idToken: authInfo.token,
            env,
            fetchImpl,
          });
        },
        {
          route: "/mcp",
          legacy: "stateless",
          corsOptions: false,
          allowedOriginHostnames: hostnames,
        }
      );
      const authInfo = {
        token: match[1].trim(),
        clientId: projectId,
        scopes: [],
        extra: { uid: identity.uid },
      };
      const response = await handler.fetch(request, { authInfo });
      return applyCors(response, origin);
    },
  };
}

export default {
  fetch(request, env, ctx) {
    return createWorker().fetch(request, env, ctx);
  },
};
