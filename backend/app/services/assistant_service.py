from __future__ import annotations

import json
import re
from datetime import datetime
from typing import Any

from app.config import Settings
from app.schemas.assistant import (
    AssistantChatRequest,
    AssistantChatResponse,
    AssistantIntent,
    AssistantSessionContext,
)
from app.schemas.environment import LocationCandidate
from app.services.ai_service import AIProvider, AIProviderError
from app.services.assistant_tools import OPENAI_ASSISTANT_TOOLS, AssistantToolbox
from app.services.environment_service import EnvironmentService
from app.services.geocoding_service import (
    DEFAULT_BENGALURU_LOCATION,
    GeocodingService,
)
from app.services.traffic_service import TrafficService
from app.utils.errors import ExternalAPIError
from app.utils.time_utils import utc_now_iso

ASSISTANT_OUTPUT_JSON_SCHEMA: dict[str, Any] = {
    "type": "json_schema",
    "name": "cityshield_assistant_reply",
    "strict": True,
    "schema": {
        "type": "object",
        "properties": {
            "intent": {
                "type": "string",
                "enum": [
                    "weather_current",
                    "weather_forecast",
                    "air_quality",
                    "traffic",
                    "building_location",
                    "comparison",
                    "recommendation",
                    "educational",
                    "data_sources",
                    "app_help",
                    "unsupported",
                    "clarification",
                ],
            },
            "answer": {"type": "string"},
            "why_it_matters": {"type": ["string", "null"]},
            "recommended_actions": {
                "type": "array",
                "items": {"type": "string"},
            },
            "limitations_notice": {"type": ["string", "null"]},
            "follow_up_suggestions": {
                "type": "array",
                "items": {"type": "string"},
            },
        },
        "required": [
            "intent",
            "answer",
            "why_it_matters",
            "recommended_actions",
            "limitations_notice",
            "follow_up_suggestions",
        ],
        "additionalProperties": False,
    },
}

_STOP_LOCATIONS = {
    "today",
    "tomorrow",
    "tonight",
    "evening",
    "morning",
    "afternoon",
    "now",
    "right now",
    "here",
    "this city",
    "my city",
    "selected location",
    "my location",
    "my area",
    "outside",
    "simple terms",
    "english",
    "air quality",
    "weather",
    "traffic",
    "aqi",
    "pm2.5",
    "pm10",
}


def _clean_place_phrase(raw: str) -> str | None:
    cleaned = re.sub(
        r"\b(right now|today|tonight|this evening|this morning|tomorrow|currently|please)\b",
        "",
        raw,
        flags=re.IGNORECASE,
    )
    cleaned = re.sub(r"[?.!,;:]+$", "", cleaned).strip(" \"'")
    if len(cleaned) < 2 or cleaned.lower() in _STOP_LOCATIONS:
        return None
    return cleaned


def extract_comparison_places(text: str) -> list[str]:
    """Extract 2-3 place names from queries like 'Compare Bengaluru and Mumbai'."""
    match = re.search(
        r"(?:compare|comparison between|difference between)\s+(.+)",
        text,
        flags=re.IGNORECASE,
    )
    if match:
        fragment = match.group(1)
        parts = re.split(r"\s+(?:and|vs\.?|versus|with|to)\s+|,", fragment, flags=re.IGNORECASE)
        places = [p for raw in parts if (p := _clean_place_phrase(raw))]
        if len(places) >= 2:
            return places[:3]

    vs_match = re.search(
        r"([A-Za-z][A-Za-z\s.-]{1,35})\s+(?:vs\.?|versus)\s+([A-Za-z][A-Za-z\s.-]{1,35})",
        text,
        flags=re.IGNORECASE,
    )
    if vs_match:
        left = _clean_place_phrase(vs_match.group(1))
        right = _clean_place_phrase(vs_match.group(2))
        if left and right:
            return [left, right]
    return []


def extract_single_place_override(text: str) -> str | None:
    """Detect follow-ups ('What about Mumbai?') or single-city phrases ('weather in Pune')."""
    follow_match = re.match(
        r"^\s*(?:what about|how about|and in|and for|now check)\s+([A-Za-z][A-Za-z\s.-]{1,40})[?!.\s]*$",
        text,
        flags=re.IGNORECASE,
    )
    if follow_match:
        return _clean_place_phrase(follow_match.group(1))

    in_match = re.search(
        r"\b(?:in|for|around)\s+([A-Z][A-Za-z.-]+(?:\s+[A-Z][A-Za-z.-]+){0,2})",
        text,
    )
    if in_match:
        candidate = _clean_place_phrase(in_match.group(1))
        if candidate and candidate.lower() not in {"simple terms", "cityshield", "cityshield ai", "simple view"}:
            return candidate
    return None


