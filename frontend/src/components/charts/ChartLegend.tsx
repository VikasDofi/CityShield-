export interface LegendSeriesItem {
  key: string;
  label: string;
  color: string;
  dashed?: boolean;
}

interface ChartLegendProps {
  items: LegendSeriesItem[];
  hiddenKeys?: Set<string>;
  onToggle?: (key: string) => void;
}

export function ChartLegend({ items, hiddenKeys, onToggle }: ChartLegendProps) {
  return (
    <div className="flex flex-wrap items-center gap-2 pt-2" role="group" aria-label="Chart series legend">
      {items.map((item) => {
        const isHidden = hiddenKeys?.has(item.key) ?? false;
        const InteractiveTag = onToggle ? 'button' : 'span';
        return (
          <InteractiveTag
            key={item.key}
            {...(onToggle
              ? {
                  type: 'button' as const,
                  onClick: () => onToggle(item.key),
                  'aria-pressed': !isHidden,
                }
              : {})}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
              isHidden
                ? 'border-[#DFE8DF] bg-[#FAF9F5] text-[#8FA299] line-through opacity-75'
                : 'border-[#DFE8DF] bg-[#FFFFFF] text-[#263531]'
            } ${onToggle ? 'cursor-pointer hover:border-[#16806A]' : ''}`}
          >
            <span
              className="inline-block h-2 w-3 rounded-xs"
              style={{
                backgroundColor: item.dashed ? 'transparent' : item.color,
                borderBottom: item.dashed ? `2px dashed ${item.color}` : undefined,
              }}
            />
            <span>{item.label}</span>
          </InteractiveTag>
        );
      })}
    </div>
  );
}
