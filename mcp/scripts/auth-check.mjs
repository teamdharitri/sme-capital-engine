import assert from "node:assert/strict";
import { createFirebaseAuthMiddleware } from "../src/auth.js";

function harness(middleware, authorization = "") {
  const req = { get: (name) => (name === "authorization" ? authorization : undefined) };
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  let nextCalled = false;
  return middleware(req, res, () => {
    nextCalled = true;
  }).then(() => ({ req, res, nextCalled }));
}

const required = createFirebaseAuthMiddleware({
  required: true,
  verifyIdToken: async (token) => {
    if (token !== "valid-test-token") throw new Error("invalid token");
    return { uid: "firebase-user-123" };
  },
});

const missing = await harness(required);
assert.equal(missing.res.statusCode, 401);
assert.equal(missing.nextCalled, false);

const invalid = await harness(required, "Bearer invalid-test-token");
assert.equal(invalid.res.statusCode, 401);
assert.equal(invalid.nextCalled, false);

const valid = await harness(required, "Bearer valid-test-token");
assert.equal(valid.res.statusCode, 200);
assert.equal(valid.nextCalled, true);
assert.equal(valid.req.auth.uid, "firebase-user-123");

const local = await harness(createFirebaseAuthMiddleware());
assert.equal(local.res.statusCode, 200);
assert.equal(local.nextCalled, true);
assert.equal(local.req.auth.uid, "local-development");

console.log("PASS  required auth rejects missing and invalid tokens");
console.log("PASS  valid Firebase ID token supplies the verified UID");
console.log("PASS  local development uses a fixed local-only owner ID");
