import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ClipboardCheck,
  History,
  Play,
} from 'lucide-react';
import { PageTransition } from '@/components/animations';
import { ChartCard } from '@/components/charts/ChartCard';
import { ChartTooltip } from '@/components/charts/ChartTooltip';
import { EmptyChartState } from '@/components/charts/EmptyChartState';
import { EmptyState, ErrorBanner, LoadingSkeleton } from '@/components/common/Feedback';
import { StatusPill } from '@/components/common/StatusBadge';
import { useAppContext } from '@/hooks/useAppContext';
import { ApiError, apiClient } from '@/services/apiClient';
import type {
  EvaluationCaseInfo,
  EvaluationCaseResult,
  EvaluationRunSummary,
  PromptStrategy,
} from '@/types/environment';
import { formatPercentMetric, formatTimestamp } from '@/utils/formatters';

const TOOLTIP_STYLE = {
  backgroundColor: '#FFFFFF',
  borderColor: '#DFE8DF',
  borderRadius: '12px',
  fontSize: '12px',
  color: '#263531',
  boxShadow: '0 10px 25px -10px rgba(24, 58, 52, 0.2)',
};

export function EvaluationPage() {
  const { notify } = useAppContext();

  const [cases, setCases] = useState<EvaluationCaseInfo[]>([]);
  const [history, setHistory] = useState<EvaluationRunSummary[]>([]);
  const [activeRun, setActiveRun] = useState<EvaluationRunSummary | null>(null);
  const [strategyFilter, setStrategyFilter] = useState<'all' | PromptStrategy>('all');
  const [executionMode, setExecutionMode] = useState<
    'live_ai' | 'deterministic_dry_run'
  >('live_ai');
  const [trialsPerCase, setTrialsPerCase] = useState<number>(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedResult, setSelectedResult] = useState<EvaluationCaseResult | null>(
    null
  );
  const [reviewNotes, setReviewNotes] = useState('');

  useEffect(() => {
    let active = true;
    const loadInitial = async () => {
      try {
        const [casesRes, histRes] = await Promise.all([
          apiClient.fetchEvaluationCases(),
          apiClient.fetchEvaluationHistory(),
        ]);
        if (!active) return;
        setCases(casesRes.cases);
        setHistory(histRes.runs);
        if (histRes.runs.length > 0) {
          const detail = await apiClient.fetchEvaluationDetail(histRes.runs[0].run_id);
          if (active) setActiveRun(detail);
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof ApiError
              ? err.message
              : 'Failed to load evaluation cases and history.'
          );
        }
      }
    };
    void loadInitial();
    return () => {
      active = false;
    };
  }, []);

  const handleRunEvaluation = async () => {
    setLoading(true);
    setError(null);
    try {
      const run = await apiClient.runEvaluation({
        strategies: ['basic', 'structured', 'evidence_grounded'],
        trials_per_case: trialsPerCase,
        execution_mode: executionMode,
      });
      setActiveRun(run);
      const histRes = await apiClient.fetchEvaluationHistory();
      setHistory(histRes.runs);
      notify({
        type: run.status === 'provider_unconfigured' ? 'warning' : 'success',
        title:
          run.status === 'provider_unconfigured'
            ? 'Live AI Evaluation Not Run (Unconfigured)'
            : 'Evaluation Run Persisted',
        description: run.note,
      });
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Evaluation execution failed.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSelectHistoryRun = async (runId: string) => {
    setLoading(true);
    try {
      const detail = await apiClient.fetchEvaluationDetail(runId);
      setActiveRun(detail);
      setSelectedResult(null);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Failed to fetch run details.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSaveHumanReview = async (
    result: EvaluationCaseResult,
    status: 'reviewed' | 'unreviewed'
  ) => {
    try {
      await apiClient.updateResultHumanReview(
        result.result_id,
        status,
        reviewNotes.trim() || null
      );
      if (activeRun) {
        const refreshed = await apiClient.fetchEvaluationDetail(activeRun.run_id);
        setActiveRun(refreshed);
        const updated =
          refreshed.results.find((r) => r.result_id === result.result_id) ?? null;
        setSelectedResult(updated);
      }
      notify({
        type: 'success',
        title: 'Human review annotation saved',
        description: `Marked ${result.case_id} (${result.strategy}) as ${status}.`,
      });
    } catch (err) {
      notify({
        type: 'error',
        title: 'Failed to save human review',
        description: err instanceof ApiError ? err.message : 'Unknown error',
      });
    }
  };

  const filteredMetrics = (activeRun?.strategy_metrics ?? []).filter(
    (m) => strategyFilter === 'all' || m.strategy === strategyFilter
  );

  const filteredResults = (activeRun?.results ?? []).filter(
    (r) => strategyFilter === 'all' || r.strategy === strategyFilter
  );

  const chartData = filteredMetrics
    .filter((m) => m.schema_validity_rate !== null || m.evidence_support_score !== null)
    .map((m) => ({
      strategy: m.strategy,
      SchemaValidity:
        m.schema_validity_rate !== null
          ? Number((m.schema_validity_rate * 100).toFixed(1))
          : 0,
      EvidenceSupport:
        m.evidence_support_score !== null
          ? Number((m.evidence_support_score * 100).toFixed(1))
          : 0,
      MissingDisclosure:
        m.missing_data_disclosure_rate !== null
          ? Number((m.missing_data_disclosure_rate * 100).toFixed(1))
          : 0,
      UnsupportedClaims:
        m.unsupported_claim_rate !== null
          ? Number((m.unsupported_claim_rate * 100).toFixed(1))
          : 0,
    }));

  const latencyChartData = useMemo(
    () =>
      filteredMetrics
        .filter((m) => typeof m.median_latency_ms === 'number')
        .map((m) => ({
          strategy: m.strategy,
          medianMs: m.median_latency_ms as number,
        })),
    [filteredMetrics]
  );

  const outcomeDistribution = useMemo(() => {
    if (!activeRun || filteredResults.length === 0) return [];
    let passed = 0;
    let failed = 0;
    let incomplete = 0;
    for (const r of filteredResults) {
      if (r.api_failed) {
        incomplete += 1;
      } else if (
        r.schema_valid &&
        r.unsupported_claims_count === 0 &&
        (!r.missing_data_expected || r.missing_data_disclosed !== false)
      ) {
        passed += 1;
      } else {
        failed += 1;
      }
    }
    return [
      { label: 'Passed', count: passed, fill: '#16806A' },
      { label: 'Failed Audit', count: failed, fill: '#E27B5B' },
      { label: 'API Incomplete', count: incomplete, fill: '#9CA8A1' },
    ].filter((item) => item.count > 0);
  }, [activeRun, filteredResults]);

  const failureBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of filteredResults) {
      for (const err of r.schema_errors) {
        counts.set(`Schema: ${err}`, (counts.get(`Schema: ${err}`) ?? 0) + 1);
      }
      for (const reason of r.unsupported_claim_reasons) {
        counts.set(
          `Unsupported: ${reason}`,
          (counts.get(`Unsupported: ${reason}`) ?? 0) + 1
        );
      }
      if (r.api_failed && r.error_message) {
        counts.set(`Error: ${r.error_message}`, (counts.get(`Error: ${r.error_message}`) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([category, count]) => ({ category, count }))
      .slice(0, 6);
  }, [filteredResults]);

  const historyTrendData = useMemo(() => {
    const completed = history
      .filter((h) => h.strategy_metrics.some((m) => m.evidence_support_score !== null))
      .slice()
      .reverse();
    if (completed.length < 2) return [];
    return completed.map((run) => {
      const eg = run.strategy_metrics.find((m) => m.strategy === 'evidence_grounded');
      const st = run.strategy_metrics.find((m) => m.strategy === 'structured');
      return {
        runTime: formatTimestamp(run.created_at),
        evidenceGrounded:
          eg?.evidence_support_score !== null && eg?.evidence_support_score !== undefined
            ? Number((eg.evidence_support_score * 100).toFixed(1))
            : null,
        structured:
          st?.evidence_support_score !== null && st?.evidence_support_score !== undefined
            ? Number((st.evidence_support_score * 100).toFixed(1))
            : null,
      };
    });
  }, [history]);

  return (
    <PageTransition className="space-y-6">
      <section className="cs-evergreen-panel p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <div className="flex items-center gap-2">
              <Award className="h-4 w-4 text-[#C9EA58]" />
              <h2 className="font-display text-lg font-bold text-[#FFFFFF]">
                Prompt Engineering Evaluation Centre
              </h2>
            </div>
            <p className="mt-1 text-xs text-[#DFE8DF]">
              Evaluates Basic, Structured Context, and Evidence-Grounded prompts across 10 explicitly labelled synthetic test scenarios persisted in SQLite.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Evaluation Execution Mode"
              value={executionMode}
              onChange={(e) =>
                setExecutionMode(
                  e.target.value as 'live_ai' | 'deterministic_dry_run'
                )
              }
              className="rounded-xl border border-[#346558] bg-[#21463D] px-3 py-2 text-xs font-medium text-[#FAF9F5] focus:border-[#C9EA58] focus:outline-none"
            >
              <option value="live_ai">Live AI Benchmark (Requires Key)</option>
              <option value="deterministic_dry_run">
                Deterministic Pipeline Dry Run (Non-LLM)
              </option>
            </select>

            <select
              aria-label="Trials per scenario"
              value={trialsPerCase}
              onChange={(e) => setTrialsPerCase(Number(e.target.value))}
              className="rounded-xl border border-[#346558] bg-[#21463D] px-3 py-2 text-xs font-medium text-[#FAF9F5] focus:border-[#C9EA58] focus:outline-none"
            >
              <option value={1}>1 trial / scenario</option>
              <option value={2}>2 trials (measures consistency)</option>
              <option value={3}>3 trials (measures consistency)</option>
            </select>

            <button
              type="button"
              onClick={() => void handleRunEvaluation()}
              disabled={loading}
              className="cs-btn-citron inline-flex items-center gap-1.5 px-4 py-2 text-xs disabled:opacity-60"
            >
              <Play className="h-3.5 w-3.5" />
              {loading ? 'Running Evaluation...' : 'Run Evaluation'}
            </button>
          </div>
        </div>
      </section>

      {error && <ErrorBanner title="Evaluation Error" message={error} />}

      {loading && (
        <div className="cs-card p-6">
          <LoadingSkeleton rows={5} />
        </div>
      )}

      {!loading && activeRun ? (
        <section className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DEE5DE] bg-[#FCFCF9] p-4 text-xs">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill
                  tone={
                    activeRun.status === 'completed'
                      ? 'jade'
                      : activeRun.status === 'provider_unconfigured'
                        ? 'amber'
                        : 'red'
                  }
                >
                  {activeRun.status}
                </StatusPill>
                <StatusPill tone="mineral">
                  Mode: {activeRun.execution_mode}
                </StatusPill>
                <span className="font-mono text-[11px] text-[#8A958C]">
                  {activeRun.run_id}
                </span>
              </div>
              <p className="text-[#25342D]">{activeRun.note}</p>
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="eval-filter" className="font-medium text-[#66746B]">
                Filter Strategy:
              </label>
              <select
                id="eval-filter"
                value={strategyFilter}
                onChange={(e) =>
                  setStrategyFilter(e.target.value as 'all' | PromptStrategy)
                }
                className="cs-input px-2.5 py-1.5 text-xs"
              >
                <option value="all">All Strategies</option>
                <option value="basic">Strategy A — Basic</option>
                <option value="structured">Strategy B — Structured</option>
                <option value="evidence_grounded">
                  Strategy C — Evidence-Grounded
                </option>
              </select>
            </div>
          </div>

          <div className="grid divide-y divide-[#DEE5DE] overflow-hidden rounded-2xl border border-[#DEE5DE] bg-[#FFFFFF] lg:grid-cols-3 lg:divide-x lg:divide-y-0">
            {filteredMetrics.map((m) => (
              <article key={m.strategy} className="p-5">
                <div className="flex items-center justify-between border-b border-[#DEE5DE] pb-3">
                  <div>
                    <h3 className="font-display text-sm font-bold capitalize text-[#25342D]">
                      {m.strategy.replace('_', ' ')}
                    </h3>
                    <p className="font-mono text-[11px] text-[#8A958C]">
                      {m.prompt_version}
                    </p>
                  </div>
                  <StatusPill tone={m.total_cases_run > 0 ? 'jade' : 'amber'}>
                    {m.total_cases_run > 0
                      ? `${m.total_cases_run} runs`
                      : 'Not evaluated'}
                  </StatusPill>
                </div>

                <dl className="mt-3 space-y-2 text-xs">
                  <div className="flex justify-between">
                    <dt className="text-[#66746B]">Schema Validity Rate</dt>
                    <dd className="tabular-nums font-semibold text-[#25342D]">
                      {formatPercentMetric(m.schema_validity_rate)}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#66746B]">Evidence-Support Score</dt>
                    <dd className="tabular-nums font-semibold text-[#167D65]">
                      {formatPercentMetric(m.evidence_support_score)}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#66746B]">Unsupported-Claim Rate</dt>
                    <dd className="tabular-nums font-semibold text-[#25342D]">
                      {formatPercentMetric(m.unsupported_claim_rate)}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#66746B]">Missing-Data Disclosure</dt>
                    <dd className="tabular-nums font-semibold text-[#167D65]">
                      {formatPercentMetric(m.missing_data_disclosure_rate)}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#66746B]">Recommendation Consistency</dt>
                    <dd className="tabular-nums font-semibold text-[#25342D]">
                      {formatPercentMetric(m.recommendation_consistency)}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#66746B]">Median Latency</dt>
                    <dd className="tabular-nums font-semibold text-[#25342D]">
                      {m.median_latency_ms !== null
                        ? `${m.median_latency_ms} ms`
                        : 'Not evaluated'}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#66746B]">Model/API Failure Rate</dt>
                    <dd className="tabular-nums font-semibold text-[#25342D]">
                      {formatPercentMetric(m.failure_rate)}
                    </dd>
                  </div>
                </dl>
                <p className="mt-3 border-t border-[#DEE5DE] pt-2 text-[11px] text-[#8A958C]">
                  {m.evaluated_label}
                </p>
              </article>
            ))}
          </div>

          {chartData.length > 0 && (
            <div className="space-y-5">
              <ChartCard
                title="Strategy Benchmark Comparison (%)"
                subtitle="Higher is better for Schema Validity, Evidence Support, and Missing Disclosure; lower is better for Unsupported Claims."
                sourceLabel="Persisted Benchmark Metrics"
                sourceTone="jade"
                tableColumns={[
                  { key: 'strategy', label: 'Strategy' },
                  { key: 'SchemaValidity', label: 'Schema Validity', unit: '%' },
                  { key: 'EvidenceSupport', label: 'Evidence Support', unit: '%' },
                  { key: 'MissingDisclosure', label: 'Missing Disclosure', unit: '%' },
                  { key: 'UnsupportedClaims', label: 'Unsupported Claims', unit: '%' },
                ]}
                tableRows={chartData}
                csvFilename={`cityshield-eval-benchmark-${activeRun.run_id}.csv`}
              >
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E4ECE5" />
                      <XAxis dataKey="strategy" tick={{ fontSize: 11, fill: '#52645D' }} stroke="#DFE8DF" />
                      <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#52645D' }} stroke="#DFE8DF" />
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Legend wrapperStyle={{ fontSize: '11px', color: '#52645D' }} />
                      <Bar dataKey="SchemaValidity" name="Schema Validity %" fill="#183A34" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="EvidenceSupport" name="Evidence Support %" fill="#16806A" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="MissingDisclosure" name="Missing Disclosure %" fill="#C9EA58" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="UnsupportedClaims" name="Unsupported Claims %" fill="#E27B5B" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>

              <div className="grid gap-5 lg:grid-cols-3">
                {/* Outcome Distribution Donut from actual scenario counts */}
                <ChartCard
                  title="Outcome Distribution"
                  subtitle="Exact scenario outcome counts recorded in this run."
                  tableColumns={[
                    { key: 'label', label: 'Outcome' },
                    { key: 'count', label: 'Scenarios' },
                  ]}
                  tableRows={outcomeDistribution}
                  csvFilename={`cityshield-eval-outcomes-${activeRun.run_id}.csv`}
                >
                  {outcomeDistribution.length === 0 ? (
                    <EmptyChartState
                      title="No scenario outcomes recorded"
                      description="Run scenarios to inspect Passed vs Failed distributions."
                      heightClass="h-44"
                    />
                  ) : (
                    <div className="space-y-2">
                      <div className="h-40 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={outcomeDistribution}
                              dataKey="count"
                              nameKey="label"
                              cx="50%"
                              cy="50%"
                              innerRadius={38}
                              outerRadius={60}
                              paddingAngle={2}
                            >
                              {outcomeDistribution.map((entry) => (
                                <Cell key={entry.label} fill={entry.fill} />
                              ))}
                            </Pie>
                            <Tooltip content={<ChartTooltip unitMap={{ count: 'scenarios' }} />} />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                      <div className="flex flex-wrap justify-center gap-2 text-[11px]">
                        {outcomeDistribution.map((item) => (
                          <span key={item.label} className="inline-flex items-center gap-1 font-medium text-[#263531]">
                            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: item.fill }} />
                            {item.label}: <strong>{item.count}</strong>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </ChartCard>

                {/* Recorded Strategy Latency Chart */}
                <ChartCard
                  title="Median Strategy Latency (ms)"
                  subtitle="Measured response latency across evaluated scenarios."
                  tableColumns={[
                    { key: 'strategy', label: 'Strategy' },
                    { key: 'medianMs', label: 'Median Latency', unit: 'ms' },
                  ]}
                  tableRows={latencyChartData}
                  csvFilename={`cityshield-eval-latency-${activeRun.run_id}.csv`}
                >
                  {latencyChartData.length === 0 ? (
                    <EmptyChartState
                      title="Latency not recorded"
                      description="Latency measurements are recorded when benchmark scenarios run."
                      heightClass="h-44"
                    />
                  ) : (
                    <div className="h-44 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={latencyChartData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E4ECE5" />
                          <XAxis dataKey="strategy" tick={{ fontSize: 10, fill: '#52645D' }} stroke="#DFE8DF" />
                          <YAxis unit=" ms" tick={{ fontSize: 10, fill: '#52645D' }} width={50} stroke="#DFE8DF" />
                          <Tooltip content={<ChartTooltip unitMap={{ medianMs: 'ms' }} />} />
                          <Bar dataKey="medianMs" name="Median Latency" fill="#16806A" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </ChartCard>

                {/* Real Recorded Failure Categories */}
                <ChartCard
                  title="Failure Analysis"
                  subtitle="Breakdown of real recorded audit failures and errors."
                >
                  {failureBreakdown.length === 0 ? (
                    <EmptyChartState
                      title="Zero recorded failures"
                      description="All evaluated results passed schema and citation checks without recorded errors."
                      heightClass="h-44"
                    />
                  ) : (
                    <ul className="max-h-44 space-y-1.5 overflow-auto text-xs">
                      {failureBreakdown.map((item) => (
                        <li
                          key={item.category}
                          className="flex items-center justify-between gap-2 rounded-lg border border-[#E27B5B]/35 bg-[#FFFFFF] px-3 py-2"
                        >
                          <span className="truncate text-[#263531]">{item.category}</span>
                          <span className="font-mono font-bold text-[#9B492E]">
                            {item.count}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </ChartCard>
              </div>

              {historyTrendData.length >= 2 && (
                <ChartCard
                  title="Evaluation History Trend"
                  subtitle="Evidence-support score (%) across persisted SQLite evaluation runs."
                  sourceLabel="SQLite Run History"
                  tableColumns={[
                    { key: 'runTime', label: 'Run Timestamp' },
                    { key: 'evidenceGrounded', label: 'Evidence-Grounded', unit: '%' },
                    { key: 'structured', label: 'Structured', unit: '%' },
                  ]}
                  tableRows={historyTrendData}
                  csvFilename="cityshield-eval-history-trend.csv"
                >
                  <div className="h-52 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={historyTrendData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E4ECE5" />
                        <XAxis dataKey="runTime" tick={{ fontSize: 10, fill: '#52645D' }} stroke="#DFE8DF" />
                        <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 10, fill: '#52645D' }} stroke="#DFE8DF" />
                        <Tooltip content={<ChartTooltip unitMap={{ evidenceGrounded: '%', structured: '%' }} />} />
                        <Legend wrapperStyle={{ fontSize: '11px', color: '#52645D' }} />
                        <Line type="monotone" dataKey="evidenceGrounded" name="Evidence-Grounded %" stroke="#16806A" strokeWidth={2.2} connectNulls={false} />
                        <Line type="monotone" dataKey="structured" name="Structured %" stroke="#183A34" strokeWidth={1.8} connectNulls={false} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </ChartCard>
              )}
            </div>
          )}

          {filteredResults.length > 0 && (
            <div className="grid gap-5 lg:grid-cols-12">
              <div className="overflow-hidden rounded-2xl border border-[#DEE5DE] bg-[#FFFFFF] lg:col-span-7">
                <div className="border-b border-[#DEE5DE] px-5 py-4">
                  <h3 className="font-display text-sm font-bold text-[#25342D]">
                    Scenario Results & Automated Audits ({filteredResults.length})
                  </h3>
                  <p className="text-xs text-[#66746B]">
                    Click any row to inspect failure details or record a human-reviewed evaluation note.
                  </p>
                </div>
                <div className="max-h-[420px] overflow-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-[#FCFCF9] text-[#66746B]">
                      <tr>
                        <th className="px-4 py-2.5 font-semibold">Scenario</th>
                        <th className="px-3 py-2.5 font-semibold">Strategy</th>
                        <th className="px-3 py-2.5 font-semibold">Schema</th>
                        <th className="px-3 py-2.5 font-semibold">Unsupported</th>
                        <th className="px-3 py-2.5 font-semibold">Review</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DEE5DE]">
                      {filteredResults.map((res) => (
                        <tr
                          key={res.result_id}
                          onClick={() => {
                            setSelectedResult(res);
                            setReviewNotes(res.human_review_notes ?? '');
                          }}
                          className={`cursor-pointer transition hover:bg-[#EAF0EA]/60 ${
                            selectedResult?.result_id === res.result_id
                              ? 'bg-[#EAF0EA]'
                              : 'bg-[#FFFFFF]'
                          }`}
                        >
                          <td className="px-4 py-2.5">
                            <p className="font-medium text-[#25342D]">
                              {res.case_title}
                            </p>
                            <p className="text-[10px] text-[#8A958C]">
                              {res.assessment_source} • trial {res.trial_index}
                            </p>
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[11px] text-[#167D65]">
                            {res.strategy}
                          </td>
                          <td className="px-3 py-2.5">
                            {res.schema_valid ? (
                              <CheckCircle2 className="h-4 w-4 text-[#167D65]" />
                            ) : (
                              <AlertTriangle className="h-4 w-4 text-[#B42336]" />
                            )}
                          </td>
                          <td className="tabular-nums px-3 py-2.5 text-[#25342D]">
                            {res.unsupported_claims_count}
                          </td>
                          <td className="px-3 py-2.5">
                            <StatusPill
                              tone={
                                res.human_review_status === 'reviewed'
                                  ? 'emerald'
                                  : 'mineral'
                              }
                            >
                              {res.human_review_status}
                            </StatusPill>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="rounded-2xl border border-[#DEE5DE] bg-[#FCFCF9] p-5 lg:col-span-5">
                <div className="mb-3 flex items-center gap-2">
                  <ClipboardCheck className="h-4 w-4 text-[#167D65]" />
                  <h3 className="font-display text-sm font-bold text-[#25342D]">
                    Result Inspector & Human Review
                  </h3>
                </div>
                {!selectedResult ? (
                  <p className="text-xs text-[#66746B]">
                    Select a scenario row to inspect automated audit findings, schema validation errors, and record human-reviewed qualitative judgement.
                  </p>
                ) : (
                  <div className="space-y-3 text-xs">
                    <div className="rounded-xl border border-[#DEE5DE] bg-[#FFFFFF] p-3">
                      <p className="font-semibold text-[#25342D]">
                        {selectedResult.case_title} ({selectedResult.strategy})
                      </p>
                      <p className="mt-1 text-[11px] text-[#66746B]">
                        Source: {selectedResult.assessment_source} • Evidence support:{' '}
                        {formatPercentMetric(selectedResult.evidence_support_score)}
                      </p>
                      {selectedResult.schema_errors.length > 0 && (
                        <p className="mt-1 text-[#B42336]">
                          Schema errors: {selectedResult.schema_errors.join('; ')}
                        </p>
                      )}
                      {selectedResult.unsupported_claim_reasons.length > 0 && (
                        <p className="mt-1 text-[#B42336]">
                          Unsupported claims:{' '}
                          {selectedResult.unsupported_claim_reasons.join('; ')}
                        </p>
                      )}
                    </div>

                    {selectedResult.raw_output_excerpt && (
                      <div>
                        <p className="mb-1 font-semibold text-[#25342D]">
                          Output Excerpt
                        </p>
                        <pre className="max-h-36 overflow-auto whitespace-pre-wrap rounded-xl border border-[#DEE5DE] bg-[#F7F7F2] p-3 font-mono text-[11px] text-[#25342D]">
                          {selectedResult.raw_output_excerpt}
                        </pre>
                      </div>
                    )}

                    <div className="border-t border-[#DEE5DE] pt-3">
                      <label
                        htmlFor="human-review-notes"
                        className="mb-1 block font-semibold text-[#25342D]"
                      >
                        Human Reviewer Assessment Notes
                      </label>
                      <textarea
                        id="human-review-notes"
                        rows={3}
                        value={reviewNotes}
                        onChange={(e) => setReviewNotes(e.target.value)}
                        placeholder="Record human qualitative verification of evidence grounding..."
                        className="cs-input w-full p-2.5 text-xs"
                      />
                      <div className="mt-2 flex gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            void handleSaveHumanReview(selectedResult, 'reviewed')
                          }
                          className="cs-btn-primary px-3 py-1.5 text-xs"
                        >
                          Mark Human-Reviewed
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void handleSaveHumanReview(selectedResult, 'unreviewed')
                          }
                          className="cs-btn-secondary px-3 py-1.5 text-xs"
                        >
                          Reset Review
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      ) : (
        !loading && (
          <div className="space-y-3">
            <EmptyState
              icon={<Award className="h-5 w-5" />}
              title="No evaluation results yet."
              description="Run a Live AI evaluation (with OPENAI_API_KEY configured) or a Deterministic Pipeline Dry Run across the 10 curated synthetic test scenarios."
            />
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => void handleRunEvaluation()}
                className="cs-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
              >
                <Play className="h-3.5 w-3.5 text-[#C9EA58]" />
                Run First Evaluation
              </button>
            </div>
          </div>
        )
      )}

      <section className="grid gap-5 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#DEE5DE] bg-[#FFFFFF] p-5 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-[#25342D]">
              Curated Synthetic Evaluation Scenarios ({cases.length})
            </h3>
            <StatusPill tone="amber">SYNTHETIC FIXTURES ONLY</StatusPill>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {cases.map((c) => (
              <div
                key={c.case_id}
                className="rounded-xl border border-[#DEE5DE] bg-[#FCFCF9] p-3 text-xs"
              >
                <p className="font-semibold text-[#25342D]">{c.title}</p>
                <p className="mt-0.5 text-[11px] font-semibold text-[#167D65]">
                  {c.category}
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-[#66746B]">
                  {c.description}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-[#DEE5DE] bg-[#FCFCF9] p-5 lg:col-span-5">
          <div className="mb-3 flex items-center gap-2">
            <History className="h-4 w-4 text-[#167D65]" />
            <h3 className="font-display text-sm font-bold text-[#25342D]">
              Persisted Evaluation History ({history.length})
            </h3>
          </div>
          {history.length === 0 ? (
            <p className="text-xs text-[#66746B]">
              No saved evaluation runs in SQLite yet.
            </p>
          ) : (
            <div className="max-h-80 space-y-2 overflow-auto">
              {history.map((run) => (
                <button
                  key={run.run_id}
                  type="button"
                  onClick={() => void handleSelectHistoryRun(run.run_id)}
                  className={`flex w-full items-center justify-between rounded-xl border p-3 text-left text-xs transition ${
                    activeRun?.run_id === run.run_id
                      ? 'border-[#167D65] bg-[#EAF0EA]'
                      : 'border-[#DEE5DE] bg-[#FFFFFF] hover:bg-[#EAF0EA]/50'
                  }`}
                >
                  <div>
                    <p className="font-semibold text-[#25342D]">
                      {run.execution_mode === 'live_ai'
                        ? 'Live AI Run'
                        : 'Deterministic Dry Run'}
                    </p>
                    <p className="text-[11px] tabular-nums text-[#8A958C]">
                      {formatTimestamp(run.created_at)}
                    </p>
                  </div>
                  <StatusPill
                    tone={
                      run.status === 'completed'
                        ? 'jade'
                        : run.status === 'provider_unconfigured'
                          ? 'amber'
                          : 'red'
                    }
                  >
                    {run.status}
                  </StatusPill>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </PageTransition>
  );
}
