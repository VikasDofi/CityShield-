import type {
  AreaSelectionRecord,
  EnvironmentalSnapshot,
  LocationCandidate,
  MetricField,
  TrafficHealthResponse,
  TrafficSegmentResponse,
} from '@/types/environment';

export const DEFAULT_BENGALURU: LocationCandidate = {
  id: 1277333,
  name: 'Bengaluru',
  admin1: 'Karnataka',
  country: 'India',
  country_code: 'IN',
  latitude: 12.9716,
  longitude: 77.5946,
  timezone: 'Asia/Kolkata',
  elevation: 920,
};

export function formatLocationLabel(location: LocationCandidate): string {
  const parts = [location.name];
  if (location.admin1 && location.admin1.toLowerCase() !== location.name.toLowerCase()) {
    parts.push(location.admin1);
  }
  if (location.country) parts.push(location.country);
  return parts.join(', ');
}

export function formatMetricValue(field?: MetricField | null): string {
  if (!field || field.value === null || field.value === undefined || field.status === 'missing' || field.status === 'invalid') {
    return 'Unavailable';
  }
  return field.unit ? `${field.value} ${field.unit}` : String(field.value);
}

export function formatCompassDirection(degrees: number | string | null | undefined): string {
  if (typeof degrees !== 'number' || Number.isNaN(degrees)) return 'Unavailable';
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round(((degrees % 360) / 45)) % 8;
  return `${dirs[idx]} (${Math.round(degrees)}°)`;
}

export function formatTimestamp(iso?: string | null, timeZone?: string | null): string {
  if (!iso) return 'Unavailable';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: timeZone || undefined,
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}

export function formatHourLabel(iso: string, timeZone?: string | null): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: timeZone || undefined,
    }).format(date);
  } catch {
    return iso.slice(11, 16);
  }
}

export function formatPercentMetric(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return 'Not evaluated';
  }
  return `${(value * 100).toFixed(1)}%`;
}

export function describeEuropeanAqi(value: number | string | null | undefined): string {
  if (typeof value !== 'number') return 'Unavailable';
  if (value <= 20) return 'Good (EEA)';
  if (value <= 40) return 'Fair (EEA)';
  if (value <= 60) return 'Moderate (EEA)';
  if (value <= 80) return 'Poor (EEA)';
  if (value <= 100) return 'Very Poor (EEA)';
  return 'Extremely Poor (EEA)';
}

export function describeUsAqi(value: number | string | null | undefined): string {
  if (typeof value !== 'number') return 'Unavailable';
  if (value <= 50) return 'Good (US EPA)';
  if (value <= 100) return 'Moderate (US EPA)';
  if (value <= 150) return 'Unhealthy for Sensitive Groups (US EPA)';
  if (value <= 200) return 'Unhealthy (US EPA)';
  return 'Very Unhealthy (US EPA)';
}

export interface SimpleAirQualitySummary {
  category: string;
  tone: 'emerald' | 'amber' | 'rose' | 'neutral';
  sentence: string;
  standardLabel: string;
  usAqi: number | null;
  euAqi: number | null;
  pm25: number | null;
  pm10: number | null;
  available: boolean;
}

