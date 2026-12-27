# Android Finance Tracker — Project Plan

Track **expenses, income and investments** from an Android home-screen button into your own
Google Sheet with a live dashboard. It costs nothing each month, and the data stays in your Google account.

## 1. How it works

```
[Android widget button]  ──MacroDroid──▶  HTTP POST (JSON)  ──▶  [Apps Script Web App]
   asks: type, amount,                                              │ checks token, validates,
   category, account, remarks                                      │ appends row
                                                                    ▼
   ◀── notification "Saved. Spent ₹X this month" ──────────  [Google Sheet]
                                                             Transactions │ Holdings │ NAV │ Dashboard
```

| Piece | Tool | Cost |
|---|---|---|
| Phone input | **MacroDroid** (Play Store; free tier allows 5 macros) | Free |
| Backend | **Google Apps Script** web app (`apps-script/Code.gs`) | Free |
| Storage + dashboard | **Google Sheets** (+ `GOOGLEFINANCE` for stock prices) | Free |
| MF prices (India) | AMFI daily NAV file, fetched by a script trigger | Free |

Compared with the video, this version adds:
- **Income + Investment + Redemption** types as well as expenses
- **Secret token**. The web app has to be "Anyone" access, so without a token anyone who finds the URL could write to your sheet
- **Duplicate protection**. Each entry has an ID, so a retried POST never adds the same row twice
- The notification shows **month-to-date totals**
- **Investment holdings** with live prices, an optional **auto-capture from bank SMS/UPI notifications**, and a **monthly email summary**

---

## 2. Phases & milestones

| Phase | Goal | Time |
|---|---|---|
| **P1 — MVP** | Log an expense from the phone to the sheet | ~1 hr |
| **P2 — Income & Investments** | All 3 types, one widget | ~45 min |
| **P3 — Dashboard** | Monthly totals, category chart, savings rate | ~1–2 hr |
| **P4 — Portfolio** | Holdings tab with live NAV/stock prices, P&L | ~1–2 hr |
| **P5 — Automation** | Auto-capture from bank SMS / GPay notifications, offline retry, monthly email | ~2 hr |
| **P6 — Habit** | Use for 30 days, tune categories, set budgets | ongoing |

---

## 3. Step-by-step

### P1.1 Create the Google Sheet
Easiest: build the ready-made template with `python3 sheet/build_sheet.py` (or use `sheet/Finance-Tracker.xlsx`),
upload it to Google Drive and open it with Google Sheets. It already has every tab, dropdown and dashboard
formula, plus a **Start Here** tab with these steps. Then continue at step 2.

From scratch instead:
1. Go to sheets.new and name it **Finance Tracker**.
2. Open **Extensions → Apps Script**, delete the sample code, and paste in `apps-script/Code.gs`.
3. Change `SECRET` to a long random string (for example 30+ mixed characters). Keep a copy for MacroDroid.
4. Under **Project Settings (⚙)**, set the time zone to **Asia/Kolkata** (or your own).
5. Choose `setup` in the function dropdown and click **Run**. Allow access when asked: Advanced → Go to project → Allow.
   This creates the tabs `Transactions`, `Lists`, `NAV`, `Holdings` and `Dashboard`.

### P1.2 Deploy the web app
1. **Deploy → New deployment → ⚙ → Web app**
2. Set *Execute as*: **Me** and *Who has access*: **Anyone**, then click Deploy.
3. Copy the **Web app URL** (`https://script.google.com/macros/s/.../exec`).
4. Test it in a browser with `<URL>?token=<SECRET>`. You should see `{"ok":true,...}`.

> ⚠ When you edit the code later, use **Deploy → Manage deployments → ✏ → Version: New version**.
> That keeps the same URL. A *new deployment* gets a new URL, and the phone would stop working.

### P1.3 MacroDroid macro (Android)
Install **MacroDroid** and allow notifications. Turn off battery optimisation for MacroDroid
(Settings → Apps → MacroDroid → Battery → Unrestricted) so the widget always responds.

Create macro **"Log Money"**:

**Trigger:** *Widget Button (Custom)*. Name it "₹ Log". Later, add it to your home screen from the widgets list.

