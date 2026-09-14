import { useEffect, useRef, useState } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import Icon from './Icon.jsx';
import { Avatar } from './ui.jsx';
import { useAuth, can } from '../auth.jsx';
import { api } from '../api.js';
import { fromNow } from '../format.js';

const SUPER_ADMIN_NAV = [
  { to: '/admin', icon: 'home', label: 'Platform Overview', end: true },
  { to: '/admin/organizations', icon: 'building', label: 'Tenant Agencies' },
  { to: '/admin/plans', icon: 'layers', label: 'Plans & Tiers' },
  { to: '/admin/invoices', icon: 'dollar', label: 'Platform Invoices' },
  { to: '/admin/audit-logs', icon: 'file', label: 'Global Audit Logs' },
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
  { to: '/agents', icon: 'award', label: 'Agents', roles: ['admin', 'manager'] },
  { to: '/owners', icon: 'user', label: 'Owners' },
  { to: '/maintenance', icon: 'wrench', label: 'Maintenance' },
  { to: '/documents', icon: 'file', label: 'Documents' },
  { to: '/reports', icon: 'chart', label: 'Reports' },
  { to: '/map', icon: 'map', label: 'Property Map' },
];

function Sidebar({ collapsed, onToggleCollapse, mobileOpen, onCloseMobile }) {
  const { user, logout } = useAuth();
  const isSuperAdmin = user?.role === 'super_admin';
  const navList = isSuperAdmin
    ? SUPER_ADMIN_NAV
    : TENANT_NAV.filter((n) => !n.roles || can(user, ...n.roles));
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
          {(!collapsed || mobileOpen) && <span className="brand-text">NATSTONE HOMES</span>}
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
        {navList.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.end}
            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            title={collapsed && !mobileOpen ? n.label : undefined}
            onClick={onCloseMobile}
          >
            <Icon name={n.icon} size={20} />
            <span className="nav-label">{n.label}</span>
            {collapsed && !mobileOpen && <span className="tip">{n.label}</span>}
          </NavLink>
        ))}
      </div>

      <div className="sidebar-bottom">
        <a
          href="/"
          className="nav-item"
          target="_blank"
          rel="noreferrer"
          title={collapsed && !mobileOpen ? 'Public Portal' : undefined}
          onClick={onCloseMobile}
        >
          <Icon name="globe" size={20} />
          <span className="nav-label">Public Portal</span>
          {collapsed && !mobileOpen && <span className="tip">Public Portal</span>}
        </a>

        <NavLink
          to="/settings"
          className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
          title={collapsed && !mobileOpen ? 'Settings' : undefined}
          onClick={onCloseMobile}
        >
          <Icon name="settings" size={20} />
          <span className="nav-label">Settings</span>
          {collapsed && !mobileOpen && <span className="tip">Settings</span>}
        </NavLink>

        <button
          className="nav-item"
          onClick={() => {
            onCloseMobile?.();
            logout();
          }}
          title={collapsed && !mobileOpen ? 'Sign out' : undefined}
          type="button"
        >
          <Icon name="logout" size={20} />
          <span className="nav-label">Sign out</span>
          {collapsed && !mobileOpen && <span className="tip">Sign out</span>}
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
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const onClick = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const markAll = async () => {
    await api.patch('/notifications/read-all');
    load();
  };

  const click = async (n) => {
    if (!n.read) await api.patch(`/notifications/${n.id}/read`);
    setOpen(false);
    load();
    if (n.link) navigate(n.link);
  };

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button className="icon-btn" onClick={() => setOpen((o) => !o)} aria-label="Notifications">
        <Icon name="bell" size={18} />
        {unread > 0 && <span className="dot">{unread}</span>}
      </button>
      {open && (
        <div className="dropdown">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 16px' }}>
            <strong style={{ fontSize: 14 }}>Notifications</strong>
            {unread > 0 && (
              <span className="link" style={{ fontSize: 12 }} onClick={markAll}>
                Mark all read
              </span>
            )}
          </div>
          <div style={{ maxHeight: 380, overflowY: 'auto' }}>
            {items.length === 0 && <div style={{ padding: '20px 16px', color: 'var(--muted)', fontSize: 13 }}>No notifications</div>}
            {items.map((n) => (
              <div key={n.id} className={`dd-item ${n.read ? '' : 'unread'}`} onClick={() => click(n)}>
                <div style={{ fontWeight: 800, fontSize: 13 }}>{n.title}</div>
                {n.body && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>{n.body}</div>}
                <div style={{ fontSize: 11, color: 'var(--muted-2)', marginTop: 4 }}>{fromNow(n.created_at)}</div>
              </div>
            ))}
          </div>
        </div>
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
    <div className="topbar">
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <button
          className="sidebar-toggle-btn mobile-only"
          onClick={onToggleMobile}
          aria-label="Toggle navigation"
          title="Toggle navigation"
          type="button"
        >
          <Icon name="menu" size={18} />
        </button>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h1>{title}</h1>
            {isSuperAdmin ? (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  background: 'linear-gradient(135deg, #1e1b4b, #312e81)',
                  color: '#e0e7ff',
                  padding: '3px 10px',
                  borderRadius: 14,
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: 0.3,
                  border: '1px solid #4338ca'
                }}
              >
                👑 Platform Super Admin
              </span>
            ) : (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  background: '#eff6ff',
                  color: '#1d4ed8',
                  padding: '3px 10px',
                  borderRadius: 14,
                  fontSize: 11,
                  fontWeight: 700,
                  border: '1px solid #bfdbfe'
                }}
              >
                🏢 {user?.organization?.name || 'NATSTONE HOMES'}
              </span>
            )}
          </div>
          {subtitle && <div className="sub">{subtitle}</div>}
        </div>
      </div>
      <div className="top-actions">
        <form className="searchbar" onSubmit={submit}>
          <Icon name="search" size={16} />
          <input
            placeholder={isSuperAdmin ? 'Search tenant agencies…' : 'Search properties…'}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </form>
        {actions}
        <Notifications />
        <div className="user-chip" onClick={() => navigate('/settings')}>
          <Avatar src={user?.avatar_url} name={user?.name} size={42} square />
          <div className="user-chip-text">
            <div className="name">{user?.name}</div>
            <div className="role" style={{ textTransform: 'capitalize' }}>
              {isSuperAdmin ? 'Platform Owner' : (user?.title || user?.role)}
            </div>
          </div>
        </div>
      </div>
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
