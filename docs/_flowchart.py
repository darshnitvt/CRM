import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch, FancyArrowPatch

BLUE   = "#257de0"
ORANGE = "#f47230"
AQUA   = "#00b894"
GREY   = "#64748b"
INK    = "#191919"
LIGHT  = "#eef4fd"

DX = 0.85  # left gutter, so band labels never sit under a box or an arrow

def box(ax, x, y, w, h, text, fc, ec, tc="#ffffff", fs=11.0, style="round,pad=0.02,rounding_size=0.06"):
    x = x + DX
    ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle=style,
                                linewidth=1.2, facecolor=fc, edgecolor=ec, zorder=2))
    ax.text(x + w/2, y + h/2, text, ha="center", va="center",
            fontsize=fs, color=tc, zorder=3, linespacing=1.45)

def arrow(ax, p, q, colour=GREY, style="-|>", rad=0.0, lw=1.3, ls="-"):
    p = (p[0] + DX, p[1]); q = (q[0] + DX, q[1])
    ax.add_patch(FancyArrowPatch(p, q, arrowstyle=style, mutation_scale=11,
                                 linewidth=lw, color=colour, zorder=1,
                                 linestyle=ls,
                                 connectionstyle=f"arc3,rad={rad}",
                                 shrinkA=1, shrinkB=1))

def label(ax, x, y, t, colour=GREY, fs=9.4, style="italic"):
    x = x + DX
    ax.text(x, y, t, ha="center", va="center", fontsize=fs, color=colour, style=style, zorder=4)

fig, ax = plt.subplots(figsize=(11.3, 12.4))
ax.set_xlim(0, 10.95); ax.set_ylim(0, 12.4); ax.axis("off")

def band(y, h, text):
    ax.add_patch(FancyBboxPatch((0.82, y), 9.95, h, boxstyle="round,pad=0.01,rounding_size=0.05",
                                linewidth=0, facecolor="#f6f8fb", zorder=0))
    ax.text(0.46, y + h / 2, text, ha="center", va="center", fontsize=9.5,
            color=GREY, weight="bold", zorder=1, rotation=90)

# ---------------- 1. Where the data comes from ----------------
band(10.75, 1.5, "1 · SOURCES")
box(ax, 0.55, 10.90, 2.3, 0.80, "Minute app\n(employee phones)", BLUE, BLUE)
box(ax, 3.35, 10.90, 2.3, 0.80, "CSV / Excel file\nor a folder", BLUE, BLUE)
box(ax, 6.15, 10.90, 3.2, 0.80, "Typed in by hand\n(Hours · Add recording)", BLUE, BLUE)

# ---------------- 2. Getting it in ----------------
band(8.75, 1.85, "2 · INTAKE")
box(ax, 0.55, 9.45, 2.3, 0.62, "API fetch", LIGHT, BLUE, INK)
box(ax, 3.35, 9.45, 2.3, 0.62, "Upload screen", LIGHT, BLUE, INK)
arrow(ax, (1.7, 10.90), (1.7, 10.07))
arrow(ax, (4.5, 10.90), (4.5, 10.07))

box(ax, 1.75, 8.42, 4.5, 0.72, "start_import  →  ingest_recordings  →  finish_import", LIGHT, BLUE, INK, 9.6)
arrow(ax, (1.7, 9.45), (3.2, 9.14), rad=-0.15)
arrow(ax, (4.5, 9.45), (4.3, 9.14))

# ---------------- 3. The record ----------------
band(7.25, 1.3, "3 · RECORD")
box(ax, 2.1, 7.30, 4.2, 0.86, "recordings\none row per employee,\nper device, per day", BLUE, BLUE, fs=10.4)
box(ax, 6.65, 7.30, 2.85, 1.06, "import_errors\nBad rows are listed; the good\nones still save. Fix them and\nupload again (dashed).", "#fdf1e8", ORANGE, INK, 9.4)

arrow(ax, (4.0, 8.42), (4.2, 8.16))
# Typed-in hours are written straight to recordings; they never pass through
# the import pipeline, which exists for the API and for files.
arrow(ax, (7.75, 10.90), (6.05, 8.16), rad=0.20)
arrow(ax, (6.25, 8.62), (7.6, 8.36), ORANGE, rad=-0.25)
arrow(ax, (6.65, 7.88), (5.4, 8.42), ORANGE, rad=0.34, ls=(0, (3, 2)))

