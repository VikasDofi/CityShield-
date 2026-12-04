import { useState } from 'react';
import { ChevronDown, ChevronUp, Database, Info } from 'lucide-react';
import { StatusPill } from '@/components/common/StatusBadge';
import type { EnvironmentalSnapshot } from '@/types/environment';
import { formatTimestamp } from '@/utils/formatters';

/**
 * Collapsible Data Provenance & Audit drawer displaying exact upstream endpoints,
 * retrieval timestamps, freshness, missing/stale indicators, and official warning availability.
 */
export function EvidenceDrawer({
  snapshot,
}: {
  snapshot: EnvironmentalSnapshot;
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <section className="overflow-hidden rounded-2xl border border-[#DFE8DF] bg-[#FFFFFF]">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition hover:bg-[#F7F5EF]"
      >
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#183A34] text-[#C9EA58]">
            <Database className="h-4 w-4" />
          </span>
          <div>
            <h3 className="font-display text-sm font-bold text-[#183A34]">
              Data Transparency & Provenance Audit
            </h3>
            <p className="text-xs text-[#52645D]">
              Inspect upstream API endpoints, timestamps, cache status, missing/stale fields, and warning availability.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <StatusPill
            tone={
              snapshot.data_quality.overall_status === 'valid'
                ? 'emerald'
                : snapshot.data_quality.overall_status === 'partial'
                  ? 'coral'
                  : 'red'
            }
          >
            Quality: {snapshot.data_quality.overall_status}
          </StatusPill>
          {expanded ? (
            <ChevronUp className="h-4 w-4 text-[#52645D]" />
          ) : (
            <ChevronDown className="h-4 w-4 text-[#52645D]" />
          )}
        </div>
      </button>

      {expanded && (
        <div className="space-y-4 border-t border-[#DEE5DE] bg-[#FCFCF9] p-5 text-xs">
          <div className="grid gap-4 md:grid-cols-2">
            {Object.entries(snapshot.sources).map(([key, src]) => (
              <div
                key={key}
                className="rounded-xl border border-[#DEE5DE] bg-[#FFFFFF] p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#25342D]">
                    {src.source_name}
                  </span>
                  <StatusPill tone={src.available ? 'emerald' : 'red'}>
                    {src.available ? 'Available' : 'Unavailable'}
                  </StatusPill>
                </div>
                <dl className="mt-3 space-y-1.5 text-[11px] text-[#66746B]">
                  <div className="flex justify-between gap-2">
                    <dt>Endpoint:</dt>
                    <dd className="truncate font-mono text-[#167D65]" title={src.endpoint}>
                      {src.endpoint}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt>Data type:</dt>
                    <dd className="font-medium text-[#25342D]">{src.data_type}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt>Retrieved at:</dt>
                    <dd className="tabular-nums text-[#25342D]">
                      {formatTimestamp(src.retrieved_at, snapshot.location.timezone)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt>Source timestamp:</dt>
                    <dd className="tabular-nums text-[#25342D]">
                      {src.data_timestamp
                        ? formatTimestamp(src.data_timestamp, snapshot.location.timezone)
                        : 'Unavailable'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt>Retrieval status:</dt>
                    <dd className="font-semibold text-[#167D65]">
                      {src.is_cached
                        ? `Cached (${src.cache_age_seconds ?? 0}s age)`
                        : 'Freshly retrieved'}
                    </dd>
                  </div>
                </dl>
                {src.error_message && (
                  <p className="mt-2 rounded-lg border border-[#B42336]/30 bg-[#B42336]/[0.06] p-2 text-[11px] text-[#B42336]">
                    {src.error_message}
                  </p>
                )}
              </div>
            ))}
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-xl border border-[#DEE5DE] bg-[#FFFFFF] p-3.5">
              <p className="font-semibold text-[#25342D]">Missing Variables</p>
              <p className="mt-1 text-[#66746B]">
                {snapshot.data_quality.missing_fields.length > 0
                  ? snapshot.data_quality.missing_fields.join(', ')
                  : 'None'}
              </p>
            </div>
            <div className="rounded-xl border border-[#DEE5DE] bg-[#FFFFFF] p-3.5">
              <p className="font-semibold text-[#25342D]">Stale Variables</p>
              <p className="mt-1 text-[#66746B]">
                {snapshot.data_quality.stale_fields.length > 0
                  ? snapshot.data_quality.stale_fields.join(', ')
                  : 'None'}
              </p>
            </div>
            <div className="rounded-xl border border-[#DEE5DE] bg-[#FFFFFF] p-3.5">
              <p className="font-semibold text-[#25342D]">Invalid / Unit Warnings</p>
              <p className="mt-1 text-[#66746B]">
                {snapshot.data_quality.invalid_fields.length === 0 &&
                snapshot.data_quality.unit_warnings.length === 0
                  ? 'None'
                  : [
                      ...snapshot.data_quality.invalid_fields,
                      ...snapshot.data_quality.unit_warnings,
                    ].join('; ')}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-xl border border-[#DCE5DF] bg-[#EAF0EA] p-3.5 text-[#66746B]">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#167D65]" />
            <div>
              <span className="font-semibold text-[#25342D]">
                Official Warning Status:{' '}
              </span>
              {snapshot.official_warning_status}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

/** Alias preserving existing imports across pages. */
export const DataTransparencyPanel = EvidenceDrawer;
