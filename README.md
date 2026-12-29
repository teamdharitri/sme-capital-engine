<div align="center">

# Tally Sohayok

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

A shop owner types **"আজ দোকানের ভাড়া ৫০০০ টাকা দিলাম"**. Tally Sohayok turns that sentence into bookkeeping, then into a health score and plain-Bangla advice, and finally into a checklist of which real loan products the business fits.

No forms and no accounting jargon. The dashboard ledger stays in the browser until the owner signs in and explicitly enables Merge with Google account. The MCP assistant can read or add entries to the owner's UID-scoped Firestore ledger, with explicit confirmation before a write.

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

**Business analysis, built only from that owner's own records**

| Desktop | Mobile |
|---|---|
| ![Business analysis card with KPI percentages, six-month income and expense bars and a cash surplus trend line](docs/screenshots/business-analysis.png) | ![The same analysis on a phone: expense donut, category legend and the monthly figures table](docs/screenshots/business-analysis-mobile.png) |

---

## Why this matters

Small businesses keep Bangladesh running, yet most of them are invisible to formal finance.

| What owners face today | What Tally Sohayok changes |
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

The live app includes the features below, plus Google sign-in and an MCP assistant backed by the verified knowledge base and the signed-in owner's Firestore ledger. Other roadmap items remain under development.

| | Feature | Details |
|---|---|---|
| **Bookkeeping** | AI transaction entry | Bangla and English, reviewed before saving |
| | Manual entry and delete | Works without AI |
| | Dashboard ledger | Browser `localStorage`, with optional Google-account merge/sync after confirmation |
| | Photo and voice input | Both input boxes support photo capture/selection and editable Bengali/English dictation on supported browsers |
| | Account sync | Paginated reads, 500-operation upload/delete batches, conflict protection and confirmed deletion |
| | 45-day sample data | One click for demos |
| **Insight** | Income, expense, profit | Updated instantly |
| | Business analysis (charts and percentages) | Per-owner charts built from that owner's own entries: six-month income and expense bars, an expense-breakdown donut, a cash surplus trend line, five plain-language KPI cards and a monthly figures table |
| | Financial Health score (0–100) | Profit margin, expense ratio, fixed-cost load, record regularity |
| | Loan Readiness score (0–100) | Business health, record history and instalment affordability for the chosen amount (the app states the assumed 12% a year over 12 months) |
| **AI** | Financial advice | Strengths, risks and next steps in Bangla or English |
| | MCP assistant | Verified RAG and owner-scoped ledger tools, requires Google sign-in |
| | On-device / Cloud badge | Shows where each AI request ran |
| **Trust** | Consent prompt | Asked before any parsing that may use the cloud |
| | Google sign-in | Scopes MCP ledger access to the verified Firebase UID |
| | Cloud transparency panel | Shows exactly what was sent |
| | App Check + reCAPTCHA Enterprise | Only the real app can call the AI |
| | Input Trust Score | 0–100 score comparing the simulator inputs to the ledger, business-age and SME industry ranges; locks inflated or zero-expense inputs and gates the Calculate button until at least 30 days / 5 entries exist |
| **Finance** | Loan Matching | Verified products with sources and verification dates |
| | Readiness checklist | Applicant age and trade licence, met / not met / not published |

---

## Where AI is used, and where it is not

| Task | Done by | Why |
|---|---|---|
| Understanding a written transaction | **AI** (on-device first, cloud fallback) | Natural language; no forms to fill |
| Income, expense and profit | Deterministic code | Money must be exact |
| Charts, percentages and trends | Deterministic code | Same records, same chart, every time; nothing is estimated by AI |
| Health and readiness scores | Fixed, explainable formulas | Same input, same score, every time |
| Input Trust Score (same formula on device and MCP) | Fixed, explainable formulas | Same inputs always return the same 0–100 score; prevents inflated loan requests; same response on or off the device |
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
| Security | Firebase App Check, Firebase Google Sign-In, verified Firebase ID tokens, Google Cloud reCAPTCHA Enterprise |
| Hosting | Firebase Hosting |
| Build | Vite, Node.js, npm |
| Hosting | Firebase Hosting; MCP on Cloudflare Workers |
| Storage | Browser `localStorage`; owner-scoped Firestore through the MCP assistant |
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

