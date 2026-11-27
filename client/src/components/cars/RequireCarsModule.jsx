import { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { publicApi } from '../../api.js';
import { PageLoading } from '../ui.jsx';
import NotFoundPage from '../../pages/NotFoundPage.jsx';

export default function RequireCarsModule({ children }) {
  const [status, setStatus] = useState(() => {
    // Check if we have an in-session cached value
    const cached = sessionStorage.getItem('modules.cars_enabled');
    if (cached === 'true') return { loading: false, enabled: true };
    if (cached === 'false') return { loading: false, enabled: false };
    return { loading: true, enabled: false };
  });

  const checkStatus = async () => {
    try {
      const cfg = await publicApi.get('/config');
      const isEnabled = Boolean(cfg?.cars_enabled);
      sessionStorage.setItem('modules.cars_enabled', String(isEnabled));
      setStatus({ loading: false, enabled: isEnabled });
    } catch (_) {
      // If public config fails or is unreachable, default to disabled
      setStatus({ loading: false, enabled: false });
    }
  };

  useEffect(() => {
    checkStatus();

    // Listen for live changes from CarsSettings save action
    const handleToggle = (e) => {
      const enabled = Boolean(e?.detail?.enabled);
      setStatus({ loading: false, enabled });
    };

    const handleStorage = (e) => {
      if (e.key === 'modules.cars_enabled') {
        setStatus({ loading: false, enabled: e.newValue === 'true' });
      }
    };

    window.addEventListener('cars_module_toggle', handleToggle);
    window.addEventListener('storage', handleStorage);

    return () => {
      window.removeEventListener('cars_module_toggle', handleToggle);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  if (status.loading) {
    return <PageLoading />;
  }

  if (!status.enabled) {
    return <NotFoundPage message="The Royal Cars marketplace is currently turned off in agency settings." />;
  }

  return children || <Outlet />;
}
