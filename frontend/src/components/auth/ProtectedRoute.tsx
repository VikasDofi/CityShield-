import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { RefreshCw, WifiOff } from 'lucide-react';
import { CityShieldLogo } from '@/components/brand/CityShieldLogo';
import { useAppContext } from '@/hooks/useAppContext';

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const {
    authStatus,
    authError,
    refreshSession,
    refreshHealth,
    lastSuccessfulUpdate,
  } = useAppContext();
  const location = useLocation();

  if (authStatus === 'checking') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F4F1E9] px-4 text-[#263531]">
        <div className="cs-card flex max-w-sm flex-col items-center p-8 text-center">
          <CityShieldLogo variant="compact" animated />
          <p className="mt-4 font-display text-sm font-semibold text-[#263531]">
            Checking CityShield Session...
          </p>
          <p className="mt-1 text-xs text-[#52645D]">
            Verifying authentication and backend connectivity.
          </p>
        </div>
      </div>
    );
  }

  if (authStatus === 'network_error') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F4F1E9] px-4 text-[#263531]">
        <div className="cs-card max-w-md p-7 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#B42336]/30 bg-[#B42336]/[0.07] text-[#B42336]">
            <WifiOff className="h-6 w-6" />
          </span>
          <h1 className="mt-4 font-display text-lg font-semibold text-[#263531]">
            Backend Server Unreachable
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-[#52645D]">
            {authError ||
              'CityShield AI could not verify your session because the Flask backend API is currently unreachable.'}
            {lastSuccessfulUpdate && (
              <>
                {' '}
                The last successful environmental update was at{' '}
                <strong className="text-[#263531]">{lastSuccessfulUpdate}</strong>.
              </>
            )}
          </p>
          <div className="mt-4 rounded-xl border border-[#DFE8DF] bg-[#FAF9F5] p-3 text-left text-[11px] text-[#52645D]">
            <p className="font-semibold text-[#183A34]">Quick Recovery Steps:</p>
            <p className="mt-1">
              Run <code className="font-mono font-semibold text-[#16806A]">.\repair-backend.ps1</code> or{' '}
              <code className="font-mono font-semibold text-[#16806A]">npm run repair:backend</code> in the project root, then click Retry Connection.
            </p>
          </div>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                void refreshHealth();
                void refreshSession();
              }}
              className="cs-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-xs"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry Connection
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (authStatus === 'unauthenticated') {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <>{children}</>;
}
