# CityShield AI — Environmental Data Sources & Thresholds

## 1. Upstream APIs

| Source | Endpoint | Data Type | Disclosed Provenance |
| --- | --- | --- | --- |
| Open-Meteo Weather Forecast API | `https://api.open-meteo.com/v1/forecast` | Numerical weather prediction (NWP) assimilation nowcast (`current`) & hourly forecast (`hourly`) | Labelled `modelled_current` / `forecast` — not a physical municipal rain gauge. |
| Open-Meteo Air Quality API | `https://air-quality-api.open-meteo.com/v1/air-quality` | Copernicus Atmosphere Monitoring Service (CAMS) gridded model output | Labelled `modelled_current` / `forecast` — NOT local CPCB/EPA station sensor measurements. |
| Open-Meteo Geocoding API | `https://geocoding-api.open-meteo.com/v1/search` | Place-name resolution | Provides city, admin1, country, coordinates, elevation, and IANA timezone. |
| OpenStreetMap Overpass / Photon / OSRM | *(Configured mirrors)* | Road networks, green polygons, individual `natural=tree` points, nearby POIs, traffic-unaware route geometry fallback | `© OpenStreetMap contributors` (ODbL). Seeded park trees are labelled illustrative; OSRM routes explicitly labelled traffic-unaware. |
| Wikimedia Commons & Wikipedia | `commons.wikimedia.org/w/api.php` | Authentic geotagged place photos & monument summaries | Preserves exact author & Creative Commons licence metadata; falls back strictly to `"Photo not available."`. |
| TomTom Orbis Maps / Routing *(Optional)* | `TOMTOM_API_KEY` | Live traffic speeds, incident details, traffic-aware shortest/fastest routing | Speeds/closures are server-proxied; unconfigured/unmeasured roads remain unknown (grey). |
| OpenTripMap *(Optional)* & GTFS-Realtime *(Optional)* | `OPENTRIPMAP_API_KEY`, `GTFS_RT_VEHICLE_POSITIONS_URL` | Global cultural POIs; real-time transit bus telemetry (protobuf `.pb` or JSON) | Transit timestamps are freshness-checked (`GTFS_RT_STALE_SECONDS=180`); stale feeds are hidden rather than shown as live. |

## 2. Variables & Units

Units are read dynamically from `current_units` and `hourly_units` in every API response rather than assumed. Unexpected units trigger `unit_warnings` in `DataQualitySummary`.

- **Weather**: `temperature_2m` (`°C`), `apparent_temperature` (`°C`), `relative_humidity_2m` (`%`), `precipitation` (`mm`), `precipitation_probability` (`%`), `wind_speed_10m` (`km/h`), `wind_direction_10m` (`°`), `cloud_cover` (`%`), `weather_code` (`wmo code`).
- **Air Quality**: `pm2_5` (`µg/m³`), `pm10` (`µg/m³`), `carbon_monoxide` (`µg/m³`), `nitrogen_dioxide` (`µg/m³`), `sulphur_dioxide` (`µg/m³`), `ozone` (`µg/m³`), `european_aqi` (`EAQI`), `us_aqi` (`USAQI`).

## 3. Documented Deterministic Rule Thresholds

- **Hourly Precipitation Intensity** (WMO / IMD rainfall rate classification):
  - `> 0` and `< 2.5 mm/h`: Light rainfall
  - `2.5 – 7.5 mm/h`: Moderate rainfall (Advisory)
  - `>= 7.5 mm/h`: Heavy rainfall (Caution — explicitly notes rainfall alone does not confirm urban flooding)
- **Thermal Comfort (`apparent_temperature`)**:
  - `>= 32 °C`: Warm apparent temperature (Advisory)
  - `>= 40 °C`: High apparent heat exposure (Caution)
- **Wind Speed (`wind_speed_10m`)** (Beaufort scale):
  - `>= 30 km/h`: Fresh/strong breeze, Beaufort 5–6 (Advisory)
  - `>= 50 km/h`: Near-gale/strong wind, Beaufort 7+ (Caution)
- **European AQI (EEA Bands)**: `0–20` Good, `20–40` Fair, `40–60` Moderate, `60–80` Poor, `80–100` Very Poor, `>100` Extremely Poor.
- **US AQI (US EPA Bands)**: `0–50` Good, `51–100` Moderate, `101–150` Unhealthy for Sensitive Groups, `151–200` Unhealthy, `>200` Very Unhealthy.
- **PM2.5 Reference**: WHO 2021 Global Air Quality Guideline 24-hour mean (`15 µg/m³`), presented strictly as an indicative hourly comparison.

*Neither European AQI nor US AQI is ever labelled or equated with India's official CPCB National Air Quality Index.*
