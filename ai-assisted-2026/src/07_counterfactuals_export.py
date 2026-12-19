"""Causal questions + export of everything the web presentation needs.

  1. How many acqua alta events are owed to the rise of mean level?   (shift-the-base counterfactual)
  2. How much of that rise is Venice sinking vs the sea rising?         (difference-in-differences vs Trieste)
  3. What did each driver put into the big storms?                      (additive do() on the fitted model)
  4. What does MOSE change?                                             (lagoon vs sea counts, closures)
  5. How fast does skill decay if you also know the gauge L hours ago?  (error persistence)

Outputs: results/causal_summary.json and docs/2026/data/*.json
"""
import json, pickle
import numpy as np, pandas as pd, utide
from scipy.signal import find_peaks
from common import *

WEB = ROOT.parent / "docs" / "2026" / "data"; WEB.mkdir(parents=True, exist_ok=True)
def clean(o):
    if isinstance(o, dict): return {k: clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)): return [clean(v) for v in o]
    if isinstance(o, (float, np.floating)): return None if not np.isfinite(o) else float(o)
    if isinstance(o, np.integer): return int(o)
    return o
def dump(name, obj): json.dump(clean(obj), open(WEB / name, "w"), separators=(",", ":"), allow_nan=False)
def r1(a, nd=1): return [None if (x is None or not np.isfinite(x)) else round(float(x), nd) for x in a]

ps = pd.read_csv(PROC / "punta_salute_components.csv.gz", parse_dates=["time_utc"]).set_index("time_utc")
ps = ps.join(pd.read_csv(PROC / "punta_salute_surge_split.csv.gz", parse_dates=["time_utc"]).set_index("time_utc"))
li = pd.read_csv(PROC / "lido_components.csv.gz", parse_dates=["time_utc"]).set_index("time_utc")
M = pickle.load(open(PROC / "models.pkl", "rb")); phys = json.load(open(RES / "model_physics.json"))
summary = {}

# ------------------------------------------------------------------ 1. shift-the-base counterfactual
def high_waters(s):
    v = s.interpolate(limit=3).values
    idx, _ = find_peaks(np.nan_to_num(v, nan=-999), distance=8, prominence=5)
    return pd.Series(v[idx], index=s.index[idx])
hw = high_waters(ps.obs); hw_base = ps.base.reindex(hw.index)
ok = hw_base.notna(); hw, hw_base = hw[ok], hw_base[ok]
excess = hw - hw_base                                   # height of each high water above the running mean level
years = sorted(set(hw.index.year)); nyr = len(years)
ev = pd.read_csv(PROC / "events_per_year.csv").set_index("year")
mine = (hw >= 110).groupby(hw.index.year).sum()
chk = pd.DataFrame({"mine": mine, "ispra": ev.ge110_lagoon}).dropna()
print("events >=110 per year, mine vs ISPRA: corr", chk.corr().iloc[0, 1].round(3), "totals", chk.sum().to_dict())
base_8392 = float(ps.base["1984":"1992"].mean())
cf = {}
for lab, sel in (("1984-1999", slice("1984", "1999")), ("2000-2009", slice("2000", "2009")), ("2010-2015", slice("2010", "2015"))):
    h, e, b = hw[sel], excess[sel], hw_base[sel]
    cf[lab] = {"years": len(set(h.index.year)), "mean_level_cm": float(b.mean()),
               "observed_ge110": int((h >= 110).sum()),
               "if_mean_level_of_1984_1992": int((e + base_8392 >= 110).sum()),
               "if_mean_level_of_1897_datum": int((e >= 110).sum()),
               "observed_ge140": int((h >= 140).sum()), "ge140_if_1897_datum": int((e >= 140).sum())}
