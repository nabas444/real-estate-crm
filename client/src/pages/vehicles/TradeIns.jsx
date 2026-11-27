import { useEffect, useState, useCallback } from 'react';
import Layout from '../../components/Layout.jsx';
import { Button, Card, CardHead, Tabs, Badge, PageLoading, Modal, EmptyState } from '../../components/ui.jsx';
import Icon from '../../components/Icon.jsx';
import { api } from '../../api.js';
import { useAuth, can } from '../../auth.jsx';
import { useToast } from '../../components/Toast.jsx';
import { money, num, label as fmtLabel, dateTime } from '../../format.js';

const STATUS_TABS = [
  { value: '', label: 'All Requests' },
  { value: 'new', label: 'New Requests' },
  { value: 'reviewing', label: 'Reviewing' },
  { value: 'valued', label: 'Valued' },
  { value: 'accepted', label: 'Accepted / Deal' },
  { value: 'converted', label: 'Converted to Lead' },
  { value: 'rejected', label: 'Rejected' },
];

export default function TradeIns() {
  const { user } = useAuth();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');

  // Selected item modal
  const [selectedItem, setSelectedItem] = useState(null);
  const [valuationInput, setValuationInput] = useState('');
  const [statusInput, setStatusInput] = useState('');
  const [updating, setUpdating] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = statusFilter ? `?status=${statusFilter}` : '';
      const res = await api.get(`/vehicle-trade-ins${qs}`);
      setItems(Array.isArray(res) ? res : res.items || []);
    } catch (err) {
      toast.error(err.message || 'Failed to load trade-in requests');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openItem = (item) => {
    setSelectedItem(item);
    setValuationInput(item.valuation_amount || '');
    setStatusInput(item.status || 'new');
  };

  const handleUpdate = async () => {
    if (!selectedItem) return;
    setUpdating(true);
    try {
      await api.patch(`/vehicle-trade-ins/${selectedItem.id}`, {
        status: statusInput,
        valuation_amount: valuationInput ? parseFloat(valuationInput) : null,
      });
      toast.success('Valuation details updated');
      setSelectedItem(null);
      loadData();
    } catch (err) {
      toast.error(err.message || 'Update failed');
    } finally {
      setUpdating(false);
    }
  };

  const handleConvert = async (item, e) => {
    e?.stopPropagation();
    try {
      const res = await api.patch(`/vehicle-trade-ins/${item.id}`, { action: 'convert' });
      toast.success(res.message || 'Converted to Lead');
      if (selectedItem?.id === item.id) setSelectedItem(null);
      loadData();
    } catch (err) {
      toast.error(err.message || 'Conversion failed');
    }
  };

  if (loading) return <PageLoading />;

  return (
    <Layout title="Trade-In & Sell Your Car Requests">
      <div style={{ marginBottom: 16 }}>
        <Tabs tabs={STATUS_TABS} active={statusFilter} onChange={setStatusFilter} />
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon="refresh"
          title="No trade-in or valuation requests"
          sub="Submissions from the public /cars/sell page will appear here."
        />
      ) : (
        <div className="table-wrap card" style={{ padding: 0 }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>Date</th>
                <th>Client Name & Phone</th>
                <th>Offered Car</th>
                <th>Mileage & Cond.</th>
                <th>Expected Price</th>
                <th>Our Valuation</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((t) => (
                <tr key={t.id} onClick={() => openItem(t)} style={{ cursor: 'pointer' }}>
                  <td>{dateTime(t.created_at)}</td>
                  <td>
                    <div style={{ fontWeight: 700 }}>{t.name}</div>
                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                      {t.phone} {t.email ? `• ${t.email}` : ''}
                    </div>
                  </td>
                  <td>
                    <div style={{ fontWeight: 800 }}>
                      {t.year} {t.make} {t.model}
                    </div>
                  </td>
                  <td>
                    <div>{t.mileage_km ? `${num(t.mileage_km)} km` : '—'}</div>
                    <div style={{ fontSize: 11, color: 'var(--muted)' }}>{fmtLabel(t.condition)}</div>
                  </td>
                  <td style={{ fontWeight: 600 }}>
                    {t.expected_price ? money(t.expected_price, 'ETB') : '—'}
                  </td>
                  <td style={{ fontWeight: 800, color: t.valuation_amount ? 'var(--purple)' : 'var(--muted)' }}>
                    {t.valuation_amount ? money(t.valuation_amount, 'ETB') : 'Pending'}
                  </td>
                  <td>
                    <Badge status={t.status}>{fmtLabel(t.status)}</Badge>
                  </td>
                  <td style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                    <div style={{ display: 'inline-flex', gap: 6 }}>
                      {!t.lead_id && t.status !== 'converted' && (
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          onClick={(e) => handleConvert(t, e)}
                          title="Convert to CRM Lead"
                        >
                          Convert Lead
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => openItem(t)}
                      >
                        Review
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Review Modal */}
      {selectedItem && (
        <Modal
          title={`Trade-in: ${selectedItem.year} ${selectedItem.make} ${selectedItem.model}`}
          onClose={() => setSelectedItem(null)}
          size="md"
          footer={
            <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%' }}>
              {!selectedItem.lead_id && selectedItem.status !== 'converted' ? (
                <Button variant="ghost" icon="target" onClick={() => handleConvert(selectedItem)}>
                  Convert to CRM Lead
                </Button>
              ) : (
                <span style={{ fontSize: 12, color: 'var(--muted)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Icon name="checkCircle" size={13} style={{ color: '#10b981' }} /> Converted to CRM Lead
                </span>
              )}

              <div style={{ display: 'flex', gap: 10 }}>
                <Button variant="ghost" onClick={() => setSelectedItem(null)} disabled={updating}>
                  Cancel
                </Button>
                <Button variant="primary" onClick={handleUpdate} disabled={updating}>
                  {updating ? 'Saving...' : 'Save Valuation'}
                </Button>
              </div>
            </div>
          }
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, background: 'var(--card-subtle, #f8fafc)', padding: 12, borderRadius: 8 }}>
              <div>
                <span className="muted" style={{ fontSize: 11, display: 'block' }}>Customer Contact</span>
                <strong style={{ fontSize: 14 }}>{selectedItem.name}</strong>
                <div style={{ fontSize: 13, marginTop: 2 }}>{selectedItem.phone}</div>
                {selectedItem.email && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{selectedItem.email}</div>}
              </div>

              <div>
                <span className="muted" style={{ fontSize: 11, display: 'block' }}>Vehicle Specs</span>
                <strong style={{ fontSize: 14 }}>{selectedItem.year} {selectedItem.make} {selectedItem.model}</strong>
                <div style={{ fontSize: 13, marginTop: 2 }}>
                  {selectedItem.mileage_km ? `${num(selectedItem.mileage_km)} km` : 'Unknown mileage'} • {fmtLabel(selectedItem.condition)}
                </div>
                {selectedItem.expected_price && (
                  <div style={{ fontSize: 12, color: 'var(--purple)', fontWeight: 700, marginTop: 2 }}>
                    Customer asking: {money(selectedItem.expected_price, 'ETB')}
                  </div>
                )}
              </div>
            </div>

            {selectedItem.notes && (
              <div>
                <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>Customer Notes</label>
                <div style={{ padding: 10, borderRadius: 6, border: '1px solid var(--line)', fontSize: 13 }}>
                  {selectedItem.notes}
                </div>
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>Status</label>
                <select
                  value={statusInput}
                  onChange={(e) => setStatusInput(e.target.value)}
                  style={{ width: '100%' }}
                >
                  <option value="new">New</option>
                  <option value="reviewing">Under Review</option>
                  <option value="valued">Valuation Completed</option>
                  <option value="accepted">Accepted / In Deal</option>
                  <option value="rejected">Rejected / Passed</option>
                  <option value="converted">Converted to Lead</option>
                </select>
              </div>

              <div>
                <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                  Our Appraised Valuation (ETB)
                </label>
                <input
                  type="number"
                  placeholder="e.g. 2400000"
                  value={valuationInput}
                  onChange={(e) => setValuationInput(e.target.value)}
                  style={{ width: '100%' }}
                />
              </div>
            </div>
          </div>
        </Modal>
      )}
    </Layout>
  );
}
