import { useState, useEffect } from 'react';
import { Modal, PageLoading } from './ui.jsx';
import { publicApi } from '../api.js';
import Icon from './Icon.jsx';

export default function AllReviewsModal({ open, onClose, onWriteReviewClick }) {
  const [reviews, setReviews] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [targetFilter, setTargetFilter] = useState('all');

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    publicApi
      .get(`/reviews?limit=50${targetFilter !== 'all' ? `&target_type=${targetFilter}` : ''}`)
      .then((res) => {
        setReviews(res.items || []);
        setSummary(res.summary || null);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [open, targetFilter]);

  if (!open) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Verified Client & Partner Reviews"
      subtitle="Authentic feedback from real estate buyers, sellers, tenants, and developers"
      maxWidth={780}
    >
      <div>
        {/* Rating Summary Bar */}
        {summary && (
          <div
            style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: 16,
              padding: '20px 24px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 24,
              flexWrap: 'wrap',
              gap: 16,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              <div style={{ fontSize: 38, fontWeight: 800, color: '#1e3a8a', lineHeight: 1 }}>
                {Number(summary.average_rating || 5.0).toFixed(1)}
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 2, color: '#f59e0b' }}>
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Icon key={s} name="star" size={16} style={{ color: '#f59e0b', fill: '#f59e0b' }} />
                  ))}
                </div>
                <div style={{ fontSize: 12.5, color: '#64748b', fontWeight: 600, marginTop: 4 }}>
                  Based on {summary.total_reviews} verified reviews
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10 }}>
              <select
                value={targetFilter}
                onChange={(e) => setTargetFilter(e.target.value)}
                style={{
                  padding: '8px 14px',
                  borderRadius: 8,
                  border: '1px solid #cbd5e1',
                  fontSize: 13,
                  background: '#ffffff',
                }}
              >
                <option value="all">All Categories</option>
                <option value="agency">Agency Advisory</option>
                <option value="property">Properties</option>
                <option value="agent">Advisors</option>
                <option value="service">Services</option>
              </select>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  if (onWriteReviewClick) onWriteReviewClick();
                }}
                style={{
                  padding: '8px 16px',
                  borderRadius: 8,
                  background: '#2563eb',
                  color: '#ffffff',
                  border: 'none',
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                Write a Review
              </button>
            </div>
          </div>
        )}

        {/* Reviews List */}
        {loading ? (
          <PageLoading />
        ) : reviews.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px 0', color: '#64748b' }}>
            No reviews found for the selected category.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, maxHeight: 440, overflowY: 'auto', paddingRight: 4 }}>
            {reviews.map((rev) => (
              <div
                key={rev.id}
                style={{
                  padding: '16px 20px',
                  borderRadius: 14,
                  background: '#ffffff',
                  border: '1px solid #e2e8f0',
                  boxShadow: '0 2px 4px rgba(15, 23, 42, 0.02)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: '50%',
                        background: '#eff6ff',
                        color: '#2563eb',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 800,
                        fontSize: 13,
                      }}
                    >
                      {rev.reviewer_name?.charAt(0) || 'U'}
                    </div>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: 13.5, color: '#0f172a' }}>
                        {rev.reviewer_name}
                      </div>
                      <div style={{ fontSize: 11.5, color: '#64748b', textTransform: 'capitalize' }}>
                        {rev.reviewer_type} • {rev.target_title || 'propertee'}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 2, color: '#f59e0b' }}>
                    {[1, 2, 3, 4, 5].map((s) => {
                      const filled = s <= (rev.rating || 5);
                      return (
                        <Icon
                          key={s}
                          name="star"
                          size={14}
                          style={{
                            color: filled ? '#f59e0b' : '#cbd5e1',
                            fill: filled ? '#f59e0b' : 'none',
                          }}
                        />
                      );
                    })}
                  </div>
                </div>
                <p style={{ fontSize: 13.5, color: '#334155', lineHeight: 1.6, margin: 0 }}>
                  “{rev.comment}”
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
