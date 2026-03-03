import { useNavigate } from 'react-router-dom';
import { ADMIN_TOKEN_KEY, API_URL } from '../config';

export function getToken() {
  return localStorage.getItem(ADMIN_TOKEN_KEY);
}

export function setToken(token) {
  localStorage.setItem(ADMIN_TOKEN_KEY, token);
}

export function clearToken() {
  localStorage.removeItem(ADMIN_TOKEN_KEY);
}

export function authHeader() {
  const token = getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/** Hook — redirects to /admin/login if no token present */
export function useAdminGuard() {
  const navigate = useNavigate();
  const token = getToken();
  if (!token) {
    navigate('/admin/login', { replace: true });
  }
  return token;
}
