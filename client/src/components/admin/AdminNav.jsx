import { Link, useNavigate } from 'react-router-dom';
import { clearToken } from '../../hooks/useAuth';

export default function AdminNav() {
  const navigate = useNavigate();

  function handleLogout() {
    clearToken();
    navigate('/admin/login', { replace: true });
  }

  return (
    <nav className="admin-nav">
      <Link to="/admin/dashboard" className="admin-nav__brand">⚗ Sci Detector</Link>
      <div className="admin-nav__links">
        <Link to="/">Detector</Link>
        <Link to="/admin/dashboard">Devices</Link>
        <Link to="/admin/training">Training</Link>
      </div>
      <button className="admin-nav__logout" onClick={handleLogout}>Logout</button>
    </nav>
  );
}
