import { useEffect, useState, useCallback } from 'react';
import Layout from '../../components/Layout.jsx';
import { Button, Card, CardHead, Badge, PageLoading, Modal, ConfirmModal } from '../../components/ui.jsx';
import Icon from '../../components/Icon.jsx';
import { api, assetUrl } from '../../api.js';
import { useAuth, can } from '../../auth.jsx';
import { useToast } from '../../components/Toast.jsx';
import { money, label as fmtLabel } from '../../format.js';

export default function FinancePartners() {
  const { user } = useAuth();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [partners, setPartners] = useState([]);

  // Calculator preview state
  const [carPrice, setCarPrice] = useState(2500000);
  const [selectedPartner, setSelectedPartner] = useState(null);

  // Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPartner, setEditingPartner] = useState(null);
  const [form, setForm] = useState({
    name: '',
    type: 'bank',
    logo_url: '',
    min_down_payment_pct: 20,
    max_term_months: 60,
    interest_rate_pct: 16.5,
    notes: '',
    active: true,
  });

  const [deleteId, setDeleteId] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/vehicle-catalog/finance-partners');
      const list = Array.isArray(res) ? res : res.items || [];
      setPartners(list);
      if (list.length > 0 && !selectedPartner) {
        setSelectedPartner(list[0]);
      }
    } catch (err) {
      toast.error(err.message || 'Failed to load finance partners');
    } finally {
      setLoading(false);
    }
  }, [selectedPartner, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openAdd = () => {
    setEditingPartner(null);
    setForm({
      name: '',
      type: 'bank',
      logo_url: '',
      min_down_payment_pct: 20,
      max_term_months: 60,
      interest_rate_pct: 16.5,
      notes: '',
      active: true,
    });
    setModalOpen(true);
  };

  const openEdit = (p) => {
    setEditingPartner(p);
    setForm({
      name: p.name,
      type: p.type || 'bank',
      logo_url: p.logo_url || '',
      min_down_payment_pct: p.min_down_payment_pct || 20,
      max_term_months: p.max_term_months || 60,
      interest_rate_pct: p.interest_rate_pct || 16.5,
      notes: p.notes || '',
      active: p.active !== false,
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.name) return toast.error('Partner name is required');
    try {
      const payload = {
        ...form,
        min_down_payment_pct: parseFloat(form.min_down_payment_pct) || 20,
        max_term_months: parseInt(form.max_term_months, 10) || 60,
        interest_rate_pct: parseFloat(form.interest_rate_pct) || 16,
      };

      if (editingPartner) {
        await api.put(`/vehicle-catalog/finance-partners/${editingPartner.id}`, payload);
        toast.success('Partner updated');
      } else {
        await api.post('/vehicle-catalog/finance-partners', payload);
        toast.success('Partner added');
      }
      setModalOpen(false);
      loadData();
    } catch (err) {
      toast.error(err.message || 'Failed to save partner');
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    try {
      await api.delete(`/vehicle-catalog/finance-partners/${deleteId}`);
      toast.success('Partner removed');
      setDeleteId(null);
      loadData();
    } catch (err) {
      toast.error(err.message || 'Failed to delete partner');
    }
  };

  if (loading) return <PageLoading />;

  // Estimate payment for selected partner
  const activePartner = selectedPartner || partners[0];
  let downPayment = 0;
  let loanAmount = 0;
  let monthlyEstimate = 0;

  if (activePartner && carPrice > 0) {
    const downPct = (activePartner.min_down_payment_pct || 20) / 100;
    downPayment = carPrice * downPct;
    loanAmount = carPrice - downPayment;
    const monthlyRate = ((activePartner.interest_rate_pct || 16) / 100) / 12;
    const months = activePartner.max_term_months || 60;
    monthlyEstimate = (loanAmount * monthlyRate) / (1 - Math.pow(1 + monthlyRate, -months));
  }

  return (
    <Layout
      title="Automotive Financing Partners"
      actions={
        can(user, 'vehicle_catalog:write', 'admin', 'manager') && (
          <Button variant="primary" icon="plus" onClick={openAdd}>
            Add Partner Bank
          </Button>
        )
      }
    >
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 18 }}>
        {/* Left: Partners Table */}
        <Card>
          <CardHead title="Banking & Auto Loan Partners" sub="Financing options powering the public car loan calculator" />
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Partner Name</th>
                  <th>Type</th>
                  <th>Min Down Pay</th>
                  <th>Max Term</th>
                  <th>Annual Rate</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {partners.map((p) => (
                  <tr
                    key={p.id}
                    onClick={() => setSelectedPartner(p)}
                    style={{
                      cursor: 'pointer',
                      background: selectedPartner?.id === p.id ? 'var(--card-subtle, #f8fafc)' : 'transparent',
                    }}
                  >
                    <td>
                      <div style={{ fontWeight: 800 }}>{p.name}</div>
                      {p.notes && <div style={{ fontSize: 11, color: 'var(--muted)' }}>{p.notes}</div>}
                    </td>
                    <td>
                      <Badge status="purple">{fmtLabel(p.type)}</Badge>
                    </td>
                    <td style={{ fontWeight: 700 }}>{p.min_down_payment_pct}%</td>
                    <td>{p.max_term_months} mos ({(p.max_term_months / 12).toFixed(1)} yrs)</td>
                    <td style={{ fontWeight: 800, color: '#10b981' }}>{p.interest_rate_pct}%</td>
                    <td>
                      <Badge status={p.active ? 'success' : 'draft'}>
                        {p.active ? 'Active' : 'Disabled'}
                      </Badge>
                    </td>
                    <td style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                      {can(user, 'vehicle_catalog:write', 'admin', 'manager') && (
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button type="button" className="icon-btn" onClick={() => openEdit(p)} title="Edit Partner">
                            <Icon name="edit" size={15} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ color: '#ef4444' }}
                            onClick={() => setDeleteId(p.id)}
                            title="Delete Partner"
                          >
                            <Icon name="trash" size={15} />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        {/* Right: Live Loan Calculator Sandbox */}
        <Card>
          <CardHead title="Rate & Calculator Sandbox" sub="Test public calculator numbers" />
          {activePartner ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ padding: 12, borderRadius: 8, background: 'var(--purple-subtle, #ede9fe)', border: '1px solid #c4b5fd' }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--purple)' }}>Active Simulator Partner</div>
                <div style={{ fontSize: 16, fontWeight: 900, marginTop: 2 }}>{activePartner.name}</div>
                <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                  {activePartner.interest_rate_pct}% APR • {activePartner.min_down_payment_pct}% Min Down • Up to {activePartner.max_term_months} Months
                </div>
              </div>

              <div>
                <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                  Sample Vehicle Price (ETB)
                </label>
                <input
                  type="number"
                  step="50000"
                  value={carPrice}
                  onChange={(e) => setCarPrice(parseFloat(e.target.value) || 0)}
                  style={{ width: '100%' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, fontSize: 13 }}>
                <div style={{ padding: 10, borderRadius: 6, background: 'var(--card-subtle, #f8fafc)', border: '1px solid var(--line)' }}>
                  <div className="muted" style={{ fontSize: 11 }}>Min Down Payment</div>
                  <strong style={{ fontSize: 14 }}>{money(downPayment, 'ETB')}</strong>
                </div>

                <div style={{ padding: 10, borderRadius: 6, background: 'var(--card-subtle, #f8fafc)', border: '1px solid var(--line)' }}>
                  <div className="muted" style={{ fontSize: 11 }}>Financed Principal</div>
                  <strong style={{ fontSize: 14 }}>{money(loanAmount, 'ETB')}</strong>
                </div>
              </div>

              <div style={{ padding: 14, borderRadius: 8, background: 'var(--card-subtle, #f8fafc)', textAlign: 'center', border: '1.5px solid var(--line)' }}>
                <div className="muted" style={{ fontSize: 12, fontWeight: 700 }}>Estimated Monthly Payment</div>
                <div style={{ fontSize: 24, fontWeight: 900, color: 'var(--purple)', marginTop: 4 }}>
                  {money(monthlyEstimate, 'ETB')} / mo
                </div>
                <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
                  Based on {activePartner.max_term_months} months term at {activePartner.interest_rate_pct}% per annum
                </div>
              </div>
            </div>
          ) : (
            <div className="muted" style={{ fontSize: 13 }}>Select a partner to test calculator.</div>
          )}
        </Card>
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <Modal
          title={editingPartner ? 'Edit Financing Partner' : 'Add Partner Bank'}
          onClose={() => setModalOpen(false)}
          size="sm"
          footer={
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, width: '100%' }}>
              <Button variant="ghost" onClick={() => setModalOpen(false)}>Cancel</Button>
              <Button variant="primary" onClick={handleSave}>Save Partner</Button>
            </div>
          }
        >
          <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label className="required">Bank / Partner Name</label>
              <input
                type="text"
                placeholder="e.g. Commercial Bank of Ethiopia (CBE)"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
                style={{ width: '100%' }}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div>
                <label>Institution Type</label>
                <select
                  value={form.type}
                  onChange={(e) => setForm({ ...form, type: e.target.value })}
                  style={{ width: '100%' }}
                >
                  <option value="bank">Commercial Bank</option>
                  <option value="microfinance">Microfinance Institution</option>
                  <option value="fintech">FinTech / Leasing</option>
                </select>
              </div>

              <div>
                <label>Annual Interest Rate (%)</label>
                <input
                  type="number"
                  step="0.1"
                  value={form.interest_rate_pct}
                  onChange={(e) => setForm({ ...form, interest_rate_pct: e.target.value })}
                  required
                  style={{ width: '100%' }}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div>
                <label>Min Down Payment (%)</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={form.min_down_payment_pct}
                  onChange={(e) => setForm({ ...form, min_down_payment_pct: e.target.value })}
                  required
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label>Max Term (Months)</label>
                <input
                  type="number"
                  min="6"
                  max="120"
                  value={form.max_term_months}
                  onChange={(e) => setForm({ ...form, max_term_months: e.target.value })}
                  required
                  style={{ width: '100%' }}
                />
              </div>
            </div>

            <div>
              <label>Notes / Requirements</label>
              <input
                type="text"
                placeholder="e.g. Requires 6 months bank statement & employment letter"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                style={{ width: '100%' }}
              />
            </div>

            <div style={{ padding: '6px 0' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) => setForm({ ...form, active: e.target.checked })}
                />
                Active on Public Calculator
              </label>
            </div>
          </form>
        </Modal>
      )}

      {/* Delete Confirmation */}
      <ConfirmModal
        isOpen={Boolean(deleteId)}
        title="Remove Financing Partner"
        message="Are you sure you want to remove this financing partner?"
        tone="danger"
        confirmText="Remove"
        onConfirm={handleDelete}
        onCancel={() => setDeleteId(null)}
      />
    </Layout>
  );
}
