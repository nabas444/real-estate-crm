import React, { useState, useEffect, useMemo } from 'react';
import Icon from './Icon.jsx';
import { Modal, Badge, Button, EmptyState } from './ui.jsx';
import { api } from '../api.js';
import { dateTime, fromNow } from '../format.js';
import { useNavigate } from 'react-router-dom';

const CATEGORY_MAP = {
  all: { label: 'All Categories', icon: 'bell', color: '#6366f1' },
  lead: { label: 'Leads & Inquiries', icon: 'target', color: '#10b981' },
  deal: { label: 'Deals & Pipeline', icon: 'briefcase', color: '#8b5cf6' },
  appointment: { label: 'Appointments', icon: 'calendar', color: '#0ea5e9' },
  task: { label: 'Tasks', icon: 'checkSquare', color: '#f59e0b' },
  payment: { label: 'Payments & Billing', icon: 'dollar', color: '#14b8a6' },
  subscription: { label: 'Subscriptions', icon: 'shield', color: '#ec4899' },
  maintenance: { label: 'Maintenance', icon: 'wrench', color: '#f97316' },
  info: { label: 'System & Alerts', icon: 'info', color: '#64748b' },
};

function getCategoryFromType(type = '') {
  const t = String(type).toLowerCase();
  if (t.startsWith('lead') || t.includes('inquiry')) return 'lead';
  if (t.startsWith('deal')) return 'deal';
  if (t.startsWith('appointment')) return 'appointment';
  if (t.startsWith('task')) return 'task';
  if (t.startsWith('payment') || t.startsWith('invoice')) return 'payment';
  if (t.startsWith('subscription') || t.startsWith('agency')) return 'subscription';
  if (t.startsWith('maintenance')) return 'maintenance';
  return 'info';
}

function getTimeGroup(dateStr) {
  if (!dateStr) return 'Earlier';
  const d = new Date(dateStr);
  const now = new Date();
  
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfYesterday = new Date(startOfToday.getTime() - 86400000);
  const startOfWeek = new Date(startOfToday.getTime() - 6 * 86400000);

  if (d >= startOfToday) return 'Today';
  if (d >= startOfYesterday) return 'Yesterday';
  if (d >= startOfWeek) return 'This Week';
  return 'Earlier';
}

