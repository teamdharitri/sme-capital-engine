import { normalizeTransaction, toPublicProduct } from "../src/store/shared.js";

function decodeValue(value = {}) {
  if ("nullValue" in value) return null;
  if ("stringValue" in value) return value.stringValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return Number(value.doubleValue);
  if ("booleanValue" in value) return Boolean(value.booleanValue);
  if ("timestampValue" in value) return value.timestampValue;
  if ("arrayValue" in value) {
    return (value.arrayValue.values ?? []).map(decodeValue);
  }
  if ("mapValue" in value) return decodeFields(value.mapValue.fields ?? {});
  return undefined;
}

function decodeFields(fields = {}) {
  return Object.fromEntries(
    Object.entries(fields).map(([key, value]) => [key, decodeValue(value)])
  );
}

function encodeValue(value) {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === "string") return { stringValue: value };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") {
    return Number.isInteger(value)
      ? { integerValue: String(value) }
      : { doubleValue: value };
  }
  if (Array.isArray(value)) {
    return { arrayValue: { values: value.map(encodeValue) } };
  }
  if (typeof value === "object") {
    return { mapValue: { fields: encodeFields(value) } };
  }
  throw new Error("Unsupported Firestore field value");
}

function encodeFields(fields) {
  return Object.fromEntries(
    Object.entries(fields).map(([key, value]) => [key, encodeValue(value)])
  );
}

function documentId(name = "") {
  return name.split("/").at(-1) ?? "";
}

function decodeDocument(document = {}) {
  return { id: documentId(document.name), ...decodeFields(document.fields) };
}

function fieldFilter(fieldPath, operation, value) {
  return {
    fieldFilter: {
      field: { fieldPath },
      op: operation,
      value: encodeValue(value),
    },
  };
}

export function createFirestoreRestStore({
  projectId,
  idToken,
  fetchImpl = fetch,
}) {
  if (!projectId || !idToken) throw new Error("Firestore REST requires projectId and Firebase ID token");
  const documentsUrl =
    `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}` +
    "/databases/(default)/documents";

  async function request(path, { method = "GET", body } = {}, { notFound = false } = {}) {
    const response = await fetchImpl(`${documentsUrl}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${idToken}`,
        ...(body ? { "content-type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (notFound && response.status === 404) return null;
    if (!response.ok) throw new Error(`Firestore REST request failed (HTTP ${response.status})`);
    if (response.status === 204) return null;
    return response.json();
  }

  async function listCollection(collection) {
    let pageToken = "";
    const documents = [];
    do {
      const query = new URLSearchParams({ pageSize: "500" });
      if (pageToken) query.set("pageToken", pageToken);
      const result = await request(`/${collection}?${query}`);
      documents.push(...(result.documents ?? []));
      pageToken = result.nextPageToken ?? "";
    } while (pageToken && documents.length < 2500);
    return documents.map(decodeDocument);
  }

  return {
    backend: "firestore-rest",

    async getChunks() {
      return listCollection("knowledge_chunks");
    },

    async listProducts() {
      return (await listCollection("loan_products")).map(toPublicProduct);
    },

    async getProduct(id) {
      const doc = await request(`/loan_products/${encodeURIComponent(id)}`, {}, { notFound: true });
      return doc ? toPublicProduct(decodeDocument(doc)) : null;
    },

    async getProfile(uid) {
      if (!uid) return null;
      const doc = await request(
        `/businesses/${encodeURIComponent(uid)}/profile/details`,
        {},
        { notFound: true }
      );
      return doc ? decodeDocument(doc) : null;
    },

    async listTransactions(uid, { from, to, limit = 50 } = {}) {
      const filters = [];
      if (from) filters.push(fieldFilter("date", "GREATER_THAN_OR_EQUAL", from));
      if (to) filters.push(fieldFilter("date", "LESS_THAN_OR_EQUAL", to));
      const structuredQuery = {
        from: [{ collectionId: "transactions" }],
        orderBy: [{ field: { fieldPath: "date" }, direction: "DESCENDING" }],
        limit: Math.max(1, Math.min(limit, 500)),
        ...(filters.length === 1
          ? { where: filters[0] }
          : filters.length > 1
            ? { where: { compositeFilter: { op: "AND", filters } } }
            : {}),
      };
      const result = await request(
        `/businesses/${encodeURIComponent(uid)}:runQuery`,
        { method: "POST", body: { structuredQuery } }
      );
      return (result ?? [])
        .filter((row) => row.document)
        .map((row) => decodeDocument(row.document));
    },

    async addTransaction(uid, input) {
      const transaction = normalizeTransaction(input);
      const result = await request(
        `/businesses/${encodeURIComponent(uid)}/transactions`,
        { method: "POST", body: { fields: encodeFields(transaction) } }
      );
      return { id: documentId(result.name), ...transaction };
    },
  };
}
