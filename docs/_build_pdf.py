# -*- coding: utf-8 -*-
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.enums import TA_LEFT
from reportlab.platypus import (BaseDocTemplate, PageTemplate, Frame, Paragraph, Spacer,
                                Table, TableStyle, Image, PageBreak, KeepTogether)
from reportlab.platypus.tableofcontents import TableOfContents
import os

OUT = r"e:\Projects\CRM\docs\TVT-CRM-System-Overview.pdf"
IMG = r"C:\Users\Drasti Shah\AppData\Local\Temp\claude\s\248484511193\scratchpad\doc\flow.png"
os.makedirs(os.path.dirname(OUT), exist_ok=True)

BLUE   = colors.HexColor("#257de0")
ORANGE = colors.HexColor("#f47230")
AQUA   = colors.HexColor("#00b894")
INK    = colors.HexColor("#191919")
GREY   = colors.HexColor("#5b6472")
RULE   = colors.HexColor("#d8dee7")
TINT   = colors.HexColor("#f2f6fc")

ss = getSampleStyleSheet()

def S(name, **kw):
    base = kw.pop("parent", ss["Normal"])
    return ParagraphStyle(name, parent=base, **kw)

Title   = S("T",  fontName="Helvetica-Bold", fontSize=25, leading=29, textColor=INK, spaceAfter=4)
Sub     = S("Sb", fontName="Helvetica",      fontSize=11.5, leading=16, textColor=GREY, spaceAfter=18)
H1      = S("H1", fontName="Helvetica-Bold", fontSize=15.5, leading=19, textColor=INK,
            spaceBefore=18, spaceAfter=7, keepWithNext=1)
H2      = S("H2", fontName="Helvetica-Bold", fontSize=11.5, leading=14.5, textColor=BLUE,
            spaceBefore=12, spaceAfter=4, keepWithNext=1)
Body    = S("B",  fontName="Helvetica", fontSize=10, leading=15, textColor=INK,
            spaceAfter=7, alignment=TA_LEFT)
Small   = S("Sm", fontName="Helvetica", fontSize=8.6, leading=12.6, textColor=GREY, spaceAfter=5)
Cap     = S("Cp", fontName="Helvetica-Oblique", fontSize=8.6, leading=12, textColor=GREY,
            spaceBefore=5)
Bullet  = S("Bu", parent=Body, leftIndent=11, bulletIndent=1, spaceAfter=3.5)
Cell    = S("C",  fontName="Helvetica", fontSize=8.8, leading=12.4, textColor=INK)
CellB   = S("CB", fontName="Helvetica-Bold", fontSize=8.8, leading=12.4, textColor=INK)
CellH   = S("CH", fontName="Helvetica-Bold", fontSize=8.8, leading=12.4, textColor=colors.white)
Mono    = S("M",  fontName="Courier", fontSize=8.4, leading=12, textColor=INK)

W, H = A4
LM = RM = 19*mm
TM = 17*mm
BM = 17*mm

def decorate(canvas, doc):
    canvas.saveState()
    canvas.setFont("Helvetica", 7.6)
    canvas.setFillColor(GREY)
    canvas.drawString(LM, 11*mm, "TVT-CRM — System Overview")
    canvas.drawRightString(W - RM, 11*mm, f"Page {doc.page}")
    canvas.setStrokeColor(RULE)
    canvas.setLineWidth(0.5)
    canvas.line(LM, 14.5*mm, W - RM, 14.5*mm)
    canvas.restoreState()

doc = BaseDocTemplate(OUT, pagesize=A4,
                      leftMargin=LM, rightMargin=RM, topMargin=TM, bottomMargin=BM,
                      title="TVT-CRM — System Overview",
                      author="TVT-CRM", subject="System flowchart and functionality")
frame = Frame(LM, BM, W - LM - RM, H - TM - BM, id="body")
doc.addPageTemplates([PageTemplate(id="main", frames=[frame], onPage=decorate)])

def bullets(items, style=Bullet):
    return [Paragraph(t, style, bulletText="\u2022") for t in items]

