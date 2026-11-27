import { useEffect, useState } from 'react';
import { Modal, Button, Badge, PageLoading } from './ui.jsx';
import Icon from './Icon.jsx';
import { api, assetUrl } from '../api.js';
import { useToast } from './Toast.jsx';
import { money, num, label as fmtLabel } from '../format.js';

export default function SmartMatchModal({ lead, onClose, onScheduleViewing }) {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!lead?.id) return;
    setLoading(true);
    api.get(`/leads/${lead.id}/matches`)
      .then(setData)
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  }, [lead?.id]);

  const sendWhatsApp = (p) => {
    const phone = (lead.phone || '').replace(/[^0-9]/g, '');
    const msg = encodeURIComponent(
      `Hello ${lead.name}! I found a great property matching your preferences:\n\n*${p.title}* (${p.ref_code})\nPrice: ${money(p.price)}${p.listing_type === 'rent' ? '/mo' : ''}\nLocation: ${p.location || p.address}\nBedrooms: ${p.bedrooms} | Bathrooms: ${p.bathrooms}\n\nWould you like to schedule a viewing?`
    );
    window.open(`https://wa.me/${phone}?text=${msg}`, '_blank');
  };

  return (
    <Modal
      title={`Smart Property Matches for ${lead.name}`}
      onClose={onClose}
      size="lg"
      footer={<Button variant="ghost" onClick={onClose}>Close</Button>}
    >
      {/* Lead Criteria Summary */}
      <div style={{ background: '#f8f7fd', borderRadius: 14, padding: 16, marginBottom: 20 }}>
        <div style={{ fontWeight: 800, fontSize: 13, marginBottom: 8, color: 'var(--purple)' }}>
          CLIENT PREFERENCES:
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, fontSize: 13 }}>
          <div><span className="muted">Intent:</span> <strong>{fmtLabel(lead.intent || 'buy')}</strong></div>
          <div><span className="muted">Budget:</span> <strong>{money(lead.budget_max, { compact: true }) || 'Flexible'}</strong></div>
          <div><span className="muted">Type:</span> <strong>{lead.property_type ? fmtLabel(lead.property_type) : 'Any'}</strong></div>
          <div><span className="muted">Location:</span> <strong>{lead.preferred_location || 'Any area'}</strong></div>
        </div>
      </div>

      {loading ? (
        <PageLoading />
      ) : !data || (data.matches || []).length === 0 ? (
        <div style={{ textAlign: 'center', padding: 30 }} className="muted">
          No available properties found matching this lead's criteria.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, maxHeight: 440, overflowY: 'auto' }}>
          {data.matches.map((p) => {
            const scoreColor = p.match_score >= 80 ? 'var(--green)' : p.match_score >= 50 ? 'var(--purple)' : 'var(--orange)';
            return (
              <div
                key={p.id}
                style={{
                  display: 'flex',
                  gap: 16,
                  background: '#fff',
                  border: '1px solid var(--line)',
                  borderRadius: 14,
                  padding: 14,
                  boxShadow: '0 4px 14px -6px rgba(78, 50, 196, 0.08)',
                }}
              >
                <div
                  style={{
                    width: 100,
                    height: 90,
                    borderRadius: 10,
                    background: `#efeafc url(${assetUrl(p.cover) || ''}) center/cover`,
                    flexShrink: 0,
                  }}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div>
                      <span className="cell-title" style={{ fontSize: 15 }}>{p.title}</span>
                      <div className="cell-sub">{p.location || p.address} · {p.ref_code}</div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <span style={{ fontSize: 16, fontWeight: 800, color: 'var(--purple)' }}>
                        {money(p.price)}{p.listing_type === 'rent' ? '/mo' : ''}
                      </span>
                      <div style={{ fontSize: 12, fontWeight: 800, color: scoreColor, marginTop: 2, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <Icon name="star" size={12} style={{ fill: 'currentColor' }} />
                        <span>{p.match_score}% Match</span>
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '8px 0' }}>
                    {p.match_reasons.map((r, i) => (
                      <span key={i} className="tag" style={{ background: '#efebfc', color: 'var(--purple)', fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <Icon name="check" size={11} style={{ color: 'var(--purple)' }} />
                        <span>{r}</span>
                      </span>
                    ))}
                  </div>

                  <div style={{ display: 'flex', gap: 8, marginTop: 10, alignItems: 'center' }}>
                    <span className="muted" style={{ fontSize: 12 }}>
                      {p.bedrooms} beds · {p.bathrooms} baths · {num(p.size_sqft)} sqft
                    </span>
                    <div className="spacer" />
                    {lead.phone && (
                      <Button
                        variant="ghost"
                        icon="messageCircle"
                        onClick={() => sendWhatsApp(p)}
                        style={{ color: '#25D366', fontSize: 12 }}
                      >
                        WhatsApp
                      </Button>
                    )}
                    <Button
                      variant="primary"
                      icon="calendar"
                      onClick={() => onScheduleViewing ? onScheduleViewing(p) : toast.success(`Viewing planned for ${p.title}`)}
                      style={{ fontSize: 12 }}
                    >
                      Book Viewing
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Modal>
  );
}
