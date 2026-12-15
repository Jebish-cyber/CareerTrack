import { Navigate, Outlet } from 'react-router-dom';
import LoadingSpinner from '../common/LoadingSpinner';
import useAuth from '../../hooks/useAuth';

/**
 * Guards administrator-only routes. Redirects non-admin users to the dashboard.
 */
function AdminRoute() {
  const { user, isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return <LoadingSpinner fullScreen label="Verifying administrator access..." />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  const isAdmin = user?.role === 'admin' || user?.isAdmin === true;
  if (!isAdmin) {
    return <Navigate to="/dashboard" replace />;
  }

  return <Outlet />;
}

export default AdminRoute;