# ---------------- 4. Checking and money ----------------
band(4.7, 2.4, "4 · CHECK & MONEY")
box(ax, 0.55, 5.96, 2.6, 0.82, "Super Admin approves\n(Amounts · Edit hours)", ORANGE, ORANGE)
arrow(ax, (3.2, 7.30), (1.85, 6.78), rad=0.12)

box(ax, 3.9, 5.90, 2.5, 0.94, "hourly_rates\nhotel rate, or the\nemployee's own", LIGHT, BLUE, INK, 10.0)

box(ax, 1.9, 4.78, 5.2, 0.92,
    "amount  =  approved hours  ×  hourly rate\n(daily_amounts · monthly_amount)", ORANGE, ORANGE, fs=11.8)
arrow(ax, (1.85, 5.96), (3.2, 5.60), ORANGE, rad=-0.12)
arrow(ax, (5.15, 5.90), (5.0, 5.70), ORANGE)

box(ax, 7.25, 5.20, 2.35, 1.08, "lock_month\nFreezes the month.\nNo hour can change\nafter this.", AQUA, AQUA, fs=10.0)
arrow(ax, (7.1, 5.45), (7.25, 5.6), AQUA)

# ---------------- 5. Splitting it ----------------
band(3.05, 1.5, "5 · THE SPLIT")
box(ax, 0.55, 3.26, 2.75, 0.86, "Hotel earns\napproved hours × rate", BLUE, BLUE, fs=10.4)
box(ax, 3.6, 3.26, 2.75, 0.86, "TVT keeps\nfee − commission", ORANGE, ORANGE, fs=10.4)
box(ax, 6.65, 3.26, 2.75, 0.86, "Referral partner\n% of the hotel amount", AQUA, AQUA, fs=10.4)
arrow(ax, (4.0, 4.78), (1.9, 4.12), BLUE, rad=0.1)
arrow(ax, (4.5, 4.78), (4.9, 4.12), ORANGE)
arrow(ax, (5.2, 4.78), (7.6, 4.12), AQUA, rad=-0.1)

# ---------------- 6. Who sees what ----------------
band(0.35, 2.4, "6 · WHO SEES WHAT")
box(ax, 0.55, 1.70, 2.75, 0.92, "Super Admin\nSees everything.\nThe only login.", INK, INK, fs=10.4)
box(ax, 3.6, 1.70, 2.75, 0.92, "Hotel\nSent a report file.\nNo login.", GREY, GREY, fs=10.4)
box(ax, 6.65, 1.70, 2.75, 0.92, "Niyojan\nSent a report file.\nNo login.", GREY, GREY, fs=10.4)

arrow(ax, (1.9, 3.26), (1.9, 2.62))
arrow(ax, (4.9, 3.26), (4.9, 2.62))
arrow(ax, (8.0, 3.26), (8.0, 2.62))

box(ax, 3.6, 0.52, 2.75, 0.86, "report_hours\nhours, approved, date", LIGHT, BLUE, INK, 10.0)
box(ax, 6.65, 0.52, 2.75, 0.86, "report_ids\nIDs and hours ONLY —\nno name, no amount", "#e6f7f2", AQUA, INK, 10.0)
arrow(ax, (4.9, 1.70), (4.9, 1.38))
arrow(ax, (8.0, 1.70), (8.0, 1.38))

box(ax, 0.55, 0.52, 2.75, 0.92, "Financial analysis\nAmounts · Reports\nCSV and PDF", INK, INK, fs=10.0)
arrow(ax, (1.9, 1.70), (1.9, 1.44))

ax.text(5.9, 12.15, "TVT-CRM — how an hour becomes money", ha="center", va="center",
        fontsize=19, color=INK, weight="bold")

plt.savefig("C:/Users/Drasti Shah/AppData/Local/Temp/claude/s/248484511193/scratchpad/doc/flow.png",
            dpi=230, bbox_inches="tight", facecolor="white")
print("flow.png written")
