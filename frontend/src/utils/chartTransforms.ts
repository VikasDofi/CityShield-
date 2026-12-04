import type {
  AreaSelectionRecord,
  EnvironmentalSnapshot,
  HourlyForecastPoint,
  MetricField,
  TrafficHealthResponse,
} from '@/types/environment';
import {
  describeAirQualitySimple,
  describeTrafficSimple,
  formatHourLabel,
} from '@/utils/formatters';

export type WeatherConditionCategory =
  | 'Clear or mostly clear'
  | 'Cloudy'
  | 'Rain'
  | 'Snow'
  | 'Thunderstorms'
  | 'Fog'
  | 'Unavailable';

export interface WeatherDistributionItem {
  category: WeatherConditionCategory;
  hours: number;
  percentage: number | null;
  color: string;
}

export interface WeatherDistributionResult {
  items: WeatherDistributionItem[];
  totalHours: number;
  validHours: number;
  missingHours: number;
  dominantCategory: WeatherConditionCategory | null;
  hasData: boolean;
}

const WEATHER_CATEGORY_COLORS: Record<WeatherConditionCategory, string> = {
  'Clear or mostly clear': '#16806A',
  Cloudy: '#6C847B',
  Rain: '#1D5B8A',
  Thunderstorms: '#9B492E',
  Fog: '#9CA8A1',
  Snow: '#5C9EAD',
  Unavailable: '#D6DDD6',
};

/**
 * Group documented WMO weather codes into citizen-friendly categories.
 * Never infers conditions from temperature or missing values.
 */
export function classifyWmoCodeCategory(
  code: number | null | undefined
): WeatherConditionCategory {
  if (typeof code !== 'number' || Number.isNaN(code)) {
    return 'Unavailable';
  }
  const normalized = Math.round(code);
  if (normalized === 0 || normalized === 1) return 'Clear or mostly clear';
  if (normalized === 2 || normalized === 3) return 'Cloudy';
  if (normalized === 45 || normalized === 48) return 'Fog';
  if (
    (normalized >= 51 && normalized <= 67) ||
    (normalized >= 80 && normalized <= 82)
  ) {
    return 'Rain';
  }
  if (
    (normalized >= 71 && normalized <= 77) ||
    normalized === 85 ||
    normalized === 86
  ) {
    return 'Snow';
  }
  if (normalized === 95 || normalized === 96 || normalized === 99) {
    return 'Thunderstorms';
  }
  return 'Unavailable';
}

export function buildWeatherConditionDistribution(
  hourly: HourlyForecastPoint[],
  windowHours: number
): WeatherDistributionResult {
  const sliced = hourly.slice(0, Math.max(1, windowHours));
  const totalHours = sliced.length;
  if (totalHours === 0) {
    return {
      items: [],
      totalHours: 0,
      validHours: 0,
      missingHours: 0,
      dominantCategory: null,
      hasData: false,
    };
  }

  const counts = new Map<WeatherConditionCategory, number>();
  let missingHours = 0;

  for (const pt of sliced) {
    const cat = classifyWmoCodeCategory(pt.weather_code);
    if (cat === 'Unavailable') {
      missingHours += 1;
    } else {
      counts.set(cat, (counts.get(cat) ?? 0) + 1);
    }
  }

  const validHours = totalHours - missingHours;
  if (validHours === 0) {
    return {
      items: [],
      totalHours,
      validHours: 0,
      missingHours,
      dominantCategory: null,
      hasData: false,
    };
  }

  const items: WeatherDistributionItem[] = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([category, hours]) => ({
      category,
      hours,
      percentage: Number(((hours / validHours) * 100).toFixed(1)),
      color: WEATHER_CATEGORY_COLORS[category],
    }));

  return {
    items,
    totalHours,
    validHours,
    missingHours,
    dominantCategory: items[0]?.category ?? null,
    hasData: items.length > 0,
  };
}

export interface ForecastSeriesRow {
  time: string;
  hourLabel: string;
  temperature_2m: number | null;
  apparent_temperature: number | null;
  relative_humidity_2m: number | null;
  precipitation: number | null;
  precipitation_probability: number | null;
  wind_speed_10m: number | null;
  weather_code: number | null;
  pm2_5: number | null;
  pm10: number | null;
  european_aqi: number | null;
  us_aqi: number | null;
}

