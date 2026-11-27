import { useEffect, useRef, useState } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import Icon from './Icon.jsx';
import { Avatar, Modal, Badge, Card, Button } from './ui.jsx';
import ErrorBoundary from './ErrorBoundary.jsx';
import { useAuth, can } from '../auth.jsx';
import { api, getToken } from '../api.js';
import { fromNow, dateTime } from '../format.js';
import { useI18n } from '../i18n/I18nContext.jsx';
import LocaleSelector from './LocaleSelector.jsx';
import NotificationHistoryModal from './NotificationHistoryModal.jsx';

const TENANT_NAV = [
  { to: '/dashboard', icon: 'home', label: 'Dashboard', end: true },
  { to: '/projects', icon: 'layers', label: 'Developments', perm: 'projects:read' },
  { to: '/properties', icon: 'building', label: 'Properties', perm: 'properties:read' },
  { to: '/leads', icon: 'target', label: 'Leads', perm: 'leads:read' },
  { to: '/clients', icon: 'users', label: 'Clients', perm: 'clients:read' },
  { to: '/deals', icon: 'briefcase', label: 'Deals', perm: 'deals:read' },
  { to: '/calendar', icon: 'calendar', label: 'Calendar', perm: 'appointments:read' },
  { to: '/tasks', icon: 'checkSquare', label: 'Tasks', perm: 'tasks:read' },
  { to: '/finance', icon: 'dollar', label: 'Finance', perm: 'transactions:read' },
  { to: '/team-roles', icon: 'shield', label: 'Team & Roles', perm: 'team:read' },
  { to: '/agency-settings', icon: 'sliders', label: 'Branding', roles: ['admin', 'manager'] },
  { to: '/settings/landing-page', icon: 'feather', label: 'Website Editor', roles: ['admin', 'manager'] },
  { to: '/agents', icon: 'award', label: 'Agents', roles: ['admin', 'manager'] },
  { to: '/owners', icon: 'user', label: 'Owners', perm: 'clients:read' },
  { to: '/maintenance', icon: 'wrench', label: 'Maintenance', perm: 'maintenance:read' },
  { to: '/documents', icon: 'file', label: 'Documents', perm: 'files:read' },
  { to: '/reports', icon: 'chart', label: 'Reports', perm: 'reports:read' },
  { to: '/map', icon: 'map', label: 'Property Map', perm: 'properties:read' },
];

const CARS_NAV = [
  { to: '/vehicles', icon: 'car', label: 'Car Inventory', perm: 'vehicles:read', end: true },
  { to: '/vehicles/test-drives', icon: 'calendar', label: 'Test Drives', perm: 'vehicles:read' },
  { to: '/vehicles/deals', icon: 'briefcase', label: 'Car Deals', perm: 'vehicles:read' },
  { to: '/vehicles/trade-ins', icon: 'refresh', label: 'Trade-Ins', perm: 'vehicles:read' },
  { to: '/vehicles/catalog', icon: 'layers', label: 'Car Catalog', roles: ['admin', 'manager'], perm: 'vehicle_catalog:write' },
  { to: '/vehicles/finance-partners', icon: 'dollar', label: 'Finance Partners', perm: 'vehicles:read' },
  { to: '/vehicles/reports', icon: 'chart', label: 'Car Analytics', perm: 'vehicle_reports:read' },
  { to: '/vehicles/settings', icon: 'sliders', label: 'Cars Settings', roles: ['admin', 'manager'] },
];

