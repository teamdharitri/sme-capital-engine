import { initializeApp } from "firebase/app";
import {
  initializeAppCheck,
  ReCaptchaV3Provider,
  ReCaptchaEnterpriseProvider,
} from "firebase/app-check";
import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  InferenceMode,
} from "firebase/ai";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const app = initializeApp(firebaseConfig);

// Local development only: App Check debug mode
if (import.meta.env.DEV) {
  self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
}

const appCheckProvider = import.meta.env.DEV
  ? new ReCaptchaV3Provider("placeholder-site-key")
  : new ReCaptchaEnterpriseProvider(
      import.meta.env.VITE_RECAPTCHA_SITE_KEY
    );

initializeAppCheck(app, {
  provider: appCheckProvider,
  isTokenAutoRefreshEnabled: true,
});


const ai = getAI(app, { backend: new GoogleAIBackend() });

// Uses the on-device model when available, otherwise falls back to the cloud
export const hybridModel = getGenerativeModel(ai, {
  mode: InferenceMode.PREFER_ON_DEVICE,
});

export const CATEGORIES = [
  "sales",
  "rent",
  "salary",
  "inventory",
  "utilities",
  "transport",
  "other",
];

export function initDeviceModel(onProgress) {
  return hybridModel.initializeDeviceModel(onProgress);
}

// Converts Bengali digits (০-৯) to English digits (0-9)
function toEnglishDigits(text) {
  const bn = "০১২৩৪৫৬৭৮৯";
  return text.replace(/[০-৯]/g, (d) => String(bn.indexOf(d)));
}

function buildPrompt(userText) {
  return `You are a bookkeeping assistant for a small shop in Bangladesh. Read the text (Bengali or English) and reply with JSON only, no code fences, using these fields: "type": "income" if the shopkeeper RECEIVED money (sold goods, got paid), "expense" if the shopkeeper PAID money; "category": one of ${CATEGORIES.join(", ")}; "amount": a number in English digits. Examples: "মাল কিনলাম ৩০০০ টাকার" -> {"type":"expense","category":"inventory","amount":3000}; "৫০০ টাকার জিনিস বিক্রি করলাম" -> {"type":"income","category":"sales","amount":500}. Text: ${userText}`;
}

// Turns the model reply into a validated entry
function extractEntry(raw) {
  const cleaned = raw.replace(/```json|```/gi, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1) {
    throw new Error("The AI reply did not contain a transaction.");
  }
  const data = JSON.parse(cleaned.slice(start, end + 1));

  if (data.type !== "income" && data.type !== "expense") {
    throw new Error("The AI could not tell if this is income or expense.");
  }
  const amount = Number(data.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("The AI could not find a valid amount.");
  }
  const category = CATEGORIES.includes(data.category) ? data.category : "other";

  return { type: data.type, category, amount };
}

export async function parseTransaction(userText) {
  const prompt = buildPrompt(toEnglishDigits(userText));
  const result = await hybridModel.generateContent(prompt);
  const source = result.response.inferenceSource ?? "unknown";
  const entry = extractEntry(result.response.text());
  return { entry, source };
}
// Cloud advice uses aggregated financial figures.
export async function explainFinances(summary, language) {
  const model = getGenerativeModel(ai, {
    mode: InferenceMode.ONLY_IN_CLOUD,
  });

  const langName = language === "bn" ? "Bengali (বাংলা)" : "English";

  const prompt = `
You are a financial coach for small businesses in Bangladesh.
Amounts are in Bangladeshi Taka.

Reply in ${langName}, using simple words and short sentences.

Use these sections:
**Overall** - one sentence.
**Strengths** - up to 2 bullet points.
**Risks** - up to 3 bullet points.
**Next steps** - 3 practical bullet points.

Rules:
- Use only the supplied figures. Do not invent numbers.
- These scores are indicative, not a bank credit decision.
- Never promise loan approval. The lender decides.
- Do not recommend cutting individual workers' pay.
- Keep the response under 170 words.

Aggregated data:
${JSON.stringify(summary)}
`;

  const result = await model.generateContent(prompt);

  return {
    text: result.response.text(),
    source: result.response.inferenceSource ?? "in_cloud",
  };
}
