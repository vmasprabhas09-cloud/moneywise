# MoneyWise — Pocket Money & Savings Tracker

**IAIB 2026 Competition Submission**

**Live App:** https://moneywise-blue.vercel.app *(public, zero login required)*

MoneyWise is a responsive, zero-backend web application designed for **students** to track pocket money received and daily expenses in Indian Rupees (`₹`), understand where their money goes across categories, and stay on pace toward a dated savings goal. It runs 100% locally in the browser using vanilla HTML5, CSS3, and JavaScript with zero frameworks, zero build steps, and no sign-up or login required.

---

## Screenshots

### Desktop View (`1280×800`)
![MoneyWise Desktop View](docs/screenshots/desktop.png)

### Mobile View (`360×780`)
![MoneyWise Mobile View](docs/screenshots/mobile.png)

---

## Features

### Mandatory Features (F1–F6)

- **F1 — Transaction Logging & Strict Validation:**
  - Log **Money In (Received)** or **Money Out (Spent)** entries with Date, Category (`Pocket Money`, `Gift / Cashback`, `Allowance / Chores`, `Other Income`, `Food & Snacks`, `Travel`, `Books & Stationery`, `Entertainment`, `Shopping`, `Other Expense`), Amount (`₹`), and an optional Note (up to 120 characters).
  - Validates required fields and rejects blank inputs, zero/negative/non-numeric amounts, sub-paisa rounding edge cases, oversized notes/titles, and impossible calendar dates (such as `2026-02-30` or non-leap `2025-02-29`) with inline accessible feedback without altering saved records.
- **F2 — Newest-First History & Browser Persistence:**
  - Displays all saved records newest-first (by calendar date, then creation timestamp) and persists data automatically across browser refreshes and reopens using `localStorage`—no account or server required.
  - First run seeds realistic fictional student sample data; clearing all records persists cleanly without auto-reseeding on reload. Includes **Load Sample Data** and **Clear All** header actions.
- **F3 — Instant Edit & Delete:**
  - Edit or delete any transaction inline with immediate, reactive updates to KPI cards, the category breakdown chart, the savings goal progress bar, smart alerts, and student milestones, persisted to `localStorage`.
- **F4 — Multi-Criteria Filtering & Search:**
  - Filter the transaction list by **Category**, **Type** (`Received` / `Spent`), **Date Range** (`From Date` / `To Date`, with clear feedback for inverted ranges), and real-time case-insensitive **Search** across notes, categories, types, dates, and `₹` amounts.
  - Includes a one-click **Clear Filters** button while keeping dashboard totals and analytics anchored to all saved records.
- **F5 — Dated Savings Goal & Dashboard Analytics:**
  - Set or update a savings goal with an optional Goal Name, Target Amount (`₹`), and Target Date, backed by a live progress bar (`0%–100%`) and remaining amount/days readout.
  - Displays **Current Balance**, **Total Received**, **Total Spent**, **This Week (Last 7 Days)** (`today` plus the 6 preceding calendar days), and an interactive pure-SVG **Spending by Category** donut chart with legend percentages.
- **F6 — Dynamic Smart Alerts:**
  - Recomputes three live insights whenever transactions or goals change:
    1. **Daily Savings Pace (Date-Based):** Calculates the daily `₹` target required over the remaining days to reach the goal (with dedicated handling for goal reached, due today, overdue target date, or unset goal).
    2. **Top Spending Category Share:** Highlights the largest spending category and its percentage share of total spending (flagging categories at `>= 45%`).
    3. **Weekly / Balance Health:** Tracks 7-day inflow vs. outflow and alerts if the current balance turns negative.

### Optional Bonus Features

- **No-Spend Streak:** Counts consecutive days (up to today) with zero logged expenses since the earliest recorded transaction.
- **Student Milestones (Badges):** Unlocks four progress badges automatically—**First Step**, **Goal Setter**, **Halfway There** (`>= 50%`), and **Goal Crusher** (`100%`).

---

## Running Locally

MoneyWise requires **no build step**, **no dependencies**, and **no backend server**.