**Local variables** (create in the macro's *Local Variables* section): `type`, `amount`, `category`,
`account`, `remarks` (all String).

**Actions (in order):**
| # | Action | Setting |
|---|---|---|
| 1 | *Selection Dialog* → set `type` | Options: `Expense`, `Income`, `Investment`, `Redemption` |
| 2 | *Set Variable* `amount` → **User Prompt** | Title "Amount ₹", numeric keyboard |
| 3 | *If* `type` = Expense → *Selection Dialog* → `category` | Food & Dining, Groceries, Transportation, Shopping, Rent & Bills, Health & Medical, Entertainment, Recharge & Subscriptions, Travel, Education, Gifts, Other |
| 4 | *Else If* `type` = Income → *Selection Dialog* → `category` | Salary, Bonus, Freelance, Interest, Dividend, Rent Received, Refund, Other |
| 5 | *Else* → *Selection Dialog* → `category` | Mutual Fund, Stocks, ETF, PPF, EPF/VPF, NPS, FD/RD, Gold, Crypto, Other |
| 6 | *End If* | |
| 7 | *Selection Dialog* → `account` | UPI, Cash, Credit Card, Debit Card, Bank Transfer, Other |
| 8 | *Set Variable* `remarks` → **User Prompt** | "Note (optional)" |
| 9 | *HTTP Request* | see below |
| 10 | *Display Notification* | Text: the response variable (shows the server's message) |

**HTTP Request action (step 9):**
- Method: **GET** (not POST). Google answers with a redirect, and MacroDroid re-sends a POST after a
  redirect, which Google rejects with an HTML error page. A GET survives the redirect.
- URL: your web app URL ending in `/exec`, with nothing after it
- Follow redirects: **ON**. Block next actions until complete: **ON**
- **Query Params** tab: add one row per field. Insert variables with the **"…"** button:

  | Name | Value |
  |---|---|
  | `token` | your SECRET |
  | `type` | `{lv=type}` |
  | `amount` | `{lv=amount}` |
  | `category` | `{lv=category}` |
  | `account` | `{lv=account}` |
  | `remarks` | `{lv=remarks}` |
  | `device` | `Android` |
  | `id` | `{system_time}` (stops duplicates if a request is retried) |
- Leave the **Content Body** tab empty.
- Save the response to a string variable `response`. Add a **Display Notification** action after it with text `{lv=response}`.

**Test:** tap the widget and log ₹1 as an Expense. The row should appear in `Transactions`
within a few seconds, and you should get a notification.

### P2 Investments
Use the same widget with type **Investment**. For mutual funds and stocks you can track units too.
Add two optional prompts, shown only when `type` = Investment:
- `asset` = the **AMFI scheme code** (for example `119551`) or the stock ticker (for example `NSE:INFY`)
- `units` = units bought

Add them to the JSON as `"asset": "{lv=asset}", "units": "{lv=units}"`.
Tip: for recurring SIPs, make a **second macro** with a *Day/Time* trigger (SIP date). It posts
fixed values, so SIPs log themselves.

### P3 Dashboard (Dashboard tab)
Put a month picker in `B1` (for example `2026-12`, as text), then:

| Cell | Label | Formula |
|---|---|---|
| B3 | Income | `=SUMIFS(Transactions!F:F,Transactions!C:C,B1,Transactions!D:D,"Income")` |
| B4 | Expense | `=SUMIFS(Transactions!F:F,Transactions!C:C,B1,Transactions!D:D,"Expense")` |
| B5 | Invested | `=SUMIFS(Transactions!F:F,Transactions!C:C,B1,Transactions!D:D,"Investment")` |
| B6 | Savings | `=B3-B4` |
| B7 | Savings rate | `=IFERROR(B6/B3,0)` (format as %) |
| D3 | By category | `=QUERY(Transactions!C:F,"select E, sum(F) where C='"&B1&"' and D='Expense' group by E order by sum(F) desc label sum(F) 'Spent'",1)` |
| G3 | 12-month trend | `=QUERY(Transactions!C:F,"select C, sum(F) where D is not null group by C pivot D",1)` |

Then **Insert → Chart**: a donut on the D3 table (spend by category) and a column chart on the G3 table
(income vs expense vs investment per month). For a day-wise view, add a pivot table on Date × Amount.
For budgets, add a `Budget` column beside D3 and highlight categories over budget in red
with conditional formatting.

### P4 Portfolio (Holdings tab)
1. In Apps Script, run `updateMfNav` once. Then go to **Triggers (⏰) → Add trigger** → `updateMfNav`,
   time-driven, **daily, 10–11 pm** (AMFI publishes NAVs in the evening).
2. Holdings columns (row 2 shown; copy down for each asset):

| A Asset code | B Kind | C Units | D Invested | E Price | F Value | G P&L | H Return % |
|---|---|---|---|---|---|---|---|
| 119551 | MF | `=SUMIFS(Transactions!J:J,Transactions!I:I,A2,Transactions!D:D,"Investment")-SUMIFS(Transactions!J:J,Transactions!I:I,A2,Transactions!D:D,"Redemption")` | `=SUMIFS(Transactions!F:F,Transactions!I:I,A2,Transactions!D:D,"Investment")-SUMIFS(Transactions!F:F,Transactions!I:I,A2,Transactions!D:D,"Redemption")` | `=IF(B2="MF",VLOOKUP(A2&"",NAV!A:C,3,FALSE),IF(B2="Stock",GOOGLEFINANCE(A2),""))` | `=IF(E2="",D2,C2*E2)` | `=F2-D2` | `=IFERROR(G2/D2,0)` |

- For assets without a live price (PPF, EPF, FD, NPS, gold), set Kind = `Manual` and type the current value into F once a quarter.
- Add totals and an **asset-allocation donut** (Value by Kind) to the Dashboard.
- *Net worth* = sum of Holdings Value + bank balance (one manual cell).
- Note: "Invested" here is net cash in minus cash out. That's fine for a personal view; it isn't tax-grade cost basis.

### P5 Automation upgrades
1. **Auto-capture UPI/bank spends.** Make a new macro with the trigger *Notification Received* (GPay / PhonePe /
   your bank app) or *SMS Received* containing "debited". Use *Text Manipulation → Regex*
   `(?:Rs\.?|INR|₹)\s?([\d,]+(?:\.\d+)?)` to pull out the amount. Then show only the **category dialog**
   and POST with `type=Expense, account=UPI`. This turns typing into one tap.
2. **Offline retry.** If the HTTP response code isn't 200, *Write to File* the JSON into `pending.txt`. A second
   macro, triggered when *Connectivity: Data/Wi-Fi connected*, re-sends each line and clears the file.
   The `id` field stops duplicates.
3. **Monthly email.** In Apps Script, add a trigger → `emailLastMonth`, monthly, 1st day, 8–9 am.
4. **Home-screen quick buttons.** Clone the macro into "Quick Food ₹" and similar ones with type and category preset.

### P6 Make it stick
- Use it for 30 days, then merge categories you never use (edit the `Lists` tab and the MacroDroid dialogs).
- Sunday 5-minute review: open the Dashboard, check spend by category against budget.
- Once a quarter: update the Manual holdings values and re-balance.

---

## 4. Security & privacy checklist
- [ ] `SECRET` changed from the default, and not shared in screenshots
- [ ] The sheet is **not** shared publicly (the web app runs as you; the sheet itself stays private)
- [ ] Store only the amount and remarks. Never store card numbers, OTPs or full SMS text
- [ ] If the URL or secret leaks: change `SECRET`, redeploy a *new version*, update the phone

## 5. Troubleshooting
| Symptom | Fix |
|---|---|
| Response is HTML / "Page not found" | URL must end in `/exec`, and *Follow redirects* must be ON |
| `unauthorized` | Token in MacroDroid ≠ `SECRET` in code, or you forgot to deploy a new version |
| Code changes have no effect | Deploy → Manage deployments → New **version** |
| Widget does nothing sometimes | Turn off battery optimisation for MacroDroid |
| Wrong date / month | Set the script time zone in Project Settings |
| Phone reply says "spent ₹0" / Dashboard totals wrong | Run `repairSheet` once in Apps Script (fixes Month cells Sheets turned into dates, restores Dashboard formulas) |
| NAV column `#N/A` | Run `updateMfNav`; check the scheme code; AMFI URL/format may have changed |

## 6. Files
- `apps-script/Code.gs`: the backend (doPost, doGet, setup + dashboard charts, NAV fetch, monthly email)
- `sheet/build_sheet.py`: builds the Google Sheet template `sheet/Finance-Tracker.xlsx` (`--sample` adds test rows)