3. To try the MCP chat, enable **Authentication → Google** in Firebase Console. See [`mcp/README.md`](mcp/README.md#firebase-authentication-setup) for authentication and owner-scoping details.

4. Start the dev server:

   ```bash
   npm run dev
   ```

5. In local development App Check runs in debug mode, and the browser console prints a debug token. Register it in **Firebase Console → App Check → Apps → Manage debug tokens**. Never commit or share this token.

6. `.env.production` contains the public MCP URL used by the production build. Keep local development on the URL in `.env.example`. Build and deploy:

   ```bash
   npm run build
   firebase deploy --only hosting
   ```

</details>

---

## Mobile-first redesign and business profile (deployed 2026-12-21)

The redesigned Home, Ledger, Business profile, Loan readiness and AI assistant are live on Firebase Hosting, with fixed bottom navigation on mobile and a top navigation bar on larger screens. The Ledger summary cards stack on narrow screens so labels and amounts remain readable.

- First visits start in Bengali. The visible বাংলা / English switch remembers a device-local preference in `sme-ui-language`; storage-denied browsers still work for the current session.
- Labels, placeholders, confirmation dialogs, normal status messages, categories, financial summaries and loan checklists support both languages. Official lender names, user notes and existing AI answers are not translated.
- Changing interface language also selects the language for new AI answers and voice typing. The individual language selectors remain available.
- Home includes a six-step merchant guide with an example transaction, review/save instructions, ledger and loan-readiness links, assistant consent guidance, and a note about optional sync.
- Ledger groups entries by date and month with income, expense and cash-surplus totals and a path back to the transaction form. It shares the dark theme described below. The ledger does not yet track customer receivables/debts; the page labels this as not available instead of showing invented amounts.
- The Business profile stores shop name, owner's name, business type, phone, district/area, address, starting year and trade-license status. Only the first three are required. It warns users not to enter national ID, bank/card details, passwords or OTPs.
- Profile data saves locally by default. This is not separately encrypted, so it is only appropriate for non-sensitive business details and people with access to the same browser profile may be able to view it. Optional Google/Firestore profile storage is enabled in production, owner-scoped by Firestore rules, and requires the user to sign in and explicitly confirm each save/load. It remains off in local development unless `VITE_ENABLE_CLOUD_PROFILE_STORAGE=true`.
- Navigation and language changes preserve drafts, attached photos and review fields. They do not upload or rewrite ledger data.
- Sample data, clear-all and on-device AI settings are kept in expandable sections to reduce accidental actions and visual clutter.

Validate locally with `npm run test:interface`, `npm run test:business-profile`, `npm run test:media-input`, `npm run test:ledger-sync` and `npm run build`. UI tests use isolated service doubles, not live financial data. Real camera/microphone and live model accuracy still require device testing.

## Hackathon decision tools (deployed 2026-12-22)

The 2026-12-22 Firebase Hosting release adds three connected, bilingual features. The live HTML, JavaScript and CSS were checked against the tested production build after deployment:

- **Clarification before cash entry:** AI can return a typed clarification instead of inventing a transaction. Explicit credit/debt language triggers review without a model request. Every manual/AI save requires a completed-payment declaration; unpaid, partial or unknown payments cannot be saved as full cash entries. The chat adapter blocks credit/debt writes and explicitly asks the owner to confirm an actual payment. This is conservative review, not perfect natural-language understanding. A separate entry may describe the amount actually paid, but outstanding balances and loan principal are not supported. Existing records are not silently rewritten.
- **What-if loan simulator:** user-entered principal, annual reducing-balance rate, term, monthly cash collections, non-debt costs, other instalments and cash remaining after planned loan use. Five scenarios compare baseline, lower collections, higher costs, combined stress and combined stress with half the loan. Sliders update calculated results. Inputs stay in memory; no AI, database write or lender offer is involved. The illustration covers at most 12 month-ends, rounds cash to paisa and omits fees, insurance, taxes, seasonality and intramonth timing. Borrowed principal is not added again to starting cash. Copying 30-day averages requires at least 30 calendar days and five records; missing days still count, and users must check missing records and avoid counting debt payments twice.
- **Business readiness passport:** preview and download printable, self-contained HTML or JSON, using the saved business profile, current ledger and loan-check inputs. Only non-demo loan products are included, with source links, source review dates and distinct missing / unpublished / unmet checks. Owner confirmation is required before each download. Phone/address fields, transaction notes and account identifiers are excluded; business/owner names, financial aggregates and application details are included. Files are not encrypted. HTML uses escaped content, no scripts/remote resources and a restrictive CSP; open it in a browser and use Print / Save as PDF if desired. This is **not** an independent backup, proof of authenticity, bank certificate, validated credit score or loan approval.

Cash-book totals are labelled **cash surplus**, not accounting net profit. Historical records may include transactions that need review; assets, liabilities, inventory valuation and accrual accounting are incomplete. The existing heuristic score retains its illustrative 12% / 12-month formula and is explicitly separate from simulator assumptions. Account changes clear simulator inputs, report previews and pending transaction review. Downloads always rebuild from the current account.

New isolated checks: `npm run test:transaction-review`, `npm run test:loan-simulator`, `npm run test:business-passport`. All seven test commands and the production build passed before deployment. Cloud model accuracy and real-device speech/camera behavior still need device testing. The improved icon/media-button design is included in this release. The core simulator/passport flow was checked in the local browser; final mobile styling and post-deployment visual checks remain limited by an unavailable embedded browser target. This was a Hosting-only release; no Firestore rules, Worker deployment, account migration or user-record edits were performed.

## Premium dark theme (deployed 2026-12-22)

A second 2026-12-22 Hosting release restyles all five screens for shop owners using the app on a phone, without changing any feature or stored data:

- Palette: page background `#0F0D1A`, cards `#1C1830` with 18px corners, champagne-gold accent `#D9BC7A`, body text `#F5F0E6`, muted text `#B9B2C8`. Bengali copy uses the Hind Siliguri font already loaded for the app.
- Gold is used only as an accent. The solid gold fill is reserved for the single main button on a screen (add a transaction, save profile, compare loan scenarios, send a question), so the primary action is unambiguous. Secondary buttons, links, active navigation, icons, focus rings and the cash-surplus figure use gold borders or gold text.
- Mobile bottom navigation is fixed and shows short Bengali labels — হোম, খাতা, ব্যবসা, ঋণ, AI সহকারী — with 100px of bottom padding on `main` so the bar never covers the last control. Larger screens keep the centred top bar.
- The previous light shop-book styling for the Ledger header, totals and entry list was replaced rather than layered on top, so no light panel remains on any page.
- The visible brand line is transliterated Bengali (ট্যালি সহায়ক); the English product name stays in the page `title` and the brand link's `aria-label`, and reverting the brand line is a one-line change in `index.html`.

Verified before and after deployment: all seven test commands, `npm run build`, and `git diff --check`. The deployed CSS was byte-compared with the local production build (identical), the live page was rendered in a browser to confirm the actual tokens, and `axe-core` reported 0 violations on both the local and live Home page. The one remaining "incomplete" item is axe's color-contrast rule, which cannot evaluate text placed on the page's gradient glow; those pairs were checked by hand at 6.8:1 or better. Mobile Home, Ledger, Business profile, Loan readiness (including the simulator's card-style result rows) and AI assistant were captured in a 390px-wide render — see `docs/screenshots/testing/dark-gold-*.png`. This release changed `index.html`, `src/style.css` and the navigation label strings in `src/i18n.js` only: no JavaScript behaviour, Firestore rules, Worker, account data or stored records were touched.

## Per-owner business analysis (deployed 2026-12-22)

The Ledger page now opens with a **Business analysis** section (ব্যবসার বিশ্লেষণ) that turns one owner's own entries into charts, percentages and trends. It is the only place in the app that draws charts, and every other screen behaves exactly as before.

- Five KPI cards in plain language: how much of income goes to expenses, the savings rate, the biggest expense category, average daily income, and the change against the previous month. The month still running is left out of that comparison, and the card says so.
- A six-month income and expense bar chart, an expense-breakdown donut with a category legend, and a cash surplus trend line, all drawn as hand-written inline SVG. There is no chart library, so the app stays light and the section works offline.
- A monthly figures table (income, expense, surplus, entries) plus a note that names the running month and explains why its totals look low.
- Everything is scoped to one owner. Charts are built from the records of the signed-in account or from the device book, whichever the owner is using, and the summary line states which one. No figures leave the device, and no AI is involved.
- All numbers come from fixed formulas in `src/insights.js`. Records with impossible dates, unknown types or non-numeric amounts are dropped instead of guessed, and the section states plainly when there is too little data (fewer than five entries or fewer than two months). If every record is older than the six-month window, the window moves back to the newest record rather than showing an empty chart.
- Income and expense wording stays honest: these are cash movements, not an accounting profit statement.

Verified with `npm run test:insights` (window and bucketing, percentages, category ranking and merging, month comparison, KPI values, empty/stale/large/expense-only books, escaping, Bengali digits and Bangla/English copy), the other seven test commands, `npm run build` and `git diff --check`. The section was rendered in a browser at desktop width and in a 390px-wide render, where the charts stack and the legend becomes one column - see `docs/screenshots/testing/insights-*.png`.

**Status: live.** Deployed to Firebase Hosting on 2026-12-22 together with the simpler Bangla copy. The deployed JavaScript and CSS were byte-compared with the tested local build (identical), the live HTML was checked for the new wording, and the old wording is gone from the live bundle. To run it yourself, use `npm run dev` and open the Ledger page, or `npm run build` followed by `npm run preview`. This change touched `index.html`, `src/main.js`, `src/insights.js`, `src/style.css`, `src/i18n.js`, `tests/insights-check.mjs`, `tests/media-flow-check.mjs`, `package.json` and this README: no Firestore rules, Worker, account data or stored records were changed.

## Simpler Bangla across the app (deployed 2026-12-22)

A pass over the Bengali copy makes the app easier to follow for a first-time shop owner, without changing any feature or number:

- Around 150 strings were rewritten in everyday words: "লেনদেন" became "হিসাব", "সংরক্ষণ" became "রাখা" or "সেভ", "ঐচ্ছিক" became "না দিলেও চলে", "ক্লাউড AI" became "ইন্টারনেটের AI", "সমন্বয়" became "মিলিয়ে নেওয়া", "যাচাই" became "মিলিয়ে দেখা". Long formal sentences were split into short ones.
- The words a shop owner already knows stay as they are: Google, NID, OTP, ট্রেড লাইসেন্স, HTML, JSON, PDF.
- The six-step Home guide, the consent prompts, the empty states, the profile-storage notes and the error messages were all rewritten. The guides now say what to press and what happens next.
- Meaning and honesty did not change. The warnings stay: this is a cash book, scores are not a bank decision, the app never promises a loan, and unfinished areas are still labelled as unfinished.
- English keys are untouched, so the বাংলা / English switch behaves exactly as before. Two test assertions that pinned the old Bengali wording were updated to the new wording, and all eight test suites still pass.

## Honest about what is not done yet

We would rather show a small product that works than make big claims.

- Optional dashboard/Firestore merge and sync was deployed on 2026-12-20. It stays off for each browser/account until the owner confirms the first Merge. Reads paginate and uploads/deletes use batches of at most 500 operations. Multi-batch operations are not atomic; a later failure can leave earlier batches committed. No user ledger was migrated during deployment. Independent backups and export are not implemented.
- Owner-only business profile Firestore rules and profile cloud controls were deployed on 2026-12-21. Saving or loading a profile still requires explicit user action and confirmation; no profile data was migrated or written during deployment.
- Photo and voice inputs were deployed on 2026-12-20. Each supports camera capture (on supported mobile browsers), file selection, preview/removal, and Bengali/English dictation into editable text. Photos (up to 12 MB) are resized locally to at most 1600 pixels and sent to cloud AI only after per-request consent; image files are not stored in Firestore. Information extracted from a photo may be used by MCP tools, with separate confirmation before a ledger write. Browser speech services may process microphone audio, and support varies by browser. Run `npm run test:media-input` for isolated media/consent/AI-adapter checks; real camera, microphone and cloud-model accuracy still require device testing.
- Scores are simple, explainable indicators, not a validated credit-risk model. Assets, liabilities and existing loans are not yet included.
- The instalment estimate assumes 12% a year over 12 months. Real rates differ, and many lenders do not publish them online.
- On-device AI needs a supported Chrome setup. Elsewhere the cloud is used, with consent.
- Only two real loan products so far. Many lenders do not publish interest rates or document lists online.
- Formal testing with real business owners is the next step.

---

## Where we are going

The MVP is the first step towards one platform where a small business can do everything from bookkeeping to growth. The **Done** row is live; the other capabilities are under development.

| Stage | What comes next | Status |
|---|---|---|
| **Done** | AI bookkeeping, scores, bilingual advice, hybrid AI, consent and transparency, verified Loan Matching, live hosting | **Live now** |
| **Next** | More banks, microfinance institutions and government refinancing schemes; verified document checklists | Under development |
| **Foundation** | Optional dashboard/Firestore ledger sync and confirmed deletion | **Live now** |
| **Data portability** | Independent backups and export | Under development |
| **Full finances** | Assets, liabilities, savings, receivables, existing loans, monthly reports, cash flow | Under development |
| **Assistant** | Verified knowledge search and owner-scoped ledger assistant | **Live now** |
| **Early warnings** | Alerts for cash shortfalls, overspending, falling sales and repayment risk | Under development |
| **Growth** | Marketing and pricing guidance, location-based market research, local SME community | Under development |
| **People** | A human advisory team, workshops and training | Under development |

---

## বাংলায় সংক্ষেপে

**Tally Sohayok** (ট্যালি সহায়ক) বাংলাদেশের ছোট ব্যবসায়ীদের জন্য একটি সহজ অ্যাপ। নিজের ভাষায় লিখুন, অ্যাপ হিসাব সাজিয়ে দেবে।

**নতুন হলে এভাবে শুরু করুন — ৫ ধাপ:**

1. হোম পেজের ঘরে নিজের ভাষায় লিখুন, যেমন: “আজ ১,২০০ টাকার মাল কিনেছি।” চাইলে ছবি দিন বা মুখে বলুন।
2. “AI দিয়ে বুঝে নিন” চাপুন। অ্যাপ লেখা পড়ে দেখাবে এটা আয় না খরচ, কোন খাত, কত টাকা।
3. যা দেখাবে সেটা মিলিয়ে নিন। ভুল থাকলে ঠিক করে “ঠিক আছে, সেভ করুন” চাপুন।
4. “খাতা” ট্যাবে সেভ করা সব হিসাব ও তারিখ দেখুন। হিসাব যোগ, মোছা বা মিলিয়ে নিলে যোগফল নিজে থেকেই বদলাবে।
5. “ব্যবসা” পেজে ব্যবসার তথ্য রাখুন, “ঋণ” পেজে ঋণের শর্ত মিলিয়ে দেখুন, “AI সহকারী” পেজে প্রশ্ন করুন।

প্রথমে কোনো অ্যাকাউন্ট খোলা লাগে না। হিসাব সাধারণত এই ডিভাইসেই থাকে। চাইলে “হিসাবের খাতা” থেকে Google অ্যাকাউন্টে মিলিয়ে নেওয়া চালু করা যায়; তখন আপনার Google অ্যাকাউন্ট ছাড়া অন্য কেউ সেই হিসাব দেখতে পারে না।

**অ্যাপ কী কী করে:** লেখা হিসাব থেকে আয়, খরচ ও নগদ উদ্বৃত্ত দেখায়; “ব্যবসার বিশ্লেষণ”-এ মাসিক চার্ট, খরচের ভাগ ও শতাংশ দেখায়; ব্যবসার অবস্থা ও ঋণের প্রস্তুতির স্কোর দেয়; বাংলায় পরামর্শ দেয়; আর যাচাই করা ঋণপণ্যের প্রকাশিত শর্তের সঙ্গে আপনার তথ্য মিলিয়ে দেয়।

**সৎ কথা:** এটি নগদ টাকা আসা-যাওয়ার খাতা, আসল লাভ-ক্ষতির পূর্ণ হিসাব নয়। স্কোর ভালো হলেই ব্যাংক ঋণ দেবে — তা নয়। অ্যাপ ঋণ অনুমোদনের প্রতিশ্রুতি দেয় না; সিদ্ধান্ত ব্যাংক বা ঋণদাতার।

**এখনো যা নেই:** বাকি টাকার পূর্ণ খাতা, সম্পদ-দায়ের হিসাব, আলাদা ব্যাকআপ বা এক্সপোর্ট, সতর্কবার্তা, ব্যবসার সেরা জায়গার পরামর্শ, কমিউনিটি ও মানব উপদেষ্টা।

---

## Trust Score guard rails for the loan simulator (deployed 2026-12-26)

An **input trust score** (আস্থা স্কোর) is built into the What-if loan screen and the MCP assistant. The same deterministic formula runs on the device and on the Worker, so the user and the chatbot always agree:

- **Consistency 35%** — simulator monthly inflow vs the ledger's recorded monthly average.
- **Completeness 20%** — span days and number of entries in the ledger (at least 30 days / 5 entries to unlock the simulator).
- **Recency 15%** — how regularly the owner has been recording (active days, not total span).
- **Benchmark 20%** — inflow / outflow vs conservative Bangladesh SME ranges for the owner's business type (Grocery, Tea stall, Restaurant, Tailor, etc.). Hidden inflation is flagged as a danger.
- **Verification 10%** — trade-license and business-age signals from the saved business profile.

Each input field also gets a small inline warning (lime info / amber warning / red danger). The Calculate button stays locked until the score is non-zero AND at least 30 days / 5 entries exist; the locked state explains what to record first. The tool exposes `evaluate_input_trust` to the MCP assistant and returns `{ score, level, canSimulate, issues, breakdown, ledger }` — same payload as the on-device card. New / updated tests: `tests/trust-score-check.mjs`, `mcp/scripts/smoke.mjs` (16/16, including two new cases), `mcp/scripts/worker-check.mjs` (7/7), `mcp/scripts/tools-authz-check.mjs` (3/3) and `mcp/scripts/client-check.mjs` (8/8). All 8 app test suites, the production build, and the MCP smoke run still pass.

---

<div align="center">

**Tally Sohayok** · Built for **AI Builders Congress 2026**

*হিসাব থেকে সক্ষমতা, সক্ষমতা থেকে প্রবৃদ্ধি।*

</div>
