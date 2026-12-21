import { doc, getDoc, getFirestore, setDoc } from "firebase/firestore";
import { app } from "./ai.js";
import { normalizeBusinessProfile } from "./business-profile.js";

const db = getFirestore(app);
const PROFILE_DOCUMENT_ID = "details";

function profileDocument(uid) {
  if (typeof uid !== "string" || !uid) {
    throw new Error("Google sign-in is required to access a business profile.");
  }
  return doc(db, "businesses", uid, "profile", PROFILE_DOCUMENT_ID);
}

export async function readFirestoreBusinessProfile(uid) {
  const snapshot = await getDoc(profileDocument(uid));
  if (!snapshot.exists()) return null;
  const profile = normalizeBusinessProfile(snapshot.data());
  if (!profile) throw new Error("The saved business profile is invalid.");
  return profile;
}

export async function saveFirestoreBusinessProfile(uid, candidate) {
  const profile = normalizeBusinessProfile(candidate);
  if (!profile) throw new TypeError("Business profile is incomplete or invalid.");
  await setDoc(profileDocument(uid), profile);
  return profile;
}
