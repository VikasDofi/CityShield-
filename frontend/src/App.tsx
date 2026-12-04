import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider } from '@/app/AppContext';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { useAppContext } from '@/hooks/useAppContext';
import { AnalystPage } from '@/features/analyst/AnalystPage';
import { LoginPage } from '@/features/auth/LoginPage';
import { RegisterPage } from '@/features/auth/RegisterPage';
import { ComparisonPage } from '@/features/comparison/ComparisonPage';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { EvaluationPage } from '@/features/evaluation/EvaluationPage';
import { ExplorerPage } from '@/features/explorer/ExplorerPage';
import { LandingPage } from '@/features/landing/LandingPage';
import { MethodologyPage } from '@/features/methodology/MethodologyPage';
import { PromptLabPage } from '@/features/prompt-lab/PromptLabPage';

function MethodologyRouteView() {
  const { authStatus } = useAppContext();
  if (authStatus === 'authenticated') {
    return (
      <AppShell>
        <MethodologyPage />
      </AppShell>
    );
  }
  return <MethodologyPage />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/about" element={<MethodologyRouteView />} />

      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <AppShell>
              <DashboardPage />
            </AppShell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/explorer"
        element={
          <ProtectedRoute>
            <AppShell>
              <ExplorerPage />
            </AppShell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/compare"
        element={
          <ProtectedRoute>
            <AppShell>
              <ComparisonPage />
            </AppShell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/analyst"
        element={
          <ProtectedRoute>
            <AppShell>
              <AnalystPage />
            </AppShell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/prompt-lab"
        element={
          <ProtectedRoute>
            <AppShell>
              <PromptLabPage />
            </AppShell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/evaluation"
        element={
          <ProtectedRoute>
            <AppShell>
              <EvaluationPage />
            </AppShell>
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AppProvider>
  );
}
