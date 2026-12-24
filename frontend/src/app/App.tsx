import { useEffect } from 'react';
import { RouterProvider } from 'react-router-dom';
import { router } from './routes';
import { GlobalLoadingOverlay } from '../shared/ui/GlobalLoadingOverlay';
import { startUserSessionLifecycle } from '../features/auth/sessionLifecycle';

export function App() {
  useEffect(() => startUserSessionLifecycle(), []);

  return (
    <>
      <RouterProvider router={router} />
      <GlobalLoadingOverlay />
    </>
  );
}
