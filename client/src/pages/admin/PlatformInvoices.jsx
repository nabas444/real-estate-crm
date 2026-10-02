import { useEffect, useState } from 'react';
import Layout from '../../components/Layout.jsx';
import Icon from '../../components/Icon.jsx';
import { Card, CardHead, StatCard, Badge, Button, Modal, Avatar, PageLoading } from '../../components/ui.jsx';
import { api } from '../../api.js';
import { money, num, dateShort } from '../../format.js';
import { useToast } from '../../components/Toast.jsx';

export default function PlatformInvoices() {
  const toast = useToast();
  const [invoices, setInvoices] = useState([]);
  const [organizations, setOrganizations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState('all');
  const [orgFilter, setOrgFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState(null);

  // Mark as paid modal
  const [showPaidModal, setShowPaidModal] = useState(false);
  const [payingInvoice, setPayingInvoice] = useState(null);
  const [paymentMethod, setPaymentMethod] = useState('Credit Card (Stripe)');
  const [paymentNotes, setPaymentNotes] = useState('');

  // Create invoice form state
  const [createForm, setCreateForm] = useState({
    tenant_id: '',
    amount: '',
    currency: 'USD',
    period_start: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10),
    period_end: new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).toISOString().slice(0, 10),
    due_date: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    status: 'unpaid',
    notes: '',
    line_items: [{ description: 'Platform Subscription - Monthly Tier', amount: '' }]
  });

  const loadData = async () => {
    try {
      setLoading(true);
      const [invRes, orgRes] = await Promise.all([
        api.get('/platform/invoices'),
        api.get('/platform/organizations')
      ]);
      setInvoices(invRes || []);
      setOrganizations(orgRes || []);
      setError(null);
    } catch (err) {
      setError(err.message || 'Failed to load platform invoices');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateInvoice = async (e) => {
    e.preventDefault();
    setActionError(null);

    const amountNum = parseFloat(createForm.amount);
    if (!createForm.tenant_id || isNaN(amountNum) || amountNum <= 0) {
      setActionError('Please choose an agency and enter a valid positive amount.');
      return;
    }

    try {
      setSubmitting(true);
      await api.post('/platform/invoices', {
        ...createForm,
        amount: amountNum,
        line_items: createForm.line_items.map((li) => ({
          description: li.description || 'SaaS Platform Service',
          amount: parseFloat(li.amount) || amountNum
        }))
      });
      setShowCreateModal(false);
      resetCreateForm();
      await loadData();
    } catch (err) {
      setActionError(err.message || 'Failed to generate invoice');
    } finally {
      setSubmitting(false);
    }
  };

  const handleMarkAsPaid = async () => {
    if (!payingInvoice) return;
    try {
      setSubmitting(true);
      await api.put(`/platform/invoices/${payingInvoice.id}/status`, {
        status: 'paid',
        payment_method: paymentMethod,
        notes: paymentNotes || 'Marked as paid by Super Admin'
      });
      setShowPaidModal(false);
      setPayingInvoice(null);
      toast.success('Invoice marked as paid successfully!');
      await loadData();
    } catch (err) {
      toast.error(err.message || 'Failed to update invoice status');
    } finally {
      setSubmitting(false);
    }
  };

  const resetCreateForm = () => {
    setCreateForm({
      tenant_id: '',
      amount: '',
      currency: 'USD',
      period_start: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10),
      period_end: new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).toISOString().slice(0, 10),
      due_date: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
      status: 'unpaid',
      notes: '',
      line_items: [{ description: 'Platform Subscription - Monthly Tier', amount: '' }]
    });
    setActionError(null);
  };

  const addLineItem = () => {
    setCreateForm((prev) => ({
      ...prev,
      line_items: [...prev.line_items, { description: '', amount: '' }]
    }));
  };

  const updateLineItem = (index, field, value) => {
    const updated = [...createForm.line_items];
    updated[index][field] = value;
    setCreateForm((prev) => {
      const totalAmount = updated.reduce((sum, item) => sum + (parseFloat(item.amount) || 0), 0);
      return {
        ...prev,
        line_items: updated,
        amount: totalAmount > 0 ? String(totalAmount) : prev.amount
      };
    });
  };

  const removeLineItem = (index) => {
    if (createForm.line_items.length <= 1) return;
    setCreateForm((prev) => {
      const updated = prev.line_items.filter((_, i) => i !== index);
      const totalAmount = updated.reduce((sum, item) => sum + (parseFloat(item.amount) || 0), 0);
      return {
        ...prev,
        line_items: updated,
        amount: totalAmount > 0 ? String(totalAmount) : prev.amount
      };
    });
  };

  // Metrics calculations
  const totalBilled = invoices.reduce((sum, inv) => sum + Number(inv.amount || 0), 0);
  const totalPaid = invoices.filter((i) => i.status === 'paid').reduce((sum, inv) => sum + Number(inv.amount || 0), 0);
  const totalOutstanding = invoices.filter((i) => i.status !== 'paid').reduce((sum, inv) => sum + Number(inv.amount || 0), 0);
  const paidRate = totalBilled > 0 ? Math.round((totalPaid / totalBilled) * 100) : 100;

  // Filtered invoices
  const filtered = invoices.filter((inv) => {
    if (statusFilter !== 'all') {
      const isOverdue = inv.status !== 'paid' && inv.due_date && new Date(inv.due_date) < new Date();
      if (statusFilter === 'overdue' && !isOverdue) return false;
      if (statusFilter === 'unpaid' && (inv.status !== 'unpaid' || isOverdue)) return false;
      if (statusFilter === 'paid' && inv.status !== 'paid') return false;
    }
    if (orgFilter !== 'all' && String(inv.tenant_id) !== String(orgFilter)) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const numMatch = inv.invoice_number?.toLowerCase().includes(q);
      const orgMatch = inv.organization_name?.toLowerCase().includes(q);
      if (!numMatch && !orgMatch) return false;
    }
    return true;
  });

  const paidCount = invoices.filter((i) => i.status === 'paid').length;
  const overdueCount = invoices.filter((i) => i.status !== 'paid' && i.due_date && new Date(i.due_date) < new Date()).length;
  const unpaidCount = invoices.filter((i) => i.status === 'unpaid' && !(i.due_date && new Date(i.due_date) < new Date())).length;

  if (loading) return <PageLoading />;

  return (
    <Layout
      title="Platform SaaS Invoices"
      actions={
        <div style={{ display: 'flex', gap: 10 }}>
          <Button variant="ghost" icon="refreshCw" onClick={loadData}>
            Refresh
          </Button>
          <Button
            variant="primary"
            icon="plus"
            onClick={() => {
              resetCreateForm();
              setShowCreateModal(true);
            }}
          >
            Create Invoice
          </Button>
        </div>
      }
    >
      {error && (
        <div style={{ marginBottom: 20, padding: '12px 16px', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 12, color: '#991b1b', display: 'flex', alignItems: 'center', gap: 10 }}>
          <Icon name="shield" size={18} /> {error}
        </div>
      )}

      {/* ── Metric Highlights ── */}
      <div className="stat-grid mb-16">
        <StatCard
          icon="dollar"
          tone="purple"
          label="Total Invoiced"
          value={money(totalBilled)}
          delta={`${invoices.length} invoices`}
          deltaDir="up"
        />
        <StatCard
          icon="checkCircle"
          tone="teal"
          label="Total Collected"
          value={money(totalPaid)}
          delta={`${paidRate}% collected`}
          deltaDir="up"
        />
        <StatCard
          icon="alertTriangle"
          tone={totalOutstanding > 0 ? 'orange' : 'green'}
          label="Outstanding Balance"
          value={money(totalOutstanding)}
          delta={`${invoices.length - paidCount} pending`}
          deltaDir={totalOutstanding > 0 ? 'down' : 'up'}
        />
        <StatCard
          icon="fileText"
          tone="blue"
          label="Settlement Efficiency"
          value={`${paidCount} / ${invoices.length}`}
          delta="Settled invoices"
        />
      </div>

      {/* ── Filters & Search Bar ── */}
      <div className="filters">
        <div className="search" style={{ minWidth: 260, flex: 1 }}>
          <Icon name="search" />
          <input
            placeholder="Search invoice number or agency…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <select
          value={orgFilter}
          onChange={(e) => setOrgFilter(e.target.value)}
          style={{ minWidth: 200 }}
        >
          <option value="all">All Tenant Agencies</option>
          {organizations.map((org) => (
            <option key={org.id} value={org.id}>
              {org.name}
            </option>
          ))}
        </select>

        <div className="tabs" style={{ margin: 0 }}>
          {[
            { id: 'all', label: 'All Invoices', count: invoices.length },
            { id: 'paid', label: 'Paid', count: paidCount },
            { id: 'unpaid', label: 'Unpaid', count: unpaidCount },
            { id: 'overdue', label: 'Overdue', count: overdueCount },
          ].map((tab) => (
            <button
              key={tab.id}
              className={statusFilter === tab.id ? 'active' : ''}
              onClick={() => setStatusFilter(tab.id)}
            >
              {tab.label}
              <span style={{ marginLeft: 6, opacity: 0.65, fontSize: 11 }}>({tab.count})</span>
            </button>
          ))}
        </div>
      </div>

      {/* ── Invoices Master Table ── */}
      <Card>
        <CardHead
          title={`Issued Invoices (${filtered.length})`}
          sub="Accounts receivable ledger for recurring subscriptions and custom SaaS charges"
        />
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Invoice #</th>
                <th>Tenant Agency</th>
                <th>Service Period</th>
                <th>Issue Date</th>
                <th>Due Date</th>
                <th>Amount</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '36px 12px', color: 'var(--muted)' }}>
                    No invoices match your selected filters.
                  </td>
                </tr>
              ) : (
                filtered.map((inv) => {
                  const isOverdue = inv.status !== 'paid' && inv.due_date && new Date(inv.due_date) < new Date();
                  const displayStatus = isOverdue && inv.status === 'unpaid' ? 'overdue' : inv.status;

                  return (
                    <tr key={inv.id}>
                      <td>
                        <span style={{ fontFamily: 'monospace', fontWeight: 800, color: 'var(--ink)' }}>
                          {inv.invoice_number}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <Avatar name={inv.organization_name} size={32} square />
                          <div>
                            <div className="cell-title">{inv.organization_name}</div>
                            <div className="cell-sub" style={{ textTransform: 'capitalize' }}>
                              {inv.billing_model || 'subscription'} model
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 600 }}>
                          {inv.period_start ? dateShort(inv.period_start) : '—'} &rarr;{' '}
                          {inv.period_end ? dateShort(inv.period_end) : '—'}
                        </div>
                      </td>
                      <td>
                        <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                          {dateShort(inv.created_at)}
                        </span>
                      </td>
                      <td>
                        <span style={{ color: isOverdue ? 'var(--red)' : 'var(--ink)', fontWeight: isOverdue ? 800 : 600, fontSize: 12 }}>
                          {inv.due_date ? dateShort(inv.due_date) : '—'}
                        </span>
                      </td>
                      <td>
                        <div style={{ fontWeight: 800, fontSize: 14, color: 'var(--ink)' }}>
                          {money(inv.amount)}
                        </div>
                      </td>
                      <td>
                        <Badge status={displayStatus} />
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                          <Button
                            variant="ghost"
                            size="sm"
                            icon="eye"
                            onClick={() => {
                              setSelectedInvoice(inv);
                              setShowDetailModal(true);
                            }}
                            title="View Statement"
                          >
                            View
                          </Button>
                          {inv.status !== 'paid' && (
                            <Button
                              variant="primary"
                              size="sm"
                              icon="check"
                              onClick={() => {
                                setPayingInvoice(inv);
                                setPaymentMethod('Credit Card (Stripe)');
                                setPaymentNotes('');
                                setShowPaidModal(true);
                              }}
                              title="Record Payment"
                            >
                              Settle
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* ── Modal: Invoice Statement Details ── */}
      {showDetailModal && selectedInvoice && (
        <Modal
          title={`Statement #${selectedInvoice.invoice_number}`}
          size="lg"
          onClose={() => setShowDetailModal(false)}
        >
          <div style={{ padding: '8px 0' }}>
            {/* Header / Brand info */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                borderBottom: '1px solid var(--line)',
                paddingBottom: 16,
                marginBottom: 20
              }}
            >
              <div>
                <div style={{ fontWeight: 900, fontSize: 20, color: 'var(--purple)' }}>
                  NATSTONE HOMES
                </div>
                <div style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 600, marginTop: 2 }}>
                  Cloud Real Estate Platform SaaS
                </div>
                <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>
                  billing@natstonehomes.com
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 16, fontWeight: 800, fontFamily: 'monospace' }}>
                  {selectedInvoice.invoice_number}
                </div>
                <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
                  Issued: {dateShort(selectedInvoice.created_at)}
                </div>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                  Due: {selectedInvoice.due_date ? dateShort(selectedInvoice.due_date) : 'Upon Receipt'}
                </div>
              </div>
            </div>

            {/* Bill To Info Box */}
            <div
              style={{
                background: '#faf9fd',
                border: '1px solid var(--line)',
                padding: '16px 18px',
                borderRadius: 12,
                marginBottom: 20
              }}
            >
              <div style={{ fontSize: 11, textTransform: 'uppercase', color: 'var(--muted)', fontWeight: 800, letterSpacing: '0.05em' }}>
                Billed To
              </div>
              <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--ink)', marginTop: 4 }}>
                {selectedInvoice.organization_name}
              </div>
              <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                Tenant Account ID #{selectedInvoice.tenant_id} • Service Period:{' '}
                {selectedInvoice.period_start ? dateShort(selectedInvoice.period_start) : '—'} &rarr;{' '}
                {selectedInvoice.period_end ? dateShort(selectedInvoice.period_end) : '—'}
              </div>
            </div>

            {/* Line items table */}
            <div style={{ marginBottom: 20 }}>
              <div className="table-wrap" style={{ border: '1px solid var(--line)', borderRadius: 12 }}>
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Line Item Description</th>
                      <th style={{ textAlign: 'right' }}>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(() => {
                      let items = [];
                      try {
                        items =
                          typeof selectedInvoice.line_items === 'string'
                            ? JSON.parse(selectedInvoice.line_items)
                            : selectedInvoice.line_items || [];
                      } catch {
                        items = [{ description: 'Platform Services', amount: selectedInvoice.amount }];
                      }
                      if (!items.length) {
                        items = [{ description: 'Platform Services', amount: selectedInvoice.amount }];
                      }
                      return items.map((item, idx) => (
                        <tr key={idx}>
                          <td style={{ fontWeight: 600 }}>{item.description}</td>
                          <td style={{ textAlign: 'right', fontWeight: 700 }}>
                            {money(item.amount || selectedInvoice.amount)}
                          </td>
                        </tr>
                      ));
                    })()}
                  </tbody>
                  <tfoot>
                    <tr style={{ background: '#faf9fd', borderTop: '2px solid var(--line)' }}>
                      <td style={{ fontWeight: 800, fontSize: 15 }}>Total Invoice Amount</td>
                      <td style={{ textAlign: 'right', fontWeight: 900, fontSize: 18, color: 'var(--purple)' }}>
                        {money(selectedInvoice.amount)} {selectedInvoice.currency || 'USD'}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* Payment Status Banner */}
            <div
              style={{
                padding: '14px 18px',
                borderRadius: 12,
                background: selectedInvoice.status === 'paid' ? '#e4f9ec' : '#fff1e5',
                border: `1px solid ${selectedInvoice.status === 'paid' ? '#bbf7d0' : '#fed7aa'}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 12
              }}
            >
              <div>
                <div
                  style={{
                    fontWeight: 800,
                    color: selectedInvoice.status === 'paid' ? '#16a34a' : '#d97706',
                    fontSize: 13,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6
                  }}
                >
                  <Icon name={selectedInvoice.status === 'paid' ? 'checkCircle' : 'clock'} size={16} />
                  Status: {selectedInvoice.status.toUpperCase()}
                </div>
                {selectedInvoice.paid_at && (
                  <div style={{ fontSize: 12, color: '#16a34a', marginTop: 4 }}>
                    Settled on {dateShort(selectedInvoice.paid_at)} via {selectedInvoice.payment_method || 'Automatic charge'}
                  </div>
                )}
                {selectedInvoice.notes && (
                  <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
                    Note: {selectedInvoice.notes}
                  </div>
                )}
              </div>

              {selectedInvoice.status !== 'paid' && (
                <Button
                  variant="primary"
                  size="sm"
                  icon="check"
                  onClick={() => {
                    setShowDetailModal(false);
                    setPayingInvoice(selectedInvoice);
                    setPaymentMethod('Credit Card (Stripe)');
                    setPaymentNotes('');
                    setShowPaidModal(true);
                  }}
                >
                  Record Payment
                </Button>
              )}
            </div>

            <div className="modal-foot">
              <Button variant="outline" onClick={() => setShowDetailModal(false)}>
                Close
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* ── Modal: Settle / Mark As Paid ── */}
      {showPaidModal && payingInvoice && (
        <Modal
          title={`Settle Invoice: ${payingInvoice.invoice_number}`}
          onClose={() => setShowPaidModal(false)}
        >
          <div>
            <p style={{ fontSize: 13.5, color: 'var(--muted)', marginBottom: 16 }}>
              Recording settlement for <strong style={{ color: 'var(--ink)' }}>{payingInvoice.organization_name}</strong> in the amount of{' '}
              <strong style={{ color: 'var(--purple)', fontSize: 16 }}>{money(payingInvoice.amount)}</strong>.
            </p>

            <div className="form-grid mb-16">
              <div className="field full">
                <label>Payment Method</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                >
                  <option value="Credit Card (Stripe)">Credit Card (Stripe)</option>
                  <option value="ACH / Bank Wire">ACH / Bank Wire Transfer</option>
                  <option value="Direct Debit">Direct Debit</option>
                  <option value="Check / Manual Settlement">Check / Manual Settlement</option>
                  <option value="Platform Credit">Platform Credit / Waiver</option>
                </select>
              </div>

              <div className="field full">
                <label>Internal Audit Reference / Transaction ID</label>
                <textarea
                  rows={2}
                  placeholder="Transaction reference ID, wire confirmation number, or settlement note…"
                  value={paymentNotes}
                  onChange={(e) => setPaymentNotes(e.target.value)}
                />
              </div>
            </div>

            <div className="modal-foot">
              <Button variant="outline" onClick={() => setShowPaidModal(false)}>
                Cancel
              </Button>
              <Button variant="primary" onClick={handleMarkAsPaid} disabled={submitting}>
                {submitting ? 'Confirming…' : 'Confirm Settlement'}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* ── Modal: Create SaaS Invoice ── */}
      {showCreateModal && (
        <Modal title="Issue SaaS Platform Invoice" size="lg" onClose={() => setShowCreateModal(false)}>
          <form onSubmit={handleCreateInvoice}>
            {actionError && (
              <div style={{ marginBottom: 16, padding: '10px 14px', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 10, color: '#991b1b', fontSize: 13, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Icon name="alertTriangle" size={16} />
                <span>{actionError}</span>
              </div>
            )}

            <div className="form-grid mb-16">
              <div className="field">
                <label>Tenant Brokerage Agency *</label>
                <select
                  required
                  value={createForm.tenant_id}
                  onChange={(e) => setCreateForm({ ...createForm, tenant_id: e.target.value })}
                >
                  <option value="">Select target brokerage…</option>
                  {organizations.map((org) => (
                    <option key={org.id} value={org.id}>
                      {org.name} ({org.slug}) — {org.plan_name || 'Standard'}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>Initial Invoice Status</label>
                <select
                  value={createForm.status}
                  onChange={(e) => setCreateForm({ ...createForm, status: e.target.value })}
                >
                  <option value="unpaid">Unpaid / Issued</option>
                  <option value="paid">Pre-paid / Paid</option>
                </select>
              </div>

              <div className="field">
                <label>Period Start Date</label>
                <input
                  type="date"
                  value={createForm.period_start}
                  onChange={(e) => setCreateForm({ ...createForm, period_start: e.target.value })}
                />
              </div>

              <div className="field">
                <label>Period End Date</label>
                <input
                  type="date"
                  value={createForm.period_end}
                  onChange={(e) => setCreateForm({ ...createForm, period_end: e.target.value })}
                />
              </div>

              <div className="field">
                <label>Due Date *</label>
                <input
                  type="date"
                  required
                  value={createForm.due_date}
                  onChange={(e) => setCreateForm({ ...createForm, due_date: e.target.value })}
                />
              </div>

              <div className="field">
                <label>Total Invoice Amount ($) *</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  placeholder="299.00"
                  value={createForm.amount}
                  onChange={(e) => setCreateForm({ ...createForm, amount: e.target.value })}
                />
              </div>
            </div>

            {/* Line items section */}
            <div style={{ marginBottom: 18, background: '#faf9fd', border: '1px solid var(--line)', padding: 16, borderRadius: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <span style={{ fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--muted)' }}>
                  Line Item Breakdown
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  icon="plus"
                  onClick={addLineItem}
                >
                  Add Item
                </Button>
              </div>

              {createForm.line_items.map((item, idx) => (
                <div key={idx} style={{ display: 'grid', gridTemplateColumns: '3fr 1fr auto', gap: 10, marginBottom: 8, alignItems: 'center' }}>
                  <input
                    type="text"
                    placeholder="Description (e.g. Monthly Pro Plan)"
                    value={item.description}
                    onChange={(e) => updateLineItem(idx, 'description', e.target.value)}
                  />
                  <input
                    type="number"
                    step="0.01"
                    placeholder="Amount"
                    value={item.amount}
                    onChange={(e) => updateLineItem(idx, 'amount', e.target.value)}
                  />
                  {createForm.line_items.length > 1 && (
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => removeLineItem(idx)}
                      style={{ color: 'var(--red)' }}
                      title="Remove line item"
                    >
                      <Icon name="trash" size={15} />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="field full mb-16">
              <label>Customer Facing Memo / Notes</label>
              <textarea
                rows={2}
                placeholder="Optional customer-facing invoice notes or wire transfer instructions…"
                value={createForm.notes}
                onChange={(e) => setCreateForm({ ...createForm, notes: e.target.value })}
              />
            </div>

            <div className="modal-foot">
              <Button type="button" variant="outline" onClick={() => setShowCreateModal(false)} disabled={submitting}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={submitting}>
                {submitting ? 'Generating…' : 'Generate & Issue Invoice'}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </Layout>
  );
}
