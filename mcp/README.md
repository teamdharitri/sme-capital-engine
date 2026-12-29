# Tally Sohayok — MCP সার্ভার

এই সার্ভার অ্যাপের চ্যাটবটকে **যাচাইকৃত জ্ঞানভাণ্ডার** ও **ব্যবসার ডেটাবেস**-এ যুক্ত করে।
চ্যাটবট সরাসরি ডেটাবেস ছোঁয় না; সে MCP টুল বলে দেয় কোনটা চালাতে হবে, আর এই সার্ভার সেটা চালিয়ে ফল ফেরত দেয়।

## টুলগুলো

| টুল | কাজ | পড়া/লেখা |
|---|---|---|
| `search_knowledge` | RAG: প্রশ্নের সঙ্গে মেলে এমন যাচাইকৃত অংশ + উৎস ফেরত দেয় | পড়া |
| `list_loan_products` | সব যাচাইকৃত ঋণপণ্যের প্রকাশিত শর্ত | পড়া |
| `get_loan_product` | একটি পণ্যের বিস্তারিত | পড়া |
| `check_eligibility` | ঋণের পরিমাণ, ব্যবসার বয়স, আবেদনকারীর বয়স ও ট্রেড লাইসেন্সের সঙ্গে শর্ত মেলানো | পড়া |
| `get_business_summary` | signed-in মালিকের ডেটাবেস থেকে আয়-ব্যয়-লাভ ও দুটি স্কোর | পড়া |
| `evaluate_input_trust` | ঋণ-ইনপুটের আস্থা স্কোর (০–১০০), নিজের লেজার ও ইন্ডাস্ট্রি বেঞ্চমার্কের সাথে তুলনা | পড়া |
| `list_transactions` | signed-in মালিকের লেনদেনের তালিকা | পড়া |
| `add_transaction` | signed-in মালিকের ডেটাবেসে নতুন লেনদেন লেখা | লেখা |

শর্ত কোথাও অনুমান করে লেখা হয় না। উৎসে যা প্রকাশিত নেই, তা `null` হয়ে যায় এবং অ্যাপ/চ্যাটবট "প্রকাশিত নেই" বলে।

ব্যবসার লেনদেন পড়া/লেখার আগে সার্ভার Firebase ID token যাচাই করে এবং verified UID-কে Firestore business ID হিসেবে ব্যবহার করে। ক্লায়েন্ট business ID বেছে দিতে পারে না। Cloud Run-এ Firebase Auth সবসময় বাধ্যতামূলক; browser-এ কোনো shared secret রাখা হয় না।

## লোকালে চালানো (বিলিং ছাড়াই)

```powershell
cd C:\Users\badho\Projects\sme-app\mcp
npm install
npm start
```

চালু হলে:

```
[mcp] Tally Sohayok MCP সার্ভার চালু হয়েছে — http://127.0.0.1:8787/mcp
[mcp] ডেটাবেস: memory | টুল: 8
```

যাচাই করার সবচেয়ে সহজ উপায় — এন্ড-টু-এন্ড টেস্ট:

```powershell
npm run smoke
```

এটি সার্ভার চালু করে প্রকৃত MCP অনুরোধ পাঠায়: `initialize` → `tools/list` → প্রতিটি টুল, এবং ফল মিলিয়ে দেখে।

`STORE=firestore` না দিলে সবকিছু মেমরিতে চলে — কর্পাস ফাইল থেকে পড়া হয়, লেনদেন প্রক্রিয়া চলাকালীন মেমরিতে থাকে।

## ঠিকানা ও পরিবেশ ভেরিয়েবল

| ভেরিয়েবল | ডিফল্ট | কাজ |
|---|---|---|
| `PORT` | `8787` | পোর্ট |
| `STORE` | `memory` | `memory` বা `firestore` |
| `REQUIRE_FIREBASE_AUTH` | `false` | `true` হলে Firebase ID token বাধ্যতামূলক; `STORE=firestore` বা Cloud Run-এ সবসময় বাধ্যতামূলক |
| `ALLOWED_ORIGINS` | `http://localhost:5173,https://sme-capital-engine.web.app` | কোন ওয়েবসাইট থেকে কল করা যাবে (CORS) |
| `ALLOWED_HOSTS` | (খালি) | দিলে DNS rebinding সুরক্ষা চালু হয় |
| `FIREBASE_PROJECT_ID` | `sme-capital-engine` | Firestore কোন প্রজেক্টে |

