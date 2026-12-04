import { motion, AnimatePresence } from 'motion/react';
import { Award, Sparkles, Volume2, VolumeX, X } from 'lucide-react';
import { GlassPanel } from '@/components/common/GlassPanel';
import { StatusPill } from '@/components/common/StatusBadge';
import {
  CITYSHIELD_EASTER_EGGS,
  type EasterEggItem,
} from '@/components/maps/EasterEggRegistry';

interface EasterEggToastModalProps {
  activeUnlock: { egg: EasterEggItem; newlyUnlocked: boolean } | null;
  onDismissUnlock: () => void;
  drawerOpen: boolean;
  onCloseDrawer: () => void;
  discoveredIds: string[];
  soundEnabled: boolean;
  onToggleSound: () => void;
  onSelectEggFromDrawer: (egg: EasterEggItem) => void;
}

export function EasterEggToastModal({
  activeUnlock,
  onDismissUnlock,
  drawerOpen,
  onCloseDrawer,
  discoveredIds,
  soundEnabled,
  onToggleSound,
  onSelectEggFromDrawer,
}: EasterEggToastModalProps) {
  return (
    <>
      {/* Subtle Non-Blocking Unlock Toast */}
      <AnimatePresence>
        {activeUnlock && (
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.97 }}
            className="fixed bottom-5 right-5 z-50 max-w-sm"
            role="status"
            aria-live="polite"
          >
            <GlassPanel
              padding="md"
              className="border-[#183A34] bg-[#183A34] text-[#FAF9F5] shadow-[0_22px_40px_-14px_rgba(24,58,52,0.55)]"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#C9EA58] text-[#183A34]">
                    <Sparkles className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#C9EA58]">
                      {activeUnlock.newlyUnlocked
                        ? 'Secret Discovery Unlocked!'
                        : 'In-App CityShield Easter Egg'}
                    </p>
                    <h4 className="font-display text-sm font-bold text-[#FAF9F5]">
                      {activeUnlock.egg.title}
                    </h4>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onDismissUnlock}
                  aria-label="Close Easter egg notification"
                  className="rounded-lg p-1 text-[#C5D6CF] hover:bg-white/10"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#E3EBE6]">
                {activeUnlock.egg.funFact}
              </p>
              <div className="mt-2.5 flex items-center justify-between text-[11px]">
                <span className="rounded-full bg-white/10 px-2.5 py-0.5 font-semibold text-[#C9EA58]">
                  Badge: {activeUnlock.egg.badgeName}
                </span>
                <span className="text-[#C5D6CF]">
                  {discoveredIds.length} / {CITYSHIELD_EASTER_EGGS.length} collected
                </span>
              </div>
            </GlassPanel>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Secret Collectibles Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#183A34]/35 p-4 backdrop-blur-xs">
          <GlassPanel padding="lg" className="max-h-[82vh] w-full max-w-lg overflow-y-auto">
            <div className="flex items-start justify-between gap-3 border-b border-[#DFE8DF] pb-3">
              <div>
                <StatusPill tone="emerald">
                  <Award className="h-3 w-3" />
                  CityShield Secret Discoveries ({discoveredIds.length}/
                  {CITYSHIELD_EASTER_EGGS.length})
                </StatusPill>
                <h3 className="mt-1.5 font-display text-lg font-bold text-[#183A34]">
                  In-App Easter Eggs & Collectible Badges
                </h3>
                <p className="text-xs text-[#52645D]">
                  Curated digital collectibles strictly separate from verified OpenStreetMap & traffic records.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleSound}
                  aria-label={soundEnabled ? 'Mute discovery chimes' : 'Enable discovery chimes'}
                  title={soundEnabled ? 'Sound Chime On' : 'Sound Chime Muted'}
                  className="rounded-lg border border-[#DFE8DF] bg-[#FFFFFF] p-2 text-[#52645D] hover:bg-[#EAEFE9]"
                >
                  {soundEnabled ? (
                    <Volume2 className="h-4 w-4 text-[#16806A]" />
                  ) : (
                    <VolumeX className="h-4 w-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={onCloseDrawer}
                  aria-label="Close collectibles drawer"
                  className="rounded-lg border border-[#DFE8DF] bg-[#FFFFFF] p-2 text-[#52645D] hover:bg-[#EAEFE9]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="mt-4 space-y-2.5">
              {CITYSHIELD_EASTER_EGGS.map((egg) => {
                const unlocked = discoveredIds.includes(egg.id);
                return (
                  <div
                    key={egg.id}
                    className={`rounded-xl border p-3 transition ${
                      unlocked
                        ? 'border-[#16806A]/45 bg-[#EBF5F0]'
                        : 'border-[#DFE8DF] bg-[#FFFFFF]/80'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#183A34]">
                        {unlocked ? `★ ${egg.title}` : `✦ Hidden Discovery (${egg.triggerType})`}
                      </span>
                      <StatusPill tone={unlocked ? 'emerald' : 'mineral'}>
                        {unlocked ? egg.badgeName : 'Locked'}
                      </StatusPill>
                    </div>
                    <p className="mt-1 text-xs text-[#52645D]">
                      {unlocked
                        ? egg.funFact
                        : `Clue: try searching "${egg.triggerHints[0]}" or clicking glowing ✦ map beacons & special vehicles.`}
                    </p>
                    {egg.coordinates && unlocked && (
                      <button
                        type="button"
                        onClick={() => {
                          onSelectEggFromDrawer(egg);
                          onCloseDrawer();
                        }}
                        className="mt-2 text-[11px] font-semibold text-[#16806A] underline"
                      >
                        Fly to Location on 3D Map
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </GlassPanel>
        </div>
      )}
    </>
  );
}
