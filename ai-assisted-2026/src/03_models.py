"""Model ladder for Venice sea level (Punta della Salute, 1983-2015).

  level(t) = astronomical tide(t)            harmonic analysis with nodal corrections
           + base(t)                         trailing 365-day mean of the non-tidal level
                                             (carries sea-level rise + subsidence, strictly causal)
           + seasonal(t)                     annual + semi-annual cycle (weather/heat, NOT gravity)
           + surge(t)                        response to pressure and wind over the Adriatic
           + error

Surge models compared (all trained on 1983-2009, tested on 2010-2015, as in 2020):
  ib        local inverse barometer only
  fir       free distributed-lag (finite impulse response) ridge regression, lags 0..120 h
  osc       grey-box: forced damped oscillators (2 seiche modes) + set-up low-pass
  osc+gbm   osc plus gradient boosting on what is left (non-linear / interaction terms)
  blackbox  gradient boosting on calendar + raw weather lags, no physics at all

Outputs: data/processed/punta_salute_components.csv.gz, results/*.json
"""
import json, sys, time
import numpy as np, pandas as pd, utide
from scipy.optimize import minimize
from sklearn.ensemble import HistGradientBoostingRegressor
from common import *

PROC.mkdir(exist_ok=True, parents=True); RES.mkdir(exist_ok=True, parents=True)
y = load_punta_salute()
W = load_weather().reindex(y.index)
tr = (y.index <= TRAIN_END); te = ~tr

# ---------------------------------------------------------------- 1. astronomical tide
ytr = y[tr].dropna()
coef = utide.solve(ytr.index, ytr.values, lat=LAT, method="ols", conf_int="none", trend=False, nodal=True, verbose=False)
keep = [n for n in coef.name if n not in NON_ASTRO]
def tide_at(index, constit=keep):
    r = utide.reconstruct(index, coef, constit=constit, verbose=False)
    return pd.Series(r.h - coef.mean, index=index)
tide = tide_at(y.index)
eta = (y - tide).rename("eta")                       # non-tidal level
const = pd.DataFrame({"name": coef.name, "amp_cm": coef.A, "phase_deg": coef.g,
                      "period_h": 1.0 / coef.aux.frq}).sort_values("amp_cm", ascending=False)
const.round(4).to_csv(RES / "tidal_constituents.csv", index=False)

# ---------------------------------------------------------------- 2. slow base + target
base = trailing_mean(eta)
target = (eta - base)
ok = target.notna()
S = seasonal_terms(y.index)

def center(F):                                       # same causal centering as the target
    return F - trailing_mean(F)

def fit_linear(X, t, mask, ridge=0.0):
    A = X[mask].values; b = t[mask].values
    G = A.T @ A + ridge * np.eye(A.shape[1])
    return np.linalg.solve(G, A.T @ b)

preds, info = {}, {}

# ---- M0: tide + base only (what a purely astronomical model can do, given the mean level)
preds["tide"] = tide + base

# ---- seasonal term alone
Xs = S.copy()
bs = fit_linear(Xs, target, ok & tr)
preds["tide+seasonal"] = tide + base + Xs.values @ bs

# ---- IB: local inverse barometer
Xib = pd.concat([center(W[["venice_gulf_p"]]), S], axis=1)
bib = fit_linear(Xib, target, ok & tr & Xib.notna().all(axis=1))
preds["ib"] = tide + base + Xib.values @ bib
info["ib_cm_per_hpa"] = float(bib[0])

# ---- FIR: free impulse responses, lags 0..120 h, ridge
LAGS = np.arange(0, 121)
Wc = center(W[FORCING]); scale = Wc[tr].std()
Wn = (Wc / scale).astype("float32")
def lagmat(idx0, idx1):
    blk = [Wn[c].shift(int(l)).values[idx0:idx1] for c in FORCING for l in LAGS]
    return np.column_stack(blk + [S.values[idx0:idx1].astype("float32")])
nf = len(FORCING) * len(LAGS) + 4
G = np.zeros((nf, nf)); g = np.zeros(nf); n = len(y); tv = target.values
okv = ok.values & tr
for i0 in range(0, n, 20000):
    X = lagmat(i0, min(n, i0 + 20000)); m = okv[i0:i0 + 20000] & ~np.isnan(X).any(axis=1)
    X = X[m].astype("float64"); G += X.T @ X; g += X.T @ tv[i0:i0 + 20000][m]
best = None
valmask = ok.values & (y.index >= "2005-01-01") & tr      # last 5 train years for the ridge choice (in-sample-ish, cheap)
for alpha in (30, 300, 3000, 30000):
    b = np.linalg.solve(G + alpha * np.eye(nf), g)
    p = np.concatenate([lagmat(i0, min(n, i0 + 20000)).astype("float64") @ b for i0 in range(0, n, 20000)])
    rm = np.sqrt(np.nanmean((p - tv)[valmask] ** 2))
    te_rm = np.sqrt(np.nanmean((p - tv)[ok.values & te] ** 2))
    print("fir alpha", alpha, "val", round(rm, 3), "(test", round(te_rm, 3), ")", flush=True)
    if best is None or rm < best[0]: best = (rm, alpha, b, p)
_, alpha, bfir, pfir = best
preds["fir"] = tide + base + pd.Series(pfir, index=y.index)
kern = {c: (bfir[i * len(LAGS):(i + 1) * len(LAGS)] / scale[c]).tolist() for i, c in enumerate(FORCING)}
json.dump({"lags_h": LAGS.tolist(), "alpha": alpha, "kernels": kern, "seasonal": bfir[-4:].tolist()}, open(RES / "fir_kernels.json", "w"))

