const CATEGORIES = new Set([
  "sales",
  "rent",
  "salary",
  "inventory",
  "utilities",
  "transport",
  "other",
]);
const SYNC_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

export async function readAllPages(fetchPage, pageSize = 500) {
  if (typeof fetchPage !== "function") {
    throw new TypeError("A page reader function is required.");
  }
  if (!Number.isInteger(pageSize) || pageSize < 1) {
    throw new RangeError("Page size must be a positive integer.");
  }

  const entries = [];
  let cursor = null;
  while (true) {
    const page = await fetchPage(cursor, pageSize);
    if (
      !page ||
      !Array.isArray(page.entries) ||
      page.entries.length > pageSize
    ) {
      throw new Error("A ledger page returned an invalid number of entries.");
    }
    entries.push(...page.entries);
    if (page.entries.length < pageSize) return entries;
    if (page.nextCursor == null || page.nextCursor === cursor) {
      throw new Error("A full ledger page did not provide a new pagination cursor.");
    }
    cursor = page.nextCursor;
  }
}

export async function commitInBatches(items, commitBatch, batchSize = 500) {
  if (!Array.isArray(items)) {
    throw new TypeError("Batch items must be an array.");
  }
  if (typeof commitBatch !== "function") {
    throw new TypeError("A batch commit function is required.");
  }
  if (!Number.isInteger(batchSize) || batchSize < 1) {
    throw new RangeError("Batch size must be a positive integer.");
  }

  let committedCount = 0;
  for (let offset = 0; offset < items.length; offset += batchSize) {
    const batch = items.slice(offset, offset + batchSize);
    try {
      await commitBatch(batch, offset / batchSize);
      committedCount += batch.length;
    } catch (cause) {
      const error = new Error(
        `A ledger batch failed after ${committedCount} of ${items.length} entries were committed.`,
        { cause }
      );
      error.committedCount = committedCount;
      error.failedBatchSize = batch.length;
      throw error;
    }
  }
  return committedCount;
}

export function createSyncId() {
  if (!globalThis.crypto?.randomUUID) {
    throw new Error("Secure random IDs are unavailable in this browser.");
  }
  return globalThis.crypto.randomUUID();
}

export function prepareLedgerForSync(entries, createId = createSyncId) {
  const seen = new Set();
  return entries.map((entry) => {
    const syncId = entry.syncId || createId();
    if (!SYNC_ID_PATTERN.test(syncId)) {
      throw new Error("A ledger entry has an invalid sync ID.");
    }
    if (seen.has(syncId)) {
      throw new Error("Two local ledger entries share the same sync ID.");
    }
    seen.add(syncId);
    transactionData(entry);
    return { ...entry, syncId };
  });
}

export function transactionData(entry) {
  const amount = Number(entry.amount);
  const date = String(entry.date ?? "");
  if (entry.type !== "income" && entry.type !== "expense") {
    throw new Error("A ledger entry has an invalid type.");
  }
  if (!CATEGORIES.has(String(entry.category))) {
    throw new Error("A ledger entry has an invalid category.");
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("A ledger entry has an invalid amount.");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error("A ledger entry has an invalid date.");
  }
  const note = String(entry.note ?? "");
  if (note.length > 200) {
    throw new Error("A ledger note exceeds 200 characters.");
  }
  return {
    type: entry.type,
    category: String(entry.category),
    amount,
    note,
    date,
  };
}

export function sameTransaction(left, right) {
  const a = transactionData(left);
  const b = transactionData(right);
  return (
    a.type === b.type &&
    a.category === b.category &&
    a.amount === b.amount &&
    a.note === b.note &&
    a.date === b.date
  );
}

export function mergeLedgerEntries(localEntries, cloudEntries) {
  const cloudById = new Map();
  for (const entry of cloudEntries) {
    const syncId = entry.syncId || entry.id;
    if (!syncId || cloudById.has(syncId)) {
      throw new Error("Cloud ledger contains a missing or duplicate transaction ID.");
    }
    cloudById.set(syncId, { ...entry, id: entry.id ?? syncId, syncId });
  }

  const localIds = new Set();
  const merged = [];
  const toUpload = [];
  let matched = 0;

  for (const entry of localEntries) {
    if (!entry.syncId || localIds.has(entry.syncId)) {
      throw new Error("Local ledger contains a missing or duplicate sync ID.");
    }
    localIds.add(entry.syncId);
    transactionData(entry);

    const cloudEntry = cloudById.get(entry.syncId);
    if (cloudEntry) {
      if (!sameTransaction(entry, cloudEntry)) {
        throw new Error(
          `A sync conflict needs review for transaction ${entry.syncId}; nothing was overwritten.`
        );
      }
      matched += 1;
      merged.push({ ...entry, cloudSynced: true });
      cloudById.delete(entry.syncId);
    } else {
      toUpload.push(entry);
      merged.push({ ...entry, cloudSynced: false });
    }
  }

  for (const [syncId, entry] of cloudById) {
    const data = transactionData(entry);
    merged.push({
      ...data,
      id: entry.id ?? syncId,
      syncId,
      cloudSynced: true,
    });
  }

  return {
    entries: merged,
    toUpload,
    counts: {
      local: localEntries.length,
      cloud: cloudEntries.length,
      matched,
      upload: toUpload.length,
      downloaded: cloudEntries.length - matched,
      total: merged.length,
    },
  };
}
