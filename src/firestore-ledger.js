import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  startAfter,
  writeBatch,
} from "firebase/firestore";
import { app } from "./ai.js";
import {
  commitInBatches,
  mergeLedgerEntries,
  readAllPages,
  transactionData,
} from "./ledger-sync.js";

const FIRESTORE_PAGE_SIZE = 500;
const FIRESTORE_BATCH_SIZE = 500;

const db = getFirestore(app);

function transactionsFor(uid) {
  if (!uid) throw new Error("Google sign-in is required to sync the ledger.");
  return collection(db, "businesses", uid, "transactions");
}

export async function readFirestoreLedger(uid) {
  const collectionRef = transactionsFor(uid);
  return readAllPages(async (cursor, pageSize) => {
    const constraints = [orderBy("date", "desc")];
    if (cursor) constraints.push(startAfter(cursor));
    constraints.push(limit(pageSize));
    const snapshot = await getDocs(query(collectionRef, ...constraints));
    return {
      entries: snapshot.docs.map((transaction) => ({
        ...transactionData(transaction.data()),
        id: transaction.id,
        syncId: transaction.id,
        cloudSynced: true,
      })),
      nextCursor: snapshot.docs.at(-1) ?? null,
    };
  }, FIRESTORE_PAGE_SIZE);
}

export async function syncFirestoreLedger(uid, localEntries, knownRemoteEntries = null) {
  const remoteEntries = knownRemoteEntries ?? (await readFirestoreLedger(uid));
  const plan = mergeLedgerEntries(localEntries, remoteEntries);
  if (plan.toUpload.length > 0) {
    const collectionRef = transactionsFor(uid);
    try {
      await commitInBatches(
        plan.toUpload,
        async (entries) => {
          const batch = writeBatch(db);
          for (const entry of entries) {
            batch.set(doc(collectionRef, entry.syncId), transactionData(entry));
          }
          await batch.commit();
        },
        FIRESTORE_BATCH_SIZE
      );
    } catch (error) {
      try {
        // Earlier batches may have committed, or another tab may have uploaded
        // the same stable IDs. Re-read before deciding whether this can retry.
        const afterFailure = await readFirestoreLedger(uid);
        const retryPlan = mergeLedgerEntries(localEntries, afterFailure);
        if (retryPlan.toUpload.length === 0) {
          return {
            ...retryPlan,
            entries: retryPlan.entries.map((entry) => ({ ...entry, cloudSynced: true })),
          };
        }
      } catch {
        // Preserve the original write error; a later sync can reconcile safely.
      }
      throw error;
    }
  }

  return {
    ...plan,
    entries: plan.entries.map((entry) => ({ ...entry, cloudSynced: true })),
  };
}

export async function deleteFirestoreTransaction(uid, syncId) {
  if (!syncId) throw new Error("This transaction has no cloud sync ID.");
  await deleteDoc(doc(transactionsFor(uid), syncId));
}

export async function clearFirestoreLedger(uid, confirmedIds) {
  if (
    !Array.isArray(confirmedIds) ||
    confirmedIds.some((id) => typeof id !== "string" || !id) ||
    new Set(confirmedIds).size !== confirmedIds.length
  ) {
    throw new Error("Cloud transaction IDs must be non-empty and unique.");
  }
  if (confirmedIds.length === 0) return 0;
  const collectionRef = transactionsFor(uid);
  return commitInBatches(
    confirmedIds,
    async (ids) => {
      const batch = writeBatch(db);
      for (const id of ids) batch.delete(doc(collectionRef, id));
      await batch.commit();
    },
    FIRESTORE_BATCH_SIZE
  );
}