summary["mean_level_counterfactual"] = cf
print(json.dumps(cf, indent=1))
hist, edges = np.histogram(excess.values, bins=np.arange(-20, 181, 1))
dump("timemachine.json", {"bin0": -20, "counts": hist.tolist(), "years": nyr, "period": f"{years[0]}-{years[-1]}",
                          "n_high_waters": int(len(excess)),
                          "annual_mean": pd.read_csv(PROC / "annual_mean_level.csv").values.tolist(),
                          "events_per_year": ev.reset_index().where(ev.reset_index().notna(), None).values.tolist(),
                          "flooded_pct": [[90, 1.84], [100, 5.17], [110, 14.05], [120, 28.76], [130, 43.16], [140, 54.40], [150, 62.99],
                                          [160, 69.44], [170, 74.21], [180, 78.12], [190, 82.40], [200, 86.40]]})

# ------------------------------------------------------------------ 2. Venice vs Trieste: difference-in-differences
am = pd.read_csv(PROC / "annual_mean_level.csv").set_index("year")["mean_level_cm_zmps"]
mm = pd.read_csv(PROC / "msl_monthly.csv")
mm["year"] = np.floor(mm.decimal_year).astype(int)
tri = mm.groupby("year").trieste_154.agg(["mean", "count"]); tri = (tri["mean"].where(tri["count"] >= 11) / 10.0)
d = pd.DataFrame({"venice": am, "trieste": tri}).dropna()
ref = d.loc[1890:1925].mean(); d = d - ref                         # both relative to their 1890-1925 mean
d["diff"] = d.venice - d.trieste
pre, post = d.loc[1890:1930, "diff"].mean(), d.loc[1975:2015, "diff"].mean()
tr_ven = np.polyfit(d.loc[1993:2024].index, d.loc[1993:2024, "venice"], 1)[0] * 10
tr_tri = np.polyfit(d.loc[1993:2024].index, d.loc[1993:2024, "trieste"], 1)[0] * 10
tr_all_ven = np.polyfit(d.index, d.venice, 1)[0] * 10; tr_all_tri = np.polyfit(d.index, d.trieste, 1)[0] * 10
summary["venice_vs_trieste"] = {"extra_sinking_of_venice_cm (1975-2015 vs 1890-1930)": float(post - pre),
                                "trend_mm_per_yr_full_record": {"venice": float(tr_all_ven), "trieste": float(tr_all_tri)},
                                "trend_mm_per_yr_1993_2024": {"venice": float(tr_ven), "trieste": float(tr_tri)},
                                "venice_rise_1890s_to_2015_2024_cm": float(d.loc[2015:2024, "venice"].mean()),
                                "trieste_rise_same_cm": float(d.loc[2015:2024, "trieste"].mean())}
print(json.dumps(summary["venice_vs_trieste"], indent=1))
dump("sealevel.json", {"years": d.index.tolist(), "venice": r1(d.venice), "trieste": r1(d.trieste), "diff": r1(d["diff"]),
                       "venice_all": [[int(y), float(v)] for y, v in am.items()], "did_cm": round(float(post - pre), 1)})

# ------------------------------------------------------------------ 3. storms: additive decomposition
EVENTS = [("1986-02-01", "ps"), ("2008-12-01", "ps"), ("2012-11-11", "ps"), ("2018-10-29", "lido"), ("2019-11-12", "lido"), ("2022-11-22", "lido")]
fields = json.load(open(PROC / "event_fields.json")); evs = {}
for day, src in EVENTS:
    D = ps if src == "ps" else li
    t0 = pd.Timestamp(day) - pd.Timedelta(days=3); w = D[t0: t0 + pd.Timedelta(hours=143)]
    pred = w.pred_osc if src == "ps" else w.pred
    surge_w = w.surge_wind; surge_p = w.surge_pressure
    f = fields["events"][day]; step = 2
    pk = w.obs.idxmax()
    evs[day] = {"label": f["label"], "gauge": "Punta della Salute (lagoon)" if src == "ps" else "Lido Diga Sud (sea side), shifted to the ZMPS datum",
                "t0": str(t0) + "Z", "obs": r1(w.obs), "tide": r1(w.tide), "base": r1(w.base), "seasonal": r1(w.seasonal),
                "wind": r1(surge_w), "pressure": r1(surge_p), "pred": r1(pred), "peak_hour": int((pk - t0) / pd.Timedelta(hours=1)),
                "field_step_h": step, "u": f["u"][::step], "v": f["v"][::step], "p": f["p"][::step]}
    i = pk; comp = {"tide": w.tide[i], "mean level (relative sea-level rise since 1897)": w.base[i], "seasonal cycle": w.seasonal[i],
                    "wind": surge_w[i], "pressure": surge_p[i], "unexplained": w.obs[i] - pred[i]}
    summary.setdefault("storm_peaks", {})[day] = {"observed_cm": float(w.obs[i]), "when_utc": str(i), **{k: round(float(v), 1) for k, v in comp.items()}}
