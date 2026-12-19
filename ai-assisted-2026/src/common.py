"""Shared loaders and physics-shaped feature builders for the Venice study."""
import pathlib, warnings
import numpy as np, pandas as pd
from scipy.signal import lfilter

warnings.filterwarnings("ignore")
ROOT = pathlib.Path(__file__).resolve().parents[1]
RAW, PROC, RES = ROOT / "data" / "raw", ROOT / "data" / "processed", ROOT / "results"
ORIG_CSV = ROOT.parent / "data" / "venezia" / "venezia.csv"      # the untouched 2020 dataset
POINTS = ["venice_gulf", "north", "mid", "south", "otranto", "ionian"]
LAT = 45.43
TRAIN_END, TEST_END = "2009-12-31 23:00", "2015-12-31 23:00"     # same split as the 2020 study
# Constituents that are NOT gravitational in practice: the annual / semi-annual "tides"
# SA and SSA are almost entirely weather + ocean heat (seasonal cycle), so they are kept
# out of the astronomical model and handled as an explicit seasonal term instead.
NON_ASTRO = {"SA", "SSA"}


def load_punta_salute(utc_offset_h=1):
    """Hourly level at Punta della Salute, cm above ZMPS (1897 datum), index in UTC.
    The CPSM archive is in local standard time (UTC+1) all year round."""
    s = pd.read_csv(ORIG_CSV, parse_dates=["datetime"]).set_index("datetime")["level"].astype(float)
    s = s[~s.index.duplicated()].asfreq("h")
    s.index = s.index - pd.Timedelta(hours=utc_offset_h)
    return s.rename("level_cm")


def load_lido():
    """Hourly sea-side level at Lido Diga Sud (IOC VE19), cm on the station datum, UTC.

    Quality control uses the 10-minute series, because real storm peaks can be as sharp as
    sensor glitches at hourly resolution (12 Nov 2019 fell 75 cm in one hour).  A glitch is
    a jump of more than 45 cm between consecutive 10-minute medians, or a value frozen for
    90 minutes; the hours around it are dropped."""
    d = pd.read_csv(RAW / "lido_ve19_hourly.csv.gz", parse_dates=["time_utc"]).set_index("time_utc")
    d = d[~d.index.duplicated()].asfreq("h")
    m = pd.read_csv(RAW / "lido_ve19_10min.csv.gz", parse_dates=["time_utc"]).set_index("time_utc")["level_m"]
    m = m[~m.index.duplicated()].asfreq("10min")
    step = m.diff().abs()
    frozen = (m.diff().abs() < 1e-9).rolling(9).sum() >= 9
    glitch = ((step > 0.45) | frozen).astype(float)
    bad = glitch.rolling(19, center=True, min_periods=1).max().resample("1h").max().reindex(d.index).fillna(0) > 0
    bad |= bad.shift(1, fill_value=False) | bad.shift(-1, fill_value=False)
    good = (d["n"] >= 30) & ~bad
    s = d["level_m"].where(good) * 100.0
    return s.rename("level_cm"), (d["max_m"].where(good) * 100.0).rename("max_cm")


def load_weather():
    """ERA5 forcing: pressure anomaly (hPa) and quadratic wind 'pseudo-stress' |U|U (m2/s2)
    at six points along the Adriatic axis, plus the cubic term |U|^2 U.  x = towards east, y = towards north."""
    out = {}
    for p in POINTS:
        w = pd.read_csv(RAW / f"era5_{p}.csv.gz", parse_dates=["time"]).set_index("time")
        d = np.deg2rad(w.wind_dir_deg)                 # meteorological: direction the wind comes FROM
        u, v = -w.wind_ms * np.sin(d), -w.wind_ms * np.cos(d)
        out[f"{p}_p"] = w.mslp_hpa - 1013.25
        out[f"{p}_tx"] = w.wind_ms * u
        out[f"{p}_ty"] = w.wind_ms * v
        out[f"{p}_cx"], out[f"{p}_cy"] = w.wind_ms ** 2 * u, w.wind_ms ** 2 * v   # |U|^2 U: drag coefficient grows with wind speed
        out[f"{p}_u"], out[f"{p}_v"] = u, v
    return pd.DataFrame(out)


