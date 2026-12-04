import { useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  User,
} from 'lucide-react';
import { useAppContext } from '@/hooks/useAppContext';
import { ApiError } from '@/services/apiClient';

function evaluatePasswordStrength(pw: string): {
  score: number;
  label: string;
  barClass: string;
} {
  if (!pw) {
    return { score: 0, label: 'Enter password', barClass: 'bg-[#DEE5DE]' };
  }
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score += 1;
  if (/\d/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw) || pw.length >= 12) score += 1;

  if (score <= 1) return { score: 1, label: 'Weak', barClass: 'bg-[#B42336]' };
  if (score === 2) return { score: 2, label: 'Fair', barClass: 'bg-[#E27B5B]' };
  if (score === 3) return { score: 3, label: 'Strong', barClass: 'bg-[#16806A]' };
  return { score: 4, label: 'Very Strong', barClass: 'bg-[#183A34]' };
}

/**
 * Reusable RegistrationForm enforcing existing password validation, strength indicator,
 * SQLite session creation, and honest no-email-verification notice.
 */
export function RegistrationForm() {
  const { registerUser, notify } = useAppContext();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTarget =
    (location.state as { from?: { pathname?: string } } | null)?.from?.pathname ||
    '/dashboard';

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const strength = useMemo(() => evaluatePasswordStrength(password), [password]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (fullName.trim().length < 2) {
      setError('Full name must be at least 2 characters.');
      return;
    }
    if (!email.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (
      password.length < 8 ||
      !/[A-Za-z]/.test(password) ||
      !/\d/.test(password)
    ) {
      setError(
        'Password must be at least 8 characters and include a letter and a number.'
      );
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!termsAccepted) {
      setError('Please accept the terms and data transparency notice.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await registerUser({
        full_name: fullName.trim(),
        email: email.trim(),
        password,
        confirm_password: confirmPassword,
        terms_accepted: termsAccepted,
      });
      if (res.notice) {
        notify({
          type: 'info',
          title: 'Account created',
          description: res.notice,
        });
      }
      navigate(redirectTarget, { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Registration failed. Please check your details and backend connection.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-2xl border border-[#DEE5DE] bg-[#FFFFFF] p-6 shadow-[0_14px_34px_-22px_rgba(37,52,45,0.2)] sm:p-8">
      <div className="mb-5">
        <h2 className="font-display text-xl font-bold text-[#25342D]">
          Create CityShield Account
        </h2>
        <p className="mt-1 text-xs text-[#66746B]">
          Enter your details below to register and launch the environmental observatory.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-xl border border-[#B42336]/30 bg-[#B42336]/[0.06] p-3.5 text-xs text-[#B42336]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>{error}</p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div>
          <label
            htmlFor="reg-name"
            className="mb-1.5 block text-xs font-medium text-[#25342D]"
          >
            Full name
          </label>
          <div className="relative">
            <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A958C]" />
            <input
              id="reg-name"
              type="text"
              autoComplete="name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Ananya Sharma"
              className="cs-input w-full py-2.5 pl-10 pr-4 text-sm"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="reg-email"
            className="mb-1.5 block text-xs font-medium text-[#25342D]"
          >
            Email address
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A958C]" />
            <input
              id="reg-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="ananya@bengaluru.edu"
              className="cs-input w-full py-2.5 pl-10 pr-4 text-sm"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="reg-password"
            className="mb-1.5 block text-xs font-medium text-[#25342D]"
          >
            Password
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A958C]" />
            <input
              id="reg-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min 8 chars with letter & digit"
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

          <div className="mt-2">
            <div className="grid grid-cols-4 gap-1.5">
              {[1, 2, 3, 4].map((step) => (
                <span
                  key={step}
                  className={`h-1.5 rounded-full transition-colors ${
                    strength.score >= step ? strength.barClass : 'bg-[#EAF0EA]'
                  }`}
                />
              ))}
            </div>
            <p className="mt-1 text-[11px] text-[#8A958C]">
              Strength: <span className="font-medium text-[#25342D]">{strength.label}</span>
            </p>
          </div>
        </div>

        <div>
          <label
            htmlFor="reg-confirm"
            className="mb-1.5 block text-xs font-medium text-[#25342D]"
          >
            Confirm password
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A958C]" />
            <input
              id="reg-confirm"
              type={showConfirm ? 'text' : 'password'}
              autoComplete="new-password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter password"
              className="cs-input w-full py-2.5 pl-10 pr-10 text-sm"
            />
            <button
              type="button"
              onClick={() => setShowConfirm((v) => !v)}
              aria-label={
                showConfirm ? 'Hide confirm password' : 'Show confirm password'
              }
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8A958C] hover:text-[#25342D]"
            >
              {showConfirm ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        <label className="flex cursor-pointer items-start gap-2.5 text-xs text-[#66746B]">
          <input
            type="checkbox"
            checked={termsAccepted}
            onChange={(e) => setTermsAccepted(e.target.checked)}
            className="mt-0.5 h-3.5 w-3.5 accent-[#167D65]"
          />
          <span>
            I acknowledge that CityShield AI provides model-derived environmental intelligence and never guarantees physical safety or substitutes for official municipal advisories.
          </span>
        </label>

        <button
          type="submit"
          disabled={submitting}
          className="cs-btn-primary flex w-full items-center justify-center gap-2 py-3 text-sm disabled:opacity-60"
        >
          <CheckCircle2 className="h-4 w-4" />
          {submitting ? 'Creating Account...' : 'Create Account'}
          <ArrowRight className="h-4 w-4" />
        </button>
      </form>

      <p className="mt-6 border-t border-[#DEE5DE] pt-5 text-center text-xs text-[#66746B]">
        Already have an account?{' '}
        <Link
          to="/login"
          state={location.state}
          className="font-semibold text-[#167D65] hover:underline"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}
