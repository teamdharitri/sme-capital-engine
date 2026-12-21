import { createFirestoreStore } from "./firestore.js";
import { createMemoryStore } from "./memory.js";

// STORE=firestore হলে আসল ডেটাবেস, নইলে মেমরি (ডিফল্ট) — বিলিং ছাড়াই চলে।
export async function createStore() {
  const backend = String(process.env.STORE ?? "memory").toLowerCase();
  if (backend === "firestore") {
    return createFirestoreStore();
  }
  return createMemoryStore();
}
