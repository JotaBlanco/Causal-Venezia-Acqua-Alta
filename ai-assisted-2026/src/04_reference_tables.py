"""Tidy the small public reference tables into data/processed/:

  mose_closures.csv      every MOSE barrier raising since 3 Oct 2020 (Autorita per la Laguna)
  annual_mean_level.csv  annual mean sea level at Punta della Salute 1872-2025 (ISPRA), cm ZMPS
  events_per_year.csv    tides >=80 and >=110 cm per year, lagoon vs open sea (ISPRA)
  msl_monthly.csv        PSMSL monthly means: Venice (168 + 2100) and Trieste (154), mm RLR
"""
import re
import numpy as np, pandas as pd
from common import RAW, PROC

PROC.mkdir(exist_ok=True, parents=True)

# ---- MOSE closures
rows = []
for t in pd.read_html(RAW / "mose_closures_autoritalaguna.html"):
    t.columns = [str(c).strip().rstrip(".") for c in t.columns]
    if "CODICE" not in t.columns:
        continue
    for _, r in t.iterrows():
        m = re.match(r"(\d{2})\.(\d{2})\.(\d{4})", str(r["DATA"]))
        if not m:
            continue
        mx = dict((k.strip().lower(), int(v)) for v, k in re.findall(r"(\d+)\s*cm\s*([A-Za-z ]+?)(?=\s*\d+\s*cm|$)", str(r["MASSIMO IN MARE (ZMPS)"])))
        dur = re.findall(r"(\d{1,3}):(\d{2})\s*([A-Za-z]+)", str(r["DURATA CHIUSURA*"]))
        dmax = max([int(h) + int(mi) / 60 for h, mi, _ in dur], default=np.nan)
        rows.append(dict(n=r["N"], code=r["CODICE"], date=f"{m.group(3)}-{m.group(2)}-{m.group(1)}",
                         barriers=r["BARRIERE CHIUSE"], duration_h=round(dmax, 2),
                         max_piattaforma_cm=next((v for k, v in mx.items() if "piattaforma" in k), np.nan),
                         max_lido_cm=next((v for k, v in mx.items() if "lido" in k), np.nan),
                         max_malamocco_cm=next((v for k, v in mx.items() if "malamocco" in k), np.nan),
                         max_chioggia_cm=next((v for k, v in mx.items() if "chioggia" in k), np.nan)))
mose = pd.DataFrame(rows).sort_values("date").reset_index(drop=True)
mose.to_csv(PROC / "mose_closures.csv", index=False)
print("MOSE closures:", len(mose), mose.date.min(), "->", mose.date.max())
print(mose.groupby(mose.date.str[:4]).size().to_string())

# ---- ISPRA annual mean sea level (decade x year grid)
x = pd.read_excel(RAW / "ispra_annual_mean_sea_level.xlsx", header=None)
recs = []
for _, r in x.iloc[2:18].iterrows():
    for k in range(10):
        v = pd.to_numeric(r[k + 1], errors="coerce")
        if pd.notna(v):
            recs.append((int(r[0]) + k, float(v)))
pd.DataFrame(recs, columns=["year", "mean_level_cm_zmps"]).to_csv(PROC / "annual_mean_level.csv", index=False)

# ---- ISPRA event counts
e110 = pd.read_excel(RAW / "ispra_events_ge110.xls", header=None).iloc[2:]
e80 = pd.read_excel(RAW / "ispra_events_ge80.xls", header=None).iloc[2:]
ev = pd.DataFrame({"year": e110[0].astype(int).values, "ge110_lagoon": pd.to_numeric(e110[1], errors="coerce").values,
                   "ge110_open_sea": pd.to_numeric(e110[2], errors="coerce").values}).merge(
     pd.DataFrame({"year": e80[0].astype(int).values, "ge80_lagoon": pd.to_numeric(e80[1], errors="coerce").values}), on="year", how="outer")
ev.to_csv(PROC / "events_per_year.csv", index=False)

# ---- PSMSL monthly
def psmsl(i):
    d = pd.read_csv(RAW / f"psmsl_{i}_monthly.rlrdata", sep=";", header=None, names=["t", "mm", "miss", "flag"])
    d["mm"] = d["mm"].where(d["mm"] > -9999)
    return d.set_index(d["t"].round(4))["mm"]
m = pd.DataFrame({"venice_168": psmsl(168), "venice_lido_2100": psmsl(2100), "trieste_154": psmsl(154)})
m.to_csv(PROC / "msl_monthly.csv", index_label="decimal_year")
print(ev.tail(7).to_string()); print(len(recs), "annual means")