নিরাপত্তা: লোকাল development-এ Firebase Auth ঐচ্ছিক। Cloud Run-এ `K_SERVICE` environment থাকলে প্রতিটি `POST /mcp`-তে valid Firebase ID token বাধ্যতামূলক। CORS শুধু browser origin সীমিত করে; এটি authentication-এর বিকল্প নয়।

## ব্রাউজার থেকে কীভাবে কল হয়

MCP **Streamable HTTP** ব্যবহার করে, অর্থাৎ সাধারণ JSON-RPC অনুরোধ:

```jsonc
// POST /mcp
{ "jsonrpc": "2.0", "id": 1, "method": "initialize",
  "params": { "protocolVersion": "2025-11-25", "capabilities": {}, "clientInfo": { "name": "sme-app", "version": "1" } } }

{ "jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {} }

{ "jsonrpc": "2.0", "id": 3, "method": "tools/call",
  "params": { "name": "check_eligibility",
              "arguments": { "amount": 1000000, "businessMonths": 24, "applicantAge": 35, "hasTradeLicense": true } } }
```


Database tools-এ `businessId` পাঠানো হয় না; সার্ভার token থেকে verified UID নিয়ে `businesses/{uid}/transactions` path ব্যবহার করে।

## Firebase Authentication সেটআপ

1. Firebase Console → **Authentication** → **Get started** → **Sign-in method** খুলুন।
2. **Google** provider চালু করে আপনার support email নির্বাচন করে save করুন।
3. **Settings → Authorized domains**-এ development ও hosting domain আছে কি না যাচাই করুন।
4. Browser-এর Google Sign-In থেকে Firebase ID token নিয়ে MCP request-এর `Authorization: Bearer ...` header-এ যায়। MCP server Firebase Admin SDK দিয়ে token যাচাই করে।
5. Cloud Run-এ server runtime service account-কে শুধু `roles/datastore.user` দিন; service account key download বা browser-এ server credential দেবেন না।

Local Firestore server-এ Firebase Auth সবসময় বাধ্যতামূলক। Memory mode-এ auth পরীক্ষা করতে `.env`-এ `REQUIRE_FIREBASE_AUTH=true` দিন এবং Firebase Auth চালু করুন। সাধারণ local memory development-এ auth off থাকলে ledger operation একটি fixed `local-development` UID-তে যায়; Cloud Run-এ `K_SERVICE` থাকলে auth সবসময় বাধ্যতামূলক।
## Firestore ডেটা মডেল

| কালেকশন | কী থাকে |
|---|---|
| `knowledge_chunks` | RAG-এর যাচাইকৃত অংশ (id, title, text, tags, source, sourceName, verifiedOn, kind) |
| `loan_products` | ঋণপণ্যের যাচাইকৃত শর্ত (app-এর `src/loan-products.js`-এর সঙ্গে একই আকৃতি) |
| `businesses/{firebaseUid}/transactions` | signed-in মালিকের লেনদেন (type, category, amount, note, date) |

সিড করতে: `npm run seed` (আগে `gcloud auth application-default login` অথবা সার্ভিস অ্যাকাউন্ট দরকার)।

## Cloudflare Workers (Spark-friendly পথ)

Worker-টি Firebase ID token যাচাই করে, তারপর একই token দিয়ে Firestore REST API কল করে। তাই Worker-এ Firebase Admin service-account key রাখতে হয় না। Firestore Security Rules প্রতিটি অনুরোধে প্রয়োগ হয় এবং লেনদেন signed-in UID-র path-এ সীমাবদ্ধ।

```powershell
cd C:\Users\badho\Projects\sme-app\mcp
npm run worker:check
npm run worker:dev
```

`worker:check` কোনো live Firestore-এ লেখে না; mocked REST response ও test token ব্যবহার করে। `worker:dev` local Worker চালায়। `npm run worker:dry-run` শুধু Worker bundle করে, Cloudflare-এ deploy করে না।

গুরুত্বপূর্ণ: root-এর `firestore.rules` `sme-capital-engine` Firebase project-এ ২০২৬-১২-২১ তারিখে publish হয়েছে। Authenticated user `knowledge_chunks` ও `loan_products` পড়তে পারে, কিন্তু লিখতে পারে না; transaction কেবল নিজস্ব `businesses/{uid}/transactions` path-এ তৈরি ও delete করতে পারে। Business profile কেবল নিজস্ব `businesses/{uid}/profile/details` path-এ পড়া, লেখা ও delete করা যায়। Transaction update এবং অন্যের transaction/profile access নিষিদ্ধ।

