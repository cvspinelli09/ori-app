import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function ProtectedRoute({ roles, children }) {
  const { session, profile, loading } = useAuth();
  const perfilDaSessao =
    Boolean(session?.user?.id) && profile?.id === session.user.id;

  if (loading && !perfilDaSessao) {
    return <p>Carregando...</p>;
  }

  if (!session) {
    return <Navigate to="/login" replace />;
  }

  if (
    !perfilDaSessao ||
    profile.ativo === false ||
    (roles?.includes('admin') &&
      profile.role === 'admin' &&
      profile.ativo !== true)
  ) {
    return <Navigate to="/" replace />;
  }

  if (roles && !roles.includes(profile.role)) {
    return <Navigate to="/" replace />;
  }

  return children;
}