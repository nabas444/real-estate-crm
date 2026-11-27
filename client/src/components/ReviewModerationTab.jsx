import { useState, useEffect } from 'react';
import { Card, CardHead, Button, Badge, ConfirmModal, PageLoading, EmptyState } from './ui.jsx';
import Icon from './Icon.jsx';
import { api } from '../api.js';
import { useToast } from './Toast.jsx';

export default function ReviewModerationTab() {
  const toast = useToast();
  const [reviews, setReviews] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [deleteReviewId, setDeleteReviewId] = useState(null);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');

  const loadData = async () => {
    setLoading(true);
    try {
      const [revs, st] = await Promise.all([
        api.get(`/reviews?status=${statusFilter}${search ? `&q=${encodeURIComponent(search)}` : ''}`),
        api.get('/reviews/stats'),
      ]);
      setReviews(revs.items || []);
      setStats(st || null);
    } catch (err) {
      toast.error(err.message || 'Failed to load reviews');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [statusFilter]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    loadData();
  };

  const updateStatus = async (id, newStatus) => {
    try {
      await api.patch(`/reviews/${id}/status`, { status: newStatus });
      toast.success(`Review #${id} marked as ${newStatus}`);
      loadData();
    } catch (err) {
      toast.error(err.message || 'Failed to update review status');
    }
  };

  const toggleFeatured = async (id, currentFeatured) => {
    try {
      await api.patch(`/reviews/${id}/featured`, { featured: !currentFeatured });
      toast.success(!currentFeatured ? 'Review featured on landing page' : 'Review unfeatured');
      loadData();
    } catch (err) {
      toast.error(err.message || 'Failed to update featured flag');
    }
  };

  const deleteReview = (id) => {
    setDeleteReviewId(id);
  };

  const confirmDeleteReview = async () => {
    if (!deleteReviewId) return;
    try {
      await api.delete(`/reviews/${deleteReviewId}`);
      toast.success('Review deleted');
      setDeleteReviewId(null);
      loadData();
    } catch (err) {
      toast.error(err.message || 'Failed to delete review');
    }
  };

  const statusBadges = {
    pending: { label: 'Pending Moderation', color: '#d97706', bg: '#fef3c7' },
    approved: { label: 'Approved & Public', color: '#059669', bg: '#ecfdf5' },
    rejected: { label: 'Rejected', color: '#dc2626', bg: '#fee2e2' },
    hidden: { label: 'Hidden', color: '#4b5563', bg: '#f3f4f6' },
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, maxWidth: 960, width: '100%' }}>
      {/* Moderation Metrics Bar */}
      {stats && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))',
            gap: 14,
          }}
        >
          <div style={{ background: '#ffffff', padding: '16px 18px', borderRadius: 16, border: '1px solid #e2e8f0' }}>
            <div style={{ fontSize: 11.5, color: '#64748b', fontWeight: 700 }}>PENDING REVIEWS</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: '#d97706', marginTop: 4 }}>
              {stats.pending}
            </div>
          </div>
          <div style={{ background: '#ffffff', padding: '16px 18px', borderRadius: 16, border: '1px solid #e2e8f0' }}>
            <div style={{ fontSize: 11.5, color: '#64748b', fontWeight: 700 }}>APPROVED PUBLIC</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: '#059669', marginTop: 4 }}>
              {stats.approved}
            </div>
          </div>
          <div style={{ background: '#ffffff', padding: '16px 18px', borderRadius: 16, border: '1px solid #e2e8f0' }}>
            <div style={{ fontSize: 11.5, color: '#64748b', fontWeight: 700 }}>AVERAGE RATING</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: '#1e3a8a', marginTop: 4, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span>{stats.average_rating}</span>
              <Icon name="star" size={18} style={{ color: '#f59e0b', fill: '#f59e0b' }} />
            </div>
          </div>
          <div style={{ background: '#ffffff', padding: '16px 18px', borderRadius: 16, border: '1px solid #e2e8f0' }}>
            <div style={{ fontSize: 11.5, color: '#64748b', fontWeight: 700 }}>TOTAL SUBMITTED</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: '#334155', marginTop: 4 }}>
              {stats.total}
            </div>
          </div>
        </div>
      )}

      {/* Main Filter & List Card */}
      <Card>
        <CardHead
          title="Review Moderation & Authenticity"
          sub="Verify, approve, and feature customer feedback before display on public portal"
        />

        {/* Filter controls */}
        <div className="review-filter-bar">
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {['all', 'pending', 'approved', 'rejected', 'hidden'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                style={{
                  padding: '6px 14px',
                  borderRadius: 20,
                  fontSize: 12.5,
                  fontWeight: 700,
                  border: 'none',
                  cursor: 'pointer',
                  background: statusFilter === st ? '#2563eb' : '#f1f5f9',
                  color: statusFilter === st ? '#ffffff' : '#475569',
                  textTransform: 'capitalize',
                  transition: 'all 0.2s ease',
                }}
              >
                {st} {stats && stats[st] !== undefined ? `(${stats[st]})` : ''}
              </button>
            ))}
          </div>

          <form onSubmit={handleSearchSubmit} className="review-search-form">
            <input
              placeholder="Search reviewer or comment…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{
                padding: '8px 12px',
                borderRadius: 8,
                border: '1px solid #cbd5e1',
                fontSize: 13,
                width: 200,
              }}
            />
            <Button type="submit" variant="ghost" sm>
              Search
            </Button>
          </form>
        </div>

        {/* Reviews List */}
        {loading ? (
          <PageLoading />
        ) : reviews.length === 0 ? (
          <EmptyState
            icon="star"
            title="No reviews found"
            sub="No review submissions match your current filter criteria."
          />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {reviews.map((rev) => {
              const badge = statusBadges[rev.status] || statusBadges.hidden;
              return (
                <div
                  key={rev.id}
                  style={{
                    padding: '16px 18px',
                    borderRadius: 14,
                    background: rev.status === 'pending' ? '#fffdfa' : '#ffffff',
                    border: rev.status === 'pending' ? '1.5px solid #fde68a' : '1px solid #e2e8f0',
                    boxShadow: '0 2px 6px rgba(15, 23, 42, 0.03)',
                    boxSizing: 'border-box',
                    maxWidth: '100%',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      marginBottom: 10,
                      gap: 12,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: 800, fontSize: 15, color: '#0f172a' }}>
                          {rev.reviewer_name}
                        </span>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: 6,
                            background: '#eff6ff',
                            color: '#2563eb',
                            textTransform: 'capitalize',
                          }}
                        >
                          {rev.reviewer_type}
                        </span>
                        {rev.featured && (
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              padding: '2px 8px',
                              borderRadius: 6,
                              background: '#fef3c7',
                              color: '#b45309',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            <Icon name="star" size={11} style={{ fill: 'currentColor' }} />
                            <span>Featured on Portal</span>
                          </span>
                        )}
                      </div>

                      <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>
                        {rev.reviewer_email && <span>{rev.reviewer_email} • </span>}
                        {rev.reviewer_phone && <span>{rev.reviewer_phone} • </span>}
                        <span>Target: {rev.target_title || rev.target_type} • </span>
                        <span>{new Date(rev.created_at).toLocaleDateString()}</span>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 2, color: '#f59e0b' }}>
                        {[1, 2, 3, 4, 5].map((s) => {
                          const filled = s <= (rev.rating || 5);
                          return (
                            <Icon
                              key={s}
                              name="star"
                              size={15}
                              style={{
                                color: filled ? '#f59e0b' : '#cbd5e1',
                                fill: filled ? '#f59e0b' : 'none',
                              }}
                            />
                          );
                        })}
                      </div>
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 700,
                          padding: '4px 10px',
                          borderRadius: 8,
                          color: badge.color,
                          background: badge.bg,
                        }}
                      >
                        {badge.label}
                      </span>
                    </div>
                  </div>

                  {/* Comment */}
                  <div
                    style={{
                      fontSize: 14,
                      lineHeight: 1.6,
                      color: '#334155',
                      background: '#f8fafc',
                      padding: '12px 16px',
                      borderRadius: 10,
                      marginBottom: 14,
                      border: '1px solid #f1f5f9',
                    }}
                  >
                    “{rev.comment}”
                  </div>

                  {/* Moderation actions */}
                  <div className="review-actions-wrap">
                    {rev.status !== 'approved' && (
                      <Button
                        variant="primary"
                        sm
                        icon="check"
                        onClick={() => updateStatus(rev.id, 'approved')}
                      >
                        Approve
                      </Button>
                    )}

                    {rev.status !== 'rejected' && (
                      <Button
                        variant="ghost"
                        sm
                        onClick={() => updateStatus(rev.id, 'rejected')}
                      >
                        Reject
                      </Button>
                    )}

                    {rev.status !== 'hidden' && (
                      <Button
                        variant="ghost"
                        sm
                        onClick={() => updateStatus(rev.id, 'hidden')}
                      >
                        Hide
                      </Button>
                    )}

                    <Button
                      variant="ghost"
                      sm
                      icon="star"
                      onClick={() => toggleFeatured(rev.id, rev.featured)}
                    >
                      {rev.featured ? 'Unfeature' : 'Feature on Portal'}
                    </Button>

                    <Button
                      variant="danger"
                      sm
                      icon="trash"
                      onClick={() => deleteReview(rev.id)}
                    >
                      Delete
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {deleteReviewId && (
        <ConfirmModal
          isOpen={Boolean(deleteReviewId)}
          title="Delete Review"
          message="Are you sure you want to permanently delete this review? This action cannot be undone."
          confirmText="Delete Review"
          tone="danger"
          onConfirm={confirmDeleteReview}
          onCancel={() => setDeleteReviewId(null)}
        />
      )}
    </div>
  );
}