dump("events.json", {"lats": fields["lats"], "lons": fields["lons"], "events": evs})
print(json.dumps(summary["storm_peaks"], indent=1))

# ------------------------------------------------------------------ 4. MOSE
mose = pd.read_csv(PROC / "mose_closures.csv")
by = mose.groupby(mose.date.str[:4]).size()
summary["mose"] = {"closures_total": int(len(mose)), "first": mose.date.min(), "last": mose.date.max(), "per_year": by.to_dict(),
                   "sea_side_max_cm": float(mose[["max_piattaforma_cm", "max_lido_cm", "max_malamocco_cm", "max_chioggia_cm"]].max().max()),
                   "lagoon_vs_sea_ge110": ev.loc[2020:2025, ["ge110_lagoon", "ge110_open_sea"]].astype(int).to_dict("index")}
dump("mose.json", {"closures": mose[["date", "barriers", "duration_h", "max_piattaforma_cm", "max_lido_cm"]].where(mose.notna(), None).values.tolist(),
                   "per_year": {k: int(v) for k, v in by.items()},
                   "lagoon_vs_sea": [[int(y), int(r.ge110_lagoon), int(r.ge110_open_sea)] for y, r in ev.loc[2020:2025].iterrows()]})

# ------------------------------------------------------------------ 5. error persistence (what a gauge-aware forecast gains)
err = (li.pred - li.obs)["2016":]
lead = {}
for L in (1, 3, 6, 12, 24, 48):
    rho = err.autocorr(L); e2 = err - rho * err.shift(L)
    lead[L] = {"error_autocorrelation": float(rho), "rmse_cm_after_correction": float(np.sqrt((e2 ** 2).mean()))}
summary["gauge_aware_correction_lido_2016_2025"] = lead
print({k: round(v["rmse_cm_after_correction"], 2) for k, v in lead.items()})

# ------------------------------------------------------------------ scoreboard + physics for the web
sp = pd.read_csv(RES / "scores_punta_salute.csv"); sl = pd.read_csv(RES / "scores_lido.csv")
def row(df, model, split):
    r = df[(df.model == model) & (df.split == split)].iloc[0]
    return {"rmse": round(r.rmse, 2), "mae": round(r.mae, 2), "r2": round(r.r2, 3), "events": int(r.ev110_events), "hits": int(r.ev110_hits),
            "false_alarms": int(r.ev110_false_alarms), "peak_bias": None if pd.isna(r.ev110_peak_bias) else round(r.ev110_peak_bias, 1)}
names = [("tide", "Astronomical tide only", "Harmonic analysis, 2020-equivalent"), ("ib", "+ local air pressure", "Inverse barometer"),
         ("blackbox", "Black-box ML", "Boosted trees, calendar + raw weather"),
         ("fir", "+ free response to wind and pressure", "Ridge regression, 2,666 lag weights"),
         ("osc", "Grey box: forced damped oscillators", "5 time scales + 136 amplitudes"),
         ("osc+gbm", "Grey box + ML on the remainder", "Gradient boosting on what physics left")]
board = [{"key": k, "name": n, "note": note, "train": row(sp, k, "train"), "test": row(sp, k, "test")} for k, n, note in names]
ext = {"tide": row(sl, "tide", "2016-2025"), "osc": row(sl, "osc (frozen, trained at Punta Salute 1983-2009)", "2016-2025")}
summary["scores"] = {"punta_salute": {b["key"]: {"train": b["train"], "test": b["test"]} for b in board}, "lido_2016_2025": ext}