Cloudflare Worker live: `https://sme-capital-engine-mcp.bdbadhon0049.workers.dev/mcp`। Health check: `/health`। Firebase Hosting app এই endpoint ব্যবহার করে deploy হয়েছে। Production build-এর URL tracked `.env.production` থেকে আসে; `.env.example`-এর localhost URL শুধু local development-এর জন্য। Free plan-এর দৈনিক request limit আছে; billing upgrade বা GitHub push করা হয়নি।

Dashboard ledger ও Firestore ledger merge/sync ২০২৬-১২-২০ তারিখে user approval নিয়ে live হয়েছে। Production-এ `VITE_ENABLE_CLOUD_LEDGER_SYNC=true`; local development-এর default এখনো false। প্রথম merge-এর সময় user confirmation লাগে; এরপর enabled browser-এ নতুন entry sync হয় এবং delete-এর আগে confirmation লাগে। Read pagination ও সর্বোচ্চ ৫০০টি operation-এর upload/delete batch আছে; একাধিক batch একসঙ্গে atomic নয়। Owner-only delete rule publish হয়েছে, কিন্তু deployment-এর সময় কোনো user transaction migrate বা delete করা হয়নি।

Local merge logic পরীক্ষা করতে repository root-এ `npm run test:ledger-sync` চালান। এটি mocked/local data ব্যবহার করে; live Firestore-এ লেখে না।

Business profile cloud storage production build-এ `VITE_ENABLE_CLOUD_PROFILE_STORAGE=true` দিয়ে সক্রিয়। Local development-এ এটি default-এ disabled থাকে। Profile save/load-এর আগে Google sign-in এবং আলাদা confirmation লাগে; deploy করার সময় কোনো profile data migrate বা write করা হয়নি।

## Cloud Run-এ ডিপ্লয় (বিকল্প, billing প্রয়োজন)

```powershell
# একবার: gcloud ইনস্টল ও লগইন, আর প্রজেক্টে বিলিং চালু থাকতে হবে
gcloud auth login
gcloud config set project sme-capital-engine

# Firestore ডেটাবেস (একবার): লোকেশন পরে বদলানো যায় না
firebase firestore:databases:create "(default)" --location=asia-south1

# কর্পাস ও পণ্য ডেটাবেসে তোলা
$env:STORE="firestore"; npm run seed

# Cloud Run-এর runtime service account-কে Firestore access দিন।
# Minimum role: roles/datastore.user. এটি public user-কে নয়, শুধু server-কে দেওয়া হবে।
# Cloud Run deploy-এর আগে runtime service account ও IAM role যাচাই করুন।

# MCP সার্ভার ক্লাউডে তোলা (Firebase ID token server-এ যাচাই হয়)
gcloud run deploy sme-capital-mcp --source . --region asia-south1 --allow-unauthenticated `
  --set-env-vars STORE=firestore,FIREBASE_PROJECT_ID=sme-capital-engine
```

ডিপ্লয়ের পর যাচাই:

```powershell
curl.exe https://<সার্ভিস-ঠিকানা>/health
```

`/health` public service-status endpoint। `POST /mcp`-এর জন্য browser Firebase Auth থেকে ID token পাঠায়; server সেটি Firebase Admin SDK দিয়ে যাচাই করে। Cloud Run runtime service account-কে Firestore পড়া/লেখার অনুমতি দিতে হবে। Public browser bundle-এ কোনো server secret দেবেন না।

## যাচাইয়ের অবস্থা

- `npm run smoke` → **১১/১১ পাস**, মেমরি ব্যাকএন্ডে (২০২৬-১২-১৭)
- `node scripts/client-check.mjs` → **৭/৭ পাস** — অ্যাপের নিজের ক্লায়েন্ট কোড (`src/mcp-client.js`) দিয়েই টুলগুলো ডাকা হয়েছে
- Production app build সফল; Firebase Hosting `https://sme-capital-engine.web.app` এবং Worker MCP endpoint live
- Firestore database (`asia-south1`) তৈরি, ১৩টি knowledge chunk ও ৪টি loan product seed করা হয়েছে
- Local MCP server-এর Firestore backend থেকে RAG ও eligibility browser test পাস
- Express MCP authentication/UID-scope checks এবং Cloudflare Worker mocked auth/REST/MCP checks লোকালি পাস
- Firestore owner-only delete permission ও sync-enabled Hosting app ২০২৬-১২-২০-এ publish হয়েছে
- Ledger/media tests, MCP checks (৮/৮), smoke (১১/১১) ও production build pass; live assets, Worker health ও CORS যাচাই করা হয়েছে। বাস্তব user ledger migration বা mobile camera/microphone/cloud-image accuracy test করা হয়নি
