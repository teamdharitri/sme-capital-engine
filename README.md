<div align="center">

# SME Capital Engine

### From a sentence in Bangla to a loan-ready business.

**বাংলায় দৈনন্দিন হিসাব থেকে ঋণের প্রস্তুতি**

[![AI Builders Congress 2026](https://img.shields.io/badge/AI%20Builders%20Congress-2026-0F766E?style=for-the-badge)](https://sme-capital-engine.web.app)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-sme--capital--engine.web.app-1D4ED8?style=for-the-badge)](https://sme-capital-engine.web.app)

![Hybrid AI](https://img.shields.io/badge/Hybrid%20AI-On--device%20%2B%20Cloud-7C3AED)
![Gemini](https://img.shields.io/badge/Google-Gemini-4285F4)
![Firebase](https://img.shields.io/badge/Firebase-AI%20Logic%20%7C%20Hosting%20%7C%20App%20Check-FFCA28)
![Bangla First](https://img.shields.io/badge/Language-Bangla%20%2B%20English-059669)
![Privacy First](https://img.shields.io/badge/Privacy-Consent%20before%20cloud-B91C1C)

**[Try it live](https://sme-capital-engine.web.app) · [How it works](#how-it-works) · [AI design](#where-ai-is-used-and-where-it-is-not) · [Run locally](#run-it-yourself) · [Roadmap](#where-we-are-going)**

</div>

---

## In one line

A shop owner types **"আজ দোকানের ভাড়া ৫০০০ টাকা দিলাম"**. SME Capital Engine turns that sentence into bookkeeping, then into a health score and plain-Bangla advice, and finally into a checklist of which real loan products the business fits.

No forms and no accounting jargon. The owner's data stays on their own device unless they say otherwise.

---

## Screenshots

**Dashboard and the loan-ready checklist**

| Dashboard | Loan Matching |
|---|---|
| ![Income, expenses, profit, Financial Health and Loan Readiness for 45 days of sample data](docs/screenshots/dashboard.png) | ![A verified loan product with its published limits, the readiness checklist and the source link](docs/screenshots/loan-matching.png) |

**Where the AI runs**

| On-device AI (private) | Cloud AI (with consent) |
|---|---|
| ![A Bangla sentence parsed by the on-device model](docs/screenshots/on-device-ai.png) | ![The same flow with the Cloud AI badge](docs/screenshots/cloud-fallback.png) |

The badge in the top bar always shows where the last AI request ran: **On-device AI (private)** or **Cloud AI**. The cloud path only runs after the owner taps OK on the consent prompt.

---

## Why this matters

Small businesses keep Bangladesh running, yet most of them are invisible to formal finance.

| What owners face today | What SME Capital Engine changes |
|---|---|
| Records live in notebooks, memory or nowhere | Bookkeeping is one sentence in their own language |
| Accounting apps are complex and English-first | Bangla-first; AI understands everyday wording |
| "Am I actually making a profit?" | Income, expenses and profit update instantly |
| "How big a loan can I safely repay?" | Loan Readiness changes live with the loan amount |
| Loan terms are scattered across many websites | Verified products compared in one place, with sources |
| Fear of putting financial data online | Ledger stays on the device; consent before anything goes to the cloud |

Without records, a lender cannot see a business, so many owners turn to costly informal credit. **We help owners build the record first, then show them the path to formal finance.**

---

## A day with the app

> *Illustrative example.* Rahima runs a small grocery shop. She is not an accountant.

1. **Morning.** She types `আজ পণ্য বিক্রি করে ১০০০ টাকা পেলাম`. AI reads it as **Income → sales → ৳1,000**. She checks it and taps save.
2. **Evening.** Her dashboard shows the day's income, expenses and profit, plus two scores: **Financial Health** and **Loan Readiness**.
3. **Weekend.** She asks for advice in Bangla. The app explains what is going well, what is risky and three practical next steps.
4. **Planning to expand.** She enters ৳10 lakh and her business age. The app shows which real loan products' published terms she meets, what is missing (for example a trade licence), and links to each lender's official page.

---

## How it works

```mermaid
flowchart LR
    A["Owner writes a transaction<br/>in Bangla or English"] --> B{"Consent to possible<br/>cloud processing?"}
    B -- "Cancel" --> M["Add manually<br/>(nothing is sent)"]
    B -- "OK" --> C{"On-device AI<br/>available?"}
    C -- "Yes" --> D["Gemini Nano in Chrome<br/>(stays on device)"]
    C -- "No" --> E["Gemini in the cloud"]
    D --> F["Owner reviews<br/>and confirms"]
    E --> F
    M --> G
    F --> G[("Ledger in the<br/>browser")]
    G --> H["Deterministic scores<br/>Financial Health + Loan Readiness"]
    H --> I["Cloud AI advice<br/>(summary figures only)"]
    H --> J["Loan Matching<br/>(verified, sourced products)"]
```

| Step | The owner | The app |
|---|---|---|
| **1. Write** | Types a transaction in Bangla or English | AI extracts type, category and amount |
| **2. Confirm** | Reviews and edits the result | Saves it to the local ledger |
| **3. Understand** | Opens the dashboard | Shows income, expenses, profit and two scores |
| **4. Get advice** | Asks in Bangla or English | Explains strengths, risks and next steps |
| **5. Get ready** | Enters loan amount and business details | Compares them with published lender requirements |

---

## What makes it different

**1. Hybrid AI that respects privacy.**
Transaction parsing runs **on the user's device** with Chrome's built-in Gemini Nano where possible. It falls back to the cloud only after the user consents. A badge shows where every request ran: *On-device AI (private)* or *Cloud AI*.

**2. Radical transparency.**
A **"What was sent to the cloud?"** panel shows the exact summary sent for advice. It contains only aggregate figures, never individual transactions or notes.

**3. AI where it helps, rules where it must be right.**
Money and scores are calculated by fixed, testable formulas. AI understands language and explains results. It never computes the numbers.

**4. Loan information that does not make things up.**
Every real loan product is checked against the lender's official website and stored with its source link and verification date. Terms the source does not publish are shown as **"not published"**, never guessed. Products with conflicting official information are left out.

**5. Built for Bangla, not translated into it.**
Input, advice and messages work in Bangla and English, using the words owners actually use.

---

## Features

**Live now at [sme-capital-engine.web.app](https://sme-capital-engine.web.app)**

Everything in this table is built and working today. Nothing else described in this README is in the app yet: all remaining features are **under development** and are listed at the end under [Where we are going](#where-we-are-going).

| | Feature | Details |
|---|---|---|
| **Bookkeeping** | AI transaction entry | Bangla and English, reviewed before saving |
| | Manual entry and delete | Works without AI |
| | Local ledger | Stored in the browser (`localStorage`) |
| | 45-day sample data | One click for demos |
| **Insight** | Income, expense, profit | Updated instantly |
| | Financial Health score (0–100) | Profit margin, expense ratio, fixed-cost load, record regularity |
| | Loan Readiness score (0–100) | Business health, record history and instalment affordability for the chosen amount (the app states the assumed 12% a year over 12 months) |
| **AI** | Financial advice | Strengths, risks and next steps in Bangla or English |
| | On-device / Cloud badge | Shows where each AI request ran |
| **Trust** | Consent prompt | Asked before any parsing that may use the cloud |
| | Cloud transparency panel | Shows exactly what was sent |
| | App Check + reCAPTCHA Enterprise | Only the real app can call the AI |
| **Finance** | Loan Matching | Verified products with sources and verification dates |
| | Readiness checklist | Applicant age and trade licence, met / not met / not published |

---

## Where AI is used, and where it is not

| Task | Done by | Why |
|---|---|---|
| Understanding a written transaction | **AI** (on-device first, cloud fallback) | Natural language; no forms to fill |
| Income, expense and profit | Deterministic code | Money must be exact |
| Health and readiness scores | Fixed, explainable formulas | Same input, same score, every time |
| Advice and explanation | **AI** (cloud) | Turns numbers into plain-language actions |
| Loan Matching | Rules over verified data | AI must never invent loan terms |

**Guardrails in every prompt.** The AI uses only the supplied figures and never invents numbers. It never presents a score as a bank decision or promises approval, and it never recommends cutting individual workers' pay. Answers stay short and simple.

---

## Verified loan products

| Product | Provider | Published terms we use | Source |
|---|---|---|---|
| ANONNO SME Loan | BRAC Bank PLC | ৳5 lakh – ৳50 lakh, collateral-free, up to 48 months | [bracbank.com](https://www.bracbank.com/en/sme/loan/anonno) |
| SME Term Loan | IDLC Finance PLC | Up to ৳5 crore, collateral-free up to ৳35 lakh, 13–60 months, business age 2+ years, applicant age 20–60, valid trade licence | [idlc.com](https://idlc.com/sme-loan) |

Two clearly labelled **fictional demo products** are included to show the matching logic.

> Scores and matches are indicators, not credit decisions. The lender always makes the final decision.

---

## Try it in 60 seconds

1. Open **[sme-capital-engine.web.app](https://sme-capital-engine.web.app)** in Google Chrome.
2. Click **Load sample data**.
3. Type `আজ পণ্য বিক্রি করে ১০০০ টাকা পেলাম` → **Add with AI** → **OK**. Look at the On-device / Cloud badge at the top.
4. Click **Get AI advice (cloud)** in English, then in বাংলা. Open **What was sent to the cloud?**
5. Change the loan amount and watch **Loan Readiness** move.
6. In **Loan Matching**, enter amount `1000000`, business age `24`, applicant age `35`, tick the trade licence box and check the matches.

---

## Tested manually

These are the checks we ran in the browser, on the live site, with the loan amount set to ৳1,000,000 and a business age of 24 months. They are manual checks on a small MVP, not an automated test suite.

| Case | Applicant age | Trade licence | What the app showed |
|---|---|---|---|
| 1 | left empty | not ticked | **2 of 4** products match; the app says nothing conflicts, but some requirements are still unknown or missing |
| 2 | 35 | ticked | **3 of 4** products match, with both IDLC requirements marked met |
| 3 | 17 | ticked | Rejected before matching: enter an age between 18 and 100, or leave the box empty |

| Case 1 · 2 of 4 | Case 2 · 3 of 4 | Case 3 · invalid age |
|---|---|---|
| ![Applicant age empty and no trade licence: 2 of 4 products match](docs/screenshots/testing/matches-2-of-4.png) | ![Applicant age 35 with a trade licence: 3 of 4 products match](docs/screenshots/testing/matches-3-of-4.png) | ![Applicant age 17 rejected with a Bangla message](docs/screenshots/testing/validation-error.png) |

---

## Built with

| Area | Technology |
|---|---|
| Languages | JavaScript (ES modules), HTML5, CSS3 |
| AI | Firebase AI Logic (Gemini Developer API), Google Gemini, Chrome built-in AI (Gemini Nano) |
| Security | Firebase App Check, Google Cloud reCAPTCHA Enterprise |
| Hosting | Firebase Hosting |
| Build | Vite, Node.js, npm |
| Storage | Browser `localStorage` |
| Tools | VS Code, Firebase CLI, Chrome DevTools, Git, GitHub |

<details>
<summary><b>Project structure</b></summary>

```text
index.html             Page layout and forms
src/main.js            UI, ledger, consent prompt, Loan Matching
src/ai.js              Firebase, App Check and AI (parsing and advice)
src/scores.js          Financial Health and Loan Readiness formulas
src/loan-products.js   Verified and demo loan products
src/style.css          Styles
docs/screenshots/      Screenshots used in this README
firebase.json          Firebase Hosting configuration
.env.example           Required environment variables (no values)
```

</details>

---

## Run it yourself

<details>
<summary><b>Setup instructions</b></summary>

**Requirements:** Node.js, a Firebase project with **Firebase AI Logic** enabled, and a web app registered in **App Check** with the reCAPTCHA Enterprise provider.

1. Clone and install:

   ```bash
   git clone https://github.com/teamdharitri/sme-capital-engine.git
   cd sme-capital-engine
   npm install
   ```

2. Copy `.env.example` to `.env` and fill in your Firebase web config and reCAPTCHA Enterprise site key.

3. Start the dev server:

   ```bash
   npm run dev
   ```

4. In local development App Check runs in debug mode, and the browser console prints a debug token. Register it in **Firebase Console → App Check → Apps → Manage debug tokens**. Never commit or share this token.

5. Build and deploy:

   ```bash
   npm run build
   firebase deploy --only hosting
   ```

</details>

---

## Honest about what is not done yet

We would rather show a small product that works than make big claims.

- The ledger lives in one browser. There are no accounts, sync or backup yet, and clearing browser data removes it.
- Scores are simple, explainable indicators, not a validated credit-risk model. Assets, liabilities and existing loans are not yet included.
- The instalment estimate assumes 12% a year over 12 months. Real rates differ, and many lenders do not publish them online.
- On-device AI needs a supported Chrome setup. Elsewhere the cloud is used, with consent.
- Only two real loan products so far. Many lenders do not publish interest rates or document lists online.
- Formal testing with real business owners is the next step.

---

## Where we are going

The MVP is the first step towards one platform where a small business can do everything from bookkeeping to growth. Only the **Done** row is live today; every other row is **under development** and is not in the app yet.

| Stage | What comes next | Status |
|---|---|---|
| **Done** | AI bookkeeping, scores, bilingual advice, hybrid AI, consent and transparency, verified Loan Matching, live hosting | **Live now** |
| **Next** | More banks, microfinance institutions and government refinancing schemes; verified document checklists | Under development |
| **Foundation** | Accounts, secure cloud storage, backup, export and deletion | Under development |
| **Full finances** | Assets, liabilities, savings, receivables, existing loans, monthly reports, cash flow | Under development |
| **Assistant** | A conversational AI business assistant using the owner's own data | Under development |
| **Early warnings** | Alerts for cash shortfalls, overspending, falling sales and repayment risk | Under development |
| **Growth** | Marketing and pricing guidance, location-based market research, local SME community | Under development |
| **People** | A human advisory team, workshops and training | Under development |

---

## বাংলায় সংক্ষেপে

**SME Capital Engine** বাংলাদেশের ছোট ব্যবসায়ীদের জন্য একটি AI-ভিত্তিক ওয়েব অ্যাপ। ব্যবসায়ী নিজের ভাষায় একটি বাক্য লেখেন, আর AI সেটিকে হিসাবে সাজিয়ে দেয়। সেই হিসাব থেকে অ্যাপ আয়, ব্যয় ও লাভ দেখায়, ব্যবসার আর্থিক স্বাস্থ্য ও ঋণ-প্রস্তুতির স্কোর দেয়, বাংলায় পরামর্শ দেয় এবং যাচাইকৃত ঋণপণ্যের প্রকাশিত শর্তের সঙ্গে ব্যবসার তথ্য মিলিয়ে দেখায়।

হিসাব ব্যবহারকারীর ডিভাইসেই থাকে। সম্ভব হলে AI-ও ডিভাইসেই চলে, আর কোনো তথ্য ক্লাউডে পাঠানোর আগে অনুমতি নেওয়া হয়। অ্যাপটি ঋণ অনুমোদনের প্রতিশ্রুতি দেয় না; চূড়ান্ত সিদ্ধান্ত সবসময় সংশ্লিষ্ট ব্যাংক বা আর্থিক প্রতিষ্ঠানের।

এখন অ্যাপে লাইভ আছে শুধু উপরের **Features** টেবিলে দেওয়া ফিচারগুলো। README-তে বর্ণিত বাকি সব ফিচার — অ্যাকাউন্ট ও ক্লাউড ব্যাকআপ, সম্পদ-দায় ও পুরো হিসাব, কথোপকথনভিত্তিক AI অ্যাসিস্ট্যান্ট, পূর্বাভাস ও সতর্কবার্তা, মার্কেট রিসার্চ, কমিউনিটি এবং মানব উপদেষ্টা — এখনো **ডেভেলপমেন্টের অধীনে (under development)**।

---

<div align="center">

**SME Capital Engine** · Built for **AI Builders Congress 2026**

*হিসাব থেকে সক্ষমতা, সক্ষমতা থেকে প্রবৃদ্ধি।*

</div>
