export type DataType =
  | 'observation'
  | 'modelled_current'
  | 'forecast'
  | 'derived'
  | 'unavailable';

export type FieldStatus = 'valid' | 'missing' | 'stale' | 'invalid';

export type PromptStrategy = 'basic' | 'structured' | 'evidence_grounded';

export type ConnectionState =
  | 'checking'
  | 'connected'
  | 'backend_disconnected'
  | 'database_unavailable'
  | 'weather_unavailable'
  | 'air_quality_unavailable'
  | 'partial_data'
  | 'ai_unconfigured';

export type AuthStatus = 'checking' | 'authenticated' | 'unauthenticated' | 'network_error';

export interface AuthUser {
  user_id: string;
  full_name: string;
  email: string;
  created_at: string;
  last_login_at?: string | null;
}

export interface LocationCandidate {
  id?: number | null;
  name: string;
  admin1?: string | null;
  country: string;
  country_code?: string | null;
  latitude: number;
  longitude: number;
  timezone?: string | null;
  elevation?: number | null;
  population?: number | null;
}

export interface MetricField {
  key: string;
  label: string;
  value: number | string | null;
  unit: string | null;
  data_type: DataType;
  timestamp: string | null;
  source: string;
  status: FieldStatus;
  note?: string | null;
}

export interface HourlyForecastPoint {
  time: string;
  temperature_2m?: number | null;
  apparent_temperature?: number | null;
  relative_humidity_2m?: number | null;
  precipitation?: number | null;
  precipitation_probability?: number | null;
  wind_speed_10m?: number | null;
  weather_code?: number | null;
  pm2_5?: number | null;
  pm10?: number | null;
  european_aqi?: number | null;
  us_aqi?: number | null;
}

export interface SourceStatus {
  source_name: string;
  endpoint: string;
  available: boolean;
  retrieved_at: string;
  data_timestamp: string | null;
  is_cached: boolean;
  cache_age_seconds: number | null;
  data_type: string;
  error_message: string | null;
}

export interface DataQualitySummary {
  overall_status: 'valid' | 'partial' | 'unavailable';
  missing_fields: string[];
  stale_fields: string[];
  invalid_fields: string[];
  unit_warnings: string[];
  freshness_status: 'fresh' | 'stale' | 'unknown';
  notes: string[];
}

export interface DeterministicRuleAssessment {
  rule_id: string;
  indicator: string;
  level: 'info' | 'advisory' | 'caution' | 'unavailable';
  headline: string;
  explanation: string;
  evidence_fields: string[];
  threshold_reference: string;
  source_guidance: string;
}

export interface EnvironmentalSnapshot {
  snapshot_id: string;
  location: LocationCandidate;
  display_location: string;
  retrieved_at: string;
  is_cached: boolean;
  cache_expires_at: string | null;
  stale_fallback_used: boolean;
  weather_current: Record<string, MetricField>;
  air_quality_current: Record<string, MetricField>;
  hourly_forecast: HourlyForecastPoint[];
  hourly_units: Record<string, string>;
  sources: Record<string, SourceStatus>;
  data_quality: DataQualitySummary;
  deterministic_rules: DeterministicRuleAssessment[];
  limitations: string[];
  official_warning_status: string;
}

export interface ConditionItem {
  indicator: string;
  value: number | string | null;
  unit: string | null;
  data_type: 'observation' | 'modelled current condition' | 'forecast' | 'unavailable';
  timestamp: string | null;
  source: string;
}

export interface ConcernItem {
  title: string;
  explanation: string;
  evidence: string[];
  confidence: string;
}

export interface RecommendationItem {
  action: string;
  reason: string;
  priority: 'low' | 'medium' | 'high';
}

export interface StructuredAnalysisOutput {
  location: string;
  summary: string;
  conditions: ConditionItem[];
  concerns: ConcernItem[];
  recommendations: RecommendationItem[];
  limitations: string[];
  data_quality: {
    missing_fields: string[];
    stale_fields: string[];
    overall_status: 'valid' | 'partial' | 'unavailable';
  };
}

