export const BUSINESS_PROFILE_KEY = "sme-business-profile-v1";
export const BUSINESS_PROFILE_FIELDS = Object.freeze([
  "businessName",
  "ownerName",
  "businessType",
  "phone",
  "district",
  "address",
  "startedYear",
  "tradeLicense",
]);
export const EMPTY_BUSINESS_PROFILE = Object.freeze({
  businessName: "",
  ownerName: "",
  businessType: "",
  phone: "",
  district: "",
  address: "",
  startedYear: "",
  tradeLicense: "unspecified",
});

const fieldLimits = Object.freeze({
  businessName: 120,
  ownerName: 120,
  businessType: 80,
  phone: 25,
  district: 80,
  address: 300,
});
const licenseOptions = new Set(["unspecified", "yes", "no", "pending"]);

export function normalizeBusinessProfile(candidate) {
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return null;
  const profile = {};
  for (const field of BUSINESS_PROFILE_FIELDS) {
    const value = candidate[field] ?? EMPTY_BUSINESS_PROFILE[field];
    if (typeof value !== "string") return null;
    profile[field] = value.trim();
  }
  for (const [field, maxLength] of Object.entries(fieldLimits)) {
    if (profile[field].length > maxLength) return null;
  }
  if (!profile.businessName || !profile.ownerName || !profile.businessType) return null;
  if (
    profile.startedYear &&
    (!/^\d{4}$/.test(profile.startedYear) ||
      Number(profile.startedYear) < 1900 ||
      Number(profile.startedYear) > 2100)
  ) return null;
  if (!licenseOptions.has(profile.tradeLicense)) return null;
  return profile;
}

export function readLocalBusinessProfile(storage = globalThis.localStorage, key = BUSINESS_PROFILE_KEY) {
  try {
    const raw = storage?.getItem(key);
    if (!raw) return { ...EMPTY_BUSINESS_PROFILE };
    const profile = normalizeBusinessProfile(JSON.parse(raw));
    return profile ?? { ...EMPTY_BUSINESS_PROFILE };
  } catch {
    return { ...EMPTY_BUSINESS_PROFILE };
  }
}

export function writeLocalBusinessProfile(profile, storage = globalThis.localStorage, key = BUSINESS_PROFILE_KEY) {
  const normalized = normalizeBusinessProfile(profile);
  if (!normalized) throw new TypeError("Business profile is incomplete or invalid.");
  if (!storage) throw new Error("Browser storage is unavailable.");
  storage.setItem(key, JSON.stringify(normalized));
  return normalized;
}
