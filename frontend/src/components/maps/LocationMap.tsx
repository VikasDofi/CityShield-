import { Suspense, lazy } from 'react';
import type { CityMap3DProps, MapMarkerItem } from '@/components/maps/CityMap3D';
import { LoadingSkeleton } from '@/components/common/Feedback';

export type { MapMarkerItem };

const LazyCityMap3D = lazy(() =>
  import('@/components/maps/CityMap3D').then((mod) => ({
    default: mod.CityMap3D,
  }))
);

/**
 * Backward-compatible wrapper that lazily loads MapLibre GL JS <CityMap3D />
 * while forwarding click-to-inspect and traffic layer props cleanly.
 */
export function LocationMap(props: CityMap3DProps) {
  const { markers, heightClass = 'h-64' } = props;
  if (!markers[0]?.location) return null;

  return (
    <Suspense
      fallback={
        <div
          className={`flex flex-col justify-center rounded-2xl border border-[#DFE8DF] bg-[#FAF9F5] p-6 ${heightClass}`}
        >
          <p className="mb-3 text-xs font-medium text-[#52645D]">
            Loading 3D urban map geometry...
          </p>
          <LoadingSkeleton rows={4} />
        </div>
      }
    >
      <LazyCityMap3D {...props} />
    </Suspense>
  );
}