export function buildForecastSeries(
  hourly: HourlyForecastPoint[],
  windowHours: number,
  timeZone?: string | null
): ForecastSeriesRow[] {
  const bound = Math.max(1, windowHours);
  return hourly.slice(0, bound).map((pt) => ({
    time: pt.time,
    hourLabel: formatHourLabel(pt.time, timeZone),
    temperature_2m: typeof pt.temperature_2m === 'number' ? pt.temperature_2m : null,
    apparent_temperature:
      typeof pt.apparent_temperature === 'number' ? pt.apparent_temperature : null,
    relative_humidity_2m:
      typeof pt.relative_humidity_2m === 'number' ? pt.relative_humidity_2m : null,
    precipitation: typeof pt.precipitation === 'number' ? pt.precipitation : null,
    precipitation_probability:
      typeof pt.precipitation_probability === 'number'
        ? pt.precipitation_probability
        : null,
    wind_speed_10m: typeof pt.wind_speed_10m === 'number' ? pt.wind_speed_10m : null,
    weather_code: typeof pt.weather_code === 'number' ? pt.weather_code : null,
    pm2_5: typeof pt.pm2_5 === 'number' ? pt.pm2_5 : null,
    pm10: typeof pt.pm10 === 'number' ? pt.pm10 : null,
    european_aqi: typeof pt.european_aqi === 'number' ? pt.european_aqi : null,
    us_aqi: typeof pt.us_aqi === 'number' ? pt.us_aqi : null,
  }));
}

export function summarizeTemperatureTrend(
  series: ForecastSeriesRow[]
): string | null {
  const pts = series.filter(
    (r): r is ForecastSeriesRow & { temperature_2m: number } =>
      r.temperature_2m !== null
  );
  if (pts.length < 2) return null;

  let minPt = pts[0];
  let maxPt = pts[0];
  for (const pt of pts) {
    if (pt.temperature_2m < minPt.temperature_2m) minPt = pt;
    if (pt.temperature_2m > maxPt.temperature_2m) maxPt = pt;
  }
  const spread = maxPt.temperature_2m - minPt.temperature_2m;
  if (spread < 1.5) {
    return `Temperatures hold fairly steady around ${minPt.temperature_2m.toFixed(1)}–${maxPt.temperature_2m.toFixed(1)}°C during this window.`;
  }
  const first = pts[0].temperature_2m;
  const last = pts[pts.length - 1].temperature_2m;
  if (maxPt !== pts[0] && maxPt !== pts[pts.length - 1]) {
    return `Temperature climbs toward ${maxPt.temperature_2m.toFixed(1)}°C around ${maxPt.hourLabel}, then cools toward ${last.toFixed(1)}°C.`;
  }
  if (last > first + 1.5) {
    return `Conditions warm steadily from ${first.toFixed(1)}°C to ${last.toFixed(1)}°C across this period.`;
  }
  if (first > last + 1.5) {
    return `Temperatures ease downward from ${first.toFixed(1)}°C toward ${last.toFixed(1)}°C later in this window.`;
  }
  return `Forecast temperatures range from ${minPt.temperature_2m.toFixed(1)}°C to ${maxPt.temperature_2m.toFixed(1)}°C.`;
}