def classify_intent(
    message: str,
    session_ctx: AssistantSessionContext | None = None,
) -> AssistantIntent:
    """Classify everyday citizen questions into one of 12 documented intents."""
    q = (message or "").strip().lower()
    if len(q) < 2:
        return "clarification"

    # Follow-ups like "What about Mumbai?" inherit previous intent cleanly
    if re.match(r"^\s*(what about|how about|and for|and in)\s+.+$", q):
        if session_ctx and session_ctx.last_intent and session_ctx.last_intent not in {
            "clarification",
            "unsupported",
            "app_help",
        }:
            return session_ctx.last_intent

    # Out-of-scope / missing feeds check
    if any(
        term in q
        for term in [
            "stock",
            "bitcoin",
            "crypto",
            "cricket",
            "football",
            "score",
            "movie",
            "recipe",
            "metro timing",
            "train schedule",
            "bus route",
            "flood warning",
            "flood alert",
            "police",
            "ambulance",
            "hospital emergency",
            "civil emergency",
        ]
    ):
        return "unsupported"

    # Explicit comparisons
    if (
        "compare" in q
        or " vs " in q
        or "versus" in q
        or "better air" in q
        or "cooler than" in q
        or len(extract_comparison_places(message)) >= 2
    ):
        return "comparison"

    # Building / clicked map coordinate
    if any(
        term in q
        for term in [
            "what building",
            "which building",
            "did i click",
            "clicked on",
            "this building",
            "this place",
            "selected building",
            "inspector",
            "how tall is",
            "how many floors",
        ]
    ):
        return "building_location"

    # Data sources, freshness, or why missing/unavailable
    if any(
        term in q
        for term in [
            "why is air",
            "why is data",
            "why unavailable",
            "unavailable",
            "how recently",
            "last updated",
            "updated",
            "fresh",
            "stale",
            "where does the data",
            "data come from",
            "data source",
            "sensor",
            "modelled",
            "copernicus",
            "open-meteo",
            "tomtom",
        ]
    ):
        return "data_sources"

    # Educational definitions
    if re.search(
        r"\b(what does .+ mean|what is aqi|what is pm2\.?5|what is pm10|explain pm2\.?5|explain pm10|explain aqi|explain ozone|what is european aqi)\b",
        q,
    ):
        return "educational"

    # App help
    if any(
        term in q
        for term in [
            "how do i use",
            "how does cityshield",
            "how does this app",
            "what can you do",
            "simple view",
            "detailed view",
            "guide me",
            "help me navigate",
        ]
    ) or q in {"help", "help?"}:
        return "app_help"

    # Road traffic
    if any(
        term in q
        for term in [
            "traffic",
            "congestion",
            "jam",
            "slowdown",
            "road closed",
            "road closure",
            "roads busy",
            "driving conditions",
            "road near",
        ]
    ):
        return "traffic"

    # Action / precaution recommendations (including umbrella, going outside, jog)
    if any(
        term in q
        for term in [
            "should i",
            "what should i do",
            "before going outside",
            "go outside",
            "umbrella",
            "wear a mask",
            "safe to jog",
            "safe to run",
            "good time to walk",
            "precaution",
            "advise",
            "recommend",
        ]
    ):
        return "recommendation"

    # Air quality queries
    if any(
        term in q
        for term in [
            "air quality",
            "aqi",
            "pm2.5",
            "pm 2.5",
            "pm10",
            "pollution",
            "breathe",
            "smog",
            "clean air",
            "good or bad",
        ]
    ):
        return "air_quality"

    # Weather forecast / future timing
    if any(
        term in q
        for term in [
            "will it rain",
            "this evening",
            "tonight",
            "tomorrow",
            "later today",
            "next few hours",
            "forecast",
            "rain later",
            "going to rain",
        ]
    ):
        return "weather_forecast"

    # Current weather
    if any(
        term in q
        for term in [
            "weather",
            "temperature",
            "how hot",
            "how warm",
            "how cold",
            "humid",
            "moisture",
            "wind",
            "raining right now",
            "clouds",
            "sky",
            "feels like",
        ]
    ):
        return "weather_current"

    return "clarification"


def _format_human_time(iso_str: str | None) -> str:
    if not iso_str:
        return "recently"
    try:
        dt = datetime.fromisoformat(iso_str.replace("Z", "+00:00"))
        return dt.strftime("%Y-%m-%d %H:%M UTC")
    except ValueError:
        return iso_str


