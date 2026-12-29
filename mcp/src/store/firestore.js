// Firestore ব্যাকএন্ড: প্রকৃত ডেটাবেস। Cloud Run-এ চালানোর সময় এটাই ব্যবহার হবে।
// লোকালে চালাতে হলে একবার `gcloud auth application-default login` করতে হবে,
// অথবা Cloud Run-এ সার্ভিস অ্যাকাউন্ট নিজে থেকেই অনুমতি পাবে।
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { getAdminApp } from "../admin-app.js";
import { normalizeTransaction, toPublicProduct } from "./shared.js";

export function createFirestoreStore() {
  const db = getFirestore(getAdminApp());
  const chunksCol = db.collection("knowledge_chunks");
  const productsCol = db.collection("loan_products");
  const transactionsOf = (businessId) =>
    db.collection("businesses").doc(businessId).collection("transactions");

  return {
    backend: "firestore",

    async getChunks() {
      const snapshot = await chunksCol.limit(500).get();
      return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
    },

    async listProducts() {
      const snapshot = await productsCol.get();
      return snapshot.docs.map((doc) => toPublicProduct({ id: doc.id, ...doc.data() }));
    },

    async getProduct(id) {
      const doc = await productsCol.doc(id).get();
      return doc.exists ? toPublicProduct({ id: doc.id, ...doc.data() }) : null;
    },

    async getProfile(uid) {
      if (!uid) return null;
      const doc = await db
        .collection("businesses")
        .doc(uid)
        .collection("profile")
        .doc("details")
        .get();
      return doc.exists ? { id: doc.id, ...doc.data() } : null;
    },

    async listTransactions(businessId, { from, to, limit = 50 } = {}) {
      let query = transactionsOf(businessId).orderBy("date", "desc");
      if (from) query = query.where("date", ">=", from);
      if (to) query = query.where("date", "<=", to);
      const snapshot = await query.limit(Math.max(1, Math.min(limit, 500))).get();
      return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
    },

    async addTransaction(businessId, input) {
      const tx = normalizeTransaction(input);
      const ref = await transactionsOf(businessId).add({
        ...tx,
        createdAt: FieldValue.serverTimestamp(),
      });
      return { id: ref.id, businessId, ...tx };
    },
  };
}
