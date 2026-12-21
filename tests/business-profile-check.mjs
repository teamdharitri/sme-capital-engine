import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  BUSINESS_PROFILE_FIELDS,
  BUSINESS_PROFILE_KEY,
  EMPTY_BUSINESS_PROFILE,
  normalizeBusinessProfile,
  readLocalBusinessProfile,
  writeLocalBusinessProfile,
} from "../src/business-profile.js";

const baseProfile = {
  businessName: "  Rahim Store  ",
  ownerName: "Rahim Uddin",
  businessType: "Grocery shop",
  phone: "01700000000",
  district: "Sylhet",
  address: "Zindabazar",
  startedYear: "2018",
  tradeLicense: "yes",
  password: "must never be stored",
};

const normalized = normalizeBusinessProfile(baseProfile);
assert.deepEqual(normalized, {
  businessName: "Rahim Store",
  ownerName: "Rahim Uddin",
  businessType: "Grocery shop",
  phone: "01700000000",
  district: "Sylhet",
  address: "Zindabazar",
  startedYear: "2018",
  tradeLicense: "yes",
});
assert.equal(Object.keys(normalized).length, BUSINESS_PROFILE_FIELDS.length);
assert.equal(normalizeBusinessProfile({ ...baseProfile, businessName: " " }), null);
assert.equal(normalizeBusinessProfile({ ...baseProfile, ownerName: "" }), null);
assert.equal(normalizeBusinessProfile({ ...baseProfile, businessType: "" }), null);
assert.equal(normalizeBusinessProfile({ ...baseProfile, address: "x".repeat(301) }), null);
assert.equal(normalizeBusinessProfile({ ...baseProfile, startedYear: "1899" }), null);
assert.equal(normalizeBusinessProfile({ ...baseProfile, tradeLicense: "unknown" }), null);

const storageData = new Map();
const storage = {
  getItem(key) { return storageData.get(key) ?? null; },
  setItem(key, value) { storageData.set(key, value); },
};
writeLocalBusinessProfile(normalized, storage);
assert.deepEqual(readLocalBusinessProfile(storage), normalized);
assert.deepEqual(readLocalBusinessProfile(storage, `${BUSINESS_PROFILE_KEY}:owner-a`), {
  ...EMPTY_BUSINESS_PROFILE,
});
writeLocalBusinessProfile({ ...normalized, businessName: "Owner B Shop" }, storage,
  `${BUSINESS_PROFILE_KEY}:owner-b`);
assert.equal(JSON.parse(storage.getItem(BUSINESS_PROFILE_KEY)).businessName, "Rahim Store");
assert.equal(JSON.parse(storage.getItem(`${BUSINESS_PROFILE_KEY}:owner-b`)).businessName, "Owner B Shop");
storage.setItem(BUSINESS_PROFILE_KEY, "{broken-json");
assert.deepEqual(readLocalBusinessProfile(storage), { ...EMPTY_BUSINESS_PROFILE });

const rules = await readFile(new URL("../firestore.rules", import.meta.url), "utf8");
assert.match(rules, /match \/businesses\/\{uid\}\/profile\/\{profileId\}/);
assert.match(rules, /request\.auth\.uid == uid/);
assert.match(rules, /profileId == 'details'/);
assert.match(rules, /request\.resource\.data\.keys\(\)\.hasOnly/);
assert.match(rules, /allow read:[\s\S]*?request\.auth\.uid == uid/);

console.log("PASS Profile validation requires core details and rejects invalid fields");
console.log("PASS Local profiles are namespaced per account and contain only approved fields");
console.log("PASS Firestore profile rules scope access to the signed-in owner's profile document");
