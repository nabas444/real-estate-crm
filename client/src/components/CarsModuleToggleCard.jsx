import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardHead, Button } from './ui.jsx';
import Icon from './Icon.jsx';
import { api } from '../api.js';
import { useToast } from './Toast.jsx';

export default function CarsModuleToggleCard({ initialEnabled, onToggle, style }) {
  const toast = useToast();
  const navigate = useNavigate();

  const [enabled, setEnabled] = useState(() => {
    if (typeof initialEnabled === 'boolean') return initialEnabled;
    const cached = sessionStorage.getItem('modules.cars_enabled');
    return cached === 'true';
  });
  const [toggling, setToggling] = useState(false);

  useEffect(() => {
    if (typeof initialEnabled === 'boolean') {
      setEnabled(initialEnabled);
    } else {
      api
        .get('/settings')
        .then((s) => {
          const isEn = s?.['modules.cars_enabled'] === true || s?.['modules.cars_enabled'] === 'true';
          setEnabled(isEn);
          sessionStorage.setItem('modules.cars_enabled', String(isEn));
        })
        .catch(() => {});
    }
  }, [initialEnabled]);

  const handleToggle = async (nextVal) => {
    setToggling(true);
    setEnabled(nextVal);
    try {
      await api.put('/settings/modules.cars_enabled', { value: nextVal });
      sessionStorage.setItem('modules.cars_enabled', String(nextVal));
      window.dispatchEvent(new CustomEvent('cars_module_toggle', { detail: { enabled: nextVal } }));
      window.dispatchEvent(new Event('storage'));
      toast.success(
        nextVal
          ? 'Cars marketplace & automotive module enabled'
          : 'Cars marketplace disabled (public /cars is now unavailable)'
      );
      onToggle?.(nextVal);
    } catch (err) {
      setEnabled(!nextVal); // Revert on failure
      toast.error(err.message || 'Failed to update Cars module setting');
    } finally {
      setToggling(false);
    }
  };

  return (
    <Card style={{ maxWidth: 720, ...style }}>
      <CardHead
        title="Automotive Marketplace Feature"
        sub="Control visibility and access to the Royal Cars public portal (/cars) and inventory module"
      />
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
          padding: '18px 20px',
          borderRadius: 8,
          background: enabled ? 'rgba(37, 99, 235, 0.05)' : '#f8fafc',
          border: `1.5px solid ${enabled ? '#93c5fd' : '#e2e8f0'}`,
          transition: 'all 0.2s ease',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 8,
              background: enabled ? '#2563eb' : '#94a3b8',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              boxShadow: enabled ? '0 4px 12px rgba(37, 99, 235, 0.25)' : 'none',
              transition: 'background 0.2s ease',
            }}
          >
            <Icon name="car" size={24} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: '1rem', fontWeight: 800, color: '#0f172a' }}>
                Cars Marketplace &amp; Vehicle CRM
              </span>
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  padding: '2px 8px',
                  borderRadius: 12,
                  background: enabled ? '#dcfce7' : '#f1f5f9',
                  color: enabled ? '#15803d' : '#64748b',
                }}
              >
                {enabled ? 'Active / On' : 'Disabled / Off'}
              </span>
            </div>
            <p style={{ margin: '5px 0 0', fontSize: '0.82rem', color: '#64748b', lineHeight: 1.5 }}>
              {enabled
                ? 'The public /cars marketplace is live and accessible. The Cars menu appears in your CRM sidebar and the main website header.'
                : 'The cars feature is turned OFF. Visiting /cars in the URL returns 404 (Page Not Found) and all vehicle routes remain isolated from visitors.'}
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8, flexShrink: 0 }}>
          {/* Accessible Switch Toggle */}
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label="Toggle Cars Marketplace Module"
            disabled={toggling}
            onClick={() => handleToggle(!enabled)}
            style={{
              width: 52,
              height: 28,
              borderRadius: 14,
              background: enabled ? '#2563eb' : '#cbd5e1',
              position: 'relative',
              border: 'none',
              cursor: toggling ? 'not-allowed' : 'pointer',
              transition: 'background 0.2s ease',
              padding: 2,
              outline: 'none',
            }}
            title={enabled ? 'Click to disable Cars feature' : 'Click to enable Cars feature'}
          >
            <span
              style={{
                display: 'block',
                width: 24,
                height: 24,
                borderRadius: '50%',
                background: '#ffffff',
                boxShadow: '0 2px 4px rgba(0,0,0,0.2)',
                transform: enabled ? 'translateX(24px)' : 'translateX(0)',
                transition: 'transform 0.2s ease',
              }}
            />
          </button>
          <span style={{ fontSize: '0.72rem', fontWeight: 700, color: enabled ? '#2563eb' : '#64748b' }}>
            {enabled ? 'Turn OFF' : 'Turn ON'}
          </span>
        </div>
      </div>

      <div style={{ marginTop: 14, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
          URL: <code style={{ background: '#f1f5f9', padding: '2px 6px', borderRadius: 4, color: '#0f172a' }}>/cars</code>
        </div>
        <Button
          variant="outline"
          size="sm"
          icon="sliders"
          onClick={() => navigate('/vehicles/settings')}
        >
          Open Detailed Cars Settings
        </Button>
      </div>
    </Card>
  );
}
