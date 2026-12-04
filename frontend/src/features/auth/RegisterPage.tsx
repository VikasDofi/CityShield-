import { useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Info } from 'lucide-react';
import { PageTransition } from '@/components/animations';
import { LoginVisual } from '@/features/auth/LoginVisual';
import { RegistrationForm } from '@/features/auth/RegistrationForm';
import { useAppContext } from '@/hooks/useAppContext';

export function RegisterPage() {
  const { authStatus } = useAppContext();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTarget =
    (location.state as { from?: { pathname?: string } } | null)?.from?.pathname ||
    '/dashboard';

  useEffect(() => {
    if (authStatus === 'authenticated') {
      navigate(redirectTarget, { replace: true });
    }
  }, [authStatus, navigate, redirectTarget]);

  return (
    <PageTransition className="min-h-screen bg-[#F4F1E9] text-[#263531]">
      <div className="mx-auto grid min-h-screen max-w-[1440px] lg:grid-cols-12">
        <LoginVisual
          badge="Create Your Account"
          headline="Evidence-Grounded Urban Decisions."
          description="Register for SQLite-backed session access across the 3D environmental observatory, city comparison, AI analyst, and prompt evaluations."
          footerItems={[
            {
              title: 'Immediate Local Activation',
              detail:
                'Email delivery is not configured on this server; accounts activate locally with scrypt hashing.',
            },
            {
              title: 'Zero Data Fabrication',
              detail:
                'All telemetry retains source attribution, exact timestamps, and explicit missing indicators.',
            },
          ]}
        />

        {/* Right Registration Panel */}
        <div className="flex flex-col justify-center p-6 sm:p-10 lg:col-span-6 lg:px-14">
          <div className="mx-auto w-full max-w-md space-y-4">
            <div className="flex items-center justify-between text-xs text-[#52645D]">
              <span className="inline-flex items-center gap-1.5">
                <Info className="h-3.5 w-3.5 text-[#16806A]" />
                SQLite HttpOnly session authentication
              </span>
              <Link to="/" className="font-medium hover:text-[#16806A]">
                Back to overview
              </Link>
            </div>

            <RegistrationForm />
          </div>
        </div>
      </div>
    </PageTransition>
  );
}
