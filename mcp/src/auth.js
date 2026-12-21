export function createFirebaseAuthMiddleware({
  required = false,
  verifyIdToken = async () => null,
} = {}) {
  return async function firebaseAuthMiddleware(req, res, next) {
    if (!required) {
      req.auth = { uid: "local-development" };
      return next();
    }

    const authorization = String(req.get("authorization") ?? "");
    const match = authorization.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      return res.status(401).json({ error: "unauthorized", message: "A valid Firebase ID token is required." });
    }

    try {
      const decoded = await verifyIdToken(match[1].trim());
      if (!decoded?.uid) throw new Error("Firebase token has no uid");
      req.auth = decoded;
      return next();
    } catch {
      return res.status(401).json({ error: "unauthorized", message: "A valid Firebase ID token is required." });
    }
  };
}
