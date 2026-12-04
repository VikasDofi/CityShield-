import { useMemo } from 'react';

interface TrendSparklineProps {
  values: Array<number | null | undefined>;
  stroke?: string;
  width?: number;
  height?: number;
  label?: string;
}

export function TrendSparkline({
  values,
  stroke = '#16806A',
  width = 76,
  height = 24,
  label = 'Hourly trend sparkline',
}: TrendSparklineProps) {
  const path = useMemo(() => {
    const nums = values.filter(
      (v): v is number => typeof v === 'number' && !Number.isNaN(v)
    );
    if (nums.length < 2) return null;
    const min = Math.min(...nums);
    const max = Math.max(...nums);
    const span = max - min || 1;
    return nums
      .map((val, i) => {
        const x = (i / (nums.length - 1)) * width;
        const y = height - 2 - ((val - min) / span) * (height - 4);
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
  }, [values, width, height]);

  if (!path) return null;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      fill="none"
      role="img"
      aria-label={label}
      className="shrink-0"
    >
      <path
        d={path}
        stroke={stroke}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
