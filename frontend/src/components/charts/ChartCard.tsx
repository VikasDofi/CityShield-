import { useState, type ReactNode } from 'react';
import { Download, HelpCircle, Table, TrendingUp } from 'lucide-react';
import {
  AccessibleChartTable,
  type AccessibleTableColumn,
} from '@/components/charts/AccessibleChartTable';
import { LoadingSkeleton } from '@/components/common/Feedback';
import { StatusPill } from '@/components/common/StatusBadge';
import { downloadCsvFile } from '@/utils/chartTransforms';

interface ChartCardProps {
  id?: string;
  title: string;
  subtitle: string;
  meaningExplanation?: string;
  sourceLabel?: string;
  sourceTone?: 'jade' | 'sage' | 'mineral' | 'coral' | 'evergreen' | 'red';
  timestampLabel?: string | null;
  insight?: string | null;
  windowHours?: number;
  onWindowChange?: (hours: number) => void;
  tableColumns?: AccessibleTableColumn[];
  tableRows?: Array<Record<string, string | number | null | undefined>>;
  csvFilename?: string;
  headerActions?: ReactNode;
  loading?: boolean;
  className?: string;
  children: ReactNode;
}

const WINDOW_OPTIONS = [6, 12, 24, 48];

/**
 * Unified editorial visualisation container: plain-language header, expandable explanation,
 * interactive time-range controls, accessible table toggle, verified CSV export, and real-data insight.
 */
export function ChartCard({
  id,
  title,
  subtitle,
  meaningExplanation,
  sourceLabel,
  sourceTone = 'mineral',
  timestampLabel,
  insight,
  windowHours,
  onWindowChange,
  tableColumns,
  tableRows,
  csvFilename,
  headerActions,
  loading = false,
  className = '',
  children,
}: ChartCardProps) {
  const [showTable, setShowTable] = useState(false);
  const [showMeaning, setShowMeaning] = useState(false);

  const canShowTable = Boolean(tableColumns && tableColumns.length > 0 && tableRows);
  const canExportCsv = Boolean(canShowTable && tableRows && tableRows.length > 0 && csvFilename);

  const handleExport = () => {
    if (!tableColumns || !tableRows || !csvFilename) return;
    const headers = tableColumns.map((col) =>
      col.unit ? `${col.label} (${col.unit})` : col.label
    );
    const rows = tableRows.map((row) => tableColumns.map((col) => row[col.key] ?? ''));
    downloadCsvFile(csvFilename, headers, rows);
  };

  return (
    <section
      id={id}
      aria-label={title}
      className={`flex flex-col justify-between rounded-2xl border border-[#DFE8DF] bg-[#FAF9F5] p-5 shadow-xs ${className}`}
    >
      <div>
        <div className="flex flex-wrap items-start justify-between gap-2.5">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-sm font-bold text-[#183A34]">{title}</h3>
              {sourceLabel && <StatusPill tone={sourceTone}>{sourceLabel}</StatusPill>}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[#52645D]">{subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {headerActions}
            {meaningExplanation && (
              <button
                type="button"
                onClick={() => setShowMeaning((prev) => !prev)}
                aria-expanded={showMeaning}
                className="inline-flex items-center gap-1 rounded-lg border border-[#DFE8DF] bg-[#FFFFFF] px-2 py-1 text-[11px] font-medium text-[#16806A] transition hover:border-[#16806A]"
                title="What does this chart mean?"
              >
                <HelpCircle className="h-3 w-3" />
                <span>Meaning</span>
              </button>
            )}
            {canShowTable && (
              <button
                type="button"
                onClick={() => setShowTable((prev) => !prev)}
                aria-pressed={showTable}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                  showTable
                    ? 'border-[#183A34] bg-[#183A34] text-[#C9EA58]'
                    : 'border-[#DFE8DF] bg-[#FFFFFF] text-[#52645D] hover:text-[#183A34]'
                }`}
              >
                <Table className="h-3 w-3" />
                <span>{showTable ? 'Chart' : 'Table'}</span>
              </button>
            )}
            {canExportCsv && (
              <button
                type="button"
                onClick={handleExport}
                className="inline-flex items-center gap-1 rounded-lg border border-[#DFE8DF] bg-[#FFFFFF] px-2 py-1 text-[11px] font-medium text-[#52645D] transition hover:border-[#16806A] hover:text-[#183A34]"
                title="Export underlying data as CSV"
              >
                <Download className="h-3 w-3" />
                <span>CSV</span>
              </button>
            )}
          </div>
        </div>

        {onWindowChange && typeof windowHours === 'number' && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#EAEFE9] pt-2.5">
            <span className="text-[11px] font-medium text-[#52645D]">
              Forecast window
            </span>
            <div className="flex items-center gap-1" role="group" aria-label="Time range">
              {WINDOW_OPTIONS.map((hrs) => (
                <button
                  key={hrs}
                  type="button"
                  onClick={() => onWindowChange(hrs)}
                  className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums transition ${
                    windowHours === hrs
                      ? 'border-[#183A34] bg-[#183A34] text-[#C9EA58]'
                      : 'border-[#DFE8DF] bg-[#FFFFFF] text-[#52645D] hover:border-[#16806A]/50'
                  }`}
                >
                  {hrs}h
                </button>
              ))}
            </div>
          </div>
        )}

        {showMeaning && meaningExplanation && (
          <div className="mt-3 rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] px-3 py-2 text-[11px] leading-relaxed text-[#263531]">
            <strong className="text-[#16806A]">What this chart means: </strong>
            {meaningExplanation}
          </div>
        )}

        <div className="mt-3">
          {loading ? (
            <LoadingSkeleton rows={4} />
          ) : showTable && tableColumns && tableRows ? (
            <AccessibleChartTable
              caption={`${title} data table`}
              columns={tableColumns}
              rows={tableRows}
            />
          ) : (
            children
          )}
        </div>
      </div>

      {(insight || timestampLabel) && (
        <div className="mt-3 space-y-1 border-t border-[#EAEFE9] pt-2.5">
          {insight && (
            <p className="flex items-start gap-1.5 text-xs font-medium text-[#183A34]">
              <TrendingUp className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#16806A]" />
              <span>{insight}</span>
            </p>
          )}
          {timestampLabel && (
            <p className="font-mono text-[10px] text-[#8FA299]">
              Updated: {timestampLabel}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
