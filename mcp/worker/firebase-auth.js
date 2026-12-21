import { createRemoteJWKSet, jwtVerify } from "jose";

const FIREBASE_JWKS = createRemoteJWKSet(
  new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com")
);

export async function verifyFirebaseIdToken(token, projectId, keySet = FIREBASE_JWKS) {
  if (!token || !projectId) throw new Error("Missing Firebase token or project id");
  const { payload } = await jwtVerify(token, keySet, {
    algorithms: ["RS256"],
    audience: projectId,
    issuer: `https://securetoken.google.com/${projectId}`,
  });
  const uid = typeof payload.sub === "string" ? payload.sub : "";
  if (!uid || uid.length > 128) throw new Error("Firebase ID token has no valid UID");
  const now = Math.floor(Date.now() / 1000);
  if (
    typeof payload.iat !== "number" ||
    typeof payload.exp !== "number" ||
    typeof payload.auth_time !== "number" ||
    payload.iat > now ||
    payload.auth_time > now
  ) {
    throw new Error("Firebase ID token has invalid time claims");
  }
  return { uid };
}
