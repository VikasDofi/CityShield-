import { useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { StatusPill } from '@/components/common/StatusBadge';
import type { AnalyzeResponse, StructuredAnalysisOutput } from '@/types/environment';

interface InsightPanelProps {
  analysis: AnalyzeResponse;
  showPromptDetails?: boolean;
}

const PRIORITY_TONE: Record<string, 'red' | 'amber' | 'emerald'> = {
  high: 'red',
  medium: 'amber',
  low: 'emerald',
};

/**
 * Editorial InsightPanel displaying AI or deterministic fallback environmental interpretation,
 * supporting evidence citations, proportionate recommendations, limitations, and prompt audit.
 */
export function InsightPanel({
  analysis,
  showPromptDetails = false,
}: InsightPanelProps) {
  const [promptExpanded, setPromptExpanded] = useState(false);

  const output: StructuredAnalysisOutput | null =
    analysis.structured_output ?? analysis.deterministic_fallback;

  return (
    <div className="space-y-5">
      {/* Execution Metadata Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-y border-[#DFE8DF] bg-[#F7F5EF] px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          {analysis.ai_executed ? (
            <StatusPill tone="citron">
              <Sparkles className="h-3 w-3" />
              AI Executed ({analysis.model || analysis.ai_provider})
            </StatusPill>
          ) : (
            <StatusPill tone="coral">
              <Cpu className="h-3 w-3" />
              Deterministic Fallback (No AI Executed)
            </StatusPill>
          )}
          <StatusPill tone="mineral">
            Strategy: {analysis.strategy} ({analysis.prompt_version})
          </StatusPill>
          <StatusPill tone={analysis.validation_passed ? 'emerald' : 'coral'}>
            {analysis.validation_passed ? (
              <>
                <CheckCircle2 className="h-3 w-3" />
                Schema Valid
              </>
            ) : (
              <>
                <AlertTriangle className="h-3 w-3" />
                Schema Unvalidated
              </>
            )}
          </StatusPill>
          {analysis.execution_duration_ms > 0 && (
            <span className="font-mono tabular-nums text-xs text-[#52645D]">
              {analysis.execution_duration_ms} ms
            </span>
          )}
        </div>
        <span className="font-mono text-[11px] text-[#8FA299]">
          Snapshot {analysis.snapshot_id}
        </span>
      </div>

      {analysis.message && (
        <div className="rounded-xl border border-[#E27B5B]/45 bg-[#E27B5B]/[0.1] px-4 py-3 text-xs text-[#9B492E]">
          <p className="font-medium">{analysis.message}</p>
        </div>
      )}

      {analysis.ai_executed && !analysis.structured_output && analysis.raw_output && (
        <div className="border-l-2 border-[#167D65] pl-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#167D65]">
            <Bot className="h-4 w-4" />
            AI Response ({analysis.strategy})
          </div>
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#25342D]">
            {analysis.raw_output}
          </p>
        </div>
      )}

      {output && (
        <div className="space-y-6">
          {/* Editorial Summary Lead */}
          <div className="border-l-2 border-[#167D65] bg-[#FCFCF9] py-2 pl-5 pr-4">
            <h4 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#167D65]">
              {analysis.structured_output
                ? 'Evidence-Grounded Summary'
                : 'Deterministic Rule Summary'}
            </h4>
            <p className="mt-2 text-base leading-relaxed text-[#25342D]">
              {output.summary}
            </p>
          </div>

          {/* Asymmetric Concerns & Recommendations */}
          <div className="grid gap-6 lg:grid-cols-12">
            {output.concerns.length > 0 && (
              <div className="lg:col-span-6">
                <h4 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.1em] text-[#25342D]">
                  <ShieldAlert className="h-4 w-4 text-[#167D65]" />
                  Potential Environmental Concerns ({output.concerns.length})
                </h4>
                <div className="divide-y divide-[#DEE5DE] rounded-xl border border-[#DEE5DE] bg-[#FFFFFF]">
                  {output.concerns.map((concern, idx) => (
                    <div key={`${concern.title}-${idx}`} className="p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-[#25342D]">
                          {concern.title}
                        </p>
                        <StatusPill tone="sage">
                          Confidence: {concern.confidence}
                        </StatusPill>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#66746B]">
                        {concern.explanation}
                      </p>
                      {concern.evidence.length > 0 && (
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {concern.evidence.map((ev) => (
                            <span
                              key={ev}
                              className="rounded-md border border-[#DCE5DF] bg-[#EAF0EA] px-2 py-0.5 font-mono text-[10px] font-medium text-[#167D65]"
                            >
                              {ev}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {output.recommendations.length > 0 && (
              <div
                className={
                  output.concerns.length > 0 ? 'lg:col-span-6' : 'lg:col-span-12'
                }
              >
                <h4 className="mb-3 text-xs font-semibold uppercase tracking-[0.1em] text-[#25342D]">
                  Practical Recommendations ({output.recommendations.length})
                </h4>
                <div className="divide-y divide-[#DEE5DE] rounded-xl border border-[#DEE5DE] bg-[#FCFCF9]">
                  {output.recommendations.map((rec, idx) => (
                    <div
                      key={`${rec.action}-${idx}`}
                      className="flex flex-col gap-2 p-4 sm:flex-row sm:items-start sm:justify-between"
                    >
                      <div>
                        <p className="text-sm font-semibold text-[#25342D]">
                          {rec.action}
                        </p>
                        <p className="mt-1 text-xs text-[#66746B]">
                          Supporting evidence: {rec.reason}
                        </p>
                      </div>
                      <StatusPill
                        tone={PRIORITY_TONE[rec.priority] ?? 'mineral'}
                        className="shrink-0 capitalize"
                      >
                        {rec.priority} priority
                      </StatusPill>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {output.limitations.length > 0 && (
            <div className="cs-surface-muted p-4">
              <h4 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#66746B]">
                Limitations & Source Disclaimers
              </h4>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-relaxed text-[#66746B]">
                {output.limitations.map((lim, idx) => (
                  <li key={idx}>{lim}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {analysis.evidence_audit.referenced_fields.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DEE5DE] bg-[#FCFCF9] px-4 py-3 text-xs">
          <span className="font-semibold text-[#25342D]">
            Automated Evidence Field Audit
          </span>
          <div className="flex flex-wrap gap-3 text-[#66746B]">
            <span>
              Verified citations:{' '}
              <strong className="text-[#167D65]">
                {analysis.evidence_audit.verified_fields.length}
              </strong>
            </span>
            <span>•</span>
            <span>
              Unrecognized fields:{' '}
              <strong
                className={
                  analysis.evidence_audit.unrecognized_fields.length > 0
                    ? 'text-[#B42336]'
                    : 'text-[#25342D]'
                }
              >
                {analysis.evidence_audit.unrecognized_fields.length}
              </strong>
            </span>
            <span>•</span>
            <span>
              Missing-data disclosure:{' '}
              <strong
                className={
                  analysis.evidence_audit.missing_disclosure_complete
                    ? 'text-[#167D65]'
                    : 'text-[#8A5B14]'
                }
              >
                {analysis.evidence_audit.missing_disclosure_complete
                  ? 'Complete'
                  : 'Incomplete'}
              </strong>
            </span>
          </div>
        </div>
      )}

      {showPromptDetails && (
        <div className="overflow-hidden rounded-xl border border-[#DEE5DE] bg-[#FCFCF9]">
          <button
            type="button"
            onClick={() => setPromptExpanded((v) => !v)}
            className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-[#25342D] hover:bg-[#EAF0EA]/60"
          >
            <span>Inspect Rendered Prompt Input ({analysis.prompt_version})</span>
            {promptExpanded ? (
              <ChevronUp className="h-4 w-4 text-[#66746B]" />
            ) : (
              <ChevronDown className="h-4 w-4 text-[#66746B]" />
            )}
          </button>
          {promptExpanded && (
            <div className="space-y-3 border-t border-[#DEE5DE] bg-[#FFFFFF] p-4 text-xs">
              <div>
                <p className="mb-1 font-semibold text-[#167D65]">System Prompt</p>
                <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-lg border border-[#DEE5DE] bg-[#F7F7F2] p-3 font-mono text-[11px] text-[#25342D]">
                  {analysis.rendered_prompt.system_prompt}
                </pre>
              </div>
              <div>
                <p className="mb-1 font-semibold text-[#167D65]">User Prompt</p>
                <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-lg border border-[#DEE5DE] bg-[#F7F7F2] p-3 font-mono text-[11px] text-[#25342D]">
                  {analysis.rendered_prompt.user_prompt}
                </pre>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Backwards-compatible alias for all feature views. */
export const EvidencePanel = InsightPanel;
