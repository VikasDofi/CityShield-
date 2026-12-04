export interface AccessibleTableColumn {
  key: string;
  label: string;
  unit?: string;
}

interface AccessibleChartTableProps {
  caption: string;
  columns: AccessibleTableColumn[];
  rows: Array<Record<string, string | number | null | undefined>>;
}

export function AccessibleChartTable({
  caption,
  columns,
  rows,
}: AccessibleChartTableProps) {
  if (rows.length === 0) {
    return (
      <p className="py-4 text-center text-xs text-[#52645D]">
        No data rows available for table display.
      </p>
    );
  }

  return (
    <div className="max-h-60 overflow-auto rounded-xl border border-[#DFE8DF] bg-[#FFFFFF]">
      <table className="w-full text-left text-xs">
        <caption className="sr-only">{caption}</caption>
        <thead className="sticky top-0 bg-[#FAF9F5] text-[11px] text-[#52645D]">
          <tr>
            {columns.map((col) => (
              <th key={col.key} scope="col" className="px-3 py-2 font-semibold">
                {col.label}
                {col.unit ? ` (${col.unit})` : ''}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#EAEFE9] font-mono text-[11px] tabular-nums">
          {rows.map((row, idx) => (
            <tr key={idx} className="hover:bg-[#F7F5EF]">
              {columns.map((col) => {
                const raw = row[col.key];
                const formatted =
                  raw === null || raw === undefined ? 'Unavailable' : String(raw);
                return (
                  <td
                    key={col.key}
                    className={`px-3 py-1.5 ${
                      formatted === 'Unavailable'
                        ? 'text-[#9B492E]'
                        : 'text-[#263531]'
                    }`}
                  >
                    {formatted}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