# FIR vs oscillator answering the same question: 24 h of 15 m/s sirocco over the whole basin, then calm
fk = json.load(open(RES / "fir_kernels.json")); n = 24 * 8; t = np.arange(n); on = (t >= 24) & (t < 48)
spd = 15.0; u, v = -spd * np.sin(np.deg2rad(135)), -spd * np.cos(np.deg2rad(135)); fir = np.zeros(n)
for p in ["venice_gulf", "north", "mid", "south", "otranto"]:
    for c, val in (("tx", spd * u), ("ty", spd * v), ("cx", spd * spd * u), ("cy", spd * spd * v)):
        fir += np.convolve(on * val, np.array(fk["kernels"][f"{p}_{c}"]))[:n]
osc = np.array(phys["sirocco_pulse_response"]["cm"])[:n]
# impulse responses of the grey-box model to one hour of basin-wide south-easterly wind, split into the
# quadratic (|U|U) and cubic (|U|^2 U) forcing terms, so the browser can convolve any wind history
W0 = load_weather().iloc[:1]; cols = M["cols"]; bcoef = dict(zip(cols, M["bo"])); nk = 24 * 10; kern = {}
dx, dy = -np.sin(np.deg2rad(135)), -np.cos(np.deg2rad(135))
for kind, (cx, cy) in (("q", ("tx", "ty")), ("c", ("cx", "cy"))):
    Wi = pd.DataFrame(0.0, index=pd.RangeIndex(nk), columns=W0.columns)
    for p in ["venice_gulf", "north", "mid", "south", "otranto"]:
        Wi.loc[0, f"{p}_{cx}"], Wi.loc[0, f"{p}_{cy}"] = dx, dy
    Fi = oscillator_features(Wi, *M["theta"])
    kern[kind] = [round(float(x), 5) for x in sum(Fi[c] * bcoef[c] for c in cols if "|" in c)]
const = pd.read_csv(RES / "tidal_constituents.csv")
dump("model.json", {"board": board, "external": ext, "prophet2020": {"r2_test": 0.687, "rmse_test": 15.72, "r2_train": 0.744, "rmse_train": 14.62},
                    "physics": {k: phys[k] for k in ("T1_h", "decay1_h", "T2_h", "decay2_h", "setup_tau_h", "steady_wind_setup", "static_pressure_gain_cm_per_hpa")},
                    "pulse": {"hours": (t - 24).tolist(), "osc": r1(osc), "fir": r1(fir)}, "kern": kern,
                    "ib_naive": json.load(open(RES / "model_info.json"))["ib_cm_per_hpa"], "lead": lead,
                    "constituents": const[~const.name.isin(NON_ASTRO)].head(8).round(3).values.tolist(),
                    "seasonal_amp_cm": const[const.name.isin(NON_ASTRO)].round(2).values.tolist()})

# a week of data for the opening comparison (tide-only vs full model), a stormy week in the 2010-2015 test set
wk = ps["2012-10-25":"2012-11-14"]
dump("week.json", {"t0": str(wk.index[0]) + "Z", "obs": r1(wk.obs), "tide": r1(wk.tide + wk.base), "pred": r1(wk.pred_osc)})

# bathymetry for the 3-D basin (ETOPO1, 0.1 degree)
b = pd.read_csv(RAW / "etopo1_adriatic.csv", skiprows=[1]); b["latitude"] = b.latitude.round(2); b["longitude"] = b.longitude.round(2)
g = b.pivot(index="latitude", columns="longitude", values="altitude").iloc[::2, ::2]
dump("bathy.json", {"lats": g.index.tolist(), "lons": g.columns.tolist(), "z": g.values.astype(int).tolist()})

# astronomical tide for the landing page clock (hourly, UTC, cm about mean level)
idx = pd.date_range("2026-12-01", "2029-01-01", freq="h")
tide = utide.reconstruct(idx, M["coef"], constit=M["keep"], verbose=False).h - M["coef"].mean
dump("tide_now.json", {"t0": "2026-12-01T00:00Z", "mean_level_cm": 37, "cm": np.round(tide).astype(int).tolist()})
json.dump(summary, open(RES / "causal_summary.json", "w"), indent=1)
import os; print({f: os.path.getsize(WEB / f) // 1024 for f in os.listdir(WEB)})