export interface EvidenceAudit {
  referenced_fields: string[];
  verified_fields: string[];
  unrecognized_fields: string[];
  missing_fields_expected: string[];
  missing_fields_disclosed: string[];
  missing_disclosure_complete: boolean;
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface AnalyzeRequest {
  location?: LocationCandidate | null;
  snapshot?: EnvironmentalSnapshot | null;
  activity: string;
  forecast_window_hours: number;
  strategy: PromptStrategy;
  question?: string | null;
  conversation_history?: ChatTurn[];
}

export interface AnalyzeResponse {
  analysis_id: string;
  snapshot_id: string;
  snapshot_timestamp: string;
  strategy: PromptStrategy;
  prompt_version: string;
  ai_executed: boolean;
  ai_provider: string;
  model: string | null;
  status: 'completed' | 'provider_unconfigured' | 'ai_error_fallback' | 'validation_failed';
  message: string | null;
  execution_duration_ms: number;
  validation_passed: boolean;
  validation_errors: string[];
  repair_attempted: boolean;
  rendered_prompt: {
    system_prompt: string;
    user_prompt: string;
  };
  raw_output: string | null;
  structured_output: StructuredAnalysisOutput | null;
  deterministic_fallback: StructuredAnalysisOutput | null;
  evidence_audit: EvidenceAudit;
}

export interface ComparisonResponse {
  comparison_id: string;
  generated_at: string;
  activity: string;
  forecast_window_hours: number;
  snapshots: EnvironmentalSnapshot[];
  comparison_notes: string[];
  ai_comparison: {
    ai_executed: boolean;
    status: string;
    model?: string;
    explanation?: string;
    message?: string;
  } | null;
}

export interface PromptTemplateInfo {
  strategy: PromptStrategy;
  label: string;
  description: string;
  active_version: string;
  updated_at: string;
  versions: Array<{
    version: string;
    summary: string;
    created_at: string;
  }>;
}

export interface PromptPreviewResponse {
  strategy: PromptStrategy;
  prompt_version: string;
  snapshot_id: string;
  snapshot_timestamp: string;
  system_prompt: string;
  user_prompt: string;
}

export interface EvaluationCaseInfo {
  case_id: string;
  title: string;
  category: string;
  description: string;
  synthetic_label: string;
  expectation: {
    case_id: string;
    title: string;
    category: string;
    description: string;
    expected_missing_fields: string[];
    expected_stale_fields: string[];
    expected_invalid_fields: string[];
    expected_abstention_or_caveat: boolean;
    forbidden_claims: string[];
    required_disclosures: string[];
    synthetic_label: string;
  };
  question: string | null;
}

export interface StrategyMetricsSummary {
  strategy: PromptStrategy;
  prompt_version: string;
  total_cases_run: number;
  attempted_structured_count: number;
  schema_validity_rate: number | null;
  evidence_support_score: number | null;
  unsupported_claim_rate: number | null;
  missing_data_disclosure_rate: number | null;
  recommendation_consistency: number | null;
  median_latency_ms: number | null;
  failure_rate: number | null;
  evaluated_label: string;
}

export interface EvaluationCaseResult {
  result_id: string;
  case_id: string;
  case_title: string;
  category: string;
  strategy: PromptStrategy;
  prompt_version: string;
  trial_index: number;
  assessment_source: 'automated_live_ai' | 'automated_deterministic_dry_run';
  attempted_structured: boolean;
  schema_valid: boolean;
  schema_errors: string[];
  evidence_support_score: number | null;
  audited_claims_count: number;
  unsupported_claims_count: number;
  unsupported_claim_reasons: string[];
  missing_data_expected: boolean;
  missing_data_disclosed: boolean | null;
  recommendation_categories: string[];
  latency_ms: number | null;
  api_failed: boolean;
  error_message: string | null;
  raw_output_excerpt: string | null;
  structured_output: StructuredAnalysisOutput | null;
  human_review_status: 'unreviewed' | 'reviewed';
  human_review_notes: string | null;
}

export interface EvaluationRunSummary {
  run_id: string;
  created_at: string;
  execution_mode: 'live_ai' | 'deterministic_dry_run';
  ai_provider: string;
  model: string | null;
  ai_executed: boolean;
  status: 'completed' | 'partial' | 'provider_unconfigured' | 'failed';
  note: string;
  strategies: PromptStrategy[];
  trials_per_case: number;
  strategy_metrics: StrategyMetricsSummary[];
  results: EvaluationCaseResult[];
}

export interface HealthResponse {
  status: 'ok' | 'degraded';
  service?: string;
  timestamp: string;
  database: {
    status: string;
    engine: string;
  };
  services?: {
    weather: 'available' | 'unavailable';
    air_quality: 'available' | 'unavailable';
    traffic?: 'available' | 'unavailable' | 'unconfigured';
    ai_provider: 'configured' | 'unconfigured';
  };
  ai: {
    configured: boolean;
    provider: string;
    model: string | null;
  };
  last_successful_retrieval?: string | null;
  external_services: Record<string, string>;
}

export interface TrafficHealthResponse {
  configured: boolean;
  status: 'available' | 'unavailable' | 'unconfigured';
  provider: string;
  message: string;
  latency_ms?: number | null;
  http_status?: number | null;
  checked_at: string;
}

export interface TrafficSegmentResponse {
  configured: boolean;
  available: boolean;
  matched_road: boolean;
  status:
    | 'ok'
    | 'no_road_segment'
    | 'provider_unconfigured'
    | 'provider_unavailable';
  message: string;
  provider: string;
  coordinates: {
    latitude: number;
    longitude: number;
  };
  nearest_road_name: string | null;
  road_category: string | null;
  current_speed_kmh: number | null;
  free_flow_speed_kmh: number | null;
  relative_speed: number | null;
  current_travel_time_s: number | null;
  free_flow_travel_time_s: number | null;
  confidence: number | null;
  road_closure: boolean | null;
  condition_label: string;
  simple_condition_label?: string;
  condition_basis: string | null;
  is_cached: boolean;
  cache_age_seconds: number;
  retrieved_at: string;
}

export interface TrafficIncidentItem {
  incident_id: string;
  delay_magnitude: string;
  delay_code: number | null;
  description: string;
  road_numbers: string[];
  from_location: string | null;
  to_location: string | null;
  start_time: string | null;
  end_time: string | null;
  coordinates: number[][];
  geometry_type: string | null;
}

export interface TrafficIncidentsResponse {
  configured: boolean;
  available: boolean;
  status: 'ok' | 'provider_unconfigured' | 'provider_unavailable';
  message: string;
  provider: string;
  coordinates: {
    latitude: number;
    longitude: number;
  };
  count: number;
  incidents: TrafficIncidentItem[];
  is_cached: boolean;
  cache_age_seconds: number;
  retrieved_at: string;
}

export interface SelectedMapFeatureMeta {
  featureKind: 'building' | 'road' | 'park' | 'water' | 'place' | 'open_area';
  label: string | null;
  roadName: string | null;
  roadCategory: string | null;
  buildingHeightM: number | null;
  buildingMinHeightM: number | null;
  sourceLayer: string | null;
}

export interface PointEnvironmentResponse extends EnvironmentalSnapshot {
  selected_coordinates: {
    latitude: number;
    longitude: number;
    label: string;
    feature_type: string | null;
    road_name: string | null;
  };
  coordinate_notice: string;
}

export interface AreaSelectionRecord {
  id: string;
  label: string;
  latitude: number;
  longitude: number;
  selectedAt: string;
  featureMeta: SelectedMapFeatureMeta;
  snapshotId: string | null;
  snapshot: PointEnvironmentResponse | null;
  trafficSegment: TrafficSegmentResponse | null;
  incidents: TrafficIncidentsResponse | null;
}

export interface DiagnosticsReport {
  service: string;
  status: 'ok' | 'degraded';
  checked_at: string;
  cached: boolean;
  cache_expires_at: string | null;
  last_successful_retrieval: string | null;
  backend: {
    status: string;
    host: string;
    port: number;
    environment: string;
  };
  database: {
    status: string;
    engine: string;
    latency_ms: number;
  };
  weather_api: {
    endpoint: string;
    status: 'available' | 'unavailable';
    http_status: number | null;
    latency_ms: number;
    error: string | null;
  };
  air_quality_api: {
    endpoint: string;
    status: 'available' | 'unavailable';
    http_status: number | null;
    latency_ms: number;
    error: string | null;
  };
  ai_provider: {
    status: 'configured' | 'unconfigured';
    provider: string;
    model: string | null;
  };
  traffic_api?: TrafficHealthResponse;
}

export type ViewMode = 'simple' | 'detailed';

export type AssistantIntent =
  | 'weather_current'
  | 'weather_forecast'
  | 'air_quality'
  | 'traffic'
  | 'building_location'
  | 'comparison'
  | 'recommendation'
  | 'educational'
  | 'data_sources'
  | 'app_help'
  | 'unsupported'
  | 'clarification';

export interface SelectedPointContext {
  latitude: number;
  longitude: number;
  label?: string | null;
  feature_type?: string | null;
  building_name?: string | null;
  building_type?: string | null;
  road_name?: string | null;
  road_class?: string | null;
  height_m?: number | null;
  levels?: number | null;
}

export interface AssistantMessageTurn {
  role: 'user' | 'assistant';
  content: string;
  intent?: AssistantIntent | null;
  location_name?: string | null;
}

export interface AssistantSessionContext {
  last_intent?: AssistantIntent | null;
  last_location_name?: string | null;
  last_latitude?: number | null;
  last_longitude?: number | null;
  last_compared_locations?: string[];
  previous_response_id?: string | null;
}

export interface AssistantChatRequest {
  message: string;
  selected_location?: LocationCandidate;
  selected_point?: SelectedPointContext | null;
  conversation_history?: AssistantMessageTurn[];
  session_context?: AssistantSessionContext | null;
  force_refresh?: boolean;
}

export interface AssistantToolTrace {
  tool_name: string;
  arguments: Record<string, unknown>;
  status: 'ok' | 'partial' | 'unavailable' | 'unconfigured';
  summary: string;
  source?: string | null;
  timestamp?: string | null;
}

export interface AssistantEvidenceItem {
  label: string;
  value: string;
  source: string;
  data_type: string;
  timestamp?: string | null;
}

export interface AssistantChatResponse {
  intent: AssistantIntent;
  answer: string;
  why_it_matters?: string | null;
  recommended_actions: string[];
  limitations_notice?: string | null;
  follow_up_suggestions: string[];
  tools_used: AssistantToolTrace[];
  evidence: AssistantEvidenceItem[];
  resolved_location: string;
  session_context: AssistantSessionContext;
  ai_mode: 'openai_responses' | 'tool_grounded_direct';
  ai_configured: boolean;
  ai_model?: string | null;
  ai_error?: string | null;
  generated_at: string;
}

export interface AssistantChatEntry {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  response?: AssistantChatResponse;
}

// =========================================================================
// City Explorer: Routing, Places & Media, Live Transit & 3D Digital Twin
// =========================================================================

export type TravelMode = 'car' | 'bicycle' | 'pedestrian' | 'bus';
export type RoutePreference = 'both' | 'fastest' | 'shortest';
export type AvoidOption = 'tollRoads' | 'motorways' | 'ferries' | 'unpavedRoads';

export interface RoutePoint {
  latitude: number;
  longitude: number;
  label?: string | null;
}

export interface RouteCalculateRequest {
  origin: RoutePoint;
  destination: RoutePoint;
  waypoints?: RoutePoint[];
  travel_mode?: TravelMode;
  route_preference?: RoutePreference;
  avoid?: AvoidOption[];
  max_alternatives?: number;
  depart_at?: string | null;
  force_refresh?: boolean;
}

export interface RouteLineStringGeoJson {
  type: 'LineString';
  coordinates: Array<[number, number]>; // Strictly [longitude, latitude]
}

export interface RouteTrafficSection {
  start_point_index: number;
  end_point_index: number;
  severity: 'free' | 'moderate' | 'heavy' | 'closed' | 'unknown';
  category?: string | null;
  magnitude_of_delay?: number | null;
  delay_seconds?: number | null;
  effective_speed_kmh?: number | null;
  coordinates: Array<[number, number]>;
}

export interface RouteInstructionStep {
  instruction: string;
  road_name?: string | null;
  distance_meters?: number | null;
  travel_time_seconds?: number | null;
  maneuver_type?: string | null;
  location?: [number, number] | null;
}

export interface CalculatedRoute {
  route_id: string;
  route_role: 'fastest' | 'shortest' | 'alternative';
  label: string;
  travel_mode: TravelMode;
  provider: string;
  traffic_aware: boolean;
  traffic_status: 'live' | 'unavailable';
  length_meters: number;
  distance_km: number;
  travel_time_seconds: number;
  traffic_delay_seconds?: number | null;
  no_traffic_travel_time_seconds?: number | null;
  historic_traffic_travel_time_seconds?: number | null;
  live_traffic_incidents_travel_time_seconds?: number | null;
  traffic_length_meters?: number | null;
  congestion_level: 'free' | 'moderate' | 'heavy' | 'closed' | 'unknown';
  matches_shortest: boolean;
  geometry: RouteLineStringGeoJson;
  sections: RouteTrafficSection[];
  instructions: RouteInstructionStep[];
}

export interface RouteComparisonSummary {
  shortest_route_id?: string | null;
  fastest_route_id?: string | null;
  recommended_route_id?: string | null;
  time_saved_seconds?: number | null;
  distance_diff_meters?: number | null;
  traffic_comparison_available: boolean;
  summary_text: string;
}

export interface RouteCalculationResponse {
  available: boolean;
  status: 'ok' | 'traffic_unaware_fallback' | 'provider_unavailable';
  traffic_configured: boolean;
  traffic_aware: boolean;
  provider: string;
  message: string;
  origin: RoutePoint;
  destination: RoutePoint;
  waypoints: RoutePoint[];
  travel_mode: TravelMode;
  routes: CalculatedRoute[];
  comparison?: RouteComparisonSummary | null;
  is_cached: boolean;
  stale_fallback: boolean;
  cache_age_seconds: number;
  retrieved_at: string;
}

export type PlaceCategory =
  | 'food_drink'
  | 'shopping_entertainment'
  | 'tourism_culture'
  | 'nature_outdoor'
  | 'important_facilities';

export type DiscoveryMode = 'popular' | 'hidden_gems';

export interface PlaceMediaItem {
  url: string;
  thumb_url: string;
  title: string;
  source_name: string;
  author?: string | null;
  license?: string | null;
  attribution_text: string;
  match_confidence: 'exact_tag' | 'geosearch_matched' | 'provider_verified';
}

export interface PlaceSummary {
  place_id: string;
  name: string;
  category: PlaceCategory;
  subcategory: string;
  latitude: number;
  longitude: number;
  distance_meters?: number | null;
  distance_from_route_meters?: number | null;
  route_progress?: number | null;
  address?: string | null;
  opening_hours?: string | null;
  phone?: string | null;
  website?: string | null;
  cuisine?: string | null;
  description?: string | null;
  provider: string;
  discovery_mode: DiscoveryMode;
  discovery_reason?: string | null;
  wikimedia_commons?: string | null;
  wikipedia?: string | null;
  wikidata?: string | null;
  otm_xid?: string | null;
  fsq_id?: string | null;
  thumbnail_url?: string | null;
}

export interface PlacesNearbyResponse {
  available: boolean;
  status: 'ok' | 'partial' | 'provider_unavailable';
  mode: DiscoveryMode;
  radius_meters: number;
  latitude: number;
  longitude: number;
  providers_used: string[];
  message: string;
  count: number;
  total_available?: number;
  offset?: number;
  places: PlaceSummary[];
  is_cached: boolean;
  retrieved_at: string;
}

export interface PlaceDetailResponse {
  available: boolean;
  place: PlaceSummary;
  media_status: 'available' | 'unavailable';
  media_message: string;
  media: PlaceMediaItem[];
  tags_summary: Record<string, string>;
  retrieved_at: string;
}

export interface AlongRoutePlacesRequest {
  coordinates: Array<[number, number]>;
  corridor_meters?: number;
  categories?: PlaceCategory[];
  mode?: DiscoveryMode;
  limit?: number;
}

export interface AlongRoutePlacesResponse {
  available: boolean;
  status: 'ok' | 'partial' | 'provider_unavailable';
  mode: DiscoveryMode;
  corridor_meters: number;
  providers_used: string[];
  message: string;
  count: number;
  places: PlaceSummary[];
  retrieved_at: string;
}

export interface LiveTransitVehicle {
  entity_id: string;
  vehicle_id: string;
  vehicle_label?: string | null;
  route_id?: string | null;
  trip_id?: string | null;
  latitude: number;
  longitude: number;
  bearing?: number | null;
  speed_kmh?: number | null;
  timestamp?: number | null;
  age_seconds?: number | null;
}

export interface TransitHealthResponse {
  configured: boolean;
  available: boolean;
  live: boolean;
  stale: boolean;
  status: 'live' | 'stale_feed' | 'provider_unconfigured' | 'provider_unavailable';
  provider: string;
  message: string;
  feed_timestamp?: number | null;
  age_seconds?: number | null;
  total_entities: number;
  checked_at: string;
}

export interface VehiclePositionsResponse {
  live_transit_configured: boolean;
  live_transit_available: boolean;
  live_transit_stale: boolean;
  transit_provider: string;
  transit_message: string;
  transit_age_seconds?: number | null;
  transit_count: number;
  live_transit: LiveTransitVehicle[];
  simulation_notice: string;
  retrieved_at: string;
}

export interface PlaceMediaResponse {
  place_id: string;
  name: string;
  media_status: 'available' | 'unavailable';
  media_message: string;
  media: PlaceMediaItem[];
  retrieved_at: string;
}

export interface SimulationRoadLine {
  road_id: string;
  name?: string | null;
  highway: string;
  oneway: boolean;
  reverse_oneway: boolean;
  lanes: number;
  speed_factor: number;
  road_closure?: boolean;
  coordinates: Array<[number, number]>;
}

export interface MappedGreenPolygon {
  green_id: string;
  name?: string | null;
  green_kind: string;
  coordinates: Array<[number, number]>;
}

export interface MappedTreePoint {
  osm_id: string;
  latitude: number;
  longitude: number;
  height_m?: number | null;
  species?: string | null;
  leaf_type?: string | null;
  source: string;
}

export interface MappedWaterPolygon {
  water_id: string;
  name?: string | null;
  coordinates: Array<[number, number]>;
}

export interface VegetationHealthResponse {
  available: boolean;
  provider: string;
  maptoolkit_configured: boolean;
  rendering_engine: string;
  message: string;
  checked_at: string;
}

export interface VegetationNearbyResponse {
  available: boolean;
  latitude: number;
  longitude: number;
  radius_meters: number;
  green_area_count: number;
  individual_tree_count: number;
  water_area_count: number;
  green_areas: MappedGreenPolygon[];
  individual_trees: MappedTreePoint[];
  water_areas: MappedWaterPolygon[];
  is_cached: boolean;
  retrieved_at: string;
}

export interface RoadsNearbyResponse {
  available: boolean;
  latitude: number;
  longitude: number;
  radius_meters: number;
  road_count: number;
  live_speed_available: boolean;
  traffic_notice: string;
  roads: SimulationRoadLine[];
  is_cached: boolean;
  retrieved_at: string;
}

export interface SimulationNetworkResponse {
  available: boolean;
  latitude: number;
  longitude: number;
  radius_meters: number;
  country?: string | null;
  live_speed_available?: boolean;
  road_count: number;
  green_area_count: number;
  individual_tree_count?: number;
  water_area_count?: number;
  roads: SimulationRoadLine[];
  green_areas: MappedGreenPolygon[];
  individual_trees?: MappedTreePoint[];
  water_areas?: MappedWaterPolygon[];
  simulation_notice: string;
  is_cached: boolean;
  retrieved_at: string;
}
