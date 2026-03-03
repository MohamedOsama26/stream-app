import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import DetectorPage  from './pages/DetectorPage';
import LoginPage     from './pages/admin/LoginPage';
import DashboardPage from './pages/admin/DashboardPage';
import DevicePage    from './pages/admin/DevicePage';
import TrainingPage  from './pages/admin/TrainingPage';
import { getToken }  from './hooks/useAuth';
import './index.css';

function AdminGuard({ children }) {
  return getToken() ? children : <Navigate to="/admin/login" replace />;
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/"                    element={<DetectorPage />} />
        <Route path="/detector"            element={<DetectorPage />} />
        <Route path="/admin/login"         element={<LoginPage />} />
        <Route path="/admin"               element={<Navigate to="/admin/dashboard" replace />} />
        <Route path="/admin/dashboard"     element={<AdminGuard><DashboardPage /></AdminGuard>} />
        <Route path="/admin/device/:label" element={<AdminGuard><DevicePage /></AdminGuard>} />
        <Route path="/admin/training"      element={<AdminGuard><TrainingPage /></AdminGuard>} />
        <Route path="*"                    element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
