"""Builds Finance-Tracker.xlsx: the Google Sheet template (upload to Drive and open as Google Sheets).

Tabs: Start Here, Transactions, Dashboard, Holdings, NAV, Lists.
Formulas use Google Sheets functions (QUERY, GOOGLEFINANCE), so open it in Google Sheets, not Excel.

Usage: python3 build_sheet.py [output.xlsx]
"""
import sys
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.worksheet.datavalidation import DataValidation

OUT = next((a for a in sys.argv[1:] if not a.startswith("--")), "Finance-Tracker.xlsx")
INR = '"₹"#,##0'
BOLD = Font(bold=True)
HEAD_FILL = PatternFill("solid", fgColor="1F3A5F")
HEAD_FONT = Font(bold=True, color="FFFFFF")
TITLE = Font(bold=True, size=14)

TX_HEADERS = ["Timestamp", "Date", "Month", "Type", "Category", "Amount", "Account",
              "Remarks", "Asset", "Units", "Price", "Device", "ID"]
TYPES = ["Expense", "Income", "Investment", "Redemption", "Transfer"]
LISTS = {
    "Type": TYPES,
    "Expense": ["Food & Dining", "Groceries", "Transportation", "Shopping", "Rent & Bills",
                "Health & Medical", "Entertainment", "Recharge & Subscriptions", "Travel",
                "Education", "Gifts", "Other"],
    "Income": ["Salary", "Bonus", "Freelance", "Interest", "Dividend", "Rent Received",
               "Refund", "Other"],
    "Investment": ["Mutual Fund", "Stocks", "ETF", "PPF", "EPF/VPF", "NPS", "FD/RD", "Gold",
                   "Crypto", "Other"],
    "Account": ["UPI", "Cash", "Credit Card", "Debit Card", "Bank Transfer", "Other"],
}
HOLDING_ROWS = 30


def header(ws, row, values):
    for i, v in enumerate(values, 1):
        c = ws.cell(row=row, column=i, value=v)
        c.font, c.fill = HEAD_FONT, HEAD_FILL
    ws.freeze_panes = ws.cell(row=row + 1, column=1)


wb = Workbook()

# ---- Start Here ----------------------------------------------------------
st = wb.active
st.title = "Start Here"
st["A1"] = "Finance Tracker: setup (one time, ~10 min)"
st["A1"].font = TITLE
steps = [
    "1. Extensions → Apps Script. Delete the sample code, paste Code.gs from the AI_projects repo, Save.",
    "2. In Code.gs change SECRET to a long random string (you'll also put it in MacroDroid).",
    "3. Project Settings (gear) → Time zone → Asia/Kolkata.",
    "4. Choose 'setup' in the function dropdown → Run → allow access (Advanced → Go to project → Allow).",
    "5. Deploy → New deployment → gear → Web app. Execute as: Me. Who has access: Anyone → Deploy. Copy the URL.",
    "6. Test in a browser: <web app URL>?token=<SECRET>  → should show {\"ok\":true,...}",
    "7. Optional triggers (clock icon): updateMfNav daily 10–11 pm; emailLastMonth monthly on day 1.",
    "8. Phone: build the MacroDroid macro from PLAN.md section P1.3, with the URL + SECRET.",
    "",
    "Later code changes: Deploy → Manage deployments → edit → Version: New version (keeps the same URL).",
    "Dashboard month: type e.g. 2026-11 in Dashboard!B1 to look at another month (default = this month).",
    "Holdings: add one row per fund/stock. Kind = MF (AMFI scheme code), Stock (e.g. NSE:INFY) or Manual.",
    "You can delete this tab once set up.",
]
for i, s in enumerate(steps, 3):
    st.cell(row=i, column=1, value=s)
st.column_dimensions["A"].width = 120

# ---- Transactions --------------------------------------------------------
tx = wb.create_sheet("Transactions")
header(tx, 1, TX_HEADERS)
widths = [19, 11, 9, 12, 22, 12, 14, 28, 14, 9, 9, 12, 15]
for i, w in enumerate(widths):
    tx.column_dimensions[chr(65 + i)].width = w
for r in range(2, 1001):  # Date/Month as text so 2026-12 isn't turned into a date
    tx.cell(row=r, column=2).number_format = "@"
    tx.cell(row=r, column=3).number_format = "@"
    tx.cell(row=r, column=6).number_format = INR

# ---- Lists ---------------------------------------------------------------
ls = wb.create_sheet("Lists")
for col, (name, vals) in enumerate(LISTS.items(), 1):
    ls.cell(row=1, column=col, value=name).font = BOLD
    for r, v in enumerate(vals, 2):
        ls.cell(row=r, column=col, value=v)
    ls.column_dimensions[chr(64 + col)].width = 24

dv = DataValidation(type="list", formula1="=Lists!$A$2:$A$6", allow_blank=True)
tx.add_data_validation(dv)
dv.add("D2:D1000")
dv_acc = DataValidation(type="list", formula1="=Lists!$E$2:$E$7", allow_blank=True)
tx.add_data_validation(dv_acc)
dv_acc.add("G2:G1000")