function Sidebar({ collapsed, onToggleCollapse, mobileOpen, onCloseMobile }) {
  const { user, logout } = useAuth();
  const { t } = useI18n();
  const [carsEnabled, setCarsEnabled] = useState(() => {
    return sessionStorage.getItem('modules.cars_enabled') === 'true';
  });

  useEffect(() => {
    if (!user) return;
    api.get('/settings').then((s) => {
      const enabled = s?.['modules.cars_enabled'] === true || s?.['modules.cars_enabled'] === 'true';
      setCarsEnabled(enabled);
      sessionStorage.setItem('modules.cars_enabled', String(enabled));
    }).catch(() => {});
  }, [user]);

  const isIndividual = user?.organization_account_type === 'individual';
  const navList = TENANT_NAV.filter((n) => {
    if (n.perm && !can(user, n.perm)) return false;
    if (n.roles && !can(user, ...n.roles)) return false;
    if (isIndividual && (n.to === '/team-roles' || n.to === '/agents')) {
      return false;
    }
    return true;
  });

  const carsNavList = carsEnabled && can(user, 'vehicles:read')
    ? CARS_NAV.filter((n) => {
        if (n.perm && !can(user, n.perm)) return false;
        if (n.roles && !can(user, ...n.roles)) return false;
        return true;
      })
    : [];

  const homeLink = '/dashboard';

  return (
    <aside className={`sidebar ${mobileOpen ? 'mobile-open' : ''}`}>
      <div className="sidebar-header">
        <NavLink
          to={homeLink}
          className="brand-wrapper"
          title="propertee"
          onClick={onCloseMobile}
        >
          <img src="/logo.png" alt="propertee" className="brand-img" width="36" height="36" decoding="async" onError={(e) => { e.currentTarget.src = '/logo.webp'; }} />
          <span className="brand-text">propertee</span>
        </NavLink>
        {/* Desktop collapse toggle */}
        <button
          className="sidebar-toggle-btn desktop-only"
          onClick={onToggleCollapse}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          type="button"
        >
          <Icon name={collapsed ? 'chevronRight' : 'chevronLeft'} size={16} />
        </button>
        {/* Mobile close toggle */}
        <button
          className="sidebar-toggle-btn mobile-close-btn"
          onClick={onCloseMobile}
          title="Close menu"
          aria-label="Close menu"
          type="button"
        >
          <Icon name="x" size={16} />
        </button>
      </div>

      <div className="nav-list">
        {navList.map((n) => {
          const navKey = n.to.replace(/^\//, '').replace(/-/g, '_').split('/')[0] || 'dashboard';
          const localizedLabel = t(`nav.${navKey}`, null, n.label);
          return (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              title={collapsed && !mobileOpen ? localizedLabel : undefined}
              onClick={onCloseMobile}
            >
              <Icon name={n.icon} size={20} />
              <span className="nav-label">{localizedLabel}</span>
              {collapsed && !mobileOpen && <span className="tip">{localizedLabel}</span>}
            </NavLink>
          );
        })}

        {carsNavList.length > 0 && (
          <div className="nav-section-cars" style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--line)' }}>
            {!collapsed && (
              <div
                style={{
                  fontSize: 10,
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  color: 'var(--muted)',
                  padding: '0 14px 6px',
                  letterSpacing: '0.06em',
                }}
              >
                Cars & Inventory
              </div>
            )}
            {carsNavList.map((n) => {
              const navKey = n.to.replace(/^\//, '').replace(/-/g, '_').replace(/\//g, '_');
              const localizedLabel = t(`nav.${navKey}`, null, n.label);
              return (
                <NavLink
                  key={n.to}
                  to={n.to}
                  end={n.end}
                  className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                  title={collapsed && !mobileOpen ? localizedLabel : undefined}
                  onClick={onCloseMobile}
                >
                  <Icon name={n.icon} size={20} />
                  <span className="nav-label">{localizedLabel}</span>
                  {collapsed && !mobileOpen && <span className="tip">{localizedLabel}</span>}
                </NavLink>
              );
            })}
          </div>
        )}
      </div>

      <div className="sidebar-bottom">
        <a
          href="/"
          className="nav-item"
          target="_blank"
          rel="noreferrer"
          title={collapsed && !mobileOpen ? t('nav.portal', null, 'Public Portal') : undefined}
          onClick={onCloseMobile}
        >
          <Icon name="globe" size={20} />
          <span className="nav-label">{t('nav.portal', null, 'Public Portal')}</span>
          {collapsed && !mobileOpen && <span className="tip">{t('nav.portal', null, 'Public Portal')}</span>}
        </a>

        <NavLink
          to="/settings"
          className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
          title={collapsed && !mobileOpen ? t('nav.settings', null, 'Settings') : undefined}
          onClick={onCloseMobile}
        >
          <Icon name="sliders" size={20} />
          <span className="nav-label">{t('nav.settings', null, 'Settings')}</span>
          {collapsed && !mobileOpen && <span className="tip">{t('nav.settings', null, 'Settings')}</span>}
        </NavLink>

        <button
          type="button"
          className="nav-item logout"
          onClick={() => {
            onCloseMobile();
            logout();
          }}
          title={collapsed && !mobileOpen ? t('nav.logout', null, 'Sign Out') : undefined}
        >
          <Icon name="logout" size={20} />
          <span className="nav-label">{t('nav.logout', null, 'Sign Out')}</span>
          {collapsed && !mobileOpen && <span className="tip">{t('nav.logout', null, 'Sign Out')}</span>}
        </button>
      </div>
    </aside>
  );
}

const VALID_CLIENT_ROUTES = [
  '/dashboard',
  '/overview',
  '/properties',
  '/projects',
  '/leads',
  '/clients',
  '/owners',
  '/deals',
  '/calendar',
  '/tasks',
  '/finance',
  '/team-roles',
  '/agency-settings',
  '/settings/landing-page',
  '/agents',
  '/maintenance',
  '/documents',
  '/reports',
  '/activities',
  '/map',
  '/settings',
  '/vehicles',
  '/vehicles/new',
  '/vehicles/test-drives',
  '/vehicles/deals',
  '/vehicles/trade-ins',
  '/vehicles/catalog',
  '/vehicles/finance-partners',
  '/vehicles/reports',
  '/vehicles/settings'
];

function isLinkValidForUser(link) {
  if (!link || typeof link !== 'string' || !link.startsWith('/')) return false;

  const pathname = link.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';
  if (pathname === '/') return false; // Notifications must never navigate to landing page

  return VALID_CLIENT_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`));
}

function Notifications() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [selectedNotification, setSelectedNotification] = useState(null);
  const [showHistory, setShowHistory] = useState(false);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [deleting, setDeleting] = useState(false);
  const ref = useRef(null);
  const navigate = useNavigate();

  const load = async () => {
    try {
      const r = await api.get('/notifications');
      setItems(r.items || []);
      setUnread(r.unread || 0);
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    load();
    const token = getToken();
    if (!token) return;

    let es = null;
    let reconnectTimer = null;
    let isMounted = true;
    let retryCount = 0;
    const maxRetries = 5;

    function getBackoffDelay(count) {
      // 5s, 10s, 20s, 40s, max 60s
      return Math.min(60000, 5000 * Math.pow(2, count));
    }

    async function checkAuthAndConnect() {
      if (!isMounted) return;
      const currentToken = getToken();
      if (!currentToken) return;

      // If we've had consecutive failures, test auth first before opening EventSource
      if (retryCount >= 2) {
        try {
          await api.get('/notifications');
        } catch (err) {
          // If auth failed (e.g. 401 Session expired), api.request already handled redirect/cleanup.
          console.warn('[SSE Notifications] Auth check failed; pausing stream connection:', err.message);
          return;
        }
      }

      connect();
    }

    async function connect() {
      if (!isMounted) return;
      const currentToken = getToken();
      if (!currentToken) return;

      if (retryCount >= maxRetries) {
        console.warn(`[SSE Notifications] Pausing reconnection after ${maxRetries} consecutive failures.`);
        return;
      }

      const apiBase = import.meta.env.VITE_API_URL || '';
      let sseUrl;

      // Acquire a short-lived (60s), single-use stream ticket so raw staff JWT is never exposed in URLs or access logs
      try {
        const ticketRes = await api.post('/notifications/stream-ticket');
        if (ticketRes?.ticket) {
          sseUrl = `${apiBase}/api/notifications/stream?ticket=${encodeURIComponent(ticketRes.ticket)}`;
        }
      } catch (err) {
        console.warn('[SSE Notifications] Could not acquire stream ticket:', err.message);
      }

      if (!sseUrl) {
        sseUrl = `${apiBase}/api/notifications/stream?token=${encodeURIComponent(currentToken)}`;
      }

      try {
        es = new EventSource(sseUrl);

        es.onopen = () => {
          retryCount = 0;
        };

        es.addEventListener('notification', (e) => {
          try {
            const data = JSON.parse(e.data);
            if (data.notification) {
              setItems((prev) => [data.notification, ...prev.filter((item) => item.id !== data.notification.id)]);
            }
            if (typeof data.unread === 'number') {
              setUnread(data.unread);
            }
          } catch (err) {
            console.error('Failed to parse SSE notification payload:', err);
          }
        });

        es.addEventListener('unread_count', (e) => {
          try {
            const data = JSON.parse(e.data);
            if (typeof data.unread === 'number') {
              setUnread(data.unread);
            }
          } catch (err) {
            console.error('Failed to parse SSE unread count payload:', err);
          }
        });


        es.onerror = () => {
          if (es) {
            es.close();
            es = null;
          }
          if (isMounted) {
            const delay = getBackoffDelay(retryCount);
            retryCount++;
            reconnectTimer = setTimeout(checkAuthAndConnect, delay);
          }
        };
      } catch (err) {
        if (isMounted) {
          const delay = getBackoffDelay(retryCount);
          retryCount++;
          reconnectTimer = setTimeout(checkAuthAndConnect, delay);
        }
      }
    }

    connect();

    const onWindowFocus = () => {
      if (isMounted && (!es || es.readyState === EventSource.CLOSED)) {
        retryCount = 0;
        checkAuthAndConnect();
      }
    };
    window.addEventListener('focus', onWindowFocus);

    return () => {
      isMounted = false;
      window.removeEventListener('focus', onWindowFocus);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (es) es.close();
    };
  }, []);

  useEffect(() => {
    const onClick = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const markAll = async () => {
    setItems((prev) => prev.map((item) => ({ ...item, read: true })));
    setUnread(0);
    try {
      await api.patch('/notifications/read-all');
    } catch {
      load();
    }
  };

  const toggleSelect = (e, id) => {
    e.stopPropagation();
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAll = (e) => {
    e.stopPropagation();
    if (selectedIds.size === items.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(items.map((i) => i.id)));
    }
  };

  const handleDeleteSelected = async (e) => {
    e.stopPropagation();
    if (selectedIds.size === 0) return;
    const count = selectedIds.size;
    if (!window.confirm(`Delete ${count} selected notification${count > 1 ? 's' : ''}?`)) return;

    try {
      setDeleting(true);
      await api.post('/notifications/delete-batch', {
        ids: Array.from(selectedIds)
      });
      setItems((prev) => prev.filter((item) => !selectedIds.has(item.id)));
      setSelectedIds(new Set());
      load();
    } catch (err) {
      alert('Failed to delete notifications: ' + err.message);
    } finally {
      setDeleting(false);
    }
  };

  const handleDeleteSingle = async (e, id) => {
    e.stopPropagation();
    try {
      await (api.delete || api.del)(`/notifications/${id}`);
      setItems((prev) => prev.filter((item) => item.id !== id));
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      load();
    } catch (err) {
      alert('Failed to delete notification: ' + err.message);
    }
  };

  const click = async (n) => {
    if (!n.read) {
      setItems((prev) => prev.map((item) => (item.id === n.id ? { ...item, read: true } : item)));
      setUnread((u) => Math.max(0, u - 1));
      try {
        await api.patch(`/notifications/${n.id}/read`);
      } catch {
        load();
      }
    }
    setOpen(false);
    setSelectedNotification(n);
  };

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        type="button"
        className="icon-btn"
        onClick={() => setOpen((o) => !o)}
        aria-label="Notifications"
        aria-expanded={open}
      >
        <Icon name="bell" size={18} />
        {unread > 0 && <span className="dot">{unread}</span>}
      </button>
      {open && (
        <>
          <div className="dropdown-backdrop" onClick={() => setOpen(false)} />
          <div className="dropdown notifications-dropdown" style={{ width: 380 }}>
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', borderBottom: '1px solid var(--line)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <strong style={{ fontSize: 14 }}>Notifications</strong>
                {unread > 0 && (
                  <span style={{ background: '#fde8ed', color: 'var(--red)', fontSize: 11, fontWeight: 800, padding: '2px 7px', borderRadius: 10 }}>
                    {unread} new
                  </span>
                )}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {selectedIds.size > 0 ? (
                  <button
                    type="button"
                    onClick={handleDeleteSelected}
                    disabled={deleting}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      background: '#fee2e2',
                      color: '#dc2626',
                      border: '1px solid #fca5a5',
                      borderRadius: 6,
                      padding: '3px 8px',
                      fontSize: 11.5,
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                    title="Delete all selected notifications"
                  >
                    <Icon name="trash" size={12} />
                    <span>Delete ({selectedIds.size})</span>
                  </button>
                ) : (
                  unread > 0 && (
                    <button
                      type="button"
                      className="link"
                      style={{ fontSize: 12, border: 'none', background: 'transparent', padding: 0, cursor: 'pointer' }}
                      onClick={markAll}
                    >
                      Mark all read
                    </button>
                  )
                )}
                <button
                  type="button"
                  className="dropdown-close-btn"
                  onClick={() => setOpen(false)}
                  aria-label="Close notifications"
                  style={{
                    border: 'none',
                    background: '#f1eff8',
                    borderRadius: 6,
                    width: 26,
                    height: 26,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    color: 'var(--muted)',
                  }}
                >
                  <Icon name="x" size={14} />
                </button>
              </div>
            </div>

            {/* Selection Toolbar when notifications exist */}
            {items.length > 0 && (
              <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '6px 16px',
                background: 'var(--bg-subtle, #f8fafc)',
                borderBottom: '1px solid var(--line, #e2e8f0)',
                fontSize: 11.5,
                color: 'var(--muted)'
              }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer', userSelect: 'none' }}>
                  <input
                    type="checkbox"
                    checked={selectedIds.size === items.length && items.length > 0}
                    onChange={handleSelectAll}
                    style={{ width: 14, height: 14, cursor: 'pointer' }}
                  />
                  <span>Select all</span>
                </label>
                {selectedIds.size > 0 && (
                  <span style={{ fontWeight: 700, color: '#4f46e5' }}>
                    {selectedIds.size} selected
                  </span>
                )}
              </div>
            )}

            {/* Notification items list */}
            <div className="notifications-list" style={{ maxHeight: 330, overflowY: 'auto' }}>
              {items.length === 0 && (
                <div style={{ padding: '28px 16px', textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>
                  No notifications
                </div>
              )}
              {items.map((n) => {
                const isSelected = selectedIds.has(n.id);
                return (
                  <div
                    key={n.id}
                    className={`dd-item ${n.read ? '' : 'unread'}`}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 10,
                      background: isSelected ? '#f5f3ff' : undefined,
                      padding: '10px 14px',
                      position: 'relative',
                      cursor: 'pointer'
                    }}
                    onClick={() => click(n)}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => toggleSelect(e, n.id)}
                      style={{ marginTop: 2, width: 15, height: 15, cursor: 'pointer' }}
                      aria-label="Select notification"
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="dd-title" style={{ fontWeight: 800, fontSize: 13, color: 'var(--ink)' }}>{n.title}</div>
                      {n.body && <div className="dd-body" style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2, lineHeight: 1.45, whiteSpace: 'pre-line' }}>{n.body}</div>}
                      <div className="dd-time" style={{ fontSize: 11, color: 'var(--muted-2)', marginTop: 4 }}>{fromNow(n.created_at)}</div>
                    </div>
                    <button
                      type="button"
                      title="Delete this notification"
                      onClick={(e) => handleDeleteSingle(e, n.id)}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: '#94a3b8',
                        cursor: 'pointer',
                        padding: 4,
                        borderRadius: 4,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginTop: 1,
                        transition: 'all 0.15s ease'
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.color = '#ef4444';
                        e.currentTarget.style.background = '#fee2e2';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.color = '#94a3b8';
                        e.currentTarget.style.background = 'transparent';
                      }}
                    >
                      <Icon name="trash" size={13} />
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Dropdown Footer: See History Button */}
            <div style={{
              padding: '10px 14px',
              borderTop: '1px solid var(--line)',
              background: '#ffffff',
              display: 'flex',
              gap: 8
            }}>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setShowHistory(true);
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  width: '100%',
                  background: '#f8fafc',
                  color: '#334155',
                  border: '1px solid #cbd5e1',
                  borderRadius: 7,
                  padding: '7px 12px',
                  fontSize: 12.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                  transition: 'all 0.15s ease'
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = '#e0e7ff';
                  e.currentTarget.style.color = '#4338ca';
                  e.currentTarget.style.borderColor = '#c7d2fe';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = '#f8fafc';
                  e.currentTarget.style.color = '#334155';
                  e.currentTarget.style.borderColor = '#cbd5e1';
                }}
              >
                <Icon name="clock" size={14} />
                <span>See History</span>
              </button>
            </div>
          </div>
        </>
      )}

      {/* Notification History Modal */}
      <NotificationHistoryModal
        isOpen={showHistory}
        onClose={() => setShowHistory(false)}
        onNotificationChange={load}
      />

      {/* Notification Detail View Modal */}
      {selectedNotification && (
        <Modal
          title={selectedNotification.title || 'Notification Details'}
          onClose={() => setSelectedNotification(null)}
          size="modal-md"
          footer={
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, width: '100%' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setSelectedNotification(null)}
              >
                Close
              </button>
              {isLinkValidForUser(selectedNotification.link, user?.role) && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    const targetLink = selectedNotification.link;
                    setSelectedNotification(null);
                    navigate(targetLink);
                  }}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                >
                  <span>{selectedNotification.link?.startsWith('/leads') ? 'View Lead in Pipeline' : 'Open related page'}</span>
                  <Icon name="arrowRight" size={14} />
                </button>
              )}
            </div>
          }
        >
          <div style={{ padding: '6px 0 14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <Badge status={selectedNotification.type || 'info'}>
                {selectedNotification.type || 'Notice'}
              </Badge>
              <span style={{ fontSize: 12, color: 'var(--muted-2)' }}>
                {dateTime(selectedNotification.created_at)} ({fromNow(selectedNotification.created_at)})
              </span>
            </div>

            <div style={{ fontSize: 14, color: 'var(--ink)', lineHeight: 1.6, marginBottom: 16, whiteSpace: 'pre-line' }}>
              {selectedNotification.body}
            </div>

            {/* Contact Inquiry Information Card */}
            {selectedNotification.metadata && typeof selectedNotification.metadata === 'object' && (selectedNotification.metadata.contact_name || selectedNotification.metadata.contact_phone || selectedNotification.metadata.contact_email || selectedNotification.metadata.message) && (
              <div
                style={{
                  background: 'linear-gradient(to bottom, #f8faff, #f1f5f9)',
                  border: '1.5px solid #cbd5e1',
                  borderRadius: 10,
                  padding: '16px',
                  marginTop: 12,
                  marginBottom: 14,
                  boxShadow: '0 1px 3px rgba(0,0,0,0.04)'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#2563eb' }}>
                    <Icon name="user" size={14} />
                    <span>Contact Inquiry Information</span>
                  </div>
                  {selectedNotification.metadata.source ? (
                    <span style={{ fontSize: 11, background: '#e0e7ff', color: '#4338ca', padding: '2px 8px', borderRadius: 12, fontWeight: 700 }}>
                      {selectedNotification.metadata.source}
                    </span>
                  ) : null}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px 16px' }}>
                  {selectedNotification.metadata.contact_name && (
                    <div>
                      <div style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 600 }}>Contact Name</div>
                      <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--ink)', marginTop: 2 }}>{selectedNotification.metadata.contact_name}</div>
                    </div>
                  )}
                  {selectedNotification.metadata.contact_phone && (
                    <div>
                      <div style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 600 }}>Phone</div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 2 }}>
                        <a href={`tel:${selectedNotification.metadata.contact_phone}`} style={{ fontSize: 13, fontWeight: 700, color: '#2563eb', textDecoration: 'none' }}>
                          {selectedNotification.metadata.contact_phone}
                        </a>
                        <a
                          href={`https://wa.me/${selectedNotification.metadata.contact_phone.replace(/[^0-9]/g, '')}`}
                          target="_blank"
                          rel="noreferrer"
                          title="Chat on WhatsApp"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            padding: '2px 6px',
                            borderRadius: 4,
                            background: '#dcfce7',
                            color: '#15803d',
                            fontSize: 11,
                            fontWeight: 700,
                            textDecoration: 'none'
                          }}
                        >
                          <Icon name="messageCircle" size={12} /> WhatsApp
                        </a>
                      </div>
                    </div>
                  )}
                  {selectedNotification.metadata.contact_email && (
                    <div>
                      <div style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 600 }}>Email Address</div>
                      <div style={{ marginTop: 2 }}>
                        <a href={`mailto:${selectedNotification.metadata.contact_email}`} style={{ fontSize: 13, fontWeight: 700, color: '#2563eb', textDecoration: 'none' }}>
                          {selectedNotification.metadata.contact_email}
                        </a>
                      </div>
                    </div>
                  )}
                  {(selectedNotification.metadata.property_title || selectedNotification.metadata.project_name) && (
                    <div>
                      <div style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 600 }}>Listing / Project</div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink)', marginTop: 2 }}>
                        {selectedNotification.metadata.property_title || selectedNotification.metadata.project_name}
                        {selectedNotification.metadata.property_ref && <span style={{ color: 'var(--muted)', marginLeft: 4 }}>({selectedNotification.metadata.property_ref})</span>}
                      </div>
                    </div>
                  )}
                </div>

                {selectedNotification.metadata.message && (
                  <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid #e2e8f0' }}>
                    <div style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 600, marginBottom: 4 }}>Inquiry Message</div>
                    <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 6, padding: '10px 12px', fontSize: 13, color: '#1e293b', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>
                      {selectedNotification.metadata.message}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Structured Event Metadata */}
            {selectedNotification.metadata && typeof selectedNotification.metadata === 'object' && Object.keys(selectedNotification.metadata).length > 0 && (
              <div
                style={{
                  background: 'var(--bg-subtle, #f8fafc)',
                  border: '1px solid var(--line, #e2e8f0)',
                  borderRadius: 8,
                  padding: '14px 16px',
                  marginTop: 12
                }}
              >
                <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--muted)', marginBottom: 12 }}>
                  Event Details
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px 16px' }}>
                  {selectedNotification.metadata.agency_name && (
                    <div>
                      <div style={{ fontSize: 11, color: 'var(--muted)' }}>Agency</div>
                      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink)' }}>{selectedNotification.metadata.agency_name}</div>
                    </div>
                  )}
                  {(selectedNotification.metadata.current_plan_name || selectedNotification.metadata.current_plan) && (
                    <div>
                      <div style={{ fontSize: 11, color: 'var(--muted)' }}>Current Plan</div>
                      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink)' }}>
                        {selectedNotification.metadata.current_plan_name || selectedNotification.metadata.current_plan}
                      </div>
                    </div>
                  )}
                  {(selectedNotification.metadata.requested_plan_name || selectedNotification.metadata.requested_plan) && (
                    <div>
                      <div style={{ fontSize: 11, color: 'var(--muted)' }}>Requested Plan</div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: '#2563eb' }}>
                        {selectedNotification.metadata.requested_plan_name || selectedNotification.metadata.requested_plan}
                      </div>
                    </div>
                  )}
                  {(selectedNotification.metadata.status || selectedNotification.metadata.decision) && (
                    <div>
                      <div style={{ fontSize: 11, color: 'var(--muted)' }}>Status</div>
                      <div style={{ fontSize: 13, fontWeight: 600, marginTop: 2 }}>
                        <Badge status={selectedNotification.metadata.status || selectedNotification.metadata.decision} />
                      </div>
                    </div>
                  )}
                  {selectedNotification.metadata.requester_name && (
                    <div>
                      <div style={{ fontSize: 11, color: 'var(--muted)' }}>Requested By</div>
                      <div style={{ fontSize: 13, color: 'var(--ink)', fontWeight: 500 }}>
                        {selectedNotification.metadata.requester_name}
                        {selectedNotification.metadata.requester_email && (
                          <div style={{ fontSize: 11, color: 'var(--muted)' }}>{selectedNotification.metadata.requester_email}</div>
                        )}
                      </div>
                    </div>
                  )}
                  {selectedNotification.metadata.reminder_type && (
                    <div>
                      <div style={{ fontSize: 11, color: 'var(--muted)' }}>Reminder Type</div>
                      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink)' }}>{selectedNotification.metadata.reminder_type}</div>
                    </div>
                  )}
                </div>

                {selectedNotification.metadata.notes && (
                  <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px dashed var(--line, #e2e8f0)' }}>
                    <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 2 }}>Requester Notes</div>
                    <div style={{ fontSize: 13, color: 'var(--ink)', whiteSpace: 'pre-wrap' }}>{selectedNotification.metadata.notes}</div>
                  </div>
                )}
                {(selectedNotification.metadata.reviewer_notes || selectedNotification.metadata.reason) && (
                  <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px dashed var(--line, #e2e8f0)' }}>
                    <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 2 }}>Reviewer Notes</div>
                    <div style={{ fontSize: 13, color: 'var(--ink)', whiteSpace: 'pre-wrap' }}>
                      {selectedNotification.metadata.reviewer_notes || selectedNotification.metadata.reason}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}

