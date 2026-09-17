import { useEffect } from 'react';
import Icon from './Icon.jsx';
import { assetUrl } from '../api.js';
import { initials, label as fmtLabel } from '../format.js';

export function Card({ children, className = '', ...rest }) {
  return (
    <div className={`card ${className}`} {...rest}>
      {children}
    </div>
  );
}

export function CardHead({ title, sub, children }) {
  return (
    <div className="card-head">
      <div>
        <h2>{title}</h2>
        {sub && <div className="ch-sub">{sub}</div>}
      </div>
      {children}
    </div>
  );
}

export function StatCard({ icon, tone = 'purple', label, value, delta, deltaDir }) {
  return (
    <div className="stat">
      <div className="stat-top">
        <div className={`ico ${tone}`}>
          <Icon name={icon} size={19} />
        </div>
        {delta != null && (
          <span className={`delta ${deltaDir === 'down' ? 'down' : 'up'}`}>
            {deltaDir === 'down' ? '▼' : '▲'} {delta}
          </span>
        )}
      </div>
      <div className="value">{value}</div>
      <div className="label">{label}</div>
    </div>
  );
}

export function Badge({ status, children }) {
  const key = String(status || '').toLowerCase().replace(/\s+/g, '_');
  return <span className={`badge ${key}`}>{children || fmtLabel(status)}</span>;
}

export function Avatar({ src, name = '', size = 40, square = false }) {
  const cls = square ? 'avatar avatar-sq' : 'avatar';
  const style = { width: size, height: size, fontSize: size * 0.38 };
  if (src) {
    return <img className={cls} style={style} src={assetUrl(src)} alt={name} />;
  }
  return (
    <span className={cls} style={style} title={name}>
      {initials(name) || '?'}
    </span>
  );
}

export function Pill({ tone = 'gray', children }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

export function Spinner() {
  return <div className="spinner" />;
}

export function PageLoading() {
  return (
    <div className="page-loading">
      <Spinner />
    </div>
  );
}

export function EmptyState({ icon = 'folder', title = 'Nothing here yet', sub, action }) {
  return (
    <div className="empty">
      <Icon name={icon} size={44} />
      <div className="e-title">{title}</div>
      {sub && <div style={{ marginTop: 6 }}>{sub}</div>}
      {action && <div style={{ marginTop: 16 }}>{action}</div>}
    </div>
  );
}

export function Modal({ title, onClose, children, footer, size = '' }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`modal ${size}`}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="x" size={18} />
          </button>
        </div>
        {children}
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Tabs({ tabs, active, onChange }) {
  return (
    <div className="tabs">
      {tabs.map((t) => (
        <button
          key={t.value}
          className={active === t.value ? 'active' : ''}
          onClick={() => onChange(t.value)}
        >
          {t.label}
          {t.count != null && <span style={{ opacity: 0.6, marginLeft: 6 }}>{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Button({ children, icon, variant = '', size = '', ...rest }) {
  return (
    <button className={`btn ${variant} ${size}`} {...rest}>
      {icon && <Icon name={icon} size={size === 'sm' ? 14 : 16} />}
      {children}
    </button>
  );
}

export function Printable({ id, children, className = '', style = {} }) {
  return (
    <div id={`printable-${id}`} className={`printable-area ${className}`} style={style}>
      {children}
    </div>
  );
}

export function printSection(id) {
  const className = `printing-${id}`;
  document.body.classList.add(className);
  window.print();
  setTimeout(() => {
    document.body.classList.remove(className);
  }, 1000);
}

export function SEO({ title, description }) {
  useEffect(() => {
    if (title) {
      document.title = title.includes('NATSTONE') ? title : `${title} | NATSTONE HOMES`;
    }
    if (description) {
      let metaDesc = document.querySelector('meta[name="description"]');
      if (!metaDesc) {
        metaDesc = document.createElement('meta');
        metaDesc.name = 'description';
        document.head.appendChild(metaDesc);
      }
      metaDesc.content = description;
    }
  }, [title, description]);
  return null;
}