# ---- OSC: grey-box damped oscillators
def osc_design(theta):
    T1, tau1, T2, tau2, taus = theta
    F = oscillator_features(W, T1, tau1, T2, tau2, taus)
    return pd.concat([center(F), S], axis=1)
def osc_loss(theta, ret=False):
    if not (15 < theta[0] < 30 and 5 < theta[1] < 400 and 8 < theta[2] < 14.5 and 3 < theta[3] < 300 and 1 < theta[4] < 200):
        return 1e9
    X = osc_design(theta); m = ok & tr & X.notna().all(axis=1)
    b = fit_linear(X, target, m, ridge=1e-6)
    p = X.values @ b
    if ret: return X, b, p
    return float(np.sqrt(np.nanmean((p - tv)[m.values] ** 2)))
t0 = time.time()
opt = min((minimize(osc_loss, x0=x0, method="Nelder-Mead", options={"xatol": 0.05, "fatol": 1e-4, "maxiter": 250})
           for x0 in ([21.3, 80, 10.8, 50, 12], [22.0, 60, 11.5, 30, 40], [20.5, 120, 10.0, 80, 100])), key=lambda o: o.fun)
theta = opt.x; print("osc theta", theta.round(2), "train rmse", round(opt.fun, 3), "in", round(time.time() - t0), "s", flush=True)
Xo, bo, po = osc_loss(theta, ret=True)
preds["osc"] = tide + base + pd.Series(po, index=y.index)
info["osc"] = {"T1_h": theta[0], "decay1_h": theta[1], "T2_h": theta[2], "decay2_h": theta[3], "setup_tau_h": theta[4],
               "coef": dict(zip(Xo.columns, bo.tolist()))}

# ---- OSC + GBM on the remainder
def gbm_features():
    F = pd.DataFrame(index=y.index)
    F["osc"] = po; F["tide"] = tide; F["dtide"] = tide.diff(); F["base"] = base
    for c in ["venice_gulf_p", "ionian_p", "venice_gulf_tx", "venice_gulf_ty", "mid_tx", "mid_ty", "south_tx", "south_ty", "otranto_ty"]:
        for l in (0, 3, 6, 12, 24):
            F[f"{c}_l{l}"] = Wc[c].shift(l)
    F["dp3"] = W["venice_gulf_p"].diff(3)
    F["wind_ne"] = np.hypot(W["venice_gulf_u"], W["venice_gulf_v"])
    F = pd.concat([F, S], axis=1)
    return F
Fg = gbm_features(); rem = target - po
mg = ok & tr & Fg.notna().all(axis=1) & rem.notna()
gbm = HistGradientBoostingRegressor(max_iter=300, learning_rate=0.05, max_leaf_nodes=31, l2_regularization=1.0,
                                    min_samples_leaf=200, random_state=0).fit(Fg[mg], rem[mg])
pg = pd.Series(np.where(Fg.notna().all(axis=1), gbm.predict(Fg.fillna(0)), np.nan), index=y.index)
preds["osc+gbm"] = preds["osc"] + pg

# ---- black box: no physics structure at all (calendar + raw weather lags -> level)
B = pd.DataFrame(index=y.index)
B["hour"] = y.index.hour; B["doy"] = y.index.dayofyear; B["year_frac"] = y.index.year + y.index.dayofyear / 366
syn = 29.530588853 * 24; B["moon_age_h"] = ((y.index - pd.Timestamp("2000-01-06 18:14")) / pd.Timedelta(hours=1)) % syn
for c in FORCING:
    for l in (0, 3, 6, 12, 24, 48):
        B[f"{c}_l{l}"] = W[c].shift(l)
mb = tr & y.notna() & B.notna().all(axis=1)
bb = HistGradientBoostingRegressor(max_iter=500, learning_rate=0.08, max_leaf_nodes=63, min_samples_leaf=100, random_state=0).fit(B[mb], y[mb])
preds["blackbox"] = pd.Series(np.where(B.notna().all(axis=1), bb.predict(B.fillna(0)), np.nan), index=y.index)

# ---------------------------------------------------------------- 3. scores
rows = []
for name, p in preds.items():
    for split, m in (("train", tr), ("test", te)):
        mm = m & ok.values
        r = metrics(y[mm], p[mm]); r.update(model=name, split=split)
        for thr in (110, 140):
            ev = event_scores(y[mm], p[mm], thr); r.update({f"ev{thr}_{k}": v for k, v in ev.items() if k != "thr"})
        rows.append(r)
sc = pd.DataFrame(rows).set_index(["model", "split"])
sc.to_csv(RES / "scores_punta_salute.csv")
print(sc[["rmse", "mae", "r2", "ev110_events", "ev110_hits", "ev110_false_alarms", "ev110_csi", "ev110_peak_bias"]].round(3).to_string())
json.dump(info, open(RES / "model_info.json", "w"), indent=1)

out = pd.DataFrame({"obs": y, "tide": tide, "base": base, "seasonal": Xo[S.columns].values @ bo[-4:],
                    "surge_osc": po - Xo[S.columns].values @ bo[-4:], "gbm_extra": pg, "pred_fir": preds["fir"],
                    "pred_osc": preds["osc"], "pred_hybrid": preds["osc+gbm"], "pred_ib": preds["ib"], "pred_blackbox": preds["blackbox"]})
out.round(2).to_csv(PROC / "punta_salute_components.csv.gz", index_label="time_utc")
import pickle; pickle.dump({"coef": coef, "keep": keep, "theta": theta, "bo": bo, "cols": list(Xo.columns), "gbm": gbm, "gbm_cols": list(Fg.columns),
                            "scale": scale, "bfir": bfir, "alpha": alpha}, open(PROC / "models.pkl", "wb"))