function Topbar({ title, subtitle, actions, onToggleMobile }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [q, setQ] = useState('');

  const submit = (e) => {
    e.preventDefault();
    if (q.trim()) {
      navigate(`/properties?q=${encodeURIComponent(q.trim())}`);
    }
  };

  return (
    <div className="topbar-wrapper" style={{ marginBottom: actions ? 16 : 24 }}>
      <div className="topbar">
        <div className="topbar-left">
          <button
            className="sidebar-toggle-btn mobile-only"
            onClick={onToggleMobile}
            aria-label="Toggle navigation"
            title="Toggle navigation"
            type="button"
          >
            <Icon name="menu" size={18} />
          </button>
          <div className="topbar-title-wrap">
            <div className="topbar-title-row">
              <h1 title={typeof title === 'string' ? title : undefined}>{title}</h1>
              {user?.organization?.name && (
                <span className="topbar-org-badge" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Icon name="building" size={12} />
                  <span>{user.organization.name}</span>
                </span>
              )}
            </div>
            {subtitle && <div className="sub">{subtitle}</div>}
          </div>
        </div>

        <div className="top-actions">
          <form className="searchbar" onSubmit={submit} role="search">
            <Icon name="search" size={16} />
            <input
              placeholder="Search properties…"
              aria-label="Search properties"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </form>
          <div className="topbar-quick-actions">
            <LocaleSelector compact={true} />
            <Notifications />
            <div
              className="user-chip"
              role="button"
              tabIndex={0}
              onClick={() => navigate('/settings')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  navigate('/settings');
                }
              }}
              title={user?.name}
              aria-label={`Settings for ${user?.name}`}
            >
              <Avatar src={user?.avatar_url} name={user?.name} size={40} square />
              <div className="user-chip-text">
                <div className="name">{user?.name}</div>
                <div className="role">
                  {user?.title || user?.role}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {actions && (
        <div className="topbar-actions-row">
          {actions}
        </div>
      )}
    </div>
  );
}

