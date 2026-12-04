import { useMemo } from 'react';
import {
  ArrowDownRight,
  Car,
  CloudRain,
  Sparkles,
  Thermometer,
  Wind,
} from 'lucide-react';
import { StatusPill } from '@/components/common/StatusBadge';
import type {
  AreaSelectionRecord,
  EnvironmentalSnapshot,
  TrafficHealthResponse,
} from '@/types/environment';
import { buildDailyBriefing, type DailyBriefingItem } from '@/utils/chartTransforms';

interface DailyBriefingCardProps {
  snapshot: EnvironmentalSnapshot | null;
  activePoint: AreaSelectionRecord | null;
  trafficHealth: TrafficHealthResponse | null;
  windowHours: number;
  locationLabel: string;
}

function getBriefingIcon(category: DailyBriefingItem['category']) {
  switch (category) {
    case 'WEATHER':
      return <Thermometer className="h-3.5 w-3.5 text-[#C9EA58]" />;
    case 'AIR':
      return <Wind className="h-3.5 w-3.5 text-[#C9EA58]" />;
    case 'RAIN':
      return <CloudRain className="h-3.5 w-3.5 text-[#C9EA58]" />;
    case 'TRAFFIC':
      return <Car className="h-3.5 w-3.5 text-[#C9EA58]" />;
  }
}

export function DailyBriefingCard({
  snapshot,
  activePoint,
  trafficHealth,
  windowHours,
  locationLabel,
}: DailyBriefingCardProps) {
  const items = useMemo(
    () => buildDailyBriefing(snapshot, activePoint, trafficHealth, windowHours),
    [snapshot, activePoint, trafficHealth, windowHours]
  );

  if (items.length === 0) return null;

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <section
      aria-label="Your City's Daily Briefing"
      className="cs-evergreen-panel overflow-hidden p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2D5A4E] pb-3.5">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#C9EA58]" />
            <h2 className="font-display text-base font-bold text-[#FFFFFF]">
              Your City&apos;s Daily Briefing
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-[#DFE8DF]">
            Live at-a-glance summary for {locationLabel} over the next {windowHours} hours.
          </p>
        </div>
        <StatusPill tone="citron">Verified Data Summary</StatusPill>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {items.map((item) => (
          <article
            key={item.category}
            className="flex flex-col justify-between rounded-xl border border-[#2D5A4E] bg-[#21463D] p-3.5"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold tracking-[0.12em] text-[#C9EA58]">
                  {getBriefingIcon(item.category)}
                  {item.category}
                </span>
                <span
                  className={`h-2 w-2 rounded-full ${
                    item.tone === 'emerald'
                      ? 'bg-[#C9EA58]'
                      : item.tone === 'amber'
                        ? 'bg-[#E27B5B]'
                        : item.tone === 'rose'
                          ? 'bg-[#FF8C82]'
                          : 'bg-[#8FA299]'
                  }`}
                />
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#FAF9F5]">
                {item.summary}
              </p>
            </div>

            <button
              type="button"
              onClick={() => scrollToSection(item.targetSectionId)}
              className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-[#C9EA58] hover:underline"
            >
              <span>See full details</span>
              <ArrowDownRight className="h-3 w-3" />
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}
