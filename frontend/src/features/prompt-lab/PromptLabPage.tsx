import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FlaskConical,
  Lock,
  Play,
  RefreshCw,
} from 'lucide-react';
import { PageTransition } from '@/components/animations';
import { ChartCard } from '@/components/charts/ChartCard';
import { ChartTooltip } from '@/components/charts/ChartTooltip';
import { InsightPanel } from '@/components/common/EvidencePanel';
import { ErrorBanner, LoadingSkeleton } from '@/components/common/Feedback';
import { StatusPill } from '@/components/common/StatusBadge';
import { LocationSearch } from '@/components/forms/LocationSelector';
import { useAppContext } from '@/hooks/useAppContext';
import { ApiError, apiClient } from '@/services/apiClient';
import type {
  AnalyzeResponse,
  EnvironmentalSnapshot,
  PromptPreviewResponse,
  PromptStrategy,
  PromptTemplateInfo,
} from '@/types/environment';
import { formatTimestamp } from '@/utils/formatters';

const ALL_STRATEGIES: PromptStrategy[] = ['basic', 'structured', 'evidence_grounded'];

export function PromptLabPage() {
  const {
    selectedLocation,
    setSelectedLocation,
    snapshot,
    activity,
    setActivity,
    forecastWindowHours,
    setForecastWindowHours,
    refreshSnapshot,
    notify,
  } = useAppContext();

  const [frozenSnapshotOverride, setFrozenSnapshotOverride] =
    useState<EnvironmentalSnapshot | null>(null);
  const frozenSnapshot = frozenSnapshotOverride ?? snapshot;
  const [promptsMeta, setPromptsMeta] = useState<PromptTemplateInfo[]>([]);
  const [selectedStrategies, setSelectedStrategies] = useState<PromptStrategy[]>([
    'basic',
    'structured',
    'evidence_grounded',
  ]);
  const [customQuestion, setCustomQuestion] = useState('');
  const [previews, setPreviews] = useState<
    Partial<Record<PromptStrategy, PromptPreviewResponse>>
  >({});
  const [results, setResults] = useState<
    Partial<Record<PromptStrategy, AnalyzeResponse>>
  >({});
  const [activeTab, setActiveTab] = useState<
    'outputs' | 'prompts' | 'context' | 'json'
  >('outputs');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const labChartRows = useMemo(() => {
    return ALL_STRATEGIES.flatMap((s) => {
      const res = results[s];
      if (!res) return [];
      const refCount = res.evidence_audit.referenced_fields.length;
      const verCount = res.evidence_audit.verified_fields.length;
      const unrecCount = res.evidence_audit.unrecognized_fields.length;
      const supportPct =
        refCount > 0 ? Number(((verCount / refCount) * 100).toFixed(1)) : 0;
      const unsupportedPct =
        refCount > 0 ? Number(((unrecCount / refCount) * 100).toFixed(1)) : 0;
      return [
        {
          strategy: s.replace('_', ' '),
          latencyMs: res.execution_duration_ms,
          schemaValid: res.validation_passed ? 100 : 0,
          evidenceSupportPct: supportPct,
          missingDisclosedPct: res.evidence_audit.missing_disclosure_complete
            ? 100
            : 0,
          unsupportedPct,
        },
      ];
    });
  }, [results]);

  useEffect(() => {
    void apiClient
      .fetchPrompts()
      .then((res) => setPromptsMeta(res.prompts))
      .catch(() => {});
  }, []);

  const handleCaptureFreshFrozenSnapshot = async () => {
    const fresh = await refreshSnapshot(true, selectedLocation);
    if (fresh) {
      setFrozenSnapshotOverride(fresh);
      setResults({});
      setPreviews({});
      notify({
        type: 'info',
        title: 'Frozen snapshot locked',
        description: `All strategies will run against ${fresh.snapshot_id}.`,
      });
    }
  };

  const toggleStrategy = (s: PromptStrategy) => {
    setSelectedStrategies((prev) =>
      prev.includes(s)
        ? prev.length > 1
          ? prev.filter((item) => item !== s)
          : prev
        : [...prev, s]
    );
  };

  const handlePreviewPrompts = async () => {
    if (!frozenSnapshot) return;
    setLoading(true);
    setError(null);
    try {
      const entries = await Promise.all(
        selectedStrategies.map(async (s) => {
          const preview = await apiClient.previewPrompt({
            snapshot: frozenSnapshot,
            activity,
            forecast_window_hours: forecastWindowHours,
            strategy: s,
            question: customQuestion.trim() || null,
          });
          return [s, preview] as const;
        })
      );
      setPreviews(Object.fromEntries(entries));
      setActiveTab('prompts');
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Failed to preview prompts.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleRunComparison = async (strategiesToRun: PromptStrategy[]) => {
    if (!frozenSnapshot) return;
    setLoading(true);
    setError(null);
    try {
      const nextResults: Partial<Record<PromptStrategy, AnalyzeResponse>> = {
        ...results,
      };
      for (const s of strategiesToRun) {
        const res = await apiClient.runAnalysis({
          snapshot: frozenSnapshot,
          activity,
          forecast_window_hours: forecastWindowHours,
          strategy: s,
          question: customQuestion.trim() || null,
        });
        nextResults[s] = res;
      }
      setResults(nextResults);
      setActiveTab('outputs');
      notify({
        type: 'success',
        title: 'Prompt strategy run completed',
        description: `Executed ${strategiesToRun.length} strategy(ies) on identical snapshot ${frozenSnapshot.snapshot_id}.`,
      });
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Failed to run prompt strategy comparison.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <PageTransition className="space-y-6">
      <section className="overflow-hidden rounded-2xl border border-[#DFE8DF] bg-[#FFFFFF]">
        <div className="flex flex-col justify-between gap-4 bg-[#183A34] px-6 py-5 text-[#FAF9F5] lg:flex-row lg:items-center">
          <div>
            <div className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-[#C9EA58]" />
              <h2 className="font-display text-lg font-bold text-[#FFFFFF]">
                Controlled Prompt Experiment Setup
              </h2>
            </div>
            <p className="mt-1 text-xs text-[#DFE8DF]">
              Lock one immutable environmental snapshot so Basic, Structured Context, and Evidence-Grounded prompts run on identical input data.
            </p>
          </div>

          {frozenSnapshot && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#2D5A4E] bg-[#21463D] px-3.5 py-2 text-xs text-[#FAF9F5]">
              <Lock className="h-3.5 w-3.5 text-[#C9EA58]" />
              <span className="font-semibold">Frozen Snapshot:</span>
              <span className="font-mono font-semibold text-[#C9EA58]">
                {frozenSnapshot.snapshot_id}
              </span>
              <span className="text-[#8FA299]">•</span>
              <span className="font-mono tabular-nums text-[#DFE8DF]">
                {formatTimestamp(
                  frozenSnapshot.retrieved_at,
                  frozenSnapshot.location.timezone
                )}
              </span>
            </div>
          )}
        </div>

        <div className="grid gap-4 p-5 sm:px-6 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52645D]">
              Location
            </label>
            <LocationSearch
              selectedLocation={selectedLocation}
              onSelect={async (loc) => {
                setSelectedLocation(loc);
                const fresh = await apiClient.fetchEnvironment(loc, false);
                setFrozenSnapshotOverride(fresh);
                setResults({});
                setPreviews({});
              }}
              compact
              allowGeolocation={false}
            />
            <button
              type="button"
              onClick={() => void handleCaptureFreshFrozenSnapshot()}
              className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#16806A] hover:underline"
            >
              <RefreshCw className="h-3 w-3" />
              Lock New Live Snapshot
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:col-span-7">
            <div>
              <label
                htmlFor="lab-activity"
                className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52645D]"
              >
                Activity Context
              </label>
              <input
                id="lab-activity"
                type="text"
                value={activity}
                onChange={(e) => setActivity(e.target.value)}
                className="cs-input w-full px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label
                htmlFor="lab-window"
                className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52645D]"
              >
                Forecast Window (Hours)
              </label>
              <select
                id="lab-window"
                value={forecastWindowHours}
                onChange={(e) => setForecastWindowHours(Number(e.target.value))}
                className="cs-input w-full px-3 py-2 text-xs"
              >
                {[6, 12, 24, 48].map((h) => (
                  <option key={h} value={h}>
                    Next {h} hours
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label
                htmlFor="lab-question"
                className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52645D]"
              >
                Optional Test Question (leave blank for general risk assessment)
              </label>
              <input
                id="lab-question"
                type="text"
                value={customQuestion}
                onChange={(e) => setCustomQuestion(e.target.value)}
                placeholder="e.g. Should I cycle to campus or are roads flooded?"
                className="cs-input w-full px-3 py-2 text-xs"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#DFE8DF] bg-[#FAF9F5] px-5 py-4 sm:px-6">
          <div className="flex flex-wrap gap-2">
            {ALL_STRATEGIES.map((s) => {
              const meta = promptsMeta.find((p) => p.strategy === s);
              const checked = selectedStrategies.includes(s);
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => toggleStrategy(s)}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                    checked
                      ? 'border-[#183A34] bg-[#183A34] text-[#C9EA58]'
                      : 'border-[#DFE8DF] bg-[#FFFFFF] text-[#52645D]'
                  }`}
                >
                  <span>{meta?.label ?? s}</span>
                  <span className="font-mono text-[10px] opacity-85">
                    {meta?.active_version ?? ''}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handlePreviewPrompts()}
              disabled={loading || !frozenSnapshot}
              className="cs-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
            >
              <Eye className="h-3.5 w-3.5 text-[#16806A]" />
              Preview Prompts
            </button>
            <button
              type="button"
              onClick={() => void handleRunComparison(selectedStrategies)}
              disabled={loading || !frozenSnapshot}
              className="cs-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs disabled:opacity-60"
            >
              <Play className="h-3.5 w-3.5 text-[#C9EA58]" />
              {loading ? 'Executing...' : 'Run Selected Side by Side'}
            </button>
          </div>
        </div>
      </section>

      {error && <ErrorBanner title="Prompt Laboratory Error" message={error} />}

      {/* Editorial Tab Rail */}
      <div className="flex flex-wrap gap-2 border-b border-[#DFE8DF] pb-2">
        {(
          [
            ['outputs', 'Side-by-Side Outputs & Validation'],
            ['prompts', 'Prompt Inputs (System & User)'],
            ['context', 'Frozen Environmental Context'],
            ['json', 'Structured JSON & Schema Audit'],
          ] as const
        ).map(([tabKey, label]) => (
          <button
            key={tabKey}
            type="button"
            onClick={() => setActiveTab(tabKey)}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${
              activeTab === tabKey
                ? 'bg-[#183A34] text-[#C9EA58]'
                : 'bg-[#FAF9F5] text-[#52645D] hover:bg-[#EAEFE9] hover:text-[#183A34]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading && (
        <div className="cs-card p-6">
          <LoadingSkeleton rows={5} />
        </div>
      )}

      {!loading && activeTab === 'outputs' && (
        <div className="space-y-5">
          {labChartRows.length > 0 && (
            <div className="grid gap-5 lg:grid-cols-2">
              <ChartCard
                title="Measured Audit Rates Across Strategies (%)"
                subtitle={`Strictly computed from frozen snapshot ${frozenSnapshot?.snapshot_id ?? ''} outputs — never synthetic scores.`}
                sourceLabel="Measured Audits"
                sourceTone="jade"
                tableColumns={[
                  { key: 'strategy', label: 'Strategy' },
                  { key: 'schemaValid', label: 'Schema Pass', unit: '%' },
                  { key: 'evidenceSupportPct', label: 'Verified Citation Share', unit: '%' },
                  { key: 'missingDisclosedPct', label: 'Missing Disclosed', unit: '%' },
                  { key: 'unsupportedPct', label: 'Unrecognized Fields', unit: '%' },
                ]}
                tableRows={labChartRows}
                csvFilename="cityshield-prompt-lab-audits.csv"
              >
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={labChartRows}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E4ECE5" />
                      <XAxis dataKey="strategy" tick={{ fontSize: 11, fill: '#52645D' }} stroke="#DFE8DF" />
                      <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#52645D' }} stroke="#DFE8DF" />
                      <Tooltip content={<ChartTooltip unitMap={{ schemaValid: '%', evidenceSupportPct: '%', missingDisclosedPct: '%', unsupportedPct: '%' }} />} />
                      <Legend wrapperStyle={{ fontSize: '11px', color: '#52645D' }} />
                      <Bar dataKey="schemaValid" name="Schema Valid %" fill="#183A34" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="evidenceSupportPct" name="Verified Fields %" fill="#16806A" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="missingDisclosedPct" name="Missing Disclosure %" fill="#C9EA58" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="unsupportedPct" name="Unrecognized %" fill="#E27B5B" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>

              <ChartCard
                title="Measured Execution Duration (ms)"
                subtitle="Actual wall-clock time spent executing each prompt strategy on the backend."
                sourceLabel="Latency (ms)"
                tableColumns={[
                  { key: 'strategy', label: 'Strategy' },
                  { key: 'latencyMs', label: 'Execution Time', unit: 'ms' },
                ]}
                tableRows={labChartRows}
                csvFilename="cityshield-prompt-lab-latency.csv"
              >
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={labChartRows}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E4ECE5" />
                      <XAxis dataKey="strategy" tick={{ fontSize: 11, fill: '#52645D' }} stroke="#DFE8DF" />
                      <YAxis unit=" ms" tick={{ fontSize: 11, fill: '#52645D' }} width={58} stroke="#DFE8DF" />
                      <Tooltip content={<ChartTooltip unitMap={{ latencyMs: 'ms' }} />} />
                      <Bar dataKey="latencyMs" name="Execution Time" fill="#16806A" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>
            </div>
          )}

        <div className="grid gap-5 lg:grid-cols-3">
          {selectedStrategies.map((s) => {
            const res = results[s];
            const meta = promptsMeta.find((p) => p.strategy === s);
            return (
              <div
                key={s}
                className="flex flex-col rounded-2xl border border-[#DEE5DE] bg-[#FFFFFF] p-5"
              >
                <div className="mb-3 flex items-center justify-between gap-2 border-b border-[#DEE5DE] pb-3">
                  <div>
                    <h3 className="font-display text-sm font-bold text-[#25342D]">
                      {meta?.label ?? s}
                    </h3>
                    <p className="font-mono text-[11px] text-[#8A958C]">
                      {meta?.active_version ?? res?.prompt_version}
                    </p>
                  </div>
                  {res && (
                    <StatusPill tone={res.validation_passed ? 'jade' : 'amber'}>
                      {res.validation_passed ? (
                        <>
                          <CheckCircle2 className="h-3 w-3" />
                          Schema Pass
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="h-3 w-3" />
                          Schema Fail
                        </>
                      )}
                    </StatusPill>
                  )}
                </div>

                {!res ? (
                  <p className="text-xs text-[#66746B]">
                    Click “Run Selected Side by Side” to execute this strategy against snapshot{' '}
                    <span className="font-mono font-medium text-[#167D65]">
                      {frozenSnapshot?.snapshot_id}
                    </span>
                    .
                  </p>
                ) : (
                  <InsightPanel analysis={res} />
                )}
              </div>
            );
          })}
        </div>
        </div>
      )}

      {!loading && activeTab === 'prompts' && (
        <div className="grid gap-5 lg:grid-cols-3">
          {selectedStrategies.map((s) => {
            const p =
              previews[s] ??
              (results[s]
                ? {
                    strategy: s,
                    prompt_version: results[s]!.prompt_version,
                    snapshot_id: results[s]!.snapshot_id,
                    snapshot_timestamp: results[s]!.snapshot_timestamp,
                    system_prompt: results[s]!.rendered_prompt.system_prompt,
                    user_prompt: results[s]!.rendered_prompt.user_prompt,
                  }
                : undefined);
            return (
              <div
                key={s}
                className="rounded-2xl border border-[#DEE5DE] bg-[#FFFFFF] p-5"
              >
                <h3 className="font-display text-sm font-bold text-[#25342D]">
                  {s} ({p?.prompt_version ?? 'click Preview Prompts'})
                </h3>
                {!p ? (
                  <p className="mt-2 text-xs text-[#66746B]">
                    Click “Preview Prompts” above to inspect exact system and user instructions.
                  </p>
                ) : (
                  <div className="mt-3 space-y-3 text-xs">
                    <div>
                      <p className="mb-1 font-semibold text-[#167D65]">
                        System Instruction
                      </p>
                      <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-xl border border-[#DEE5DE] bg-[#F7F7F2] p-3 font-mono text-[11px] text-[#25342D]">
                        {p.system_prompt}
                      </pre>
                    </div>
                    <div>
                      <p className="mb-1 font-semibold text-[#167D65]">User Prompt</p>
                      <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-xl border border-[#DEE5DE] bg-[#F7F7F2] p-3 font-mono text-[11px] text-[#25342D]">
                        {p.user_prompt}
                      </pre>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {!loading && activeTab === 'context' && frozenSnapshot && (
        <div className="rounded-2xl border border-[#DEE5DE] bg-[#FFFFFF] p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-[#25342D]">
              Frozen Environmental Snapshot ({frozenSnapshot.snapshot_id})
            </h3>
            <StatusPill tone="sage">
              Quality: {frozenSnapshot.data_quality.overall_status}
            </StatusPill>
          </div>
          <pre className="max-h-[540px] overflow-auto rounded-xl border border-[#DEE5DE] bg-[#F7F7F2] p-4 font-mono text-[11px] text-[#25342D]">
            {JSON.stringify(frozenSnapshot, null, 2)}
          </pre>
        </div>
      )}

      {!loading && activeTab === 'json' && (
        <div className="grid gap-5 lg:grid-cols-3">
          {selectedStrategies.map((s) => {
            const res = results[s];
            return (
              <div
                key={s}
                className="rounded-2xl border border-[#DEE5DE] bg-[#FFFFFF] p-5"
              >
                <h3 className="font-display text-sm font-bold text-[#25342D]">
                  {s} — Schema & Audit
                </h3>
                {!res ? (
                  <p className="mt-2 text-xs text-[#66746B]">No run output yet.</p>
                ) : (
                  <div className="mt-3 space-y-3 text-xs">
                    <div className="rounded-xl border border-[#DEE5DE] bg-[#FCFCF9] p-3 text-[#66746B]">
                      <p>
                        <strong className="text-[#25342D]">AI Executed:</strong>{' '}
                        {res.ai_executed ? 'Yes' : 'No'}
                      </p>
                      <p>
                        <strong className="text-[#25342D]">
                          Repair Attempted:
                        </strong>{' '}
                        {res.repair_attempted ? 'Yes' : 'No'}
                      </p>
                      <p>
                        <strong className="text-[#25342D]">Duration:</strong>{' '}
                        {res.execution_duration_ms} ms
                      </p>
                      {res.validation_errors.length > 0 && (
                        <p className="mt-1 text-[#B42336]">
                          <strong>Validation Errors:</strong>{' '}
                          {res.validation_errors.join('; ')}
                        </p>
                      )}
                    </div>
                    <pre className="max-h-96 overflow-auto rounded-xl border border-[#DEE5DE] bg-[#F7F7F2] p-3 font-mono text-[11px] text-[#25342D]">
                      {JSON.stringify(
                        res.structured_output ?? res.deterministic_fallback,
                        null,
                        2
                      )}
                    </pre>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </PageTransition>
  );
}
