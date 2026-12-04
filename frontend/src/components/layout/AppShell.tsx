import { useState, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  Activity,
  Award,
  BookOpen,
  Bot,
  Compass,
  Eye,
  FlaskConical,
  GitCompareArrows,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  SlidersHorizontal,
  UserCheck,
  X,
} from 'lucide-react';
import { CityShieldLogo } from '@/components/brand/CityShieldLogo';
import { DataSourceIndicator } from '@/components/common/DataSourceIndicator';
import { ToastContainer } from '@/components/common/Feedback';
import { StatusPill } from '@/components/common/StatusBadge';
import { LocationSearch } from '@/components/forms/LocationSelector';
import { useAppContext } from '@/hooks/useAppContext';
import { formatLocationLabel, formatTimestamp } from '@/utils/formatters';

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  group: 'everyday' | 'advanced';
}

const NAV_ITEMS: NavItem[] = [
  { to: '/dashboard', label: 'Your City Home', icon: LayoutDashboard, group: 'everyday' },
  { to: '/explorer', label: 'City Explorer', icon: Compass, group: 'everyday' },
  { to: '/compare', label: 'Compare Places', icon: GitCompareArrows, group: 'everyday' },
  { to: '/analyst', label: 'Ask CityShield', icon: Bot, group: 'everyday' },
  { to: '/prompt-lab', label: 'Prompt Laboratory', icon: FlaskConical, group: 'advanced' },
  { to: '/evaluation', label: 'Evaluation Centre', icon: Award, group: 'advanced' },
  { to: '/about', label: 'Data Sources & Guide', icon: BookOpen, group: 'advanced' },
];

const ROUTE_TITLES: Record<string, string> = {
  '/dashboard': 'Your City, Right Now',
  '/explorer': 'City Explorer & Navigation',
  '/compare': 'Compare Places',
  '/analyst': 'CityShield Assistant',
  '/prompt-lab': 'Prompt Laboratory',
  '/evaluation': 'Evaluation Centre',
  '/about': 'Data Sources & Methodology',
};

