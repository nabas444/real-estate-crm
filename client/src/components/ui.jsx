import { useState, useEffect, useRef, isValidElement } from 'react';
import Icon from './Icon.jsx';
import { assetUrl, isValidUrl } from '../api.js';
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
  const [loadError, setLoadError] = useState(false);
  const cls = square ? 'avatar avatar-sq' : 'avatar';
  const style = { width: size, height: size, fontSize: size * 0.38 };
  const safeSrc = src && isValidUrl(src) ? assetUrl(src) : '';

  if (safeSrc && !loadError) {
    return (
      <img
        className={cls}
        style={style}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        src={safeSrc}
        alt={name}
        onError={() => setLoadError(true)}
      />
    );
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

export function Skeleton({ width, height = 16, borderRadius = 4, className = '', style = {} }) {
  return (
    <div
      className={`skeleton ${className}`}
      style={{
        width: width || '100%',
        height,
        borderRadius,
        ...style
      }}
      aria-hidden="true"
    />
  );
}

export function CardSkeleton({ height = 180, count = 1 }) {
  return (
    <>
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="card skeleton-card" style={{ padding: 16 }}>
          <Skeleton height={height * 0.6} borderRadius={6} style={{ marginBottom: 14 }} />
          <Skeleton height={18} width="70%" style={{ marginBottom: 8 }} />
          <Skeleton height={14} width="45%" style={{ marginBottom: 12 }} />
          <div style={{ display: 'flex', gap: 8 }}>
            <Skeleton height={24} width="30%" borderRadius={12} />
            <Skeleton height={24} width="30%" borderRadius={12} />
          </div>
        </div>
      ))}
    </>
  );
}

export function TableSkeleton({ rows = 5, cols = 4 }) {
  return (
    <div className="table-skeleton" style={{ width: '100%', padding: '8px 0' }} aria-busy="true">
      {Array.from({ length: rows }).map((_, r) => (
        <div
          key={r}
          style={{
            display: 'flex',
            gap: 16,
            padding: '14px 16px',
            borderBottom: '1px solid var(--border, #e2e8f0)',
            alignItems: 'center'
          }}
        >
          {Array.from({ length: cols }).map((_, c) => (
            <Skeleton
              key={c}
              height={16}
              width={c === 0 ? '30%' : c === 1 ? '25%' : '18%'}
              style={{ flex: c === 0 ? 2 : 1 }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

export function ClickableRow({ onClick, children, className = '', style = {}, ariaLabel, ...rest }) {
  const handleKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onClick?.(e);
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={handleKeyDown}
      className={`clickable-row ${className}`}
      style={{ cursor: 'pointer', ...style }}
      aria-label={ariaLabel}
      {...rest}
    >
      {children}
    </div>
  );
}

export function IconButton({ icon, label, onClick, className = '', size = 18, variant = '', ...rest }) {
  return (
    <button
      type="button"
      className={`icon-btn ${variant} ${className}`}
      onClick={onClick}
      aria-label={label}
      title={label}
      {...rest}
    >
      <Icon name={icon} size={size} />
    </button>
  );
}

export function EmptyState({ icon = 'folder', title = 'Nothing here yet', sub, message, action }) {
  const description = sub || message;
  let actionElement = null;

  if (action) {
    if (isValidElement(action)) {
      actionElement = action;
    } else if (typeof action === 'object' && action.label) {
      actionElement = (
        <Button
          variant={action.variant || 'primary'}
          icon={action.icon || 'plus'}
          onClick={action.onClick}
        >
          {action.label}
        </Button>
      );
    }
  }

  return (
    <div className="empty">
      <Icon name={icon} size={44} />
      <div className="e-title">{title}</div>
      {description && <div style={{ marginTop: 6 }}>{description}</div>}
      {actionElement && <div style={{ marginTop: 16 }}>{actionElement}</div>}
    </div>
  );
}

export function Modal({ title, onClose, children, footer, size = '' }) {
  const titleIdRef = useRef(null);
  if (!titleIdRef.current) {
    titleIdRef.current = `modal-title-${Math.random().toString(36).substring(2, 9)}`;
  }
  const titleId = titleIdRef.current;

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()} role="presentation">
      <div className={`modal ${size}`} role="dialog" aria-modal="true" aria-labelledby={title ? titleId : undefined}>
        <div className="modal-head">
          <h2 id={titleId}>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close dialog">
            <Icon name="x" size={18} />
          </button>
        </div>
        {children}
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmModal({
  isOpen,
  title = 'Please Confirm',
  message,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  tone = 'primary', // 'primary' | 'danger'
  loading = false,
  onConfirm,
  onCancel,
  children
}) {
  if (!isOpen) return null;
  return (
    <Modal
      title={title}
      onClose={onCancel}
      size="sm"
      footer={
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, width: '100%' }}>
          <button type="button" className="btn btn-outline" onClick={onCancel} disabled={loading}>
            {cancelText}
          </button>
          <button
            type="button"
            className={`btn ${tone === 'danger' ? 'danger' : 'btn-primary primary'}`}
            onClick={onConfirm}
            disabled={loading}
          >
            {loading ? 'Processing...' : confirmText}
          </button>
        </div>
      }
    >
      <div style={{ padding: '8px 0', display: 'flex', flexDirection: 'column', gap: 12 }}>
        {message && (
          <p style={{ margin: 0, color: 'var(--muted, #64748b)', fontSize: 14, lineHeight: 1.5 }}>
            {message}
          </p>
        )}
        {children}
      </div>
    </Modal>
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
    <div id={`printable-${id}`} data-printable-id={id} className={`printable-area printable-${id} ${className}`} style={style}>
      {children}
    </div>
  );
}

export function printSection(id) {
  const className = `printing-${id}`;
  document.body.classList.add('printing-active', className);
  
  const cleanup = () => {
    document.body.classList.remove('printing-active', className);
    window.removeEventListener('afterprint', cleanup);
  };
  
  window.addEventListener('afterprint', cleanup);
  window.print();
  setTimeout(cleanup, 4000);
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
