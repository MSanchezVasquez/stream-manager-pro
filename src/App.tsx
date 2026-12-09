import React, { useEffect, lazy, Suspense } from 'react';
import { useAuthStore } from './store/authStore';
import { AuthScreen } from './components/Auth/AuthScreen';
import { FullScreenAppLoader } from './components/common/LoadingSpinners';
import { ThemeController } from './components/ThemeController';
import { OfflineIndicator } from './components/common/OfflineIndicator';
import { extractPortalTokenFromLocation } from './utils/clientPortal';

// Lazily load the authenticated application so the unauthenticated view loads instantly
const AuthenticatedApp = lazy(() =>
  import('./components/AuthenticatedApp').then((m) => ({
    default: m.AuthenticatedApp,
  })),
);

const PublicClientPortal = lazy(() =>
  import('./components/Portal/PublicClientPortal').then((m) => ({
    default: m.PublicClientPortal,
  })),
);

function MainApp() {
  const portalToken = extractPortalTokenFromLocation();
  const { user, loading: authLoading, initAuth } = useAuthStore();

  useEffect(() => {
    if (portalToken) return;
    const unsubAuth = initAuth();
    return () => unsubAuth();
  }, [initAuth, portalToken]);

  if (portalToken) {
    return (
      <Suspense fallback={<FullScreenAppLoader message="Cargando consulta de suscripciones..." />}>
        <PublicClientPortal token={portalToken} />
      </Suspense>
    );
  }

  if (authLoading) {
    return <FullScreenAppLoader message="Iniciando la aplicación..." />;
  }

  if (!user) {
    return <AuthScreen />;
  }

  return (
    <Suspense fallback={<FullScreenAppLoader message="Cargando panel de control..." />}>
      <AuthenticatedApp />
    </Suspense>
  );
}

export default function App() {
  return (
    <ThemeController>
      <MainApp />
      <OfflineIndicator />
    </ThemeController>
  );
}