def table(rows, widths, header=True, zebra=True, head_colour=BLUE):
    data = []
    for i, r in enumerate(rows):
        st = CellH if (header and i == 0) else Cell
        data.append([c if hasattr(c, "wrap") else Paragraph(str(c), st) for c in r])
    t = Table(data, colWidths=widths, repeatRows=1 if header else 0, hAlign="LEFT")
    cmds = [
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("LEFTPADDING", (0, 0), (-1, -1), 7),
        ("RIGHTPADDING", (0, 0), (-1, -1), 7),
        ("LINEBELOW", (0, 0), (-1, -1), 0.4, RULE),
        ("BOX", (0, 0), (-1, -1), 0.5, RULE),
    ]
    if header:
        cmds.append(("BACKGROUND", (0, 0), (-1, 0), head_colour))
    if zebra:
        for i in range(1 if header else 0, len(data)):
            if (i % 2) == (1 if header else 0):
                cmds.append(("BACKGROUND", (0, i), (-1, i), TINT))
    t.setStyle(TableStyle(cmds))
    return t

def callout(title, text, colour=ORANGE):
    inner = [[Paragraph(f"<b>{title}</b>", CellB)], [Paragraph(text, Cell)]]
    t = Table(inner, colWidths=[W - LM - RM - 2], hAlign="LEFT")
    t.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 10),
        ("RIGHTPADDING", (0, 0), (-1, -1), 10),
        ("TOPPADDING", (0, 0), (-1, 0), 7),
        ("BOTTOMPADDING", (0, -1), (-1, -1), 8),
        ("TOPPADDING", (0, 1), (-1, -1), 1),
        ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#fdf4ee")),
        ("LINEBEFORE", (0, 0), (0, -1), 2.6, colour),
    ]))
    return KeepTogether(t)

s = []
A = s.append

# ---------------------------------------------------------------- COVER
A(Paragraph("TVT-CRM", Title))
A(Paragraph("System flowchart and what every part of it does.", Sub))

A(Paragraph("What this system is for", H1))
A(Paragraph(
    "Hotels put a number of their employees on the <b>Minute app</b>, which records how long each "
    "person worked. TVT-CRM collects those hours, has them checked, turns the approved ones into "
    "money, and produces the reports that go back out to the hotel and to Niyojan.", Body))
A(Paragraph(
    "The whole system runs on <b>one sentence</b>: <b>an approved hour is worth the hourly rate</b>. "
    "Everything else — the uploads, the approvals, the locking, the reports, the financial split — "
    "exists either to get hours in accurately, or to turn approved hours into money that nobody can "
    "later dispute.", Body))

A(Paragraph("One interface, three audiences", H1))
A(Paragraph(
    "There is only <b>one login: the Super Admin</b>. Hotels and Niyojan do not sign in at all. "
    "They are sent generated report files instead. This is a deliberate design choice, and it is "
    "also the system's main privacy protection — described under <i>The rules the system enforces</i>.", Body))

A(table([
    ["Who", "How they use the system", "What they can see"],
    ["Super Admin", "Signs in. Runs everything.", "Everything."],
    ["Hotel", "Receives a report file (CSV or PDF).",
     "Its own hours, approved hours, dates and amounts."],
    ["Niyojan", "Receives a report file (CSV or PDF).",
     "IDs and hours only. No names, no contact details, no amounts."],
], [30*mm, 68*mm, 74*mm]))

A(Spacer(1, 10))
A(callout(
    "Why Niyojan has no login",
    "Niyojan must never see a hotel's name, an employee's name, a contact detail or any amount. "
    "Rather than trusting a permission rule to hide those columns, the system gives Niyojan no "
    "session at all — they get a file produced by one function, <font face='Courier'>report_ids</font>, "
    "which is physically incapable of returning a name or an amount. A boundary made of "
    "\"there is nothing to log into\" cannot be misconfigured.", AQUA))

A(PageBreak())

# ---------------------------------------------------------------- FLOWCHART
A(Paragraph("System flowchart", H1))
A(Paragraph(
    "This is the full path an hour takes, from an employee's phone to the money and the reports. "
    "Read it top to bottom; the six numbered bands down the left edge are the six stages.", Body))

