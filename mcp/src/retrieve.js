// শব্দ মিলিয়ে (lexical) RAG অনুসন্ধান — বাহ্যিক embedding API ছাড়াই চলে।
// বাংলা ও ইংরেজি দুটো ভাষার শব্দ একসঙ্গে ধরা হয়, আর সমার্থক শব্দগুলো একই
// "ধারণা"-য় মিলিয়ে দেওয়া হয়, যাতে "জামানত" লিখলে "collateral" লেখা অংশও মেলে।

const WORD = /[\p{L}\p{N}]+/gu;

// সমার্থক শব্দের দল: এক দলের যেকোনো শব্দ মিললে বাকিগুলোও একই ধরা হয়।
const SYNONYM_GROUPS = [
  ["ঋণ", "লোন", "loan", "credit", "ধার"],
  ["জামানত", "জামানতবিহীন", "collateral", "security", "বন্ধক"],
  ["বয়স", "age", "বছর", "years"],
  ["ব্যবসারবয়স", "businessage", "months", "মাস", "পুরনো"],
  ["ট্রেড", "trade", "লাইসেন্স", "licence", "license", "অনুমতিপত্র"],
  ["সুদ", "interest", "হার", "rate"],
  ["কিস্তি", "installment", "instalment", "emi", "মাসিক"],
  ["মেয়াদ", "tenure", "term", "period", "সময়সীমা"],
  ["কাগজ", "কাগজপত্র", "ডকুমেন্ট", "document", "documents", "পেপার", "কীকী লাগে"],
  ["আবেদন", "apply", "application", "আবেদনকারী", "applicant"],
  ["যোগ্যতা", "eligibility", "eligible", "শর্ত", "requirement", "criteria"],
  ["স্কোর", "score", "সূচক", "নম্বর", "রেটিং"],
  ["প্রস্তুতি", "readiness", "ready"],
  ["স্বাস্থ্য", "health"],
  ["লাভ", "profit", "মুনাফা", "মার্জিন", "margin"],
  ["ব্যয়", "খরচ", "expense", "cost", "spending"],
  ["আয়", "income", "earning", "বিক্রি", "sales"],
  ["গোপনীয়তা", "privacy", "ডেটা", "data", "তথ্য", "সম্মতি", "consent"],
  ["ক্লাউড", "cloud", "ডিভাইস", "device", "ondevice"],
  ["যাচাই", "verify", "verified", "উৎস", "source", "লিংক"],
  ["বাংলাদেশব্যাংক", "bangladeshbank", "bb", "সার্কুলার", "circular", "নীতিমালা", "policy"],
  ["পণ্য", "product", "পণ্যের", "স্কিম", "scheme", "offer"],
  ["নমুনা", "sample", "ডেমো", "demo", "কাল্পনিক", "fictional"],
  ["অর্থ", "মানে", "meaning", "শব্দ", "glossary", "কী"],
];

const STOPWORDS = new Set([
  "কি", "কী", "কিভাবে", "কেমনে", "কেন", "কোথায়", "কত", "কোন", "কোনটা", "কে",
  "এর", "এই", "ও", "আর", "এবং", "কিন্তু", "তবে", "হলে", "হয়", "হবে", "হলো",
  "আমি", "আমার", "আমরা", "আমাদের", "আপনি", "আপনার", "সে", "তার", "এটা", "সেটা",
  "the", "a", "an", "is", "are", "of", "for", "to", "in", "on", "and", "or",
  "what", "how", "why", "where", "can", "i", "my", "we", "our", "you", "your",
]);

const CANONICAL = new Map();
for (const group of SYNONYM_GROUPS) {
  const name = group[0];
  for (const word of group) {
    CANONICAL.set(word, name);
  }
}

export function tokenize(text) {
  const raw = String(text ?? "")
    .toLowerCase()
    // বাংলা সংখ্যা → ইংরেজি সংখ্যা
    .replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));
  const tokens = [];
  for (const match of raw.matchAll(WORD)) {
    let token = match[0];
    if (token.length < 2 && !/^\d+$/.test(token)) continue;
    if (STOPWORDS.has(token)) continue;
    const canonical = CANONICAL.get(token);
    if (canonical) token = canonical;
    tokens.push(token);
  }
  return tokens;
}

// কর্পাসকে টোকেন-ওজনসহ সূচিবদ্ধ করা: শিরোনাম ও ট্যাগের ওজন বেশি
function buildIndex(chunks) {
  const docs = [];
  const documentFrequency = new Map();

  for (const chunk of chunks) {
    const counts = new Map();
    const add = (text, weight) => {
      for (const token of tokenize(text)) {
        counts.set(token, (counts.get(token) ?? 0) + weight);
      }
    };
    add(chunk.id, 1);
    add(chunk.title, 3);
    add((chunk.tags ?? []).join(" "), 4);
    add(chunk.text, 1);

    let total = 0;
    for (const weight of counts.values()) total += weight;

    for (const token of counts.keys()) {
      documentFrequency.set(token, (documentFrequency.get(token) ?? 0) + 1);
    }
    docs.push({ chunk, counts, total: Math.max(total, 1) });
  }

  return { docs, documentFrequency, total: Math.max(docs.length, 1) };
}

export function createRetriever(chunks) {
  const index = buildIndex(chunks);

  return function search(query, limit = 4) {
    const terms = [...new Set(tokenize(query))];
    if (terms.length === 0) return [];

    const scored = [];
    for (const { chunk, counts, total } of index.docs) {
      let score = 0;
      for (const term of terms) {
        const weight = counts.get(term);
        if (!weight) continue;
        const df = index.documentFrequency.get(term) ?? 1;
        const idf = Math.log(1 + index.total / df);
        score += idf * (weight / Math.sqrt(total));
      }
      if (score > 0) scored.push({ chunk, score });
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, Math.max(1, Math.min(limit, 10))).map(({ chunk, score }) => ({
      id: chunk.id,
      title: chunk.title,
      text: chunk.text,
      tags: chunk.tags ?? [],
      sourceName: chunk.sourceName ?? null,
      source: chunk.source ?? null,
      verifiedOn: chunk.verifiedOn ?? null,
      kind: chunk.kind ?? null,
      score: Number(score.toFixed(4)),
    }));
  };
}
