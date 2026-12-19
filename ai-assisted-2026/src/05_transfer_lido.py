"""External test: take the surge model trained on Punta della Salute 1983-2009 and apply it,
with frozen weights, to a different gauge and a different decade: Lido Diga Sud (sea side
of the MOSE barriers), 2016-2025.  Includes 29 Oct 2018, 12 Nov 2019 and 22 Nov 2022.

Only two things are fitted on the new site, both on 2010-2015 (before the test window):
its own tidal constants and the datum offset to ZMPS.
Outputs: data/processed/lido_components.csv.gz, results/scores_lido.csv, results/model_physics.json
"""
import json, pickle
import numpy as np, pandas as pd, utide
from common import *

M = pickle.load(open(PROC / "models.pkl", "rb"))
theta, bo, cols = M["theta"], M["bo"], M["cols"]
ps = pd.read_csv(PROC / "punta_salute_components.csv.gz", parse_dates=["time_utc"]).set_index("time_utc")

# ---- load (glitch removal happens in common.load_lido)
lido, lido_max = load_lido()
fit = lido["2010":"2015"].dropna()
coef = utide.solve(fit.index, fit.values, lat=LAT, method="ols", conf_int="none", trend=False, nodal=True, verbose=False)
keep = [n for n in coef.name if n not in NON_ASTRO]
tide = pd.Series(utide.reconstruct(lido.index, coef, constit=keep, verbose=False).h - coef.mean, index=lido.index)
eta = lido - tide
bad = (eta - eta.rolling(49, center=True, min_periods=12).median()).abs() > 90       # physically impossible non-tidal level
print("QC: extra flagged", int(bad.sum()), "of", int(lido.notna().sum()), "hours")
lido = lido.where(~bad); eta = eta.where(~bad)

# ---- datum offset to ZMPS from the 2010-2015 overlap with Punta della Salute (daily means)
j = pd.concat([ps.obs.resample("1D").mean(), lido.resample("1D").mean()], axis=1).dropna()
offset = float((j.iloc[:, 0] - j.iloc[:, 1]).median())
print("datum offset Punta Salute - Lido:", round(offset, 2), "cm")
lido += offset; eta += offset

# ---- frozen surge model
W = load_weather().reindex(lido.index)
F = oscillator_features(W, *theta)
X = pd.concat([F - trailing_mean(F), seasonal_terms(lido.index)], axis=1)[cols]
contrib = X * bo                                                  # additive contributions, cm
seasonal = contrib[[c for c in cols if "|" not in c]].sum(axis=1)
surge = contrib[[c for c in cols if "|" in c]].sum(axis=1)
base = trailing_mean(eta)
pred = tide + base + seasonal + surge

test = (lido.index >= "2016-01-01")
rows = []
for name, p in (("tide", tide + base), ("osc (frozen, trained at Punta Salute 1983-2009)", pred)):
    for split, m in (("2010-2015", ~test), ("2016-2025", test)):
        mm = m & lido.notna().values & p.notna().values
        r = metrics(lido[mm], p[mm]); r.update(model=name, split=split)
        for thr in (110, 140):
            r.update({f"ev{thr}_{k}": v for k, v in event_scores(lido[mm], p[mm], thr).items() if k != "thr"})
        rows.append(r)
sc = pd.DataFrame(rows).set_index(["model", "split"]); sc.to_csv(RES / "scores_lido.csv")
print(sc[["rmse", "mae", "r2", "ev110_events", "ev110_hits", "ev110_false_alarms", "ev110_peak_bias", "ev140_events", "ev140_hits"]].round(2).to_string())

def group(pattern):
    return contrib[[c for c in cols if "|" in c and pattern(c)]].sum(axis=1)
out = pd.DataFrame({"obs": lido, "obs_hour_max": lido_max + offset, "tide": tide, "base": base, "seasonal": seasonal, "surge": surge,
                    "surge_pressure": group(lambda c: c.split("|")[0].endswith("_p")),
                    "surge_wind": group(lambda c: not c.split("|")[0].endswith("_p")),
                    "surge_direct": group(lambda c: c.endswith("now") or c.endswith("setup")),
                    "surge_seiche": group(lambda c: "|m" in c), "pred": pred})
out.round(2).to_csv(PROC / "lido_components.csv.gz", index_label="time_utc")

