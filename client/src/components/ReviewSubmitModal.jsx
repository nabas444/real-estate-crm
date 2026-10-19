import { useState, useEffect } from 'react';
import { Modal } from './ui.jsx';
import { publicApi } from '../api.js';
import { useToast } from './Toast.jsx';

export default function ReviewSubmitModal({ open, onClose, onSuccess }) {
  const toast = useToast();
  const [agencies, setAgencies] = useState([]);
  const [form, setForm] = useState({
    reviewer_name: '',
    reviewer_email: '',
    reviewer_phone: '',
    reviewer_type: 'buyer',
    rating: 5,
    comment: '',
    target_type: 'agency',
    target_id: 1,
    tenant_id: 1,
    target_title: 'NATSTONE HOMES Flag',
  });
  const [hoverRating, setHoverRating] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    publicApi
      .get('/agencies')
      .then((res) => {
        const list = res.items || [];
        setAgencies(list);
        if (list.length > 0 && !form.target_id) {
          setForm((prev) => ({
            ...prev,
            target_id: list[0].id,
            tenant_id: list[0].id,
            target_title: list[0].name,
          }));
        }
      })
      .catch(() => {});
  }, []);

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.reviewer_name.trim()) {
      toast.error('Please enter your full name.');
      return;
    }
    if (form.comment.trim().length < 8) {
      toast.error('Please provide a review comment (minimum 8 characters).');
      return;
    }

    setSubmitting(true);
    try {
      const res = await publicApi.post('/reviews', form);
      toast.success(res.message || 'Thank you! Your review has been submitted for moderation.');
      if (onSuccess) onSuccess(res.review);
      onClose();
    } catch (err) {
      toast.error(err.message || 'Failed to submit review. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const ratingDescriptions = {
    1: '1.0 — Poor experience',
    2: '2.0 — Fair, could improve',
    3: '3.0 — Average service',
    4: '4.0 — Very good experience',
    5: '5.0 — Exceptional & professional',
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Write a Review for ${form.target_title || 'Platform Agency'}`}
      subtitle="Share your authentic feedback with our team and community"
      maxWidth={580}
    >
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        {/* Rating Stars Picker */}
        <div>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 700, marginBottom: 8 }}>
            Overall Star Rating *
          </label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ display: 'flex', gap: 6, cursor: 'pointer' }}>
              {[1, 2, 3, 4, 5].map((star) => {
                const filled = star <= (hoverRating || form.rating);
                return (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setForm({ ...form, rating: star })}
                    onMouseEnter={() => setHoverRating(star)}
                    onMouseLeave={() => setHoverRating(0)}
                    aria-label={`${star} Star`}
                    style={{
                      background: 'none',
                      border: 'none',
                      fontSize: 28,
                      lineHeight: 1,
                      padding: 2,
                      cursor: 'pointer',
                      color: filled ? '#f59e0b' : '#cbd5e1',
                      transition: 'transform 0.15s ease, color 0.15s ease',
                      transform: star === (hoverRating || form.rating) ? 'scale(1.15)' : 'none',
                    }}
                  >
                    ★
                  </button>
                );
              })}
            </div>
            <span style={{ fontSize: 13, fontWeight: 700, color: '#475569', marginLeft: 6 }}>
              {ratingDescriptions[hoverRating || form.rating]}
            </span>
          </div>
        </div>

        {/* Review Target & Relationship Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <div>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>
              Review Subject
            </label>
            <select
              value={form.target_id || ''}
              onChange={(e) => {
                const val = e.target.value;
                const match = agencies.find((a) => String(a.id) === String(val));
                setForm({
                  ...form,
                  target_type: 'agency',
                  target_id: match ? match.id : 1,
                  tenant_id: match ? match.id : 1,
                  target_title: match ? match.name : 'NATSTONE HOMES Platform',
                });
              }}
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid #cbd5e1',
                fontSize: 13.5,
                background: '#ffffff',
                fontWeight: 600,
                color: '#1e293b',
              }}
            >
              {agencies.length === 0 ? (
                <option value="1">NATSTONE HOMES Flag (Headquarters)</option>
              ) : (
                agencies.map((agency) => (
                  <option key={agency.id} value={agency.id}>
                    {agency.name} {agency.id === 1 ? '(Platform Headquarters)' : ''}
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>
              Your Role / Relationship
            </label>
            <select
              value={form.reviewer_type}
              onChange={(e) => setForm({ ...form, reviewer_type: e.target.value })}
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid #cbd5e1',
                fontSize: 13.5,
                background: '#ffffff',
              }}
            >
              <option value="buyer">Property Buyer</option>
              <option value="seller">Property Seller</option>
              <option value="tenant">Tenant</option>
              <option value="landlord">Landlord / Owner</option>
              <option value="investor">Real Estate Investor</option>
              <option value="agent">Agent / Broker</option>
              <option value="partner">Agency / Industry Partner</option>
              <option value="client">Client</option>
            </select>
          </div>
        </div>

        {/* Reviewer Contact */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <div>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>
              Your Full Name *
            </label>
            <input
              required
              placeholder="e.g. David Vance"
              value={form.reviewer_name}
              onChange={(e) => setForm({ ...form, reviewer_name: e.target.value })}
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid #cbd5e1',
                fontSize: 13.5,
                boxSizing: 'border-box',
              }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>
              Email Address (Optional)
            </label>
            <input
              type="email"
              placeholder="david@example.com"
              value={form.reviewer_email}
              onChange={(e) => setForm({ ...form, reviewer_email: e.target.value })}
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid #cbd5e1',
                fontSize: 13.5,
                boxSizing: 'border-box',
              }}
            />
          </div>
        </div>

        {/* Written Review */}
        <div>
          <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>
            Your Written Feedback *
          </label>
          <textarea
            required
            rows={4}
            placeholder="Share details about your transaction, property viewing, advisor communication, or management experience..."
            value={form.comment}
            onChange={(e) => setForm({ ...form, comment: e.target.value })}
            style={{
              width: '100%',
              padding: '12px',
              borderRadius: 10,
              border: '1px solid #cbd5e1',
              fontSize: 13.5,
              lineHeight: 1.5,
              boxSizing: 'border-box',
              resize: 'vertical',
            }}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: '#64748b', marginTop: 4 }}>
            <span>Minimum 8 characters</span>
            <span>{form.comment.length} chars</span>
          </div>
        </div>

        {/* Moderation Disclosure */}
        <div
          style={{
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: 10,
            padding: '10px 14px',
            fontSize: 12,
            color: '#64748b',
            lineHeight: 1.5,
          }}
        >
          🛡️ <strong>Review Integrity:</strong> All submissions undergo review moderation to prevent spam and verify genuine customer representation before public display on our website.
        </div>

        {/* Submit Actions */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, marginTop: 4 }}>
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: '10px 18px',
              borderRadius: 10,
              background: '#f1f5f9',
              border: 'none',
              fontWeight: 700,
              fontSize: 13.5,
              cursor: 'pointer',
              color: '#475569',
            }}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            style={{
              padding: '10px 24px',
              borderRadius: 10,
              background: '#2563eb',
              border: 'none',
              fontWeight: 700,
              fontSize: 13.5,
              color: '#ffffff',
              cursor: submitting ? 'not-allowed' : 'pointer',
              opacity: submitting ? 0.7 : 1,
              boxShadow: '0 4px 12px rgba(37, 99, 235, 0.3)',
            }}
          >
            {submitting ? 'Submitting...' : 'Submit Review'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
