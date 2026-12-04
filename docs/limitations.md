# CityShield AI — Known Limitations & Scope Boundaries

1. **No Physical Local Weather or Pollution Station Feeds**: Open-Meteo current weather and Copernicus CAMS air quality are gridded model outputs. Local street-level microclimates, construction dust, or official municipal/CPCB station monitors may differ substantially.
2. **No Official Emergency, Flood, or Traffic Feeds**: CityShield AI has no integration with municipal disaster authorities, hydrological water-level sensors, IMD red-alert webhooks, live traffic feeds, or public transit disruption APIs. It abstains on road closure and live flooding questions.
3. **Configurable AI Dependency**: AI-generated synthesis, Prompt Lab execution, AI Environmental Analyst responses, and Live AI benchmarks require a server-side `OPENAI_API_KEY`. When unconfigured, CityShield AI transparently shows deterministic rule summaries and never fabricates LLM outputs.
4. **In-Memory Caching Scope**: The environmental snapshot TTL cache (`ENVIRONMENT_CACHE_TTL_SECONDS`, default 300s) is process-local. Multi-worker deployments should back the cache with Redis or shared storage.
5. **Automated Evaluation Boundaries**: Automated unsupported-claim auditing detects known hazard overreach patterns and unrecognized evidence keys, but does not replace qualitative human review—hence the dedicated human-review workflow in the Evaluation Centre.