export default function NotificationHistoryModal({ isOpen, onClose, onNotificationChange }) {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [categoryCounts, setCategoryCounts] = useState([]);
  
  // Filters
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [timeRange, setTimeRange] = useState('all'); // 'all', 'today', 'yesterday', 'week', 'month'
  const [readFilter, setReadFilter] = useState('all'); // 'all', 'unread', 'read'
  const [search, setSearch] = useState('');
  
  // Selection for batch deletion
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [deleting, setDeleting] = useState(false);

  const loadHistory = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (selectedCategory !== 'all') params.set('category', selectedCategory);
      if (timeRange !== 'all') params.set('time_range', timeRange);
      if (readFilter !== 'all') params.set('read', readFilter);
      if (search.trim()) params.set('search', search.trim());
      params.set('limit', '150');

      const res = await api.get(`/notifications/history?${params.toString()}`);
      setItems(res.items || []);
      setTotal(res.total || 0);
      setCategoryCounts(res.categories || []);
      setSelectedIds(new Set()); // clear selection on reload
    } catch (err) {
      console.error('Failed to load notification history:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadHistory();
    }
  }, [isOpen, selectedCategory, timeRange, readFilter]);

  // Handle Search submit / debounce
  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => {
      loadHistory();
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Multi-select handlers
  const handleToggleSelect = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAll = () => {
    if (selectedIds.size === items.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(items.map((i) => i.id)));
    }
  };

  // Delete batch
  const handleDeleteSelected = async () => {
    if (selectedIds.size === 0) return;
    const count = selectedIds.size;
    if (!window.confirm(`Are you sure you want to delete ${count} selected notification${count > 1 ? 's' : ''}?`)) {
      return;
    }

    try {
      setDeleting(true);
      await api.post('/notifications/delete-batch', {
        ids: Array.from(selectedIds)
      });
      setSelectedIds(new Set());
      await loadHistory();
      onNotificationChange?.();
    } catch (err) {
      alert('Failed to delete notifications: ' + err.message);
    } finally {
      setDeleting(false);
    }
  };

  // Delete single
  const handleDeleteSingle = async (e, id) => {
    e.stopPropagation();
    try {
      await (api.delete || api.del)(`/notifications/${id}`);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      setItems((prev) => prev.filter((item) => item.id !== id));
      setTotal((t) => Math.max(0, t - 1));
      onNotificationChange?.();
    } catch (err) {
      alert('Failed to delete notification: ' + err.message);
    }
  };

  // Mark all read in current view
  const handleMarkAllRead = async () => {
    try {
      await api.patch('/notifications/read-all');
      setItems((prev) => prev.map((item) => ({ ...item, read: true })));
      onNotificationChange?.();
    } catch (err) {
      alert('Failed to mark all as read: ' + err.message);
    }
  };

  // Group notifications chronologically by timestamp
  const groupedItems = useMemo(() => {
    const groups = {
      Today: [],
      Yesterday: [],
      'This Week': [],
      Earlier: []
    };

    items.forEach((item) => {
      const g = getTimeGroup(item.created_at);
      if (groups[g]) groups[g].push(item);
      else groups.Earlier.push(item);
    });

    return Object.entries(groups).filter(([_, list]) => list.length > 0);
  }, [items]);

  if (!isOpen) return null;

  return (
    <Modal
      title={
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{
            width: 34,
            height: 34,
            borderRadius: 8,
            background: '#e0e7ff',
            color: '#4f46e5',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}>
            <Icon name="clock" size={18} />
          </div>
          <div>
            <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--ink)' }}>Notification History</div>
            <div style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 500 }}>
              Audit and manage all historical alerts by category and date
            </div>
          </div>
        </div>
      }
      onClose={onClose}
      size="modal-lg"
      footer={
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
          <div style={{ fontSize: 13, color: 'var(--muted)' }}>
            Total <strong>{total}</strong> notifications recorded
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            {selectedIds.size > 0 && (
              <Button
                variant="danger"
                icon="trash"
                onClick={handleDeleteSelected}
                disabled={deleting}
              >
                Delete Selected ({selectedIds.size})
              </Button>
            )}
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      }
    >
      <div style={{ padding: '0 4px 10px' }}>
        {/* ── Search & Filter Controls ─────────────────────── */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: '1fr auto auto',
          gap: 12,
          marginBottom: 16,
          background: 'var(--bg-subtle, #f8fafc)',
          padding: 12,
          borderRadius: 10,
          border: '1px solid var(--line, #e2e8f0)'
        }}>
          {/* Search */}
          <div style={{ position: 'relative' }}>
            <span style={{ position: 'absolute', left: 10, top: 9, color: 'var(--muted)' }}>
              <Icon name="search" size={15} />
            </span>
            <input
              type="text"
              placeholder="Search notifications by title or message..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{
                width: '100%',
                padding: '7px 10px 7px 32px',
                borderRadius: 7,
                border: '1px solid var(--line, #cbd5e1)',
                fontSize: 13,
                outline: 'none',
                background: '#ffffff'
              }}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                style={{
                  position: 'absolute',
                  right: 8,
                  top: 8,
                  background: 'none',
                  border: 'none',
                  color: 'var(--muted)',
                  cursor: 'pointer'
                }}
              >
                <Icon name="x" size={14} />
              </button>
            )}
          </div>

          {/* Time Range Filter */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)' }}>Time:</span>
            <select
              value={timeRange}
              onChange={(e) => setTimeRange(e.target.value)}
              style={{
                padding: '7px 10px',
                borderRadius: 7,
                border: '1px solid var(--line, #cbd5e1)',
                fontSize: 12.5,
                fontWeight: 600,
                background: '#ffffff',
                cursor: 'pointer'
              }}
            >
              <option value="all">All Time</option>
              <option value="today">Today</option>
              <option value="yesterday">Yesterday</option>
              <option value="week">Past 7 Days</option>
              <option value="month">Past 30 Days</option>
            </select>
          </div>

          {/* Read status filter */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)' }}>Status:</span>
            <select
              value={readFilter}
              onChange={(e) => setReadFilter(e.target.value)}
              style={{
                padding: '7px 10px',
                borderRadius: 7,
                border: '1px solid var(--line, #cbd5e1)',
                fontSize: 12.5,
                fontWeight: 600,
                background: '#ffffff',
                cursor: 'pointer'
              }}
            >
              <option value="all">All</option>
              <option value="unread">Unread Only</option>
              <option value="read">Read Only</option>
            </select>
          </div>
        </div>

        {/* ── Category Pill Tabs ───────────────────────────── */}
        <div style={{
          display: 'flex',
          gap: 6,
          overflowX: 'auto',
          paddingBottom: 10,
          marginBottom: 12,
          borderBottom: '1px solid var(--line, #e2e8f0)'
        }}>
          {Object.entries(CATEGORY_MAP).map(([catKey, catMeta]) => {
            const isSelected = selectedCategory === catKey;
            return (
              <button
                key={catKey}
                type="button"
                onClick={() => setSelectedCategory(catKey)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '5px 12px',
                  borderRadius: 20,
                  fontSize: 12,
                  fontWeight: isSelected ? 800 : 600,
                  border: isSelected ? `1.5px solid ${catMeta.color}` : '1px solid var(--line, #e2e8f0)',
                  background: isSelected ? `${catMeta.color}15` : '#ffffff',
                  color: isSelected ? catMeta.color : 'var(--ink)',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  transition: 'all 0.15s ease'
                }}
              >
                <Icon name={catMeta.icon} size={13} />
                <span>{catMeta.label}</span>
              </button>
            );
          })}
        </div>

        {/* ── Bulk Actions Header Bar ────────────────────────── */}
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '6px 4px 10px',
          fontSize: 13,
          color: 'var(--muted)'
        }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', userSelect: 'none' }}>
            <input
              type="checkbox"
              checked={items.length > 0 && selectedIds.size === items.length}
              onChange={handleSelectAll}
              disabled={items.length === 0}
              style={{ width: 16, height: 16, cursor: 'pointer' }}
            />
            <span style={{ fontWeight: 600 }}>
              {selectedIds.size > 0 ? `Selected ${selectedIds.size} of ${items.length}` : 'Select All'}
            </span>
          </label>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {selectedIds.size > 0 ? (
              <button
                type="button"
                onClick={handleDeleteSelected}
                disabled={deleting}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '4px 10px',
                  borderRadius: 6,
                  background: '#fee2e2',
                  color: '#dc2626',
                  border: '1px solid #fca5a5',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                <Icon name="trash" size={13} />
                <span>Delete Selected ({selectedIds.size})</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleMarkAllRead}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#4f46e5',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                Mark all read
              </button>
            )}
          </div>
        </div>

        {/* ── Notification History List ─────────────────────── */}
        <div style={{ maxHeight: '420px', overflowY: 'auto', paddingRight: 4 }}>
          {loading && (
            <div style={{ padding: '40px 0', textAlign: 'center', color: 'var(--muted)' }}>
              <div className="spinner" style={{ margin: '0 auto 12px' }} />
              <div>Loading notification history...</div>
            </div>
          )}

          {!loading && items.length === 0 && (
            <div style={{ padding: '40px 20px', textAlign: 'center' }}>
              <EmptyState
                icon="bell"
                title="No notifications found"
                sub="There are no notifications matching your selected category and timestamp filters."
              />
            </div>
          )}

          {!loading && groupedItems.map(([groupName, groupItems]) => (
            <div key={groupName} style={{ marginBottom: 18 }}>
              {/* Group Header */}
              <div style={{
                position: 'sticky',
                top: 0,
                zIndex: 2,
                background: '#ffffff',
                padding: '4px 0 8px',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 12,
                fontWeight: 800,
                color: 'var(--muted)',
                letterSpacing: '0.04em',
                textTransform: 'uppercase'
              }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Icon name="calendar" size={13} />
                  <span>{groupName}</span>
                </span>
                <span style={{
                  background: '#f1f5f9',
                  color: '#475569',
                  padding: '1px 6px',
                  borderRadius: 10,
                  fontSize: 11,
                  fontWeight: 700
                }}>
                  {groupItems.length}
                </span>
                <div style={{ flex: 1, height: 1, background: 'var(--line, #e2e8f0)' }} />
              </div>

              {/* Group Items */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {groupItems.map((n) => {
                  const catKey = getCategoryFromType(n.type);
                  const catMeta = CATEGORY_MAP[catKey] || CATEGORY_MAP.info;
                  const isChecked = selectedIds.has(n.id);

                  return (
                    <div
                      key={n.id}
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 12,
                        padding: '12px 14px',
                        borderRadius: 10,
                        border: isChecked
                          ? '1.5px solid #6366f1'
                          : `1px solid ${n.read ? 'var(--line, #e2e8f0)' : '#cbd5e1'}`,
                        background: isChecked
                          ? '#f5f3ff'
                          : n.read ? '#ffffff' : '#f8fafc',
                        boxShadow: n.read ? 'none' : '0 1px 3px rgba(0,0,0,0.03)',
                        transition: 'all 0.15s ease'
                      }}
                    >
                      {/* Checkbox */}
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => handleToggleSelect(n.id)}
                        style={{ marginTop: 3, width: 16, height: 16, cursor: 'pointer' }}
                        aria-label={`Select notification ${n.title}`}
                      />

                      {/* Category Icon */}
                      <div
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 8,
                          background: `${catMeta.color}18`,
                          color: catMeta.color,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                          marginTop: 2
                        }}
                      >
                        <Icon name={catMeta.icon} size={15} />
                      </div>

                      {/* Notification Content */}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3, flexWrap: 'wrap' }}>
                          <span style={{
                            fontSize: 11,
                            fontWeight: 800,
                            padding: '2px 7px',
                            borderRadius: 6,
                            background: `${catMeta.color}15`,
                            color: catMeta.color,
                            textTransform: 'uppercase'
                          }}>
                            {catMeta.label}
                          </span>
                          {!n.read && (
                            <span style={{
                              fontSize: 10,
                              fontWeight: 800,
                              padding: '1px 6px',
                              borderRadius: 4,
                              background: '#ef4444',
                              color: '#ffffff'
                            }}>
                              NEW
                            </span>
                          )}
                          <span style={{ fontSize: 11.5, color: 'var(--muted-2)', marginLeft: 'auto' }}>
                            {dateTime(n.created_at)} ({fromNow(n.created_at)})
                          </span>
                        </div>

                        <div style={{ fontSize: 13.5, fontWeight: n.read ? 700 : 800, color: 'var(--ink)', marginBottom: 2 }}>
                          {n.title}
                        </div>

                        {n.body && (
                          <div style={{ fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.5, marginBottom: 6, whiteSpace: 'pre-line' }}>
                            {n.body}
                          </div>
                        )}

                        {/* Structured Metadata Chips */}
                        {n.metadata && typeof n.metadata === 'object' && Object.keys(n.metadata).length > 0 && (
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                            {n.metadata.contact_phone && (
                              <span style={{ fontSize: 11, background: '#dcfce7', color: '#15803d', padding: '2px 8px', borderRadius: 4, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <Icon name="phone" size={11} />
                                <span>{n.metadata.contact_phone}</span>
                              </span>
                            )}
                            {n.metadata.contact_email && (
                              <span style={{ fontSize: 11, background: '#e0e7ff', color: '#4338ca', padding: '2px 8px', borderRadius: 4, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <Icon name="mail" size={11} />
                                <span>{n.metadata.contact_email}</span>
                              </span>
                            )}
                            {n.metadata.property_title && (
                              <span style={{ fontSize: 11, background: '#fef3c7', color: '#92400e', padding: '2px 8px', borderRadius: 4, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <Icon name="building" size={11} />
                                <span>{n.metadata.property_title}</span>
                              </span>
                            )}
                            {n.metadata.agency_name && (
                              <span style={{ fontSize: 11, background: '#f1f5f9', color: '#475569', padding: '2px 8px', borderRadius: 4, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <Icon name="home" size={11} />
                                <span>{n.metadata.agency_name}</span>
                              </span>
                            )}
                            {!n.metadata.contact_phone && !n.metadata.contact_email && !n.metadata.property_title && (
                              Object.entries(n.metadata).slice(0, 3).map(([k, v]) => (
                                <span
                                  key={k}
                                  style={{
                                    fontSize: 10.5,
                                    background: '#f1f5f9',
                                    color: '#475569',
                                    padding: '2px 6px',
                                    borderRadius: 4,
                                    fontFamily: 'monospace'
                                  }}
                                >
                                  {k}: {String(v)}
                                </span>
                              ))
                            )}
                          </div>
                        )}
                      </div>

                      {/* Action buttons */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, alignSelf: 'center', flexShrink: 0 }}>
                        {n.link && (
                          <button
                            type="button"
                            title="Open related record"
                            onClick={() => {
                              onClose();
                              navigate(n.link);
                            }}
                            style={{
                              background: '#eff6ff',
                              color: '#2563eb',
                              border: '1px solid #bfdbfe',
                              borderRadius: 6,
                              padding: '5px 8px',
                              fontSize: 11.5,
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4
                            }}
                          >
                            <span>View</span>
                            <Icon name="arrowRight" size={12} />
                          </button>
                        )}
                        <button
                          type="button"
                          title="Delete notification"
                          onClick={(e) => handleDeleteSingle(e, n.id)}
                          style={{
                            background: '#f8fafc',
                            color: '#94a3b8',
                            border: '1px solid #e2e8f0',
                            borderRadius: 6,
                            width: 28,
                            height: 28,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            transition: 'all 0.15s ease'
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.color = '#ef4444';
                            e.currentTarget.style.borderColor = '#fca5a5';
                            e.currentTarget.style.background = '#fef2f2';
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.color = '#94a3b8';
                            e.currentTarget.style.borderColor = '#e2e8f0';
                            e.currentTarget.style.background = '#f8fafc';
                          }}
                        >
                          <Icon name="trash" size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}