# same decomposition for Punta della Salute (training site), for the event replays before 2016
Wp = load_weather().reindex(ps.index); Fp = oscillator_features(Wp, *theta)
Xp = pd.concat([Fp - trailing_mean(Fp), seasonal_terms(ps.index)], axis=1)[cols]; cp = Xp * bo
g = lambda pat: cp[[c for c in cols if "|" in c and pat(c)]].sum(axis=1)
pd.DataFrame({"surge_pressure": g(lambda c: c.split("|")[0].endswith("_p")), "surge_wind": g(lambda c: not c.split("|")[0].endswith("_p")),
              "surge_direct": g(lambda c: c.endswith("now") or c.endswith("setup")), "surge_seiche": g(lambda c: "|m" in c)}
             ).round(2).to_csv(PROC / "punta_salute_surge_split.csv.gz", index_label="time_utc")

# ---- what did the model learn?  static (DC) gains and step responses of the fitted system
def dc(T, tau):
    r, w = np.exp(-1 / tau), 2 * np.pi / T; den = 1 - 2 * r * np.cos(w) + r * r
    return (1 - r * np.cos(w)) * (1 - r) / den, r * np.sin(w) * (1 - r) / den
g1c, g1s = dc(theta[0], theta[1]); g2c, g2s = dc(theta[2], theta[3])
b = dict(zip(cols, bo))
def static_gain(f):
    return b[f + "|now"] + b[f + "|setup"] + b[f + "|m1c"] * g1c + b[f + "|m1s"] * g1s + b[f + "|m2c"] * g2c + b[f + "|m2s"] * g2s
phys = {"T1_h": theta[0], "decay1_h": theta[1], "T2_h": theta[2], "decay2_h": theta[3], "setup_tau_h": theta[4],
        "datum_offset_lido_cm": offset,
        "static_pressure_gain_cm_per_hpa": {"local (Gulf of Venice)": static_gain("venice_gulf_p"), "remote (Ionian)": static_gain("ionian_p"),
                                            "uniform over both": static_gain("venice_gulf_p") + static_gain("ionian_p")}}
# direction of steady wind that piles up most water, per point (quadratic term, 10 m/s wind)
dirs = {}
for p in ["venice_gulf", "north", "mid", "south", "otranto"]:
    gx, gy = static_gain(p + "_tx") + 10 * static_gain(p + "_cx"), static_gain(p + "_ty") + 10 * static_gain(p + "_cy")
    toward = (np.degrees(np.arctan2(gx, gy)) + 360) % 360
    dirs[p] = {"setup_cm_for_10ms_best_direction": float(np.hypot(gx, gy) * 100), "wind_from_deg": float((toward + 180) % 360)}
phys["steady_wind_setup"] = dirs
# response to a 24 h, 15 m/s south-easterly (sirocco) blowing over the whole basin, then calm
n = 24 * 12; t = np.arange(n); Wsim = pd.DataFrame(0.0, index=pd.RangeIndex(n), columns=W.columns)
sp = 15.0; u, v = -sp * np.sin(np.deg2rad(135)), -sp * np.cos(np.deg2rad(135))
on = (t >= 24) & (t < 48)
for p in ["venice_gulf", "north", "mid", "south", "otranto"]:
    Wsim.loc[on, p + "_tx"], Wsim.loc[on, p + "_ty"] = sp * u, sp * v
    Wsim.loc[on, p + "_cx"], Wsim.loc[on, p + "_cy"] = sp * sp * u, sp * sp * v
Fs = oscillator_features(Wsim, *theta)
resp = (Fs[[c for c in cols if "|" in c]] * np.array([b[c] for c in cols if "|" in c])).sum(axis=1)
phys["sirocco_pulse_response"] = {"hours": (t - 24).tolist(), "cm": resp.round(2).tolist()}
json.dump(phys, open(RES / "model_physics.json", "w"), indent=1)
print(json.dumps({k: v for k, v in phys.items() if k != "sirocco_pulse_response"}, indent=1))
print("sirocco pulse: max", resp.max().round(1), "at h", int(resp.idxmax()) - 24, "| after stop: ", resp.iloc[48:120:6].round(1).tolist())
for d0 in ("2018-10-29", "2019-11-12", "2022-11-22"):
    w = out[d0:d0]; i = w.obs.idxmax(); print(d0, "peak obs", w.obs.max(), "at", i, "| pred", round(w.pred[i], 1), "max pred", round(w.pred.max(), 1), w.loc[i, ["tide", "base", "seasonal", "surge_pressure", "surge_wind", "surge_seiche"]].round(1).to_dict())
