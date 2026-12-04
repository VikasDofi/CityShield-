import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  Mail,
  RefreshCw,
  WifiOff,
} from 'lucide-react';
import { PageTransition } from '@/components/animations';
import { StatusPill } from '@/components/common/StatusBadge';
import { LoginVisual } from '@/features/auth/LoginVisual';
import { useAppContext } from '@/hooks/useAppContext';
import { ApiError } from '@/services/apiClient';

export function LoginPage() {
  const { authStatus, loginUser, connectionState, refreshHealth, refreshSession } =
    useAppContext();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTarget =
    (location.state as { from?: { pathname?: string } } | null)?.from?.pathname ||
    '/dashboard';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isNetworkErr, setIsNetworkErr] = useState(false);

  useEffect(() => {
    if (authStatus === 'authenticated') {
      navigate(redirectTarget, { replace: true });
    }
  }, [authStatus, navigate, redirectTarget]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsNetworkErr(false);

    if (!email.trim() || !password) {
      setError('Please enter both your email address and password.');
      return;
    }

    setSubmitting(true);
    try {
      await loginUser(email.trim(), password, rememberMe);
      navigate(redirectTarget, { replace: true });
    } catch (err) {
      if (err instanceof ApiError && (err.status === 0 || err.status >= 502)) {
        setIsNetworkErr(true);
        setError(err.message);
      } else {
        setError(
          err instanceof ApiError
            ? err.message
            : 'Unable to sign in. Please verify your credentials.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PageTransition className="min-h-screen bg-[#F4F1E9] text-[#263531]">
      <div className="mx-auto grid min-h-screen max-w-[1440px] lg:grid-cols-12">
        <LoginVisual
          badge="Urban Observatory Access"
          headline="Understand Your City. Stay Informed."
          description="Environmental intelligence, grounded in real-world data and designed for better everyday decisions."
        />

        {/* Right Minimal Warm Porcelain Authentication Surface */}
        <div className="flex flex-col justify-center p-6 sm:p-10 lg:col-span-6 lg:px-14">
          <div className="mx-auto w-full max-w-md">
            <div className="mb-6 flex items-center justify-between gap-2">
              <StatusPill
                tone={
                  connectionState === 'backend_disconnected'
                    ? 'red'
                    : connectionState === 'ai_unconfigured'
                      ? 'coral'
                      : 'emerald'
                }
              >
                {connectionState === 'backend_disconnected'
                  ? 'Backend Disconnected'
                  : 'Backend Online'}
              </StatusPill>
              <Link
                to="/"
                className="text-xs font-medium text-[#52645D] hover:text-[#16806A]"
              >
                Back to overview
              </Link>
            </div>

            <div className="rounded-2xl border border-[#DFE8DF] bg-[#FFFFFF] p-6 shadow-[0_14px_34px_-22px_rgba(24,58,52,0.22)] sm:p-8">
              <div className="mb-6">
                <h2 className="font-display text-xl font-bold text-[#183A34]">
                  Sign in to CityShield AI
                </h2>
                <p className="mt-1 text-xs text-[#52645D]">
                  Access the 3D Observatory, Location Comparison, Prompt Laboratory, and Evaluation Centre.
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="mb-5 rounded-xl border border-[#B42336]/30 bg-[#B42336]/[0.06] p-3.5 text-xs text-[#B42336]"
                >
                  <div className="flex items-start gap-2.5">
                    {isNetworkErr ? (
                      <WifiOff className="mt-0.5 h-4 w-4 shrink-0" />
                    ) : (
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    )}
                    <div className="flex-1">
                      <p className="font-semibold">
                        {isNetworkErr ? 'Connection Issue' : 'Authentication Failed'}
                      </p>
                      <p className="mt-0.5 leading-relaxed text-[#25342D]/85">
                        {error}
                      </p>
                      {isNetworkErr && (
                        <button
                          type="button"
                          onClick={() => {
                            void refreshHealth();
                            void refreshSession();
                          }}
                          className="mt-2 inline-flex items-center gap-1 rounded-lg border border-[#B42336]/30 bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-medium hover:bg-[#B42336]/5"
                        >
                          <RefreshCw className="h-3 w-3" />
                          Retry Connection
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                <div>
                  <label
                    htmlFor="login-email"
                    className="mb-1.5 block text-xs font-medium text-[#25342D]"
                  >
                    Email address
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A958C]" />
                    <input
                      id="login-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="student@bengaluru.edu"
                      className="cs-input w-full py-2.5 pl-10 pr-4 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="login-password"
                    className="mb-1.5 block text-xs font-medium text-[#25342D]"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A958C]" />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="cs-input w-full py-2.5 pl-10 pr-10 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8A958C] hover:text-[#25342D]"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-[#66746B]">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="h-3.5 w-3.5 accent-[#167D65]"
                    />
                    <span>Keep session active (7 days)</span>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="cs-btn-primary flex w-full items-center justify-center gap-2 py-3 text-sm disabled:opacity-60"
                >
                  {submitting ? 'Signing In...' : 'Sign In'}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>

              <p className="mt-6 border-t border-[#DEE5DE] pt-5 text-center text-xs text-[#66746B]">
                New to CityShield AI?{' '}
                <Link
                  to="/register"
                  state={location.state}
                  className="font-semibold text-[#167D65] hover:underline"
                >
                  Create an account
                </Link>
              </p>
            </div>
          </div>
        </div>
      </div>
    </PageTransition>
  );
}