/**
 * Three-layer Editorial Workspace Shell:
 * Layer A: Compact expandable Porcelain navigation rail.
 * Layer B: Clean hairline utility command header with search, refresh, and source states.
 * Layer C: Spacious #F7F7F2 editorial content canvas.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const {
    user,
    logoutUser,
    selectedLocation,
    setSelectedLocation,
    snapshot,
    snapshotLoading,
    refreshSnapshot,
    connectionState,
    health,
    trafficHealth,
    diagnostics,
    diagnosticsLoading,
    refreshHealth,
    refreshDiagnostics,
    viewMode,
    setViewMode,
  } = useAppContext();

  // Compact rail by default on desktop to maximize 3D map & editorial canvas space
  const [expanded, setExpanded] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [diagOpen, setDiagOpen] = useState(false);

  const pageTitle = ROUTE_TITLES[pathname] ?? 'CityShield AI';
  const showRefresh =
    pathname === '/dashboard' || pathname === '/analyst' || pathname === '/prompt-lab';

  const handleOpenDiagnostics = async () => {
    setDiagOpen(true);
    await refreshDiagnostics(true);
    await refreshHealth();
  };

  const handleLogout = async () => {
    await logoutUser();
    navigate('/login', { replace: true });
  };

  const renderRailContent = (isMobile: boolean) => {
    const isCollapsedDesktop = !expanded && !isMobile;

    return (
      <div className="flex h-full flex-col justify-between border-r border-[#21463D] bg-[#183A34] text-[#FAF9F5]">
        <div>
          {/* Rail Brand Header */}
          <div className="flex items-center justify-between border-b border-[#21463D] px-3.5 py-4">
            <NavLink
              to="/"
              onClick={() => setMobileMenuOpen(false)}
              className="flex min-w-0 items-center"
              aria-label="CityShield AI Home"
            >
              <CityShieldLogo
                variant={isMobile ? 'mobile' : 'sidebar'}
                tone="evergreen"
                collapsed={isCollapsedDesktop}
                animated={false}
                showDescriptor={!isCollapsedDesktop}
              />
            </NavLink>

            {isMobile ? (
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg p-1.5 text-[#DFE8DF] hover:bg-[#21463D] hover:text-[#FAF9F5]"
                aria-label="Close navigation menu"
              >
                <X className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setExpanded((prev) => !prev)}
                className="hidden rounded-lg p-1.5 text-[#DFE8DF] hover:bg-[#21463D] hover:text-[#FAF9F5] lg:inline-flex"
                aria-label={expanded ? 'Collapse navigation' : 'Expand navigation'}
                title={expanded ? 'Collapse navigation rail' : 'Expand navigation rail'}
              >
                {expanded ? (
                  <PanelLeftClose className="h-4 w-4" />
                ) : (
                  <PanelLeftOpen className="h-4 w-4" />
                )}
              </button>
            )}
          </div>

          {/* Rail Navigation Links — Grouped into Everyday vs Advanced Tools */}
          <nav aria-label="Primary Navigation" className="space-y-3 p-2.5">
            {(['everyday', 'advanced'] as const).map((groupKey) => {
              const items = NAV_ITEMS.filter((item) => item.group === groupKey);
              return (
                <div key={groupKey} className="space-y-1">
                  {!isCollapsedDesktop ? (
                    <p className="px-2.5 pb-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[#8FA299]">
                      {groupKey === 'everyday' ? 'Everyday Tools' : 'Advanced Tools'}
                    </p>
                  ) : (
                    groupKey === 'advanced' && (
                      <div className="mx-2 my-1 border-t border-[#21463D]" />
                    )
                  )}
                  {items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        title={isCollapsedDesktop ? item.label : undefined}
                        onClick={() => setMobileMenuOpen(false)}
                        className={({ isActive }) =>
                          `relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-xs font-medium transition-colors ${
                            isCollapsedDesktop ? 'justify-center px-2' : ''
                          } ${
                            isActive
                              ? 'font-semibold text-[#183A34]'
                              : 'text-[#DFE8DF]/85 hover:bg-[#21463D] hover:text-[#FFFFFF]'
                          }`
                        }
                      >
                        {({ isActive }) => (
                          <>
                            {isActive && (
                              <motion.span
                                layoutId={isMobile ? 'rail-pill-mobile' : 'rail-pill-desktop'}
                                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                                className="absolute inset-0 rounded-xl bg-[#C9EA58]"
                              />
                            )}
                            <Icon className="relative z-10 h-4 w-4 shrink-0" />
                            {!isCollapsedDesktop && (
                              <span className="relative z-10 truncate">{item.label}</span>
                            )}
                          </>
                        )}
                      </NavLink>
                    );
                  })}
                </div>
              );
            })}
          </nav>
        </div>

        {/* Bottom Account & Sign Out Area */}
        <div className="border-t border-[#21463D] p-2.5">
          {user && (
            <div
              className={`flex items-center rounded-xl border border-[#2D5A4E] bg-[#21463D] p-2 ${
                isCollapsedDesktop ? 'flex-col gap-2' : 'justify-between gap-2'
              }`}
            >
              {isCollapsedDesktop ? (
                <span
                  title={`${user.full_name} (${user.email})`}
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#C9EA58] text-xs font-bold text-[#183A34]"
                >
                  {user.full_name.slice(0, 1).toUpperCase()}
                </span>
              ) : (
                <div className="min-w-0 px-1">
                  <p className="flex items-center gap-1.5 truncate text-xs font-semibold text-[#FAF9F5]">
                    <UserCheck className="h-3.5 w-3.5 shrink-0 text-[#C9EA58]" />
                    <span className="truncate">{user.full_name}</span>
                  </p>
                  <p className="truncate text-[10px] text-[#8FA299]">{user.email}</p>
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleLogout()}
                aria-label="Log out"
                title="Sign out"
                className="rounded-lg border border-[#346558] bg-[#183A34] p-1.5 text-[#DFE8DF] transition hover:border-[#E27B5B] hover:text-[#E27B5B]"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="flex min-h-screen bg-[#F4F1E9] text-[#263531]">
      {/* Desktop Expandable Navigation Rail */}
      <aside
        className={`hidden shrink-0 transition-[width] duration-200 lg:block ${
          expanded ? 'w-[236px]' : 'w-[72px]'
        }`}
      >
        <div className="sticky top-0 h-screen">{renderRailContent(false)}</div>
      </aside>

      {/* Mobile Slide-Over Rail */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#183A34]/40 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-72 max-w-[85vw]">
            {renderRailContent(true)}
          </div>
        </div>
      )}

      {/* Workspace Command Header + Editorial Content Canvas */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-[#DFE8DF] bg-[#FAF9F5]/94 backdrop-blur-md">
          <div className="mx-auto flex max-w-[1440px] flex-col gap-3 px-4 py-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="rounded-lg border border-[#DFE8DF] bg-[#FFFFFF] p-2 text-[#263531] lg:hidden"
                aria-label="Open navigation menu"
              >
                <Menu className="h-4 w-4" />
              </button>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-sm font-bold tracking-tight text-[#183A34] sm:text-base">
                    {pageTitle}
                  </span>
                  <span className="text-[#DFE8DF]">/</span>
                  <span className="truncate text-xs font-semibold text-[#16806A]">
                    {formatLocationLabel(selectedLocation)}
                  </span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#52645D]">
                  <span className="font-mono tabular-nums">
                    Updated:{' '}
                    {snapshot
                      ? formatTimestamp(snapshot.retrieved_at, snapshot.location.timezone)
                      : 'Pending'}
                  </span>
                  {snapshot?.is_cached && (
                    <StatusPill tone={snapshot.stale_fallback_used ? 'coral' : 'mineral'}>
                      {snapshot.stale_fallback_used ? 'Cached Fallback' : 'Cached'}
                    </StatusPill>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 lg:justify-end">
              {/* Simple View vs Detailed View Mode Switcher */}
              <div
                role="group"
                aria-label="Display detail level"
                className="inline-flex items-center rounded-xl border border-[#DFE8DF] bg-[#EAEFE9] p-0.5 text-[11px]"
              >
                <button
                  type="button"
                  onClick={() => setViewMode('simple')}
                  aria-pressed={viewMode === 'simple'}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-semibold transition ${
                    viewMode === 'simple'
                      ? 'bg-[#183A34] text-[#C9EA58] shadow-xs'
                      : 'text-[#52645D] hover:text-[#183A34]'
                  }`}
                >
                  <Eye className="h-3 w-3" />
                  <span>Simple View</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('detailed')}
                  aria-pressed={viewMode === 'detailed'}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-semibold transition ${
                    viewMode === 'detailed'
                      ? 'bg-[#183A34] text-[#C9EA58] shadow-xs'
                      : 'text-[#52645D] hover:text-[#183A34]'
                  }`}
                >
                  <SlidersHorizontal className="h-3 w-3" />
                  <span>Detailed View</span>
                </button>
              </div>

              <div className="min-w-[200px] flex-1 sm:max-w-[290px]">
                <LocationSearch
                  selectedLocation={selectedLocation}
                  onSelect={setSelectedLocation}
                  compact
                  allowGeolocation={false}
                />
              </div>

              {showRefresh && (
                <button
                  type="button"
                  onClick={() => void refreshSnapshot(true)}
                  disabled={snapshotLoading}
                  className="cs-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs disabled:opacity-60"
                  title="Force fresh retrieval from Open-Meteo APIs"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 text-[#16806A] ${
                      snapshotLoading ? 'animate-spin' : ''
                    }`}
                  />
                  <span>Refresh</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleOpenDiagnostics()}
                className="cs-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs"
              >
                <Activity className="h-3.5 w-3.5 text-[#16806A]" />
                <span>Inspect Live Diagnostics</span>
              </button>
            </div>
          </div>

          {/* Subtle API & Provider Telemetry Strip */}
          <div className="border-t border-[#DFE8DF]/75 bg-[#F4F1E9]/85 px-4 py-1.5 sm:px-6 lg:px-8">
            <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2">
              <DataSourceIndicator
                connectionState={connectionState}
                health={health}
                trafficHealth={trafficHealth}
                snapshot={snapshot}
                onInspectDiagnostics={() => void handleOpenDiagnostics()}
              />
              {health?.ai && !health.ai.configured && (
                <NavLink
                  to="/about"
                  className="text-[11px] font-semibold text-[#16806A] hover:underline"
                >
                  AI setup guide →
                </NavLink>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>

      {/* System & API Diagnostics Modal */}
      {diagOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="System Diagnostics"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#183A34]/35 p-4 backdrop-blur-xs"
        >
          <div className="cs-card w-full max-w-lg bg-[#FAF9F5] p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#DFE8DF] pb-3.5">
              <div>
                <h2 className="font-display text-base font-bold text-[#183A34]">
                  System & API Diagnostics
                </h2>
                <p className="text-xs text-[#52645D]">
                  Live latency and health probes across Flask, SQLite, Open-Meteo, and TomTom Orbis.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDiagOpen(false)}
                className="rounded-lg p-1.5 text-[#52645D] hover:bg-[#EAEFE9] hover:text-[#183A34]"
                aria-label="Close diagnostics"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2.5 text-xs">
              {diagnosticsLoading && !diagnostics ? (
                <p className="text-[#52645D]">Running diagnostics checks...</p>
              ) : diagnostics ? (
                <>
                  <div className="flex justify-between rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] p-3">
                    <span className="text-[#52645D]">Flask Backend</span>
                    <span className="font-semibold text-[#16806A]">
                      {diagnostics.backend.status} ({diagnostics.backend.host}:
                      {diagnostics.backend.port})
                    </span>
                  </div>
                  <div className="flex justify-between rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] p-3">
                    <span className="text-[#52645D]">SQLite Database</span>
                    <span className="font-mono tabular-nums font-semibold text-[#16806A]">
                      {diagnostics.database.status} ({diagnostics.database.latency_ms} ms)
                    </span>
                  </div>
                  <div className="flex justify-between rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] p-3">
                    <span className="text-[#52645D]">Open-Meteo Weather API</span>
                    <span
                      className={`font-mono tabular-nums font-semibold ${
                        diagnostics.weather_api.status === 'available'
                          ? 'text-[#16806A]'
                          : 'text-[#B42336]'
                      }`}
                    >
                      {diagnostics.weather_api.status} ({diagnostics.weather_api.latency_ms} ms)
                    </span>
                  </div>
                  <div className="flex justify-between rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] p-3">
                    <span className="text-[#52645D]">Open-Meteo Air Quality API</span>
                    <span
                      className={`font-mono tabular-nums font-semibold ${
                        diagnostics.air_quality_api.status === 'available'
                          ? 'text-[#16806A]'
                          : 'text-[#B42336]'
                      }`}
                    >
                      {diagnostics.air_quality_api.status} (
                      {diagnostics.air_quality_api.latency_ms} ms)
                    </span>
                  </div>
                  {diagnostics.traffic_api && (
                    <div className="flex justify-between rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] p-3">
                      <span className="text-[#52645D]">TomTom Orbis Traffic API</span>
                      <span
                        className={`font-mono font-semibold ${
                          diagnostics.traffic_api.status === 'available'
                            ? 'text-[#16806A]'
                            : 'text-[#9B492E]'
                        }`}
                      >
                        {diagnostics.traffic_api.status}
                        {diagnostics.traffic_api.latency_ms
                          ? ` (${diagnostics.traffic_api.latency_ms} ms)`
                          : ''}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] p-3">
                    <span className="text-[#52645D]">AI Provider</span>
                    <span className="font-semibold text-[#9B492E]">
                      {diagnostics.ai_provider.status} ({diagnostics.ai_provider.provider})
                    </span>
                  </div>
                  <p className="pt-1 text-[11px] text-[#8FA299]">
                    Last successful retrieval:{' '}
                    {diagnostics.last_successful_retrieval || 'None yet'}
                  </p>
                </>
              ) : (
                <p className="text-[#B42336]">
                  Unable to retrieve diagnostics from Flask backend.
                </p>
              )}
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => void refreshDiagnostics(true)}
                disabled={diagnosticsLoading}
                className="cs-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 text-[#16806A] ${
                    diagnosticsLoading ? 'animate-spin' : ''
                  }`}
                />
                Re-probe APIs
              </button>
              <button
                type="button"
                onClick={() => setDiagOpen(false)}
                className="cs-btn-primary px-4 py-2 text-xs"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      <ToastContainer />
    </div>
  );
}
