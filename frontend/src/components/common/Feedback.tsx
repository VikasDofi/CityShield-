import type { ReactNode } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  RefreshCw,
  X,
} from 'lucide-react';
import { useAppContext } from '@/hooks/useAppContext';

const ICONS = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  error: AlertCircle,
};

const STYLES = {
  info: 'bg-[#FAF9F5]/95 border-[#DFE8DF] text-[#263531]',
  success: 'bg-[#FAF9F5]/95 border-[#16806A]/40 text-[#16806A]',
  warning: 'bg-[#FAF9F5]/95 border-[#E27B5B]/60 text-[#9B492E]',
  error: 'bg-[#FAF9F5]/95 border-[#B42336]/40 text-[#B42336]',
};

export function ToastContainer() {
  const { notifications, dismissNotification } = useAppContext();

  if (notifications.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 flex max-w-sm flex-col gap-2"
    >
      {notifications.map((toast) => {
        const Icon = ICONS[toast.type];
        return (
          <div
            key={toast.id}
            className={`flex items-start gap-2.5 rounded-xl border p-3.5 shadow-[0_12px_30px_-14px_rgba(24,58,52,0.22)] backdrop-blur-md transition-all ${STYLES[toast.type]}`}
          >
            <Icon className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="min-w-0 flex-1 text-xs">
              <p className="font-semibold text-[#263531]">{toast.title}</p>
              {toast.description && (
                <p className="mt-0.5 text-[#52645D]">{toast.description}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissNotification(toast.id)}
              className="rounded p-0.5 text-[#8FA299] hover:text-[#263531]"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function LoadingSkeleton({
  rows = 3,
  className = '',
}: {
  rows?: number;
  className?: string;
}) {
  return (
    <div className={`animate-pulse space-y-3 ${className}`} aria-busy="true">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-3.5 rounded-lg bg-[#E4ECE5]"
          style={{ width: `${Math.max(52, 100 - i * 14)}%` }}
        />
      ))}
    </div>
  );
}

export function ErrorBanner({
  title,
  message,
  onRetry,
}: {
  title: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col justify-between gap-3 rounded-xl border border-[#B42336]/30 bg-[#B42336]/[0.06] p-4 text-[#B42336] sm:flex-row sm:items-center"
    >
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
        <div>
          <p className="text-sm font-semibold">{title}</p>
          <p className="mt-0.5 text-xs leading-relaxed text-[#263531]/85">
            {message}
          </p>
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#B42336]/35 bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#B42336] hover:bg-[#B42336]/10"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="cs-surface-sage flex flex-col items-center justify-center px-6 py-10 text-center">
      <div className="mb-3 rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] p-3 text-[#16806A]">
        {icon}
      </div>
      <h3 className="font-display text-sm font-semibold text-[#263531]">{title}</h3>
      <p className="mt-1 max-w-md text-xs leading-relaxed text-[#52645D]">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