class AssistantService:
    """Intent-aware + OpenAI Responses API + tool-grounded CityShield Assistant."""

    def __init__(
        self,
        *,
        settings: Settings,
        environment_service: EnvironmentService,
        geocoding_service: GeocodingService,
        traffic_service: TrafficService,
        ai_provider: AIProvider,
    ) -> None:
        self.settings = settings
        self.environment_service = environment_service
        self.geocoding_service = geocoding_service
        self.traffic_service = traffic_service
        self.ai_provider = ai_provider

    def _resolve_target_location(
        self,
        req: AssistantChatRequest,
    ) -> LocationCandidate:
        if req.selected_location:
            return req.selected_location
        if req.session_context and req.session_context.last_latitude is not None and req.session_context.last_longitude is not None:
            return LocationCandidate(
                name=req.session_context.last_location_name or "Selected Location",
                country="India",
                latitude=req.session_context.last_latitude,
                longitude=req.session_context.last_longitude,
            )
        return DEFAULT_BENGALURU_LOCATION

    def chat(self, req: AssistantChatRequest) -> AssistantChatResponse:
        base_location = self._resolve_target_location(req)
        toolbox = AssistantToolbox(
            settings=self.settings,
            environment_service=self.environment_service,
            geocoding_service=self.geocoding_service,
            traffic_service=self.traffic_service,
            selected_location=base_location,
            selected_point=req.selected_point,
            force_refresh=req.force_refresh,
        )

        intent = classify_intent(req.message, req.session_context)
        location_override = extract_single_place_override(req.message)

        ai_error: str | None = None
        if self.ai_provider.is_configured:
            try:
                return self._run_with_openai_responses(
                    req=req,
                    toolbox=toolbox,
                    base_location=base_location,
                    fallback_intent=intent,
                    location_override=location_override,
                )
            except AIProviderError as exc:
                ai_error = exc.message

        return self._run_tool_grounded_direct(
            req=req,
            toolbox=toolbox,
            base_location=base_location,
            intent=intent,
            location_override=location_override,
            ai_error=ai_error,
        )

    def _run_with_openai_responses(
        self,
        *,
        req: AssistantChatRequest,
        toolbox: AssistantToolbox,
        base_location: LocationCandidate,
        fallback_intent: AssistantIntent,
        location_override: str | None,
    ) -> AssistantChatResponse:
        point_note = (
            f"Active clicked 3D map feature: {req.selected_point.model_dump()}"
            if req.selected_point
            else "No specific 3D building or map point is currently clicked."
        )
        history_snippet = "\n".join(
            f"{t.role}: {t.content}" for t in req.conversation_history[-6:]
        )
        instructions = (
            "You are CityShield Assistant, an everyday urban environment companion for ordinary citizens.\n"
            f"Active selected city: {base_location.display_name} ({base_location.latitude:.4f}, {base_location.longitude:.4f}).\n"
            f"{point_note}\n"
            "Rules:\n"
            "1. Call the appropriate CityShield tools before quoting any weather, forecast, air-quality, traffic, building, comparison, or timestamp figure.\n"
            "2. Lead with a direct, plain-English answer first (avoid technical jargon unless the user asked for technical detail).\n"
            "3. Never fabricate traffic speeds, building names, flood warnings, metro timings, or civil alerts.\n"
            "4. Distinguish modelled Open-Meteo / Copernicus CAMS estimates from physical street sensors transparently in limitations_notice only when relevant.\n"
            "5. If a question asks for non-integrated feeds (flood alerts, metro schedules, stock prices, emergency dispatch), explain clearly what CityShield can and cannot answer."
        )
        user_input = (
            (f"Recent conversation:\n{history_snippet}\n\n" if history_snippet else "")
            + f"Current user question: {req.message}"
        )

        result = self.ai_provider.run_responses_with_tools(
            instructions=instructions,
            user_input=user_input,
            tools=OPENAI_ASSISTANT_TOOLS,
            tool_executor=toolbox.execute,
            text_format=ASSISTANT_OUTPUT_JSON_SCHEMA,
            previous_response_id=(
                req.session_context.previous_response_id if req.session_context else None
            ),
            temperature=0.2,
            max_rounds=4,
        )
        parsed = json.loads(result.content)
        resolved_loc_name = location_override or base_location.display_name
        next_ctx = AssistantSessionContext(
            last_intent=parsed.get("intent", fallback_intent),
            last_location_name=resolved_loc_name,
            last_latitude=base_location.latitude,
            last_longitude=base_location.longitude,
            last_compared_locations=extract_comparison_places(req.message),
            previous_response_id=result.response_id,
        )
        return AssistantChatResponse(
            intent=parsed.get("intent", fallback_intent),
            answer=str(parsed.get("answer", "")).strip() or "No response text produced.",
            why_it_matters=parsed.get("why_it_matters"),
            recommended_actions=list(parsed.get("recommended_actions") or [])[:3],
            limitations_notice=parsed.get("limitations_notice"),
            follow_up_suggestions=list(parsed.get("follow_up_suggestions") or [])[:3],
            tools_used=toolbox.traces,
            evidence=toolbox.evidence,
            resolved_location=resolved_loc_name,
            session_context=next_ctx,
            ai_mode="openai_responses",
            ai_configured=True,
            ai_model=result.model,
            ai_error=None,
            generated_at=utc_now_iso(),
        )

    def _run_tool_grounded_direct(
        self,
        *,
        req: AssistantChatRequest,
        toolbox: AssistantToolbox,
        base_location: LocationCandidate,
        intent: AssistantIntent,
        location_override: str | None,
        ai_error: str | None,
    ) -> AssistantChatResponse:
        q_lower = req.message.lower()
        target_name = location_override
        resolved_label = base_location.display_name
        resolved_lat = base_location.latitude
        resolved_lon = base_location.longitude
        compared_list: list[str] = []

        if target_name and intent not in {"comparison", "educational", "app_help", "unsupported", "clarification"}:
            try:
                loc = toolbox.resolve_location(location_name=target_name)
                resolved_label = loc.display_name
                resolved_lat = loc.latitude
                resolved_lon = loc.longitude
            except ExternalAPIError as exc:
                return AssistantChatResponse(
                    intent=intent,
                    answer=exc.message,
                    why_it_matters="Try checking the spelling of the city or searching for it from the top search bar.",
                    recommended_actions=[],
                    limitations_notice=self._ai_notice(ai_error),
                    follow_up_suggestions=[
                        "What is the weather right now?",
                        "Is the air quality good today?",
                    ],
                    tools_used=toolbox.traces,
                    evidence=toolbox.evidence,
                    resolved_location=resolved_label,
                    session_context=AssistantSessionContext(
                        last_intent=intent,
                        last_location_name=resolved_label,
                        last_latitude=resolved_lat,
                        last_longitude=resolved_lon,
                    ),
                    ai_mode="tool_grounded_direct",
                    ai_configured=self.ai_provider.is_configured,
                    ai_model=self.settings.openai_model if self.ai_provider.is_configured else None,
                    ai_error=ai_error,
                    generated_at=utc_now_iso(),
                )

        answer = ""
        why_it_matters: str | None = None
        actions: list[str] = []
        limitations: str | None = self._ai_notice(ai_error)
        follow_ups: list[str] = []

        if intent == "weather_current":
            weather = toolbox.execute("get_current_weather", {"location_name": target_name})
            if weather.get("status") == "ok":
                temp = weather["temperature_c"]
                feels = weather["feels_like_c"]
                cond = str(weather.get("condition") or "").lower()
                hum = weather.get("humidity_pct")
                wind = weather.get("wind_speed_kmh")
                rain = weather.get("rainfall_mm")
                answer = (
                    f"Right now in {weather['location']}, it's {temp}°C"
                    + (f" (feels like {feels}°C)" if feels is not None else "")
                    + (f" and {cond}" if cond else "")
                    + (f". Moisture in the air is {hum}%" if hum is not None else "")
                    + (f", wind is {wind} km/h" if wind is not None else "")
                    + (f", and current rainfall is {rain} mm." if rain is not None else ".")
                )
                if feels is not None and feels >= 32:
                    why_it_matters = "Feeling 32°C or warmer can make outdoor activity feel tiring faster."
                    actions.append("Keep water handy if walking outdoors during peak afternoon sun.")
                elif isinstance(rain, (int, float)) and rain > 0:
                    why_it_matters = "Light-to-moderate rain is currently present in the weather model."
                    actions.append("Take an umbrella or rain jacket before stepping out.")
                else:
                    why_it_matters = "Estimated from Open-Meteo's current weather model for your area."
                follow_ups = ["Will it rain this evening?", "Is the air quality good today?"]
            else:
                answer = f"Live weather information for {resolved_label} is temporarily unavailable right now."
                why_it_matters = "Open-Meteo weather telemetry could not be retrieved cleanly."
                follow_ups = ["How recently was the data updated?"]

        elif intent == "weather_forecast":
            time_window = (
                "evening"
                if "evening" in q_lower
                else ("tonight" if "tonight" in q_lower else "next_12h")
            )
            fc = toolbox.execute(
                "get_weather_forecast",
                {"location_name": target_name, "time_window": time_window},
            )
            if fc.get("status") == "ok":
                max_prob = fc.get("max_rain_chance_pct")
                max_rain = fc.get("max_rainfall_mm")
                tmin = fc.get("temperature_min_c")
                tmax = fc.get("temperature_max_c")
                wdesc = fc.get("window_description", "upcoming hours")
                if max_prob is not None and max_prob >= 50:
                    rain_phrase = f"Yes, rain is fairly likely ({wdesc}), with up to a {max_prob}% chance"
                    actions.append("Carry an umbrella or light waterproof layer if heading out later.")
                elif max_prob is not None and max_prob >= 25:
                    rain_phrase = f"There is a modest chance of rain ({wdesc}), peaking around {max_prob}%"
                    actions.append("Keeping a small foldable umbrella in your bag is a smart backup.")
                else:
                    rain_phrase = f"Rain looks unlikely ({wdesc}), with rain chances staying around {max_prob if max_prob is not None else 0}% or lower"
                answer = (
                    f"{rain_phrase} in {fc['location']}"
                    + (f" (peak expected rainfall around {max_rain} mm/h)" if max_rain is not None else "")
                    + (f". Temperatures during that window range from {tmin}°C to {tmax}°C." if tmin is not None and tmax is not None else ".")
                )
                why_it_matters = "Hourly precipitation probabilities show how likely measurable rain is over each 1-hour slot."
                follow_ups = ["What should I do before going outside?", "Is there traffic near my selected location?"]
            else:
                answer = fc.get("summary") or f"Forecast data for {resolved_label} is currently unavailable."

        elif intent == "air_quality":
            aq = toolbox.execute("get_air_quality", {"location_name": target_name})
            if aq.get("status") == "ok":
                cat = aq["category"]
                us_aqi = aq.get("us_aqi")
                eu_aqi = aq.get("european_aqi")
                pm25 = aq.get("pm2_5_ugm3")
                pm10 = aq.get("pm10_ugm3")
                answer = (
                    f"Air quality in {aq['location']} is currently {cat}"
                    + (f" (US AQI {int(round(us_aqi))}" if us_aqi is not None else "")
                    + (f", European AQI {int(round(eu_aqi))})" if eu_aqi is not None and us_aqi is not None else (")" if us_aqi is not None else ""))
                    + (f". Fine particles (PM2.5) are around {pm25} µg/m³" if pm25 is not None else "")
                    + (f" and coarse dust (PM10) is {pm10} µg/m³." if pm10 is not None else ".")
                )
                if cat in {"Good", "Fair"}:
                    why_it_matters = "Air is generally comfortable for walking, exercise, and everyday outdoor routines."
                elif cat == "Moderate":
                    why_it_matters = "Air quality is acceptable for most people, though very sensitive individuals (asthma or heart conditions) may notice mild irritation during heavy exertion."
                else:
                    why_it_matters = "Elevated pollution can irritate airways, especially for children, older adults, and people with asthma."
                    actions.append("Consider shorter or lighter outdoor workouts and keep windows closed near busy roads.")
                limitations = self._combine_notices(
                    "Note: These values come from Copernicus CAMS atmospheric modelling (~10–40 km grid), not a street-corner sensor.",
                    limitations,
                )
                follow_ups = ["What does AQI mean?", "Explain PM2.5 in simple terms."]
            else:
                answer = aq.get("summary") or f"Air quality data is currently unavailable for {resolved_label}."
                why_it_matters = "CityShield shows 'unavailable' rather than guessing when upstream atmospheric data fails."
                follow_ups = ["Why is air-quality data unavailable?", "What is the weather right now?"]

        elif intent == "traffic":
            toolbox.execute("get_selected_location", {})
            tr = toolbox.execute("get_traffic", {"location_name": target_name} if target_name else {})
            simple = tr.get("simple_label", "Road information unavailable")
            place = tr.get("road_name") or tr.get("place_label") or resolved_label
            if not tr.get("configured"):
                answer = (
                    f"Road information unavailable near {place} right now — live traffic telemetry requires a TomTom Orbis Traffic key configured on the backend."
                )
                why_it_matters = "CityShield never simulates fake speeds or jams when live road telemetry is unconfigured."
                actions.append("Once TOMTOM_API_KEY is added on the server, clicking any road on the 3D map shows live speed and delays.")
            elif tr.get("matched_road"):
                cur = tr.get("current_speed_kmh")
                free = tr.get("free_flow_speed_kmh")
                inc_count = tr.get("incidents_count", 0)
                answer = (
                    f"Traffic near {place}: {simple}"
                    + (f" — vehicles are moving around {round(cur)} km/h compared to a typical {round(free)} km/h." if cur is not None and free is not None else ".")
                    + (f" There {'is' if inc_count == 1 else 'are'} {inc_count} active road incident(s) reported nearby." if inc_count else " No active road incidents are reported nearby.")
                )
                why_it_matters = (
                    f"Status '{simple}' is derived from live travel speed relative to uncongested free-flow speed."
                )
                if simple in {"Heavy traffic", "Road closed"}:
                    actions.append("Leave extra travel time or consider an alternate route around the slowdown.")
            else:
                answer = tr.get("summary") or f"No road traffic segment was matched at {place}."
                why_it_matters = "Click directly onto a coloured road corridor on the 3D map to query live road speed."
            follow_ups = ["What is the weather right now?", "What building did I click?"]

        elif intent == "building_location":
            toolbox.execute("get_selected_location", {})
            bldg = toolbox.execute("get_building_information", {})
            if bldg.get("status") == "no_point_selected":
                answer = bldg["summary"]
                why_it_matters = "You can click any 3D building, road, or park on the Explore City Map to inspect its details and ask me about it."
                follow_ups = ["What is the weather right now?", "Is there traffic near my selected location?"]
            else:
                bname = bldg.get("building_name")
                btype = bldg.get("building_type")
                height = bldg.get("height_m")
                levels = bldg.get("levels")
                ftype = bldg.get("feature_type", "location")
                if ftype == "building" and not bname:
                    answer = (
                        f"You clicked an unnamed 3D building at {bldg['latitude']:.5f}, {bldg['longitude']:.5f}"
                        + (f" ({btype})" if btype else "")
                        + (f", around {round(height, 1)} m tall" if height is not None else "")
                        + (f" ({levels} storeys)" if levels is not None else "")
                        + ". Its specific name isn't recorded in OpenStreetMap."
                    )
                else:
                    answer = (
                        f"You clicked {bldg.get('display_label')} ({ftype}) at {bldg['latitude']:.5f}, {bldg['longitude']:.5f}"
                        + (f" — type: {btype}" if btype else "")
                        + (f", ~{round(height, 1)} m tall" if height is not None else "")
                        + (f", {levels} storeys" if levels is not None else "")
                        + "."
                    )
                why_it_matters = "CityShield reads building footprints and road labels directly from OpenStreetMap vector tiles when available."
                follow_ups = ["Is there traffic near my selected location?", "What should I do before going outside?"]

        elif intent == "comparison":
            places = extract_comparison_places(req.message)
            if len(places) < 2 and req.session_context and req.session_context.last_compared_locations:
                places = list(req.session_context.last_compared_locations)
            if len(places) < 2:
                places = [base_location.name, "Mumbai" if base_location.name.lower() != "mumbai" else "Delhi"]
            compared_list = places
            comp = toolbox.execute("compare_locations", {"locations": places})
            if comp.get("status") == "ok" and comp.get("locations"):
                rows = comp["locations"]
                lines = [
                    f"{r['short_name']}: {r['temperature_c']}°C, moisture {r['humidity_pct']}%, air quality {r['air_quality_category']}"
                    + (f" (US AQI {int(round(float(r['us_aqi'])))})" if isinstance(r.get("us_aqi"), (int, float)) else "")
                    for r in rows
                ]
                coolest = min(
                    [r for r in rows if isinstance(r.get("temperature_c"), (int, float))],
                    key=lambda x: float(x["temperature_c"]),
                    default=None,
                )
                cleanest = min(
                    [r for r in rows if isinstance(r.get("us_aqi"), (int, float))],
                    key=lambda x: float(x["us_aqi"]),
                    default=None,
                )
                answer = "Here is how they compare right now: " + "; ".join(lines) + "."
                highlights = []
                if coolest:
                    highlights.append(f"{coolest['short_name']} is cooler at {coolest['temperature_c']}°C")
                if cleanest:
                    highlights.append(f"{cleanest['short_name']} currently has cleaner air (US AQI {int(round(float(cleanest['us_aqi'])))})")
                why_it_matters = ". ".join(highlights) + "." if highlights else None
                follow_ups = ["Compare another city", "Open the full Compare Places page"]
            else:
                answer = comp.get("summary") or "I could not compare those locations cleanly."

        elif intent == "recommendation":
            weather = toolbox.execute("get_current_weather", {"location_name": target_name})
            forecast = toolbox.execute(
                "get_weather_forecast",
                {"location_name": target_name, "time_window": "next_12h"},
            )
            aq = toolbox.execute("get_air_quality", {"location_name": target_name})
            if req.selected_point and (req.selected_point.road_name or req.selected_point.feature_type == "road"):
                toolbox.execute("get_traffic", {})

            umbrella_question = "umbrella" in q_lower
            max_prob = forecast.get("max_rain_chance_pct") if forecast.get("status") == "ok" else None
            cur_rain = weather.get("rainfall_mm") if weather.get("status") == "ok" else None
            temp = weather.get("temperature_c") if weather.get("status") == "ok" else None
            feels = weather.get("feels_like_c") if weather.get("status") == "ok" else None
            cat = aq.get("category") if aq.get("status") == "ok" else None
            us_aqi = aq.get("us_aqi") if aq.get("status") == "ok" else None
            pm25 = aq.get("pm2_5_ugm3") if aq.get("status") == "ok" else None

            if umbrella_question:
                likely_rain = (
                    (isinstance(cur_rain, (int, float)) and cur_rain > 0)
                    or (isinstance(max_prob, (int, float)) and max_prob >= 40)
                )
                if likely_rain:
                    answer = (
                        f"Yes, carrying an umbrella in {resolved_label} is a good idea — "
                        + (
                            f"current rainfall is {cur_rain} mm"
                            if isinstance(cur_rain, (int, float)) and cur_rain > 0
                            else f"rain chance rises to {max_prob}% over the next 12 hours"
                        )
                        + "."
                    )
                    actions.append("Pack an umbrella or waterproof outer layer before heading out.")
                else:
                    answer = (
                        f"You probably won't need an umbrella right now in {resolved_label} — current rain is {cur_rain or 0} mm and rain probability over the next 12 hours stays at or below {max_prob if max_prob is not None else 0}%."
                    )
                why_it_matters = "Based directly on current Open-Meteo rainfall and the next 12 hours of rain probability."
            else:
                parts = []
                if temp is not None:
                    parts.append(f"{temp}°C" + (f" (feels like {feels}°C)" if feels is not None else ""))
                if cat:
                    parts.append(f"air quality {cat}" + (f" (US AQI {int(round(us_aqi))})" if us_aqi is not None else ""))
                if max_prob is not None and max_prob >= 40:
                    parts.append(f"up to {max_prob}% rain chance ahead")

                answer = (
                    f"Before going outside in {resolved_label}, current conditions show "
                    + (", ".join(parts) if parts else "mostly mild conditions")
                    + "."
                )
                if isinstance(cur_rain, (int, float)) and cur_rain > 0 or (isinstance(max_prob, (int, float)) and max_prob >= 45):
                    actions.append("Bring an umbrella — wet weather is possible in the next 12 hours.")
                if isinstance(feels, (int, float)) and feels >= 31:
                    actions.append("Carry water and seek shade if walking in peak sun.")
                elif temp is not None and temp <= 15:
                    actions.append("Wear a light jacket — outdoor air feels cool.")
                if isinstance(pm25, (int, float)) and pm25 > 35 or (isinstance(us_aqi, (int, float)) and us_aqi > 100):
                    actions.append("Limit heavy outdoor cardio or wear a well-fitted mask if sensitive to dust/smoke.")
                if not actions:
                    actions.append("Everyday outdoor plans look fine — no special weather or air-quality precautions needed right now.")
                why_it_matters = "Each tip is matched to live weather, rain probability, and Copernicus CAMS air quality."
            follow_ups = ["Will it rain this evening?", "Is there traffic near my selected location?"]

        elif intent == "educational":
            aq = toolbox.execute("get_air_quality", {"location_name": target_name})
            if "pm2" in q_lower or "pm 2" in q_lower:
                pm25 = aq.get("pm2_5_ugm3") if aq.get("status") == "ok" else None
                answer = (
                    "PM2.5 stands for ultra-fine airborne particles smaller than 2.5 micrometres wide — about 30 times thinner than a human hair. Because they are so tiny (from vehicle exhaust, dust, smoke, and cooking), they can slip past your nose and travel deep into the lungs."
                    + (
                        f" Right now in {aq['location']}, estimated PM2.5 is {pm25} µg/m³."
                        if pm25 is not None
                        else ""
                    )
                )
                why_it_matters = "Lower PM2.5 means cleaner breathing air; prolonged levels above 15–35 µg/m³ start affecting sensitive lungs."
            elif "pm10" in q_lower:
                pm10 = aq.get("pm10_ugm3") if aq.get("status") == "ok" else None
                answer = (
                    "PM10 refers to slightly larger dust, pollen, and road-kickup particles smaller than 10 micrometres. They mostly irritate the nose, throat, and eyes rather than reaching the deepest lung tissue."
                    + (f" Right now in {aq['location']}, PM10 is around {pm10} µg/m³." if pm10 is not None else "")
                )
                why_it_matters = "Windy dry afternoons or nearby construction often raise PM10 temporarily."
            else:
                cat = aq.get("category") if aq.get("status") == "ok" else None
                us_aqi = aq.get("us_aqi") if aq.get("status") == "ok" else None
                answer = (
                    "AQI stands for Air Quality Index — a simple colour-and-number scale from clean ('Good') to polluted ('Unhealthy' or 'Hazardous') that summarizes multiple pollutants like fine dust (PM2.5), coarse dust (PM10), and ground-level ozone into one easy score. The higher the AQI number, the dirtier the air."
                    + (
                        f" Today in {aq['location']}, the estimated air quality is {cat} (US AQI {int(round(us_aqi))})."
                        if cat and us_aqi is not None
                        else ""
                    )
                )
                why_it_matters = "CityShield shows both US AQI (0–500) and European AQI because different regions use slightly different thresholds — neither replaces India's official CPCB scale."
            follow_ups = ["Is the air quality good today?", "What should I do before going outside?"]

        elif intent == "data_sources":
            src_info = toolbox.execute("get_data_sources", {"location_name": target_name})
            aq_now = toolbox.execute("get_air_quality", {"location_name": target_name})
            retrieved = _format_human_time(src_info.get("retrieved_at"))
            w_src = src_info.get("weather_source") or {}
            aq_src = src_info.get("air_quality_source") or {}
            if "unavailable" in q_lower or "missing" in q_lower:
                if aq_now.get("status") == "unavailable":
                    answer = (
                        f"Air-quality data for {src_info['location']} is currently unavailable because {aq_now.get('error_reason', 'the upstream atmospheric feed failed or returned missing values')}."
                    )
                else:
                    answer = (
                        f"Air-quality data for {src_info['location']} is actually available right now ({aq_now.get('category', 'Available')}), updated around {_format_human_time(aq_src.get('data_timestamp') or retrieved)}. When air quality shows as 'unavailable', it happens if the Copernicus CAMS feed temporarily times out, returns empty grid values, or fails CityShield's safety range checks."
                    )
                why_it_matters = "Rather than filling gaps with zero or fake averages, CityShield hides unavailable fields and explains why."
            elif "recent" in q_lower or "updated" in q_lower or "fresh" in q_lower:
                w_time = _format_human_time(w_src.get("data_timestamp"))
                a_time = _format_human_time(aq_src.get("data_timestamp"))
                answer = (
                    f"Data for {src_info['location']} was fetched at {retrieved} and is marked '{src_info.get('freshness_status', 'unknown')}'. Weather model data timestamp is {w_time}, and air-quality model data timestamp is {a_time}."
                    + (" This snapshot was served from short-lived cache for fast loading." if src_info.get("is_cached") else "")
                )
                why_it_matters = "Short caching prevents slow repeat waits while keeping updates fresh within minutes."
            else:
                answer = (
                    f"Weather comes from Open-Meteo numerical weather models and air quality comes from the Copernicus Atmosphere Monitoring Service (CAMS). "
                    + (
                        "Live road traffic comes from TomTom Orbis Traffic."
                        if src_info.get("traffic_configured")
                        else "Live road traffic uses TomTom Orbis when configured on the backend."
                    )
                )
                why_it_matters = "Weather and air quality are regional model estimates (~10–40 km resolution), not physical street sensors."
            follow_ups = ["Is the air quality good today?", "Is there traffic near my selected location?"]

        elif intent == "app_help":
            answer = (
                "Start on 'Your City, Right Now' in Simple View to see plain-English weather, air quality, traffic, and practical actions. Switch to Detailed View in the top bar anytime you want raw pollutants, hourly charts, or technical checks, click any building or road on the 3D map to inspect that exact spot, or ask me anything in everyday language."
            )
            why_it_matters = "Compare Places lets you check two or three cities side by side before travelling."
            follow_ups = ["What is the weather right now?", "Compare Bengaluru and Mumbai"]

        elif intent == "unsupported":
            answer = (
                "CityShield Assistant only covers weather, air quality, road traffic (when configured), clicked 3D buildings/locations, city comparisons, and data sources. It does not have municipal flood warnings, metro or train schedules, police/hospital emergency feeds, or financial/sports data."
            )
            why_it_matters = "We never guess or make up outside information."
            follow_ups = ["What is the weather right now?", "Is there traffic near my selected location?"]

        else:  # clarification
            answer = (
                f"I'm looking at {resolved_label} right now. Could you tell me what you'd like to check — for example, current weather, rain this evening, air quality, nearby traffic, the building you clicked, or comparing two cities?"
            )
            follow_ups = [
                "What is the weather right now?",
                "Will it rain this evening?",
                "Is the air quality good today?",
            ]

        next_ctx = AssistantSessionContext(
            last_intent=intent,
            last_location_name=resolved_label,
            last_latitude=resolved_lat,
            last_longitude=resolved_lon,
            last_compared_locations=compared_list,
            previous_response_id=None,
        )
        return AssistantChatResponse(
            intent=intent,
            answer=answer,
            why_it_matters=why_it_matters,
            recommended_actions=actions[:3],
            limitations_notice=limitations,
            follow_up_suggestions=follow_ups[:3],
            tools_used=toolbox.traces,
            evidence=toolbox.evidence,
            resolved_location=resolved_label,
            session_context=next_ctx,
            ai_mode="tool_grounded_direct",
            ai_configured=self.ai_provider.is_configured,
            ai_model=self.settings.openai_model if self.ai_provider.is_configured else None,
            ai_error=ai_error,
            generated_at=utc_now_iso(),
        )

    def _ai_notice(self, ai_error: str | None) -> str | None:
        if ai_error:
            return f"OpenAI response generation encountered an issue ({ai_error}); showing a direct answer built from live retrieved tools."
        if not self.ai_provider.is_configured:
            return "Live AI model synthesis is not configured on this server (OPENAI_API_KEY is unset), so this answer was generated directly from live retrieved tools and verified rules."
        return None

    @staticmethod
    def _combine_notices(first: str | None, second: str | None) -> str | None:
        parts = [p for p in (first, second) if p]
        return " ".join(parts) if parts else None