export function summarizeRainOutlook(series: ForecastSeriesRow[]): string | null {
  const probPts = series.filter(
    (r): r is ForecastSeriesRow & { precipitation_probability: number } =>
      r.precipitation_probability !== null
  );
  const rainPts = series.filter(
    (r): r is ForecastSeriesRow & { precipitation: number } =>
      r.precipitation !== null
  );
  if (probPts.length === 0 && rainPts.length === 0) return null;

  let peakProbPt = probPts[0] ?? null;
  for (const pt of probPts) {
    if (!peakProbPt || pt.precipitation_probability > peakProbPt.precipitation_probability) {
      peakProbPt = pt;
    }
  }
  let peakRainPt = rainPts[0] ?? null;
  for (const pt of rainPts) {
    if (!peakRainPt || pt.precipitation > peakRainPt.precipitation) {
      peakRainPt = pt;
    }
  }

  const peakProb = peakProbPt?.precipitation_probability ?? null;
  const peakMm = peakRainPt?.precipitation ?? 0;

  if (peakProb !== null && peakProb >= 45) {
    const rainSlice = probPts.filter((p) => p.precipitation_probability >= 45);
    const startLbl = rainSlice[0]?.hourLabel;
    const endLbl = rainSlice[rainSlice.length - 1]?.hourLabel;
    const spanText =
      startLbl && endLbl && startLbl !== endLbl
        ? `between ${startLbl} and ${endLbl}`
        : `around ${peakProbPt?.hourLabel}`;
    return `Rain probability is highest ${spanText} (up to ${peakProb}%${peakMm > 0 ? `, peaking near ${peakMm.toFixed(1)} mm/h` : ''}).`;
  }
  if (peakMm > 0) {
    return `Light rain up to ${peakMm.toFixed(1)} mm/h appears near ${peakRainPt?.hourLabel}${peakProb !== null ? ` (${peakProb}% chance)` : ''}.`;
  }
  if (peakProb !== null) {
    return `No significant rain is expected — hourly rain probabilities remain at or below ${peakProb}%.`;
  }
  return 'All hourly rainfall values reported in this window are 0 mm.';
}

export function summarizeAqTrend(series: ForecastSeriesRow[]): string | null {
  const pts = series.filter(
    (r): r is ForecastSeriesRow & { pm2_5: number } => r.pm2_5 !== null
  );
  if (pts.length < 2) return null;
  const first = pts[0].pm2_5;
  const last = pts[pts.length - 1].pm2_5;
  const diff = last - first;
  if (diff >= 4) {
    return `Modelled fine particles (PM2.5) edge upward from ${first.toFixed(1)} toward ${last.toFixed(1)} µg/m³ later in the forecast.`;
  }
  if (diff <= -4) {
    return `Modelled fine particles (PM2.5) improve from ${first.toFixed(1)} down toward ${last.toFixed(1)} µg/m³.`;
  }
  return `Modelled PM2.5 remains relatively steady around ${first.toFixed(1)}–${Math.max(...pts.map((p) => p.pm2_5)).toFixed(1)} µg/m³.`;
}

export type AqiStandard = 'us_aqi' | 'european_aqi';

export interface AqiScaleInfo {
  standard: AqiStandard;
  standardLabel: string;
  maxScale: number;
  value: number | null;
  category: string;
  description: string;
  color: string;
  tone: 'emerald' | 'amber' | 'rose' | 'neutral';
  bands: Array<{ label: string; min: number; max: number; color: string }>;
}

export const US_AQI_BANDS = [
  { label: 'Good', min: 0, max: 50, color: '#16806A' },
  { label: 'Moderate', min: 51, max: 100, color: '#C59217' },
  { label: 'Sensitive Groups', min: 101, max: 150, color: '#E27B5B' },
  { label: 'Unhealthy', min: 151, max: 200, color: '#C94A4A' },
  { label: 'Very Unhealthy', min: 201, max: 300, color: '#9B2242' },
  { label: 'Hazardous', min: 301, max: 500, color: '#611932' },
];

export const EU_AQI_BANDS = [
  { label: 'Good', min: 0, max: 20, color: '#16806A' },
  { label: 'Fair', min: 21, max: 40, color: '#45A07A' },
  { label: 'Moderate', min: 41, max: 60, color: '#C59217' },
  { label: 'Poor', min: 61, max: 80, color: '#E27B5B' },
  { label: 'Very Poor', min: 81, max: 100, color: '#C94A4A' },
  { label: 'Extremely Poor', min: 101, max: 120, color: '#9B2242' },
];

/**
 * Evaluate AQI strictly inside the chosen standard without ever mixing US EPA and EEA scales.
 */
