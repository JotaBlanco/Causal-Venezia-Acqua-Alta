# Venice acqua alta, revisited (2026, AI-assisted)

The same question as the 2020 study in [`../code`](../code): how high will the water get in Venice?
This time the weather is in the model, the claims are tested on data the model never saw, and the
causal questions are answered with numbers. The work was done by Javier Blanco with Claude (Anthropic)
in December 2026. The 2020 code and data are untouched.

Interactive presentation: `docs/2026/` (served by GitHub Pages, next to the original 2020 slides).

## Result in one table

Trained on 1983–2009, judged on 2010–2015 at Punta della Salute, the split used in 2020.

| Model | Hourly RMSE (cm) | R² | Flood days ≥110 cm caught (of 49) |
|---|---|---|---|
| Prophet, 9 tidal seasonalities (2020, as reported) | 15.7 | 0.69 | not measured |
| Astronomical tide only (harmonic analysis) | 15.0 | 0.71 | 0 |
| Black-box gradient boosting, calendar + raw weather | 11.4 | 0.83 | 8 |
| Tide + local inverse barometer | 10.3 | 0.86 | 4 |
| Tide + free lagged response to wind and pressure (2,666 weights) | 6.4 | 0.95 | 28 |
| **Tide + forced damped oscillators (grey box, 141 parameters)** | **6.1** | **0.95** | **28** |
| Grey box + gradient boosting on the remainder | 6.2 | 0.95 | 29 |

External test: the grey-box model, with frozen weights, applied to a different gauge (Lido Diga Sud,
sea side) for 2016–2025 gives RMSE 6.3 cm and R² 0.95, against 15.0 cm for tide alone. It catches
65 of 103 flood days with 10 false alarms.

## What the model is

```
level(t) = astronomical tide      harmonic analysis with nodal corrections (UTide), annual terms excluded
         + mean level             trailing 365-day mean of the non-tidal level (carries sea-level rise and subsidence)
         + seasonal cycle         annual + semi-annual, explicitly not gravitational
         + surge                  response of the Adriatic to ERA5 pressure and wind at six points
```

The surge term is a pair of forced, damped oscillators plus a slow set-up term, driven by pressure and
by quadratic and cubic wind stress. It is linear in its amplitudes; only five time scales are non-linear.

## What it found

- **The seiche.** The fitted periods are 21.3 h and 11.0 h. The literature gives 21.2–21.3 h and 10.8 h.
  The unconstrained lag regression rings at the same period without being told to.
- **The sirocco.** Given east and north wind components separately, the model's direction of maximum
  pile-up is wind from 130°–149°. The Adriatic's axis is at 135°.
- **12 November 2019.** The model explains 147 of 190 cm at the Lido. The missing 43 cm match the
  mesoscale cyclone that published reconstructions put at about 37 cm and that a 0.25° reanalysis cannot resolve.
- **Mean level counterfactual.** Of the 49 high waters ≥110 cm in 2010–2015, 9 would have reached
  110 cm at the 1984–1992 mean level and 2 at the 1897 datum.
- **Venice against Trieste.** A before/after comparison with Trieste as control gives 10.3 cm of extra
  sinking in Venice, concentrated in 1930–1970 (groundwater pumping). Full-record trends: Venice
  2.6 mm/yr, Trieste 1.4 mm/yr.
- **Machine learning on top of the physics adds nothing out of sample.** A black box without the
  physics does worse than a barometer and a tide table.

## What was wrong or missing in 2020

- Prophet matched a plain harmonic fit; it contributed no physics.
- The Sun-distance regressor carried the seasonal cycle of sea level (weather and ocean heat), not solar gravity.
- No weather, so no floods: the non-tidal residual (14 cm standard deviation) was left unexplained.
- The trend was taken from literature rates instead of being estimated.
- MAPE on a series that crosses zero, and no event-based score.

## Limits

- Weather is reanalysis, known after the fact. A real forecast inherits weather-forecast error.
- Hourly lagoon data after 2015 could not be downloaded by script (the city's archive blocks automated
  access), so 2016–2025 uses the sea-side gauge.
- The surge model ignores tide–surge interaction, underestimates peaks by about 8 cm on average, and
  cannot see compact cyclones.
- Wind and pressure share a cause (the storm). Their separate contributions are model attributions,
  not identified causal effects: the naive pressure coefficient is −1.27 cm/hPa against −1.0 from hydrostatics.

## Reproduce

```bash
python -m venv .venv && .venv/bin/pip install -r requirements.txt openpyxl xlrd lxml
cd src
python 01_fetch_era5.py              # ERA5 at six Adriatic points, 1983–2025 (Open-Meteo)
python 02_fetch_ioc_lido.py          # Lido Diga Sud tide gauge, 2010–2025 (IOC)
python 03_models.py                  # tide + model ladder on Punta della Salute (about 15 minutes)
python 04_reference_tables.py        # MOSE raisings, ISPRA means and counts, PSMSL
python 05_transfer_lido.py           # frozen model on the Lido gauge, 2016–2025
python 06_fetch_event_fields.py      # wind and pressure fields for six storms
python 07_counterfactuals_export.py  # counterfactuals + JSON for docs/2026
```

Raw downloads are kept in `data/raw` so the steps after 02 run offline. Scores are in `results/`.

## Sources

- Sea level, Punta della Salute 1983–2015: Centro Previsioni e Segnalazioni Maree, Comune di Venezia (the 2020 dataset).
- Sea level, Lido Diga Sud (IOC code VE19): ISPRA, via the IOC Sea Level Station Monitoring Facility.
- Wind and pressure: ERA5, Copernicus Climate Change Service / ECMWF, via the Open-Meteo archive API.
- Annual mean level and flood counts: ISPRA environmental indicators. Trieste: PSMSL station 154.
- MOSE raisings: Autorità per la Laguna di Venezia. Bathymetry: NOAA ETOPO1.
- Lionello et al. 2021 (doi:10.5194/nhess-21-2705-2021); Zanchettin et al. 2021 (doi:10.5194/nhess-21-2643-2021);
  Umgiesser et al. 2021 (doi:10.5194/nhess-21-2679-2021); Mel et al. 2021 (Estuar. Coast. Shelf Sci. 261, 107547);
  Tosi et al. 2013 (doi:10.1038/srep02710); Cerovečki, Orlić and Hendershott 1997 (Deep-Sea Res. I).