export default function Layout({ title, subtitle, actions, right, children }) {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('crm_sidebar_collapsed') === 'true');
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const toggleCollapsed = () => {
    setCollapsed((c) => {
      const next = !c;
      localStorage.setItem('crm_sidebar_collapsed', String(next));
      return next;
    });
  };

  return (
    <div className={`app ${collapsed ? 'sidebar-collapsed' : ''} ${right ? 'with-right' : ''}`}>
      <a href="#main-content" className="skip-to-content">
        Skip to main content
      </a>
      {mobileOpen && (
        <div
          className="sidebar-backdrop show"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}
      <Sidebar
        collapsed={collapsed}
        onToggleCollapse={toggleCollapsed}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />
      <main id="main-content" className="main" tabIndex={-1}>
        <Topbar
          title={title}
          subtitle={subtitle}
          actions={actions}
          onToggleMobile={() => setMobileOpen((o) => !o)}
        />
        <ErrorBoundary
          title={title ? `${title} View Encountered an Error` : 'Section Encountered an Error'}
          fallback={({ error, reset }) => (
            <div style={{ padding: 32, display: 'flex', justifyContent: 'center', width: '100%' }}>
              <Card style={{ maxWidth: 640, width: '100%', textAlign: 'center', padding: '36px 24px' }}>
                <div
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: '50%',
                    background: '#fee2e2',
                    color: '#dc2626',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginBottom: 16,
                  }}
                >
                  <Icon name="alertTriangle" size={26} />
                </div>
                <h2 style={{ fontSize: 19, fontWeight: 800, color: '#0f172a', marginBottom: 8 }}>
                  {title || 'This View Encountered an Issue'}
                </h2>
                <p style={{ color: '#64748b', fontSize: 13.5, marginBottom: 20, wordBreak: 'break-word', lineHeight: 1.5 }}>
                  {error?.message || 'A localized rendering error occurred in this view. Your navigation and sidebar remain active.'}
                </p>
                <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
                  <Button variant="ghost" onClick={reset}>
                    Try Again
                  </Button>
                  <Button variant="outline" onClick={() => (window.location.href = '/dashboard')}>
                    Back to Dashboard
                  </Button>
                  <Button variant="primary" onClick={() => window.location.reload()}>
                    Reload Page
                  </Button>
                </div>
              </Card>
            </div>
          )}
        >
          {children}
        </ErrorBoundary>
      </main>
      {right && <div className="right-panel">{right}</div>}
    </div>
  );
}