export function describeAirQualitySimple(
  snapshot: EnvironmentalSnapshot | null
): SimpleAirQualitySummary {
  if (!snapshot) {
    return {
      category: 'Unavailable',
      tone: 'neutral',
      sentence: 'Waiting for air-quality information.',
      standardLabel: 'Copernicus CAMS Model',
      usAqi: null,
      euAqi: null,
      pm25: null,
      pm10: null,
      available: false,
    };
  }
  const aq = snapshot.air_quality_current;
  const us = typeof aq.us_aqi?.value === 'number' ? aq.us_aqi.value : null;
  const eu = typeof aq.european_aqi?.value === 'number' ? aq.european_aqi.value : null;
  const pm25 = typeof aq.pm2_5?.value === 'number' ? aq.pm2_5.value : null;
  const pm10 = typeof aq.pm10?.value === 'number' ? aq.pm10.value : null;

  if (us === null && eu === null && pm25 === null) {
    return {
      category: 'Unavailable',
      tone: 'neutral',
      sentence: 'Air-quality readings are temporarily unavailable right now.',
      standardLabel: 'Copernicus CAMS Model',
      usAqi: null,
      euAqi: null,
      pm25: null,
      pm10: null,
      available: false,
    };
  }

  let category = 'Moderate';
  let tone: 'emerald' | 'amber' | 'rose' | 'neutral' = 'amber';
  let sentence =
    'Acceptable air quality for most people; very sensitive individuals may notice mild discomfort.';
  let standardLabel = 'US EPA scale (CAMS model)';

  if (us !== null) {
    if (us <= 50) {
      category = 'Good';
      tone = 'emerald';
      sentence = 'Clean air and comfortable conditions for everyday outdoor plans.';
    } else if (us <= 100) {
      category = 'Moderate';
      tone = 'amber';
      sentence =
        'Air is okay for most people, though very sensitive lungs may notice mild irritation.';
    } else if (us <= 150) {
      category = 'Sensitive groups cautious';
      tone = 'amber';
      sentence =
        'Older adults, children, and people with asthma should avoid heavy outdoor exertion.';
    } else if (us <= 200) {
      category = 'Unhealthy';
      tone = 'rose';
      sentence =
        'Pollution is elevated — everyone should limit strenuous outdoor activity.';
    } else {
      category = 'Very unhealthy';
      tone = 'rose';
      sentence =
        'Air is noticeably polluted — stay indoors cleanly where possible.';
    }
  } else if (eu !== null) {
    standardLabel = 'European EEA scale (CAMS model)';
    if (eu <= 20) {
      category = 'Good';
      tone = 'emerald';
      sentence = 'Clean air and comfortable conditions for everyday outdoor plans.';
    } else if (eu <= 40) {
      category = 'Fair';
      tone = 'emerald';
      sentence = 'Generally pleasant outdoor air.';
    } else if (eu <= 60) {
      category = 'Moderate';
      tone = 'amber';
      sentence =
        'Air is okay for most people, though sensitive individuals should pace intense exercise.';
    } else {
      category = 'Poor';
      tone = 'rose';
      sentence = 'Air quality is reduced — keep strenuous outdoor activity brief.';
    }
  }

  return {
    category,
    tone,
    sentence,
    standardLabel,
    usAqi: us,
    euAqi: eu,
    pm25,
    pm10,
    available: true,
  };
}

export interface SimpleTrafficSummary {
  label:
    | 'Moving well'
    | 'Slowing down'
    | 'Heavy traffic'
    | 'Road closed'
    | 'Road information unavailable';
  tone: 'emerald' | 'amber' | 'rose' | 'neutral';
  sentence: string;
}

export function describeTrafficSimple(
  segment: TrafficSegmentResponse | null,
  trafficHealth: TrafficHealthResponse | null
): SimpleTrafficSummary {
  if (!trafficHealth?.configured && !segment?.configured) {
    return {
      label: 'Road information unavailable',
      tone: 'neutral',
      sentence:
        'Live road speed telemetry is not configured on the backend yet.',
    };
  }
  if (!segment) {
    return {
      label: 'Road information unavailable',
      tone: 'neutral',
      sentence:
        'Click any street or road corridor on the 3D map to check live traffic flow nearby.',
    };
  }
  if (segment.status === 'no_road_segment') {
    return {
      label: 'Road information unavailable',
      tone: 'neutral',
      sentence:
        'This spot is not on a tracked traffic road corridor — click a road nearby to check speeds.',
    };
  }
  if (!segment.available || !segment.matched_road) {
    return {
      label: 'Road information unavailable',
      tone: 'neutral',
      sentence: segment.message || 'Live road speeds could not be retrieved right now.',
    };
  }
  if (segment.road_closure || segment.simple_condition_label === 'Road closed') {
    return {
      label: 'Road closed',
      tone: 'rose',
      sentence: `${segment.nearest_road_name || 'This road'} shows a confirmed road closure.`,
    };
  }
  const rel = segment.relative_speed;
  if (segment.simple_condition_label === 'Heavy traffic' || (typeof rel === 'number' && rel < 0.45)) {
    return {
      label: 'Heavy traffic',
      tone: 'rose',
      sentence: `${segment.nearest_road_name || 'Nearby road'} is moving slowly with heavy congestion.`,
    };
  }
  if (segment.simple_condition_label === 'Slowing down' || (typeof rel === 'number' && rel < 0.75)) {
    return {
      label: 'Slowing down',
      tone: 'amber',
      sentence: `${segment.nearest_road_name || 'Nearby road'} is moving noticeably slower than usual.`,
    };
  }
  return {
    label: 'Moving well',
    tone: 'emerald',
    sentence: `${segment.nearest_road_name || 'Nearby road'} traffic appears to be flowing smoothly.`,
  };
}

