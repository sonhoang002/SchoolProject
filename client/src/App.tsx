import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth';
import { Layout } from './components/Layout';
import { Loading } from './components/ui';
import { AuditPage } from './pages/AuditPage';
import { CatalogPage } from './pages/CatalogPage';
import { DashboardPage } from './pages/DashboardPage';
import { DeskPage } from './pages/DeskPage';
import { FinesPage } from './pages/FinesPage';
import { LoansPage } from './pages/LoansPage';
import { LoginPage } from './pages/LoginPage';
import { MyAccountPage } from './pages/MyAccountPage';
import { PatronDetailPage } from './pages/PatronDetailPage';
import { PatronsPage } from './pages/PatronsPage';

export function App() {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <Loading />;
  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<Navigate to="/login" replace state={{ from: location.pathname }} />} />
      </Routes>
    );
  }

  const staff = user.role === 'librarian';
  return (
    <Routes>
      <Route path="/login" element={<Navigate to="/" replace />} />
      <Route element={<Layout />}>
        <Route index element={staff ? <DashboardPage /> : <MyAccountPage />} />
        <Route path="catalog" element={<CatalogPage />} />
        {staff && (
          <>
            <Route path="desk" element={<DeskPage />} />
            <Route path="loans" element={<LoansPage />} />
            <Route path="fines" element={<FinesPage />} />
            <Route path="patrons" element={<PatronsPage />} />
            <Route path="patrons/:id" element={<PatronDetailPage />} />
            <Route path="audit" element={<AuditPage />} />
          </>
        )}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
