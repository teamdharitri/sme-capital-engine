// মেমরি ব্যাকএন্ড: কোনো ক্লাউড বা বিলিং ছাড়াই পুরো MCP সার্ভার চালানো যায়।
// কর্পাস ফাইল থেকে পড়া হয়, আর লেনদেন প্রক্রিয়া চলাকালীন মেমরিতে থাকে।
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LOAN_PRODUCTS } from "../../../src/loan-products.js";
import { normalizeTransaction, toPublicProduct } from "./shared.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const KNOWLEDGE_PATH = path.join(here, "..", "..", "knowledge", "knowledge.json");

export async function createMemoryStore() {
  const raw = JSON.parse(await readFile(KNOWLEDGE_PATH, "utf8"));
  const chunks = raw.chunks ?? [];
  const transactions = new Map();
  let counter = 0;

  return {
    backend: "memory",

    async getChunks() {
      return chunks;
    },

    async listProducts() {
      return LOAN_PRODUCTS.map(toPublicProduct);
    },

    async getProduct(id) {
      const found = LOAN_PRODUCTS.find((p) => p.id === id);
      return found ? toPublicProduct(found) : null;
    },

    async getProfile() {
      // মেমরি ব্যাকএন্ডে প্রোফাইল সংরক্ষিত হয় না — টেস্টিং ও লোকাল dev-এর জন্য।
      return null;
    },

    async listTransactions(businessId, { from, to, limit = 50 } = {}) {
      const all = transactions.get(businessId) ?? [];
      return all
        .filter((t) => (!from || t.date >= from) && (!to || t.date <= to))
        .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
        .slice(0, Math.max(1, Math.min(limit, 500)));
    },

    async addTransaction(businessId, input) {
      const tx = normalizeTransaction(input);
      counter += 1;
      const saved = { id: `mem-${counter}`, ...tx, businessId };
      const list = transactions.get(businessId) ?? [];
      list.push(saved);
      transactions.set(businessId, list);
      return saved;
    },
  };
}
