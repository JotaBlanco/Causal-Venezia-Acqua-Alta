"""Download hourly ERA5 reanalysis (mean-sea-level pressure + 10 m wind) at a few
points along the axis of the Adriatic Sea, 1983-2025, from the Open-Meteo archive
API (free, no key).  Times are UTC.

Output: data/raw/era5_<point>.csv.gz
"""
import io, sys, time, pathlib
import pandas as pd, requests

OUT = pathlib.Path(__file__).resolve().parents[1] / "data" / "raw"
# name: (lat, lon) -- sea points roughly on the basin axis, NW -> SE
POINTS = {
    "venice_gulf": (45.25, 12.75),
    "north":       (44.50, 13.25),
    "mid":         (43.25, 15.00),
    "south":       (42.00, 17.25),
    "otranto":     (40.50, 18.75),
    "ionian":      (38.50, 18.50),
}
VARS = "pressure_msl,wind_speed_10m,wind_direction_10m"
URL = "https://archive-api.open-meteo.com/v1/archive"

def fetch(lat, lon, start, end):
    for attempt in range(6):
        r = requests.get(URL, params=dict(latitude=lat, longitude=lon, start_date=start,
                         end_date=end, hourly=VARS, wind_speed_unit="ms", timezone="GMT",
                         models="era5", format="csv"), timeout=180)
        if r.status_code == 200:
            return pd.read_csv(io.StringIO(r.text), skiprows=3)
        print("  retry", r.status_code, r.text[:120], flush=True); time.sleep(20 * (attempt + 1))
    raise RuntimeError("failed")

for name, (lat, lon) in POINTS.items():
    f = OUT / f"era5_{name}.csv.gz"
    if f.exists():
        continue
    parts = []
    for y0 in range(1983, 2026, 5):
        y1 = min(y0 + 4, 2025)
        print(name, y0, y1, flush=True)
        parts.append(fetch(lat, lon, f"{y0}-01-01", f"{y1}-12-31"))
        time.sleep(3)
    df = pd.concat(parts)
    df.columns = ["time", "mslp_hpa", "wind_ms", "wind_dir_deg"]
    df.to_csv(f, index=False)
    print("saved", f, len(df), flush=True)