# ---- Dashboard -----------------------------------------------------------
d = wb.create_sheet("Dashboard")
d["A1"], d["B1"] = "Month", '=TEXT(TODAY(),"yyyy-mm")'
d["A1"].font = d["B1"].font = TITLE
d["C1"] = "← type e.g. 2026-11 to view another month"
T = "Transactions"
kpis = [
    ("Income", f'=SUMIFS({T}!F:F,{T}!C:C,B1,{T}!D:D,"Income")', INR),
    ("Expense", f'=SUMIFS({T}!F:F,{T}!C:C,B1,{T}!D:D,"Expense")', INR),
    ("Invested", f'=SUMIFS({T}!F:F,{T}!C:C,B1,{T}!D:D,"Investment")-SUMIFS({T}!F:F,{T}!C:C,B1,{T}!D:D,"Redemption")', INR),
    ("Savings (Income − Expense)", "=B3-B4", INR),
    ("Savings rate", "=IFERROR(B6/B3,0)", "0%"),
    ("Portfolio value (all time)", f"=SUM(Holdings!F2:F{HOLDING_ROWS + 1})", INR),
    ("Portfolio P&L", f"=SUM(Holdings!G2:G{HOLDING_ROWS + 1})", INR),
]
for i, (label, f, fmt) in enumerate(kpis, 3):
    d.cell(row=i, column=1, value=label).font = BOLD
    c = d.cell(row=i, column=2, value=f)
    c.number_format = fmt
d["D2"] = "Spend by category"
d["D2"].font = BOLD
d["D3"] = (f"=IFERROR(QUERY({T}!C:F,\"select E, sum(F) where C='\"&B1&\"' and D='Expense' "
           f"group by E order by sum(F) desc label E 'Category', sum(F) 'Spent'\",1),\"No expenses yet\")")
d["A11"] = "Monthly trend (all types)"
d["A11"].font = BOLD
d["A12"] = (f"=IFERROR(QUERY({T}!C:F,\"select C, sum(F) where D is not null and C is not null "
            f"group by C pivot D order by C\",1),\"No data yet\")")
for col, w in zip("ABCDEF", [28, 16, 4, 26, 14, 14]):
    d.column_dimensions[col].width = w
for r in range(4, 41):          # category amounts (E) and trend amounts (B–F below row 12)
    d[f"E{r}"].number_format = INR
for r in range(13, 41):
    for col in "BCDEF":
        d[f"{col}{r}"].number_format = INR

# ---- Holdings ------------------------------------------------------------
h = wb.create_sheet("Holdings")
header(h, 1, ["Asset code", "Kind", "Units", "Invested", "Price", "Value", "P&L", "Return %",
              "Name / note"])
dv_kind = DataValidation(type="list", formula1='"MF,Stock,Manual"', allow_blank=True)
h.add_data_validation(dv_kind)
dv_kind.add(f"B2:B{HOLDING_ROWS + 1}")
for r in range(2, HOLDING_ROWS + 2):
    a = f"$A{r}"
    h[f"C{r}"] = (f'=IF(A{r}="","",SUMIFS({T}!J:J,{T}!I:I,{a},{T}!D:D,"Investment")'
                  f'-SUMIFS({T}!J:J,{T}!I:I,{a},{T}!D:D,"Redemption"))')
    h[f"D{r}"] = (f'=IF(A{r}="","",SUMIFS({T}!F:F,{T}!I:I,{a},{T}!D:D,"Investment")'
                  f'-SUMIFS({T}!F:F,{T}!I:I,{a},{T}!D:D,"Redemption"))')
    h[f"E{r}"] = (f'=IF(A{r}="","",IFERROR(IF(B{r}="MF",VLOOKUP(A{r}&"",NAV!A:C,3,FALSE),'
                  f'IF(B{r}="Stock",GOOGLEFINANCE(A{r}),"")),""))')
    h[f"F{r}"] = f'=IF(A{r}="","",IF(OR(B{r}="Manual",E{r}=""),D{r},C{r}*E{r}))'
    h[f"G{r}"] = f'=IF(A{r}="","",F{r}-D{r})'
    h[f"H{r}"] = f'=IF(A{r}="","",IFERROR(G{r}/D{r},0))'
    for col in "DEFG":
        h[f"{col}{r}"].number_format = INR
    h[f"H{r}"].number_format = "0.0%"
for col, w in zip("ABCDEFGHI", [16, 9, 10, 13, 11, 13, 12, 10, 36]):
    h.column_dimensions[col].width = w
h["K1"] = "Manual kind (PPF/EPF/FD/NPS/Gold): Value = Invested; overwrite F with the current value when you check it."

# ---- NAV -----------------------------------------------------------------
n = wb.create_sheet("NAV")
header(n, 1, ["Scheme Code", "Scheme Name", "NAV", "Date"])
n["F1"] = "Filled automatically by updateMfNav() in Apps Script."

if "--sample" in sys.argv:  # test data, used only to verify formulas after upload
    rows = [["", "2026-12-02", "2026-12", "Expense", "Groceries", 1200, "UPI"],
            ["", "2026-12-03", "2026-12", "Expense", "Food & Dining", 450, "Cash"],
            ["", "2026-12-01", "2026-12", "Income", "Salary", 80000, "Bank Transfer"],
            ["", "2026-12-05", "2026-12", "Investment", "Stocks", 15000, "UPI", "", "NSE:INFY", 10],
            ["", "2026-11-10", "2026-11", "Expense", "Travel", 3000, "Credit Card"]]
    for r, row in enumerate(rows, 2):
        for c, v in enumerate(row, 1):
            tx.cell(row=r, column=c, value=v)
    h["A2"], h["B2"] = "NSE:INFY", "Stock"

wb.save(OUT)
print("wrote", OUT)
