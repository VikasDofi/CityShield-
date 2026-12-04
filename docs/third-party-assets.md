# CityShield AI — Third-Party Assets, 3D Models & Attribution Manifest

This document records the provenance, licences, authors, and usage constraints for every 3D asset, map tileset, POI provider, media API, and optional transit feed integrated into **CityShield AI**.

---

## 1. Locally Bundled 3D glTF 2.0 (`.glb`) Assets (`frontend/public/assets/models/`)

All 17 binary `.glb` models bundled inside `frontend/public/assets/models/` are procedurally authored for CityShield AI via `scripts/generate_glb_assets.py` with zero copyrighted external model dependencies.

| Category | Bundled `.glb` Assets | Licence | Attribution & Notes |
| --- | --- | --- | --- |
| **Botanical Vegetation** | `tree_small.glb`, `tree_medium.glb`, `tree_large.glb`, `tree_palm.glb`, `bush.glb`, `shrub_cluster.glb`, `forest_canopy.glb`, `grass_patch.glb` | **CC0-1.0** (Public Domain Dedication — CityShield AI) | Low-poly PBR meshes rendered via Three.js `InstancedMesh` inside `ThreeVegetationLayer.ts`. Individual mapped OSM trees retain their source node coordinates/tags; seeded park placements inside green polygons are explicitly labelled illustrative. |
| **Vehicles + Interior + Driver** | `vehicle_hatchback.glb`, `vehicle_sedan.glb`, `vehicle_suv.glb`, `vehicle_van.glb`, `vehicle_delivery.glb`, `vehicle_bus.glb`, `vehicle_motorcycle.glb`, `vehicle_scooter.glb`, `vehicle_emergency.glb` | **CC0-1.0** (Public Domain Dedication — CityShield AI) | Generic procedural assemblies containing `vehicle_body`, `glass_windshield` (`BLEND` alpha), `interior_dashboard`, `steering_wheel`, `driver_seat`, and seated generic `humanoid_driver`. No manufacturer trademarks or real registration mappings implied. |

---

## 2. Geospatial Basemap, Vector Tiles & Optional 3D Scene Plugins

| Provider | Usage | Licence / Terms | Attribution |
| --- | --- | --- | --- |
| **OpenFreeMap + OpenStreetMap** | Basemap styles (`positron`, `liberty`, `bright`) & 3D building heights (`planet`) | OpenFreeMap / **ODbL** (OpenStreetMap contributors) | `OpenFreeMap / © OpenStreetMap contributors` |
| **MapLibre GL JS** | Interactive WebGL 3D map & `CustomLayerInterface` | **BSD-3-Clause** | `MapLibre GL JS` |
| **Three.js** | WebGL custom rendering (`InstancedMesh`, `GLTFLoader`) | **MIT** | `Three.js` |
| **Maptoolkit Scene3D** *(Optional, disabled by default)* | Optional 3D roof buildings & scene style (`MAPTOOLKIT_API_KEY`) | Commercial / Maptoolkit Attribution Terms | Disabled when `MAPTOOLKIT_API_KEY` is unset; requires Maptoolkit style & visible branding if enabled. |

---

## 3. Points of Interest, Traffic, Routing, Photography & Transit Providers

| Provider | Env Key | Usage & Fallback | Licence / Attribution |
| --- | --- | --- | --- |
| **OpenStreetMap Overpass & Photon** | *(Keyless / configurable)* | Worldwide POIs, road centerlines (`highway`), parks/woods (`leisure`/`landuse`/`natural`), individual trees (`natural=tree`), water exclusions (`natural=water`), OSRM base routing fallback. | **ODbL** (`© OpenStreetMap contributors`) |
| **OpenTripMap** *(Optional)* | `OPENTRIPMAP_API_KEY` | Primary global cultural/scenic attractions & venue summaries where key is configured. | OpenTripMap Terms & Wikipedia/OSM credits |
| **Wikimedia Commons & Wikipedia** | *(Keyless)* | Geotagged place photographs (`commons.wikimedia.org/w/api.php`) & landmark articles/images (`wikipedia.org/w/api.php`). Preserves per-image **Author**, **License**, and attribution text. Returns `"Photo not available."` if unmatched. | **CC BY / CC BY-SA / Public Domain** per `extmetadata` credit |
| **TomTom Orbis Traffic & Routing** *(Optional)* | `TOMTOM_API_KEY` | Live vector/raster traffic flow tiles, road segment speeds (`currentSpeed`, `freeFlowSpeed`, `relative_speed`), incident alerts, live-traffic Routing API v1, Nearby Search. | TomTom Developer Agreement (key strictly backend-only) |
| **Foursquare Places API v3** *(Optional)* | `FSQ_API_KEY` | Optional venue enrichment & contributor venue photography. | Foursquare API Terms |
| **GTFS-Realtime Transit Feeds** *(Optional)* | `GTFS_RT_VEHICLE_POSITIONS_URL` | Binary `.pb` protobuf (`gtfs-realtime-bindings`) or JSON VehiclePositions feeds. Bengaluru community candidate: `https://maps.reclaim.city/bengaluru/rt/vehicle_positions.pb` (`reclaimchennai/India_GTFS`, community-maintained — never mislabelled as an official municipal BMTC API). | Feed-specific open-transit licence & source label |
