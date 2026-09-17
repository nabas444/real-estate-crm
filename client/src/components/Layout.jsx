import { useEffect, useRef, useState } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import Icon from './Icon.jsx';
import { Avatar } from './ui.jsx';
import { useAuth, can } from '../auth.jsx';
import { api, getToken } from '../api.js';
import { fromNow } from '../format.js';
import { useI18n } from '../i18n/I18nContext.jsx';
import LocaleSelector from './LocaleSelector.jsx';

const SUPER_ADMIN_NAV = [
  { to: '/admin', icon: 'home', label: 'Platform Overview', end: true },
  { to: '/admin/organizations', icon: 'building', label: 'Tenant Agencies' },
  { to: '/admin/plans', icon: 'layers', label: 'Plans & Tiers' },
  { to: '/admin/invoices', icon: 'dollar', label: 'Platform Invoices' },
  { to: '/admin/audit-logs', icon: 'file', label: 'Global Audit Logs' },
  { to: '/settings/landing-page', icon: 'feather', label: 'Flagship Portal Editor' },
];

const TENANT_NAV = [
  { to: '/dashboard', icon: 'home', label: 'Dashboard', end: true },
  { to: '/projects', icon: 'layers', label: 'Developments' },
  { to: '/properties', icon: 'building', label: 'Properties' },
  { to: '/leads', icon: 'target', label: 'Leads' },
  { to: '/clients', icon: 'users', label: 'Clients' },
  { to: '/deals', icon: 'briefcase', label: 'Deals' },
  { to: '/calendar', icon: 'calendar', label: 'Calendar' },
  { to: '/tasks', icon: 'checkSquare', label: 'Tasks' },
  { to: '/finance', icon: 'dollar', label: 'Finance', roles: ['admin', 'manager', 'accountant'] },
  { to: '/team-roles', icon: 'shield', label: 'Team & Roles', roles: ['admin', 'manager'] },
  { to: '/billing', icon: 'briefcase', label: 'Agency Billing', roles: ['admin', 'manager'] },
  { to: '/agency-settings', icon: 'sliders', label: 'Agency Branding', roles: ['admin', 'manager'] },
  { to: '/settings/landing-page', icon: 'feather', label: 'Theme & Portal Editor', roles: ['admin', 'manager'] },
  { to: '/agents', icon: 'award', label: 'Agents', roles: ['admin', 'manager'] },
  { to: '/owners', icon: 'user', label: 'Owners' },
  { to: '/maintenance', icon: 'wrench', label: 'Maintenance' },
  { to: '/documents', icon: 'file', label: 'Documents' },
  { to: '/reports', icon: 'chart', label: 'Reports' },
  { to: '/map', icon: 'map', label: 'Property Map' },
];

function Sidebar({ collapsed, onToggleCollapse, mobileOpen, onCloseMobile }) {
  const { user, logout } = useAuth();
  const { t } = useI18n();
  const isSuperAdmin = user?.role === 'super_admin';
  const isIndividual = user?.organization_account_type === 'individual';
  const navList = isSuperAdmin
    ? SUPER_ADMIN_NAV
    : TENANT_NAV.filter((n) => {
        if (n.roles && !can(user, ...n.roles)) return false;
        if (isIndividual && (n.to === '/team-roles' || n.to === '/agents')) {
          return false;
        }
        return true;
      });
  const homeLink = isSuperAdmin ? '/admin' : '/dashboard';

  return (
    <aside className={`sidebar ${mobileOpen ? 'mobile-open' : ''}`}>
      <div className="sidebar-header">
        <NavLink
          to={homeLink}
          className="brand-wrapper"
          title="NATSTONE HOMES"
          onClick={onCloseMobile}
        >
          <img src="/logo.png" alt="NATSTONE HOMES" className="brand-img" />
          <span className="brand-text">NATSTONE HOMES</span>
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

function Notifications() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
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

    function connect() {
      if (!isMounted) return;
      const apiBase = import.meta.env.VITE_API_URL || '';
      const sseUrl = `${apiBase}/api/notifications/stream?token=${encodeURIComponent(token)}`;

      try {
        es = new EventSource(sseUrl);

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
            reconnectTimer = setTimeout(connect, 5000);
          }
        };
      } catch (err) {
        if (isMounted) {
          reconnectTimer = setTimeout(connect, 5000);
        }
      }
    }

    connect();

    return () => {
      isMounted = false;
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
    if (n.link) navigate(n.link);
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
          <div className="dropdown notifications-dropdown">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 16px', borderBottom: '1px solid var(--line)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <strong style={{ fontSize: 14 }}>Notifications</strong>
                {unread > 0 && (
                  <span style={{ background: '#fde8ed', color: 'var(--red)', fontSize: 11, fontWeight: 800, padding: '2px 7px', borderRadius: 10 }}>
                    {unread} new
                  </span>
                )}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                {unread > 0 && (
                  <button
                    type="button"
                    className="link"
                    style={{ fontSize: 12, border: 'none', background: 'transparent', padding: 0, cursor: 'pointer' }}
                    onClick={markAll}
                  >
                    Mark all read
                  </button>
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
            <div className="notifications-list" style={{ maxHeight: 380, overflowY: 'auto' }}>
              {items.length === 0 && (
                <div style={{ padding: '28px 16px', textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>
                  No notifications
                </div>
              )}
              {items.map((n) => (
                <div key={n.id} className={`dd-item ${n.read ? '' : 'unread'}`} onClick={() => click(n)}>
                  <div className="dd-title" style={{ fontWeight: 800, fontSize: 13, color: 'var(--ink)' }}>{n.title}</div>
                  {n.body && <div className="dd-body" style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2, lineHeight: 1.4 }}>{n.body}</div>}
                  <div className="dd-time" style={{ fontSize: 11, color: 'var(--muted-2)', marginTop: 4 }}>{fromNow(n.created_at)}</div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function Topbar({ title, subtitle, actions, onToggleMobile }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const isSuperAdmin = user?.role === 'super_admin';

  const submit = (e) => {
    e.preventDefault();
    if (q.trim()) {
      if (isSuperAdmin) {
        navigate(`/admin/organizations?q=${encodeURIComponent(q.trim())}`);
      } else {
        navigate(`/properties?q=${encodeURIComponent(q.trim())}`);
      }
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
              {!isSuperAdmin && user?.organization?.name && (
                <span className="topbar-org-badge">
                  🏢 {user.organization.name}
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
              placeholder={isSuperAdmin ? 'Search tenant agencies…' : 'Search properties…'}
              aria-label={isSuperAdmin ? 'Search tenant agencies' : 'Search properties'}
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
                  {isSuperAdmin ? 'Platform Owner' : (user?.title || user?.role)}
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
      <div className="main">
        <Topbar
          title={title}
          subtitle={subtitle}
          actions={actions}
          onToggleMobile={() => setMobileOpen((o) => !o)}
        />
        {children}
      </div>
      {right && <div className="right-panel">{right}</div>}
    </div>
  );
}