avail_w = W - LM - RM
img_w = avail_w
from reportlab.lib.utils import ImageReader
iw, ih = ImageReader(IMG).getSize()
img_h = img_w * ih / iw
max_h = H - TM - BM - 42*mm
if img_h > max_h:
    img_h = max_h
    img_w = img_h * iw / ih
A(Image(IMG, width=img_w, height=img_h))
A(Paragraph(
    "Blue is the hotel's side, orange is TVT's, aqua is the referral partner's and the privacy "
    "boundary. The dashed arrow is the only loop in the system: rows that failed are corrected and "
    "fed back in.", Cap))

A(PageBreak())

# ---------------------------------------------------------------- STAGES
A(Paragraph("The six stages, in words", H1))

A(Paragraph("1 &nbsp;Sources — where hours come from", H2))
A(Paragraph("Hours reach the system by three routes, and all three end in the same place:", Body))
for p in bullets([
    "<b>The Minute app</b>, on employees' phones. This is the normal route and should carry almost "
    "everything.",
    "<b>A CSV or Excel file</b>, or a whole folder of them. This is the fallback for the day the API "
    "has not delivered.",
    "<b>Typed in by hand</b>, one recording at a time, on the Hours screen. This goes straight into "
    "the record; it does not pass through the import pipeline.",
]): A(p)

A(Paragraph("2 &nbsp;Intake — getting them in safely", H2))
A(Paragraph(
    "The API fetch and the file upload both run through the same three steps: "
    "<font face='Courier'>start_import</font> opens a batch, "
    "<font face='Courier'>ingest_recordings</font> saves the rows, and "
    "<font face='Courier'>finish_import</font> closes it and records the result.", Body))
A(Paragraph(
    "The important behaviour here is that <b>a bad row never stops a good one</b>. If forty rows in a "
    "file are fine and three are broken, the forty are saved and the three are written to "
    "<font face='Courier'>import_errors</font> with the reason. You fix those three and upload again; "
    "you never have to re-do the forty.", Body))

A(Paragraph("3 &nbsp;Record — the single source of truth", H2))
A(Paragraph(
    "Every hour that exists in the system lives in one table, <font face='Courier'>recordings</font>: "
    "one row per employee, per device, per day. It holds two numbers that matter — "
    "<b>total minutes</b> (what was recorded) and <b>approved minutes</b> (what was accepted). "
    "Until the second one is filled in, that day earns nothing.", Body))

A(Paragraph("4 &nbsp;Check, then money", H2))
A(Paragraph(
    "The Super Admin reviews the hours and sets the approved figure. The rate comes from "
    "<font face='Courier'>hourly_rates</font> — the hotel's rate, unless that employee has a rate of "
    "their own, which wins. Then:", Body))
A(table([["The one calculation the whole system rests on"],
         ["amount  =  approved hours  \u00d7  hourly rate"]],
        [avail_w], header=True, zebra=False, head_colour=ORANGE))
A(Spacer(1, 8))
A(Paragraph(
    "While the month is open this figure is an <b>estimate</b> and moves as hours arrive. "
    "<font face='Courier'>lock_month</font> makes it <b>final</b>: it saves the day-by-day amounts and "
    "the database then refuses any change to that month's hours. Locking is the moment a number stops "
    "being an opinion.", Body))

A(Paragraph("5 &nbsp;The split — who the money belongs to", H2))
A(Paragraph("That one amount is then divided three ways:", Body))
A(table([
    ["Share", "How it is worked out", "Set where"],
    ["Hotel earns", "approved hours \u00d7 hourly rate", "Hotel page \u2192 Hourly rate"],
    ["TVT fee", "hotel amount \u00d7 TVT fee %", "Hotel page \u2192 Fee and referral partner"],
    ["Referral partner", "hotel amount \u00d7 commission %", "Hotel page \u2192 Fee and referral partner"],
    ["TVT keeps", "TVT fee \u2212 partner commission", "Follows from the two above"],
], [34*mm, 66*mm, 72*mm]))
A(Spacer(1, 9))
A(callout(
    "This split is not final yet",
    "Both percentages default to <b>0%</b>, so a hotel that has not been configured reports its real "
    "hotel amount and a true zero for TVT and the partner \u2014 a zero you can trust, rather than a "
    "guess. The exact commercial model is still to be decided. When it is, it is computed in exactly "
    "two database functions, <font face='Courier'>financial_analysis</font> and "
    "<font face='Courier'>financial_trend</font>, and changing those two changes every figure, chart "
    "and export in the system."))