### Option 1: Open Directly in Browser (`file://`)
Double-click `index.html` (or open it from your browser via `File -> Open File`). All scripts use ordered `<script defer>` tags and local UMD namespaces so the app works offline directly from disk.

### Option 2: Run a Local Static Server
From the project root (`moneywise/`):

```bash
# Using Python 3
python -m http.server 8000
```

Then open `http://127.0.0.1:8000/` in your browser.

---

## Automated Verification

Run the full test suite (Node.js unit tests + headless Chrome Playwright E2E, `file://` verification, responsive `1280×800` and `360×780` layout audits, and screenshot capture):

```bash
npm test
```

You can also run each suite individually:

```bash
# Unit & edge-case tests (validators, analytics, localStorage persistence)
node --test tests/unit.test.js

# Browser E2E, F1–F6 workflows, responsive audit & screenshot capture
python tests/e2e.py
```

---

## Privacy & Data Safety

- **100% Client-Side Storage:** All transactions and savings goal settings stay strictly inside your browser's `localStorage` (`moneywise.transactions.v1`, `moneywise.goal.v1`, `moneywise.meta.v1`). No data is transmitted to any external server.
- **Fictional Sample Data Only:** Preloaded sample entries represent fictional student pocket money and expenses—never real personal details.
- **Zero Auth & Zero Secrets:** The application has no login, sign-up, passwords, API keys, tokens, or tracking scripts.

---

## Tools, AI Tools & Libraries Used

| Category | Item | Purpose / Notes |
| --- | --- | --- |
| **Runtime Stack** | Vanilla HTML5, CSS3, Vanilla JavaScript | Entire application UI, SVG donut chart, analytics, validation, and `localStorage` persistence. **Zero runtime libraries/frameworks, zero build step, and zero external CDN requests.** |
| **AI Tools / App Builders** | Google Antigravity multi-agent coding assistant (Gemini) | Used for technical specification authoring, code generation, automated test authoring, and code review. |
| **Testing & Verification (Dev/Test Only)** | Node.js (`v26.13.1`, built-in `node:test` & `node:assert/strict`) | Unit and edge-case testing for date validation, currency rounding, filtering, analytics, smart alerts, and storage recovery. |
| **Testing & Verification (Dev/Test Only)** | Python 3 + Playwright + Google Chrome (headless) | End-to-end verification of F1–F6 workflows over both HTTP and `file://`, responsive overflow audits (`1280×800` & `360×780`), and screenshot capture (`docs/screenshots/`). |
| **Hosting** | Vercel (`vercel.json`) & Netlify (`netlify.toml` config) | Deployed live on Vercel at https://moneywise-blue.vercel.app with standard security headers and public no-login access (`netlify.toml` also included for portable static hosting). |

---

## Project Structure

```text
moneywise/
├── index.html                   # App shell & semantic markup
├── styles.css                   # Responsive layout & styling (desktop -> 360px mobile)
├── js/
│   ├── validators.js            # Local date, ₹ currency, transaction & goal validation
│   ├── sample-data.js           # Deterministic fictional student sample dataset
│   ├── analytics.js             # Sorting, filtering, KPIs, 7-day week, chart data, alerts, bonuses
│   ├── storage.js               # localStorage persistence, first-run seeding, corrupt storage recovery
│   └── app.js                   # DOM controller, pure SVG chart renderer & reactive UI
├── tests/
│   ├── unit.test.js             # Node.js unit & edge-case test suite
│   ├── e2e.py                   # Playwright headless Chrome E2E, responsive audit & screenshots
│   └── run-all.js               # Cross-platform test runner (`npm test`)
├── docs/
│   └── screenshots/
│       ├── desktop.png          # 1280×800 desktop screenshot
│       └── mobile.png           # 360×780 mobile screenshot
├── package.json                 # Project metadata & `npm test` script (zero runtime dependencies)
├── vercel.json                  # Static hosting config for Vercel (live deployment)
├── netlify.toml                 # Portable static hosting config for Netlify
├── .gitignore                   # Ignores local caches, host CLI state, env files & OS metadata
└── README.md                    # Submission documentation & disclosures
```