export interface CitizenActionItem {
  title: string;
  reason: string;
  tone: 'emerald' | 'amber' | 'rose';
}

export function buildCitizenActions(
  snapshot: EnvironmentalSnapshot | null,
  activePoint: AreaSelectionRecord | null
): CitizenActionItem[] {
  if (!snapshot) return [];
  const actions: CitizenActionItem[] = [];
  const next12 = snapshot.hourly_forecast.slice(0, 12);
  const maxRainChance = next12.reduce<number | null>((acc, pt) => {
    if (typeof pt.precipitation_probability !== 'number') return acc;
    return acc === null ? pt.precipitation_probability : Math.max(acc, pt.precipitation_probability);
  }, null);
  const currentRain =
    typeof snapshot.weather_current.precipitation?.value === 'number'
      ? snapshot.weather_current.precipitation.value
      : 0;
  const feels =
    typeof snapshot.weather_current.apparent_temperature?.value === 'number'
      ? snapshot.weather_current.apparent_temperature.value
      : null;
  const aqSummary = describeAirQualitySimple(snapshot);

  if (currentRain > 0 || (maxRainChance !== null && maxRainChance >= 45)) {
    actions.push({
      title: 'Carry an umbrella or raincoat',
      reason:
        currentRain > 0
          ? `Rain is currently falling (${currentRain} mm in the model).`
          : `Rain chance reaches ${maxRainChance}% over the next 12 hours.`,
      tone: 'amber',
    });
  }

  if (feels !== null && feels >= 31) {
    actions.push({
      title: 'Bring water and seek shade',
      reason: `Heat index feels like ${feels}°C outdoors right now.`,
      tone: feels >= 36 ? 'rose' : 'amber',
    });
  }

  if (
    aqSummary.available &&
    ((aqSummary.usAqi !== null && aqSummary.usAqi > 100) ||
      (aqSummary.pm25 !== null && aqSummary.pm25 > 35))
  ) {
    actions.push({
      title: 'Keep intense outdoor exercise light',
      reason: `Estimated air quality is ${aqSummary.category} (PM2.5 ${aqSummary.pm25 ?? 'elevated'} µg/m³).`,
      tone: 'rose',
    });
  }

  const seg = activePoint?.trafficSegment;
  if (seg && seg.matched_road && typeof seg.relative_speed === 'number' && seg.relative_speed < 0.55) {
    actions.push({
      title: 'Allow extra travel time nearby',
      reason: `${seg.nearest_road_name || 'Selected road'} is currently slowing down (${Math.round(seg.current_speed_kmh ?? 0)} vs ${Math.round(seg.free_flow_speed_kmh ?? 0)} km/h typical).`,
      tone: 'amber',
    });
  }

  if (actions.length === 0) {
    actions.push({
      title: 'Comfortable conditions for stepping out',
      reason: 'Current temperature, low rain outlook, and estimated air quality look favourable for normal plans.',
      tone: 'emerald',
    });
  }

  return actions.slice(0, 3);
}

export const CITIZEN_GLOSSARY: Array<{ term: string; short: string }> = [
  {
    term: 'Air quality (AQI)',
    short:
      'A 0–500 everyday score summarising particles and gases in the air. Lower scores mean cleaner breathing air.',
  },
  {
    term: 'PM2.5 fine dust',
    short:
      'Tiny airborne soot and smoke particles about 30 times thinner than a hair that can reach deep into the lungs.',
  },
  {
    term: 'Feels like',
    short:
      'How hot or cool the air actually feels on your skin once humidity and wind are factored in.',
  },
  {
    term: 'Estimated current conditions',
    short:
      'Values come from global atmospheric weather and Copernicus CAMS models (~10–40 km grid), not a street-corner hardware sensor.',
  },
];
