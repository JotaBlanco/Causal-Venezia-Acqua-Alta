"""ERA5 wind and pressure FIELDS over the Adriatic for a handful of storms (for the
animated maps in the presentation).  0.5 degree grid, hourly, 3 days before to 2 days
after each peak.  Output: data/processed/event_fields.json"""
import json, time
import numpy as np, pandas as pd, requests
from common import PROC

EVENTS = {  # peak day (UTC), label
    "1986-02-01": "1 Feb 1986", "2008-12-01": "1 Dec 2008", "2012-11-11": "11 Nov 2012",
    "2018-10-29": "29 Oct 2018 (storm Vaia)", "2019-11-12": "12 Nov 2019", "2022-11-22": "22 Nov 2022 (MOSE raised)",
}
lats = np.arange(39.5, 46.01, 0.5); lons = np.arange(12.0, 20.01, 0.5)
LA, LO = np.meshgrid(lats, lons, indexing="ij"); la, lo = LA.ravel(), LO.ravel()
URL = "https://archive-api.open-meteo.com/v1/archive"
out = {"lats": lats.tolist(), "lons": lons.tolist(), "events": {}}
for day, label in EVENTS.items():
    d0 = (pd.Timestamp(day) - pd.Timedelta(days=3)).date(); d1 = (pd.Timestamp(day) + pd.Timedelta(days=2)).date()
    res = []
    for i in range(0, len(la), 60):
        for attempt in range(6):
            r = requests.get(URL, timeout=180, params=dict(latitude=",".join(f"{x:.2f}" for x in la[i:i + 60]),
                longitude=",".join(f"{x:.2f}" for x in lo[i:i + 60]), start_date=str(d0), end_date=str(d1),
                hourly="pressure_msl,wind_speed_10m,wind_direction_10m", wind_speed_unit="ms", timezone="GMT", models="era5"))
            if r.status_code == 200: break
            print("retry", r.status_code, r.text[:100], flush=True); time.sleep(30 * (attempt + 1))
        res += r.json(); time.sleep(2)
    sp = np.array([x["hourly"]["wind_speed_10m"] for x in res], float); di = np.deg2rad(np.array([x["hourly"]["wind_direction_10m"] for x in res], float))
    p = np.array([x["hourly"]["pressure_msl"] for x in res], float)
    u, v = -sp * np.sin(di), -sp * np.cos(di)
    out["events"][day] = {"label": label, "t0": f"{d0}T00:00Z", "hours": int(sp.shape[1]),
                          # [time][cell] ; wind in 0.1 m/s, pressure in 0.1 hPa above 900
                          "u": np.round(u.T * 10).astype(int).tolist(), "v": np.round(v.T * 10).astype(int).tolist(),
                          "p": np.round((p.T - 900) * 10).astype(int).tolist()}
    print(day, sp.shape, "max wind", sp.max(), "min p", p.min(), flush=True)
json.dump(out, open(PROC / "event_fields.json", "w"), separators=(",", ":"))
