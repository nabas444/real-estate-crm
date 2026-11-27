import { label as fmtLabel } from '../../format.js';
import Icon from '../Icon.jsx';

export default function FeaturePills({ features = [] }) {
  if (!features || !features.length) {
    return <div style={{ color: 'var(--cars-muted)', fontSize: 13 }}>No optional features recorded.</div>;
  }

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      {features.map((featKey) => (
        <span
          key={featKey}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '6px 14px',
            borderRadius: 20,
            background: '#ffffff',
            border: '1px solid var(--cars-border)',
            fontSize: 13,
            fontWeight: 600,
            color: 'var(--cars-text)',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.04)',
          }}
        >
          <Icon name="check" size={13} style={{ color: '#10b981', flexShrink: 0 }} />
          <span>{fmtLabel(featKey)}</span>
        </span>
      ))}
    </div>
  );
}