A(Paragraph("6 &nbsp;Who sees what", H2))
A(Paragraph(
    "The Super Admin works on screen. The hotel and Niyojan each receive a generated file. "
    "<font face='Courier'>report_hours</font> produces the hotel's: hours, approved hours and dates. "
    "<font face='Courier'>report_ids</font> produces Niyojan's: IDs and hours, nothing else.", Body))

# ---------------------------------------------------------------- SCREENS
A(Paragraph("What each screen does", H1))
A(Paragraph(
    "Eleven screens, all behind the single Super Admin login.", Body))

screens = [
 ("Dashboard",
  "The figures for the month at a glance: active hotels, employees waiting to be approved, hours, "
  "the amount owed, and rows that failed to save. It also carries the manual upload, so on the day "
  "the API has not delivered you do not have to go looking for it."),
 ("Hotels",
  "Add and manage hotels: owner details, address, joining date, currency. Each hotel also records "
  "<b>how many employees it has</b> and <b>how many of them use the Minute app</b> \u2014 the second "
  "number is what the device IDs have to cover. The hourly rate and the TVT fee and referral partner "
  "are set here too."),
 ("Employees",
  "Approve employees added for a hotel, and give an employee their own hourly rate where it differs "
  "from the hotel's. Employees can be brought in in bulk from a spreadsheet; the importer shows you "
  "a preview and a per-line reason for anything it could not take."),
 ("Devices",
  "Add devices for a hotel and assign them to employees. A device carries an ID rather than a name, "
  "because that ID appears in the report Niyojan receives."),
 ("Hours",
  "Everything that has arrived: by API, by upload, or typed in. Hours can be corrected until the "
  "month is locked. The list of rows that failed to save lives here, each with its reason."),
 ("Amounts",
  "Every hotel listed for a period you choose, searchable by name, ID or city, with hours, approval "
  "rate and amount on each row. Open a hotel to see its recordings and <b>edit the approved hours</b>; "
  "the amount recalculates from them. The amount itself is never typed, so it can never disagree with "
  "the hours behind it. Locking a month is done here, and after that the figure shown is final."),
 ("Financial analysis",
  "The analytics screen. Money and hours for any period \u2014 a day, a week, a month, a year or dates "
  "you pick \u2014 as figures, a pie chart of where the money goes, bar charts per hotel and per month, "
  "and a day-by-day line chart of recorded against approved hours. Everything on it exports to CSV or "
  "PDF, and every chart has a table view."),
 ("Performance",
  "Hotels compared: total hours, approved hours, approval rate and monthly amount, with a six-month "
  "trend."),
 ("Reports",
  "The two files that leave the system. The hotel report (hours, approved hours, date) and the "
  "ID-only report for Niyojan. Either one as CSV or PDF, for a day, week, month, year or custom dates."),
 ("History",
  "Every change ever made, with the date, the time and who made it. Nothing is edited quietly."),
 ("Minute app",
  "How hours reach the CRM, and what is still to be confirmed with the Minute app team."),
]
rows = [["Screen", "What it does"]]
rows += [[Paragraph(f"<b>{n}</b>", CellB), Paragraph(d, Cell)] for n, d in screens]
A(table(rows, [32*mm, 140*mm]))

A(PageBreak())

# ---------------------------------------------------------------- RULES
A(Paragraph("The rules the system enforces", H1))
A(Paragraph(
    "These are not conventions that someone has to remember. Each one is enforced by the database "
    "itself, so it holds even if a screen has a bug or somebody calls the system another way.", Body))