export function normalizeAqiScale(
  standard: AqiStandard,
  rawValue: number | null | undefined
): AqiScaleInfo {
  const valid = typeof rawValue === 'number' && !Number.isNaN(rawValue);
  const val = valid ? rawValue : null;

  if (standard === 'us_aqi') {
    if (val === null) {
      return {
        standard,
        standardLabel: 'US EPA AQI (0–500)',
        maxScale: 500,
        value: null,
        category: 'Unavailable',
        description: 'US AQI reading is unavailable from Copernicus CAMS right now.',
        color: '#8FA299',
        tone: 'neutral',
        bands: US_AQI_BANDS,
      };
    }
    if (val <= 50) {
      return {
        standard,
        standardLabel: 'US EPA AQI (0–500)',
        maxScale: 500,
        value: val,
        category: 'Good',
        description: 'Minimal air pollution concern; comfortable outdoor air.',
        color: '#16806A',
        tone: 'emerald',
        bands: US_AQI_BANDS,
      };
    }
    if (val <= 100) {
      return {
        standard,
        standardLabel: 'US EPA AQI (0–500)',
        maxScale: 500,
        value: val,
        category: 'Moderate',
        description: 'Acceptable air quality; unusually sensitive individuals may feel mild symptoms.',
        color: '#C59217',
        tone: 'amber',
        bands: US_AQI_BANDS,
      };
    }
    if (val <= 150) {
      return {
        standard,
        standardLabel: 'US EPA AQI (0–500)',
        maxScale: 500,
        value: val,
        category: 'Unhealthy for Sensitive Groups',
        description: 'Children, older adults, and people with asthma should ease prolonged outdoor effort.',
        color: '#E27B5B',
        tone: 'amber',
        bands: US_AQI_BANDS,
      };
    }
    if (val <= 200) {
      return {
        standard,
        standardLabel: 'US EPA AQI (0–500)',
        maxScale: 500,
        value: val,
        category: 'Unhealthy',
        description: 'Everyone may start experiencing breathing discomfort during active outdoor exertion.',
        color: '#C94A4A',
        tone: 'rose',
        bands: US_AQI_BANDS,
      };
    }
    if (val <= 300) {
      return {
        standard,
        standardLabel: 'US EPA AQI (0–500)',
        maxScale: 500,
        value: val,
        category: 'Very Unhealthy',
        description: 'Health alert: limit outdoor exertion and keep indoor air clean.',
        color: '#9B2242',
        tone: 'rose',
        bands: US_AQI_BANDS,
      };
    }
    return {
      standard,
      standardLabel: 'US EPA AQI (0–500)',
      maxScale: 500,
      value: val,
      category: 'Hazardous',
      description: 'Avoid outdoor physical activity wherever possible.',
      color: '#611932',
      tone: 'rose',
      bands: US_AQI_BANDS,
    };
  }

  // European EEA scale (0-100+ index)
  if (val === null) {
    return {
      standard,
      standardLabel: 'European AQI (EEA Scale)',
      maxScale: 120,
      value: null,
      category: 'Unavailable',
      description: 'European AQI reading is unavailable from Copernicus CAMS right now.',
      color: '#8FA299',
      tone: 'neutral',
      bands: EU_AQI_BANDS,
    };
  }
  if (val <= 20) {
    return {
      standard,
      standardLabel: 'European AQI (EEA Scale)',
      maxScale: 120,
      value: val,
      category: 'Good',
      description: 'Low pollutant levels under EEA assessment.',
      color: '#16806A',
      tone: 'emerald',
      bands: EU_AQI_BANDS,
    };
  }
  if (val <= 40) {
    return {
      standard,
      standardLabel: 'European AQI (EEA Scale)',
      maxScale: 120,
      value: val,
      category: 'Fair',
      description: 'Generally good air quality for everyday activities.',
      color: '#45A07A',
      tone: 'emerald',
      bands: EU_AQI_BANDS,
    };
  }
  if (val <= 60) {
    return {
      standard,
      standardLabel: 'European AQI (EEA Scale)',
      maxScale: 120,
      value: val,
      category: 'Moderate',
      description: 'Moderate pollutant concentrations; pace strenuous outdoor exertion if sensitive.',
      color: '#C59217',
      tone: 'amber',
      bands: EU_AQI_BANDS,
    };
  }
  if (val <= 80) {
    return {
      standard,
      standardLabel: 'European AQI (EEA Scale)',
      maxScale: 120,
      value: val,
      category: 'Poor',
      description: 'Elevated air pollution under EEA tiers; shorten vigorous outdoor workouts.',
      color: '#E27B5B',
      tone: 'amber',
      bands: EU_AQI_BANDS,
    };
  }
  if (val <= 100) {
    return {
      standard,
      standardLabel: 'European AQI (EEA Scale)',
      maxScale: 120,
      value: val,
      category: 'Very Poor',
      description: 'High pollutant concentration; consider staying indoors cleanly.',
      color: '#C94A4A',
      tone: 'rose',
      bands: EU_AQI_BANDS,
    };
  }
  return {
    standard,
    standardLabel: 'European AQI (EEA Scale)',
    maxScale: 120,
    value: val,
    category: 'Extremely Poor',
    description: 'Very high pollution level under EEA scale; minimize outdoor exposure.',
    color: '#9B2242',
    tone: 'rose',
    bands: EU_AQI_BANDS,
  };
}

