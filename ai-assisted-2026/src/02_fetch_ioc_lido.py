"""Download the sea-side tide gauge "Venice" (IOC code VE19 = Lido Diga Sud, ISPRA
network, radar, 1-minute, UTC, metres on the station datum) from the IOC Sea Level
Station Monitoring Facility and reduce it to

  data/raw/lido_ve19_hourly.csv.gz   hourly value (mean of the +-5 min around the hour),
                                     hourly max and number of 1-min samples
  data/raw/lido_ve19_10min.csv.gz    10-minute medians (kept for event replays)
"""
import pathlib, sys, time
import pandas as pd, requests

OUT = pathlib.Path(__file__).resolve().parents[1] / "data" / "raw"
URL = "https://www.ioc-sealevelmonitoring.org/service.php"
UA = {"User-Agent": "Mozilla/5.0 (research script; tide-gauge download)"}

def month(start):
    end = (start + pd.offsets.MonthBegin(1)) - pd.Timedelta(minutes=1)
    for attempt in range(5):
        try:
            r = requests.get(URL, headers=UA, timeout=180, params=dict(query="data", code="VE19",
                timestart=start.strftime("%Y-%m-%dT%H:%M"), timestop=end.strftime("%Y-%m-%dT%H:%M"), format="json"))
            if r.status_code == 200:
                j = r.json()
                if not isinstance(j, list) or not j:
                    return None
                d = pd.DataFrame(j)
                d = d[d.sensor == d.sensor.mode()[0]]
                s = pd.Series(pd.to_numeric(d.slevel, errors="coerce").values, index=pd.to_datetime(d.stime)).dropna()
                return s[~s.index.duplicated()].sort_index()
        except Exception as e:
            print("  retry", e, flush=True)
        time.sleep(15 * (attempt + 1))
    return None

h_parts, m_parts = [], []
for start in pd.date_range("2010-01-01", "2025-12-01", freq="MS"):
    s = month(start)
    print(start.date(), 0 if s is None else len(s), flush=True)
    if s is None or len(s) < 100:
        continue
    # despike: drop samples > 25 cm from a 15-min rolling median
    med = s.rolling("15min", center=True).median()
    s = s[(s - med).abs() < 0.25]
    m_parts.append(s.resample("10min").median())
    c = s.copy(); c.index = c.index + pd.Timedelta(minutes=5)          # window hh:55..hh+1:04 -> hour hh+1
    near = c[(c.index.minute < 10)].resample("1h").mean()
    h_parts.append(pd.DataFrame({"level_m": near, "max_m": s.resample("1h").max(), "n": s.resample("1h").count()}))
    time.sleep(1)

pd.concat(h_parts).round(4).to_csv(OUT / "lido_ve19_hourly.csv.gz", index_label="time_utc")
pd.concat(m_parts).round(3).dropna().to_frame("level_m").to_csv(OUT / "lido_ve19_10min.csv.gz", index_label="time_utc")
print("done")
