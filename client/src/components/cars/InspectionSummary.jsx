import Icon from '../Icon.jsx';
import { label as fmtLabel } from '../../format.js';

export default function InspectionSummary({ inspection }) {
  if (!inspection || !inspection.overall_score) {
    return (
      <div
        style={{
          padding: 20,
          borderRadius: 12,
          background: '#f8fafc',
          border: '1px solid var(--cars-border)',
          textAlign: 'center',
          color: 'var(--cars-muted)',
          fontSize: 13,
        }}
      >
        <Icon name="shield" size={32} style={{ marginBottom: 6 }} />
        <div>Agency inspection certification pending for this unit.</div>
      </div>
    );
  }

  const score = inspection.overall_score;
  const checklist = inspection.checklist || {};

  return (
    <div
      style={{
        padding: 24,
        borderRadius: 14,
        background: '#ffffff',
        border: '1.5px solid #bfdbfe',
        boxShadow: '0 4px 16px rgba(37, 99, 235, 0.06)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 14, marginBottom: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div
            style={{
              width: 54,
              height: 54,
              borderRadius: 14,
              background: '#eff6ff',
              color: 'var(--cars-primary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="shield" size={28} />
          </div>
          <div>
            <div style={{ fontWeight: 800, fontSize: 16 }}>Certified Inspection Passed</div>
            <div style={{ fontSize: 12, color: 'var(--cars-muted)', marginTop: 2 }}>
              Inspected by our certified automotive mechanics
            </div>
          </div>
        </div>

        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--cars-muted)', textTransform: 'uppercase' }}>
            Overall Score
          </div>
          <div style={{ fontSize: 28, fontWeight: 900, color: score >= 85 ? '#10b981' : 'var(--cars-primary)' }}>
            {score} <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--cars-muted)' }}>/ 100</span>
          </div>
        </div>
      </div>

      {/* Checklist items */}
      {Object.keys(checklist).length > 0 && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: 10,
            paddingTop: 16,
            borderTop: '1px solid var(--cars-border)',
          }}
        >
          {Object.entries(checklist).map(([key, val]) => (
            <div
              key={key}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '8px 12px',
                borderRadius: 8,
                background: '#f8fafc',
                fontSize: 12,
              }}
            >
              <span style={{ fontWeight: 600 }}>{fmtLabel(key)}</span>
              <span
                style={{
                  fontWeight: 800,
                  fontSize: 11,
                  color: val === 'pass' ? '#10b981' : val === 'attention' ? '#f59e0b' : '#ef4444',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                {val === 'pass' ? (
                  <>
                    <Icon name="check" size={11} /> PASS
                  </>
                ) : val === 'attention' ? 'ATTENTION' : 'FAIL'}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
