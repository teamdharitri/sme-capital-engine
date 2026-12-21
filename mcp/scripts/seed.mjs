// কর্পাস ও ঋণপণ্য Firestore-এ তোলা (idempotent — আবার চালালে একই ডেটা হালনাগাদ হয়)।
//   npm run seed              → প্রকৃত লেখা (ADC বা সার্ভিস অ্যাকাউন্ট দরকার)
//   npm run seed -- --dry-run → শুধু দেখায় কী কী যাবে, কিছু লেখে না
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LOAN_PRODUCTS } from "../../src/loan-products.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const KNOWLEDGE_PATH = path.join(here, "..", "knowledge", "knowledge.json");
const dryRun = process.argv.includes("--dry-run");
const projectId =
  process.env.FIREBASE_PROJECT_ID ?? process.env.GOOGLE_CLOUD_PROJECT ?? "sme-capital-engine";

const raw = JSON.parse(await readFile(KNOWLEDGE_PATH, "utf8"));
const chunks = (raw.chunks ?? []).map(({ id, ...rest }) => ({ id, data: rest }));
const products = LOAN_PRODUCTS.map(({ id, ...rest }) => ({ id, data: rest }));

console.log(`প্রজেক্ট: ${projectId}`);
console.log(`জ্ঞানভাণ্ডার: ${chunks.length}টি অংশ`);
console.log(`ঋণপণ্য: ${products.length}টি`);
console.log(`যেখানে যাবে: knowledge_chunks, loan_products`);

if (dryRun) {
  console.log("\n--dry-run — কিছুই লেখা হয়নি। নমুনা:");
  for (const chunk of chunks.slice(0, 3)) console.log(`  knowledge_chunks/${chunk.id} — ${chunk.data.title}`);
  for (const product of products.slice(0, 2)) console.log(`  loan_products/${product.id} — ${product.data.name}`);
  process.exit(0);
}

const { applicationDefault, getApps, initializeApp } = await import("firebase-admin/app");
const { getFirestore } = await import("firebase-admin/firestore");

const app = getApps()[0] ?? initializeApp({ credential: applicationDefault(), projectId });
const db = getFirestore(app);

async function writeAll(collectionName, docs) {
  let written = 0;
  for (let i = 0; i < docs.length; i += 400) {
    const batch = db.batch();
    for (const doc of docs.slice(i, i + 400)) {
      batch.set(db.collection(collectionName).doc(doc.id), doc.data, { merge: true });
    }
    await batch.commit();
    written += Math.min(400, docs.length - i);
  }
  return written;
}

try {
  const chunkCount = await writeAll("knowledge_chunks", chunks);
  const productCount = await writeAll("loan_products", products);
  console.log(`\nলেখা শেষ: knowledge_chunks ${chunkCount}টি, loan_products ${productCount}টি`);
  console.log("যাচাই করতে: STORE=firestore npm run smoke");
} catch (error) {
  console.error("\nসিড ব্যর্থ:", error.message);
  console.error(
    "লোকালে চালাতে হলে আগে `gcloud auth application-default login` করুন, " +
      "অথবা সার্ভিস অ্যাকাউন্ট কী সেট করুন (GOOGLE_APPLICATION_CREDENTIALS)।"
  );
  process.exit(1);
}