export interface PollutantBarDatum {
  key: string;
  label: string;
  shortLabel: string;
  value: number;
  unit: string;
  whoReference?: number;
  note: string;
}

const POLLUTANT_DEFS: Array<{
  key: string;
  shortLabel: string;
  label: string;
  whoReference?: number;
  note: string;
}> = [
  {
    key: 'pm2_5',
    shortLabel: 'PM2.5',
    label: 'Fine Particles (PM2.5)',
    whoReference: 15,
    note: 'Fine breathable soot/smoke <2.5 µm (fraction of PM10). WHO 24h reference: 15 µg/m³.',
  },
  {
    key: 'pm10',
    shortLabel: 'PM10',
    label: 'Coarse Dust + PM2.5 (PM10)',
    whoReference: 45,
    note: 'Total airborne particles <10 µm (already includes PM2.5). WHO 24h reference: 45 µg/m³.',
  },
  {
    key: 'ozone',
    shortLabel: 'Ozone (O3)',
    label: 'Ground-Level Ozone (O3)',
    note: 'Irritant gas formed in sunlight; measured in µg/m³.',
  },
  {
    key: 'nitrogen_dioxide',
    shortLabel: 'NO2',
    label: 'Nitrogen Dioxide (NO2)',
    whoReference: 25,
    note: 'Traffic combustion gas; measured in µg/m³. WHO 24h reference: 25 µg/m³.',
  },
  {
    key: 'sulphur_dioxide',
    shortLabel: 'SO2',
    label: 'Sulphur Dioxide (SO2)',
    whoReference: 40,
    note: 'Industrial/fuel gas; measured in µg/m³. WHO 24h reference: 40 µg/m³.',
  },
];

/**
 * Extract only unit-compatible (µg/m³) modelled pollutants for side-by-side level bars.
 * Excludes CO separately if CO is orders of magnitude larger or lacks compatible unit.
 */
export function buildComparablePollutants(
  aqFields?: Record<string, MetricField> | null,
  includeCarbonMonoxide = false
): { items: PollutantBarDatum[]; coField: MetricField | null } {
  if (!aqFields) return { items: [], coField: null };

  const items: PollutantBarDatum[] = [];
  for (const def of POLLUTANT_DEFS) {
    const f = aqFields[def.key];
    if (
      f &&
      f.status === 'valid' &&
      typeof f.value === 'number' &&
      (!f.unit || f.unit === 'µg/m³')
    ) {
      items.push({
        key: def.key,
        label: def.label,
        shortLabel: def.shortLabel,
        value: f.value,
        unit: f.unit || 'µg/m³',
        whoReference: def.whoReference,
        note: def.note,
      });
    }
  }

  const co = aqFields.carbon_monoxide ?? null;
  if (
    includeCarbonMonoxide &&
    co &&
    co.status === 'valid' &&
    typeof co.value === 'number' &&
    (!co.unit || co.unit === 'µg/m³')
  ) {
    items.push({
      key: 'carbon_monoxide',
      label: 'Carbon Monoxide (CO)',
      shortLabel: 'CO',
      value: co.value,
      unit: co.unit || 'µg/m³',
      note: 'Odourless combustion gas typically measured at higher baseline µg/m³ concentrations.',
    });
  }

  return { items, coField: co };
}