A(table([
    ["Rule", "How it is enforced"],
    ["Niyojan never sees a name, a contact detail or an amount.",
     "Niyojan has no login. Their file is produced by <font face='Courier'>report_ids</font>, "
     "whose result contains only IDs and hours."],
    ["A locked month cannot be changed.",
     "A database trigger, <font face='Courier'>recording_guard</font>, rejects any insert, update or "
     "delete of an hour inside a locked month \u2014 not just the Edit button."],
    ["A month cannot be locked while hours are unreviewed.",
     "<font face='Courier'>lock_month</font> refuses if any recording in that month still has no "
     "approved figure."],
    ["An amount is never typed in.",
     "There is no column to type it into. It is derived from approved hours and the rate, every time "
     "it is shown."],
    ["Approved time can never exceed recorded time.",
     "A check constraint on the <font face='Courier'>recordings</font> table."],
    ["A bad row never discards a good one.",
     "<font face='Courier'>ingest_recordings</font> saves what it can and writes the rest to "
     "<font face='Courier'>import_errors</font> with a reason."],
    ["Nothing is readable without a login.",
     "Row Level Security is on and forced for every table; the anonymous role has no rights at all."],
    ["Every change is recorded.",
     "An audit trigger writes the before and after of every change to "
     "<font face='Courier'>audit_logs</font>."],
], [62*mm, 110*mm]))

A(Spacer(1, 10))
A(callout(
    "One consequence worth knowing",
    "Because money is always derived, there is no way to make the amount say something the hours do "
    "not support. If a figure looks wrong, the hours are wrong, and that is where to look. "
    "This was a deliberate choice over letting the total be overwritten."))

A(PageBreak())

# ---------------------------------------------------------------- DATA
A(Paragraph("What the system stores", H1))
A(Paragraph("Seventeen tables, grouped by what they are for.", Body))

A(table([
    ["Group", "Tables", "Holds"],
    ["Hotels and logins", "app_settings, hotels, profiles, hotel_owners",
     "The hotels, their owners, the single login, and system settings."],
    ["Referral partners", "referral_partners, hotel_partners",
     "Who referred a hotel and what percentage they earn on it."],
    ["People and kit", "employees, devices, device_assignments, hourly_rates",
     "Employees, devices, who holds which device, and every rate with the dates it applied."],
    ["Getting data in", "import_batches, import_files, import_errors",
     "Each import, the files in it, and every row that could not be saved with the reason."],
    ["The hours", "recordings",
     "One row per employee, per device, per day. Recorded minutes and approved minutes."],
    ["The money", "monthly_statements, daily_amounts",
     "A month's status (open or locked) and the day-by-day amounts saved when it was locked."],
    ["The record of change", "audit_logs",
     "Before and after of every change, with who made it and when."],
], [34*mm, 56*mm, 82*mm]))

A(Paragraph("How the system is reached", H1))
A(Paragraph(
    "Screens do not read and write tables freely. Almost everything goes through <b>27 named database "
    "functions</b>, each of which checks that the caller is the Super Admin before it does anything. "
    "That way a rule lives in one place rather than being repeated on every screen.", Body))

A(table([
    ["Area", "Functions"],
    ["Rates and employees",
     Paragraph("employee_rates, set_hourly_rate, clear_hourly_rate, ingest_employees", Mono)],
    ["Logins",
     Paragraph("set_login_domain, link_login", Mono)],
    ["Getting hours in",
     Paragraph("start_import, ingest_recordings, finish_import", Mono)],
    ["Money",
     Paragraph("daily_amount_report, monthly_amount, hotel_amounts, lock_month, unlock_month", Mono)],
    ["Financial split",
     Paragraph("financial_analysis, financial_trend, financial_by_partner, set_tvt_fee, "
               "set_hotel_partner, clear_hotel_partner, save_referral_partner, referral_partner_list",
               Mono)],
    ["Performance and reports",
     Paragraph("performance_report, performance_by_hotel, report_hours, report_ids, "
               "dashboard_super_admin", Mono)],
], [40*mm, 132*mm]))

A(Paragraph("Still open", H1))
A(Paragraph("Two things above are built, but not yet settled:", Body))
for p in bullets([
    "<b>The financial split model.</b> The percentages work; the commercial rule behind them is not "
    "decided. Until it is, leave them at 0 and the figures stay honest.",
    "<b>Hotel email generated from a number.</b> Agreed as a future change, not built yet.",
]): A(p)

doc.build(s)
print("PDF written:", OUT)