FORCING = (["venice_gulf_p", "ionian_p"] +
           [f"{p}_{c}" for p in ["venice_gulf", "north", "mid", "south", "otranto"] for c in ("tx", "ty", "cx", "cy")])


def trailing_mean(x, days=365, gap_h=24):
    """Mean over the previous `days`, ending `gap_h` hours ago (strictly causal)."""
    return x.shift(gap_h).rolling(days * 24, min_periods=days * 24 // 4).mean()


def seasonal_terms(index):
    yr = (index.dayofyear - 1 + index.hour / 24.0) / 365.2425 * 2 * np.pi
    return pd.DataFrame({"sa_c": np.cos(yr), "sa_s": np.sin(yr), "ssa_c": np.cos(2 * yr), "ssa_s": np.sin(2 * yr)}, index=index)


def oscillator_features(W, T1, tau1, T2, tau2, tau_s, cols=FORCING):
    """Response of a forced, damped basin to each forcing series.

    For every forcing f(t) we build: the instantaneous term f, a first-order 'set-up'
    low-pass (time constant tau_s), and the in-phase / quadrature responses of two damped
    oscillators (the two lowest Adriatic seiche modes: period T, e-folding decay tau).
    All times in hours.  The model that uses them is linear in the amplitudes, so the
    only non-linear parameters are the five time scales."""
    F = {}
    for c in cols:
        f = W[c].values.astype(float)
        F[c + "|now"] = f
        a = np.exp(-1.0 / tau_s)
        F[c + "|setup"] = lfilter([1 - a], [1, -a], f)
        for k, (T, tau) in enumerate(((T1, tau1), (T2, tau2)), 1):
            r, w = np.exp(-1.0 / tau), 2 * np.pi / T
            den = [1, -2 * r * np.cos(w), r * r]
            F[c + f"|m{k}c"] = lfilter([1, -r * np.cos(w)], den, f) * (1 - r)      # e^{-t/tau} cos(wt)
            F[c + f"|m{k}s"] = lfilter([0, r * np.sin(w)], den, f) * (1 - r)       # e^{-t/tau} sin(wt)
    return pd.DataFrame(F, index=W.index)


def metrics(obs, pred):
    m = obs.notna() & pred.notna()
    e = (pred - obs)[m]
    return {"n": int(m.sum()), "rmse": float(np.sqrt((e ** 2).mean())), "mae": float(e.abs().mean()),
            "bias": float(e.mean()), "r2": float(1 - (e ** 2).sum() / ((obs[m] - obs[m].mean()) ** 2).sum())}


def event_scores(obs, pred, thr, tol_cm=0.0):
    """Daily-maximum event detection at threshold `thr` (cm).  A day is an event when the
    daily max reaches the threshold."""
    m = obs.notna() & pred.notna()
    o, p = obs[m].resample("1D").max(), pred[m].resample("1D").max()
    ok = o.notna() & p.notna(); o, p = o[ok], p[ok]
    hit = int(((o >= thr) & (p >= thr - tol_cm)).sum()); miss = int(((o >= thr) & (p < thr - tol_cm)).sum())
    fa = int(((o < thr) & (p >= thr)).sum())
    peak_err = (p - o)[o >= thr]
    return {"thr": thr, "events": hit + miss, "hits": hit, "misses": miss, "false_alarms": fa,
            "csi": hit / max(1, hit + miss + fa), "peak_bias": float(peak_err.mean()) if len(peak_err) else None,
            "peak_mae": float(peak_err.abs().mean()) if len(peak_err) else None}