export interface DailyBriefingItem {
  category: 'WEATHER' | 'AIR' | 'RAIN' | 'TRAFFIC';
  summary: string;
  targetSectionId: string;
  tone: 'emerald' | 'amber' | 'rose' | 'neutral';
}

export function buildDailyBriefing(
  snapshot: EnvironmentalSnapshot | null,
  activePoint: AreaSelectionRecord | null,
  trafficHealth: TrafficHealthResponse | null,
  windowHours: number
): DailyBriefingItem[] {
  if (!snapshot) return [];

  const wc = snapshot.weather_current;
  const temp = typeof wc.temperature_2m?.value === 'number' ? wc.temperature_2m.value : null;
  const feels =
    typeof wc.apparent_temperature?.value === 'number'
      ? wc.apparent_temperature.value
      : null;
  const sky = wc.weather_description?.value
    ? String(wc.weather_description.value).toLowerCase()
    : null;

  const series = buildForecastSeries(
    snapshot.hourly_forecast,
    windowHours,
    snapshot.location.timezone
  );
  const rainSummary = summarizeRainOutlook(series);
  const aqSimple = describeAirQualitySimple(snapshot);
  const trafficSimple = describeTrafficSimple(
    activePoint?.trafficSegment ?? null,
    trafficHealth
  );

  const weatherText =
    temp !== null
      ? `${sky ? `${sky[0].toUpperCase()}${sky.slice(1)} conditions` : 'Current weather'} around ${temp.toFixed(1)}°C${feels !== null ? ` (feels like ${feels.toFixed(1)}°C)` : ''}.`
      : 'Current weather measurements are temporarily unavailable.';

  const airText = aqSimple.available
    ? `Air quality is ${aqSimple.category}${aqSimple.usAqi !== null ? ` (US AQI ${Math.round(aqSimple.usAqi)})` : ''}. ${aqSimple.sentence}`
    : 'Modelled air-quality estimates are currently unavailable.';

  const rainText =
    rainSummary || 'Hourly precipitation forecast is not available right now.';

  const trafficText = activePoint?.trafficSegment?.matched_road
    ? trafficSimple.sentence
    : trafficHealth?.configured
      ? 'Click any road corridor on the 3D map below to inspect live traffic speeds.'
      : 'Live road traffic is unavailable until TomTom Traffic is configured on the server.';

  return [
    {
      category: 'WEATHER',
      summary: weatherText,
      targetSectionId: 'weather-intelligence-section',
      tone: feels !== null && feels >= 34 ? 'amber' : 'emerald',
    },
    {
      category: 'AIR',
      summary: airText,
      targetSectionId: 'air-quality-section',
      tone: aqSimple.tone,
    },
    {
      category: 'RAIN',
      summary: rainText,
      targetSectionId: 'rain-chart-section',
      tone:
        rainText.includes('highest') || rainText.includes('Light rain')
          ? 'amber'
          : 'emerald',
    },
    {
      category: 'TRAFFIC',
      summary: trafficText,
      targetSectionId: 'traffic-section',
      tone: trafficSimple.tone,
    },
  ];
}

export type PlannerActivity = 'walking' | 'cycling' | 'errands' | 'exercise';

export interface OutdoorSlotEvaluation {
  time: string;
  hourLabel: string;
  temperature_c: number | null;
  rain_prob_pct: number | null;
  precipitation_mm: number | null;
  us_aqi: number | null;
  pm2_5: number | null;
  status: 'Favourable' | 'Moderate caution' | 'Challenging' | 'Incomplete data';
  reason: string;
}

/**
 * Evaluates upcoming hours transparently using documented threshold rules without an arbitrary score.
 */
