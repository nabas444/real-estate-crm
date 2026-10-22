import { Navigate, useLocation } from 'react-router-dom';
import { useAuth, can } from '../auth.jsx';
import ForbiddenPage from '../pages/ForbiddenPage.jsx';

export default function RequirePermission({ children, permission, role, resourceName }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '50vh' }}>
        <div className="spinner" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  const requirements = [];
  if (permission) requirements.push(permission);
  if (role) {
    if (Array.isArray(role)) requirements.push(...role);
    else requirements.push(role);
  }

  const isAllowed = requirements.length === 0 || can(user, ...requirements);

  if (!isAllowed) {
    return <ForbiddenPage requiredPermission={permission} resourceName={resourceName} />;
  }

  return children;
}
