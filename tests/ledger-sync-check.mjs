import assert from "node:assert/strict";
import {
  commitInBatches,
  mergeLedgerEntries,
  prepareLedgerForSync,
  readAllPages,
  sameTransaction,
  transactionData,
} from "../src/ledger-sync.js";

const first = {
  id: 101,
  type: "expense",
  category: "rent",
  amount: 1,
  note: "test",
  date: "2026-12-17",
};
const prepared = prepareLedgerForSync([first], () => "local-entry-101");
assert.equal(prepared[0].id, 101);
assert.equal(prepared[0].syncId, "local-entry-101");

const cloudEntry = {
  id: "firestore-entry-1",
  syncId: "firestore-entry-1",
  type: "income",
  category: "sales",
  amount: 500,
  note: "daily sales",
  date: "2026-12-18",
};
const merged = mergeLedgerEntries(prepared, [cloudEntry]);
assert.equal(merged.counts.local, 1);
assert.equal(merged.counts.cloud, 1);
assert.equal(merged.counts.upload, 1);
assert.equal(merged.counts.downloaded, 1);
assert.equal(merged.entries.length, 2);
assert.equal(merged.toUpload[0].syncId, "local-entry-101");

const alreadySynced = mergeLedgerEntries(
  [{ ...prepared[0], cloudSynced: false }],
  [{ ...prepared[0], id: prepared[0].syncId, syncId: prepared[0].syncId }]
);
assert.equal(alreadySynced.counts.matched, 1);
assert.equal(alreadySynced.counts.upload, 0);
assert.equal(alreadySynced.entries.length, 1);
assert.equal(alreadySynced.entries[0].cloudSynced, true);

assert.throws(
  () =>
    mergeLedgerEntries(
      prepared,
      [{ ...prepared[0], id: prepared[0].syncId, syncId: prepared[0].syncId, amount: 2 }]
    ),
  /nothing was overwritten/
);
assert.equal(
  sameTransaction(first, { ...first, id: 999, syncId: "elsewhere" }),
  true
);
assert.deepEqual(transactionData(first), {
  type: "expense",
  category: "rent",
  amount: 1,
  note: "test",
  date: "2026-12-17",
});
assert.throws(
  () => prepareLedgerForSync([first], () => "bad/id"),
  /invalid sync ID/
);

const pagedRecords = Array.from({ length: 1201 }, (_, index) => `entry-${index}`);
const pageSizes = [];
const paginatedRecords = await readAllPages(async (cursor, pageSize) => {
  const offset = cursor ?? 0;
  const entries = pagedRecords.slice(offset, offset + pageSize);
  pageSizes.push(entries.length);
  return { entries, nextCursor: offset + entries.length };
});
assert.deepEqual(paginatedRecords, pagedRecords);
assert.deepEqual(pageSizes, [500, 500, 201]);
const largeLocalLedger = Array.from({ length: 1201 }, (_, index) => ({
  ...first,
  id: index,
  syncId: `local-entry-${index}`,
  amount: index + 1,
}));
const largeMerge = mergeLedgerEntries(largeLocalLedger, []);
assert.equal(largeMerge.counts.total, 1201);
assert.equal(largeMerge.toUpload.length, 1201);
await assert.rejects(
  readAllPages(async () => ({ entries: Array(2).fill("entry") }), 2),
  /did not provide a new pagination cursor/
);
await assert.rejects(readAllPages(async () => ({ entries: [] }), 0), /positive integer/);

const batchSizes = [];
const batchedCount = await commitInBatches(
  Array.from({ length: 1201 }, (_, index) => index),
  async (batch) => batchSizes.push(batch.length)
);
assert.equal(batchedCount, 1201);
assert.deepEqual(batchSizes, [500, 500, 201]);
assert.ok(batchSizes.every((size) => size <= 500));

let partialFailure;
try {
  await commitInBatches(
    Array.from({ length: 1201 }, (_, index) => index),
    async () => {
      throw new Error("simulated permission/network failure");
    }
  );
} catch (error) {
  partialFailure = error;
}
assert.equal(partialFailure.committedCount, 0);
assert.equal(partialFailure.failedBatchSize, 500);
assert.match(partialFailure.cause.message, /simulated permission\/network failure/);

const partialBatchSizes = [];
await assert.rejects(
  commitInBatches(
    Array.from({ length: 1201 }, (_, index) => index),
    async (batch) => {
      partialBatchSizes.push(batch.length);
      if (partialBatchSizes.length === 2) throw new Error("second batch failed");
    }
  ),
  (error) => error.committedCount === 500 && error.failedBatchSize === 500
);
assert.deepEqual(partialBatchSizes, [500, 500]);

console.log("PASS  Local entries receive stable IDs for retry-safe migration");
console.log("PASS  Merge preserves local and cloud-only records without overwriting either side");
console.log("PASS  Matching IDs deduplicate; conflicting contents stop the merge");
console.log("PASS  Ledger reads paginate through all pages beyond 500 entries");
console.log("PASS  Writes and deletes respect the 500-operation batch limit");
console.log("PASS  Partial batch failures report completed work for safe reconciliation");