export function evaluateOutdoorPlanner(
  hourly: HourlyForecastPoint[],
  windowHours: number,
  activity: PlannerActivity,
  timeZone?: string | null
): { slots: OutdoorSlotEvaluation[]; favourableCount: number } {
  const rows = buildForecastSeries(hourly, Math.min(windowHours, 12), timeZone);
  const heatLimit = activity === 'exercise' || activity === 'cycling' ? 30 : 33;
  const aqiLimit = activity === 'exercise' || activity === 'cycling' ? 85 : 100;

  let favourableCount = 0;
  const slots: OutdoorSlotEvaluation[] = rows.map((pt) => {
    const temp = pt.apparent_temperature ?? pt.temperature_2m;
    const prob = pt.precipitation_probability;
    const rain = pt.precipitation;
    const aqi = pt.us_aqi;
    const pm25 = pt.pm2_5;

    if (temp === null && prob === null && rain === null && aqi === null) {
      return {
        time: pt.time,
        hourLabel: pt.hourLabel,
        temperature_c: pt.temperature_2m,
        rain_prob_pct: prob,
        precipitation_mm: rain,
        us_aqi: aqi,
        pm2_5: pm25,
        status: 'Incomplete data',
        reason: 'Key weather and air-quality forecast inputs are missing.',
      };
    }

    const challenges: string[] = [];
    const cautions: string[] = [];

    if ((rain !== null && rain >= 1.5) || (prob !== null && prob >= 60)) {
      challenges.push(`High rain likelihood (${prob ?? '—'}%, ${rain ?? 0} mm)`);
    } else if ((rain !== null && rain > 0) || (prob !== null && prob >= 35)) {
      cautions.push(`Modest rain chance (${prob ?? '—'}%)`);
    }

    if (temp !== null && temp >= heatLimit + 3) {
      challenges.push(`Strong heat (${temp.toFixed(1)}°C)`);
    } else if (temp !== null && temp >= heatLimit) {
      cautions.push(`Warm conditions (${temp.toFixed(1)}°C)`);
    } else if (temp !== null && temp <= 8) {
      cautions.push(`Cool air (${temp.toFixed(1)}°C)`);
    }

    if ((aqi !== null && aqi > 150) || (pm25 !== null && pm25 > 55)) {
      challenges.push('Elevated particulate pollution');
    } else if ((aqi !== null && aqi > aqiLimit) || (pm25 !== null && pm25 > 25)) {
      cautions.push('Moderate air pollution for heavy exertion');
    }

    if (challenges.length > 0) {
      return {
        time: pt.time,
        hourLabel: pt.hourLabel,
        temperature_c: pt.temperature_2m,
        rain_prob_pct: prob,
        precipitation_mm: rain,
        us_aqi: aqi,
        pm2_5: pm25,
        status: 'Challenging',
        reason: challenges.join('; '),
      };
    }

    if (cautions.length > 0) {
      return {
        time: pt.time,
        hourLabel: pt.hourLabel,
        temperature_c: pt.temperature_2m,
        rain_prob_pct: prob,
        precipitation_mm: rain,
        us_aqi: aqi,
        pm2_5: pm25,
        status: 'Moderate caution',
        reason: cautions.join('; '),
      };
    }

    if (temp === null || (prob === null && rain === null)) {
      return {
        time: pt.time,
        hourLabel: pt.hourLabel,
        temperature_c: pt.temperature_2m,
        rain_prob_pct: prob,
        precipitation_mm: rain,
        us_aqi: aqi,
        pm2_5: pm25,
        status: 'Incomplete data',
        reason: 'Partial forecast window; remaining indicators are within normal bounds.',
      };
    }

    favourableCount += 1;
    return {
      time: pt.time,
      hourLabel: pt.hourLabel,
      temperature_c: pt.temperature_2m,
      rain_prob_pct: prob,
      precipitation_mm: rain,
      us_aqi: aqi,
      pm2_5: pm25,
      status: 'Favourable',
      reason: 'Low rain chance, comfortable warmth, and favourable air index.',
    };
  });

  return { slots, favourableCount };
}

export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvContent(
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>
): string {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  return lines.join('\r\n');
}

export function downloadCsvFile(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>
): string {
  const csv = buildCsvContent(headers, rows);
  if (typeof window !== 'undefined' && typeof Blob !== 'undefined') {
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return csv;
}
