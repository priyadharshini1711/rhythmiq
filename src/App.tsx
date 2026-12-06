import { lazy, Suspense, useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { getConnection } from './api/client';
import { Layout } from './components/Layout';
import ConnectPage from './pages/Connect';
import TodayPage from './pages/Today';
import { useStore } from './store/useStore';

const RoutinesPage = lazy(() => import('./pages/Routines'));
const GoalsPage = lazy(() => import('./pages/Goals'));
const MoneyPage = lazy(() => import('./pages/Money'));
const BuyListPage = lazy(() => import('./pages/BuyList'));
const ProjectsPage = lazy(() => import('./pages/Projects'));
const HealthPage = lazy(() => import('./pages/Health'));
const SettingsPage = lazy(() => import('./pages/Settings'));
const AffirmationsPage = lazy(() => import('./pages/Affirmations'));
const TodosPage = lazy(() => import('./pages/Todos'));
const RewardsPage = lazy(() => import('./pages/Rewards'));

export default function App() {
  const init = useStore((s) => s.init);
  const loaded = useStore((s) => s.loaded);
  const hasData = useStore((s) => s.hasData);
  const authExpired = useStore((s) => s.authExpired);
  const loadError = useStore((s) => s.loadError);
  const refresh = useStore((s) => s.refresh);
  const [connected, setConnected] = useState(() => !!getConnection());

  useEffect(() => { init(); }, [init]);

  if (!connected || authExpired) return <ConnectPage expired={authExpired} onConnected={() => { setConnected(true); refresh(); }} />;
  if (!loaded && !hasData) return <div className="h-full flex items-center justify-center text-muted text-sm" role="status">Loading your data…</div>;
  if (!hasData && loadError) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="font-medium">Could not load your data</p>
        <p className="text-sm text-muted max-w-sm">{loadError}</p>
        <div className="flex gap-2">
          <button className="btn-primary" onClick={() => refresh()}>Try again</button>
          <button className="btn-outline" onClick={() => setConnected(false)}>Check connection</button>
        </div>
      </div>
    );
  }
  return (
    <Layout>
      <Suspense fallback={<div className="py-16 text-center text-sm text-muted" role="status">Loading…</div>}>
        <Routes>
          <Route path="/" element={<TodayPage />} />
          <Route path="/todos" element={<TodosPage />} />
          <Route path="/rewards" element={<RewardsPage />} />
          <Route path="/routines" element={<RoutinesPage />} />
          <Route path="/goals" element={<GoalsPage />} />
          <Route path="/money" element={<MoneyPage />} />
          <Route path="/buy" element={<BuyListPage />} />
          <Route path="/projects" element={<ProjectsPage />} />
          <Route path="/health" element={<HealthPage />} />
          <Route path="/affirmations" element={<AffirmationsPage />} />
          <Route path="/settings" element={<SettingsPage onDisconnect={() => setConnected(false)} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </Layout>
  );
}
