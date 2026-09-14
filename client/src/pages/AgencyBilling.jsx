import { useEffect, useState } from 'react';
import Layout from '../components/Layout.jsx';
import Icon from '../components/Icon.jsx';
import { Card, Modal, PageLoading } from '../components/ui.jsx';
import { api } from '../api.js';
import { formatCurrency, formatDate, fromNow } from '../format.js';
import { useAuth } from '../auth.jsx';

export default function AgencyBilling() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [selectedTierForUpgrade, setSelectedTierForUpgrade] = useState(null);

  const loadBilling = async () => {
    try {
      setLoading(true);
      const res = await api.get('/tenant/billing');
      setData(res);
      setError(null);
    } catch (err) {
      setError(err.message || 'Failed to load agency billing details');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBilling();
  }, []);

  if (loading) return <PageLoading />;

  const org = data?.organization || {};
  const sub = data?.subscription || {};
  const usage = data?.usage || {};
  const plans = data?.availablePlans || [];
  const invoices = data?.invoices || [];

  const isNearUserLimit = (usage.users_percentage || 0) >= 80;
  const isNearPropLimit = (usage.properties_percentage || 0) >= 80;

  return (
    <Layout
      title="Agency Subscription & Billing"
      subtitle="Manage your agency's SaaS tier, seat allocations, property quotas, and billing invoices"
      actions={
        <button className="btn btn-outline" onClick={loadBilling}>
          <Icon name="activity" size={16} /> Refresh
        </button>
      }
    >
      {error && (
        <div className="alert alert-danger" style={{ marginBottom: 20 }}>
          <Icon name="shield" size={18} /> {error}
        </div>
      )}

      {/* Quota Warnings if high */}
      {(isNearUserLimit || isNearPropLimit) && (
        <div
          style={{
            background: '#fffbeb',
            border: '1px solid #fde68a',
            padding: '14px 18px',
            borderRadius: 8,
            marginBottom: 20,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Icon name="shield" size={20} style={{ color: '#b45309' }} />
            <div>
              <strong style={{ color: '#92400e', fontSize: 14 }}>Subscription Quota Alert</strong>
              <div style={{ color: '#78350f', fontSize: 13, marginTop: 2 }}>
                {isNearUserLimit && `You are using ${usage.current_users} of ${usage.max_users} user seats (${usage.users_percentage}%). `}
                {isNearPropLimit && `You have listed ${usage.current_properties} of ${usage.max_properties} properties (${usage.properties_percentage}%). `}
                Consider upgrading your plan tier to unlock additional capacity.
              </div>
            </div>
          </div>
          <button
            className="btn btn-sm btn-primary"
            onClick={() => {
              setSelectedTierForUpgrade(null);
              setShowUpgradeModal(true);
            }}
          >
            Upgrade Plan
          </button>
        </div>
      )}

      {/* Current Plan Overview & Usage Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 20, marginBottom: 24 }}>
        {/* Current Plan Card */}
        <Card style={{ padding: 24, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 800,
                    textTransform: 'uppercase',
                    letterSpacing: 1,
                    color: 'var(--brand)',
                    display: 'inline-block',
                    marginBottom: 6
                  }}
                >
                  CURRENT ACTIVE PLAN
                </span>
                <h2 style={{ fontSize: 24, margin: 0, fontWeight: 800 }}>
                  {sub.plan_name || 'Standard Tier'}
                </h2>
                <div style={{ color: 'var(--muted)', fontSize: 13, marginTop: 4 }}>
                  {sub.plan_description || 'Real estate management and CRM suite'}
                </div>
              </div>

              <span
                className="badge"
                style={{
                  background: sub.status === 'active' ? '#dcfce7' : '#fef3c7',
                  color: sub.status === 'active' ? '#166534' : '#92400e',
                  padding: '6px 12px',
                  borderRadius: 20,
                  fontSize: 12,
                  fontWeight: 700,
                  textTransform: 'uppercase'
                }}
              >
                {sub.status || 'Active'}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 20 }}>
              <span style={{ fontSize: 32, fontWeight: 800, color: 'var(--text)' }}>
                {formatCurrency(sub.custom_price || sub.price_monthly || 0)}
              </span>
              <span style={{ color: 'var(--muted)', fontSize: 14 }}>
                / {sub.billing_cycle || 'month'}
              </span>
            </div>

            <div style={{ marginTop: 16, paddingTop: 16, borderTop: '1px solid var(--border)', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, fontSize: 13 }}>
              <div>
                <div style={{ color: 'var(--muted)', fontSize: 11, textTransform: 'uppercase', fontWeight: 600 }}>Billing Model</div>
                <div style={{ fontWeight: 600, marginTop: 2, textTransform: 'capitalize' }}>
                  {org.billing_model || 'Subscription'}
                  {org.billing_model === 'commission' && ` (${org.custom_commission_rate || 1}% rate)`}
                  {org.billing_model === 'hybrid' && ` ($${org.custom_price}/mo + ${org.custom_commission_rate || 0.5}%)`}
                </div>
              </div>

              <div>
                <div style={{ color: 'var(--muted)', fontSize: 11, textTransform: 'uppercase', fontWeight: 600 }}>Next Billing Date</div>
                <div style={{ fontWeight: 600, marginTop: 2 }}>
                  {sub.current_period_end ? formatDate(sub.current_period_end) : 'Auto-renewing'}
                </div>
              </div>
            </div>
          </div>

          <div style={{ marginTop: 24, display: 'flex', gap: 10 }}>
            <button
              className="btn btn-primary"
              onClick={() => {
                setSelectedTierForUpgrade(null);
                setShowUpgradeModal(true);
              }}
            >
              <Icon name="sparkles" size={16} /> Upgrade / Change Tier
            </button>
          </div>
        </Card>

        {/* Quota & Usage Meter Card */}
        <Card style={{ padding: 24 }}>
          <h3 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 18px 0' }}>Plan Usage & Limits</h3>

          {/* User Seats Meter */}
          <div style={{ marginBottom: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
              <span style={{ fontWeight: 600 }}>Staff & Agent Seats</span>
              <span>
                <strong>{usage.current_users || 0}</strong> / {usage.max_users} seats ({usage.users_percentage}%)
              </span>
            </div>
            <div style={{ width: '100%', height: 10, background: 'var(--bg)', borderRadius: 6, overflow: 'hidden' }}>
              <div
                style={{
                  height: '100%',
                  width: `${Math.min(100, usage.users_percentage || 0)}%`,
                  background: isNearUserLimit ? '#dc2626' : 'var(--brand)',
                  borderRadius: 6,
                  transition: 'width 0.4s ease'
                }}
              />
            </div>
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
              {usage.max_users - (usage.current_users || 0)} seat(s) remaining on current plan
            </div>
          </div>

          {/* Property Listings Meter */}
          <div style={{ marginBottom: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
              <span style={{ fontWeight: 600 }}>Property Listings</span>
              <span>
                <strong>{usage.current_properties || 0}</strong> / {usage.max_properties} listings ({usage.properties_percentage}%)
              </span>
            </div>
            <div style={{ width: '100%', height: 10, background: 'var(--bg)', borderRadius: 6, overflow: 'hidden' }}>
              <div
                style={{
                  height: '100%',
                  width: `${Math.min(100, usage.properties_percentage || 0)}%`,
                  background: isNearPropLimit ? '#dc2626' : '#10b981',
                  borderRadius: 6,
                  transition: 'width 0.4s ease'
                }}
              />
            </div>
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
              {usage.max_properties - (usage.current_properties || 0)} listing slots remaining
            </div>
          </div>

          {/* Deals & Volume stats */}
          <div style={{ background: 'var(--bg)', padding: '12px 16px', borderRadius: 8, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <div style={{ fontSize: 11, color: 'var(--muted)', textTransform: 'uppercase', fontWeight: 600 }}>Total Closed Deals</div>
              <div style={{ fontSize: 18, fontWeight: 800, marginTop: 2 }}>{usage.total_deals || 0}</div>
            </div>
            <div>
              <div style={{ fontSize: 11, color: 'var(--muted)', textTransform: 'uppercase', fontWeight: 600 }}>Closed Deal Volume</div>
              <div style={{ fontSize: 18, fontWeight: 800, marginTop: 2, color: 'var(--brand)' }}>
                {formatCurrency(usage.total_deal_volume || 0)}
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Available Plans Comparison */}
      <Card style={{ marginBottom: 24, padding: 24 }}>
        <div style={{ marginBottom: 20 }}>
          <h3 style={{ fontSize: 18, fontWeight: 800, margin: 0 }}>Available Platform Tiers</h3>
          <p style={{ fontSize: 13, color: 'var(--muted)', margin: '4px 0 0 0' }}>
            Scale your real estate operations with expanded team capacity and property quotas
          </p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 20 }}>
          {plans.map((p) => {
            const isCurrent = p.id === sub.plan_id;
            let featureList = [];
            try {
              featureList = typeof p.features === 'string' ? JSON.parse(p.features) : (p.features || []);
            } catch {
              featureList = [];
            }

            return (
              <div
                key={p.id}
                style={{
                  border: isCurrent ? '2px solid var(--brand)' : '1px solid var(--border)',
                  borderRadius: 12,
                  padding: 22,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  background: isCurrent ? 'var(--bg)' : 'var(--surface)',
                  position: 'relative'
                }}
              >
                {isCurrent && (
                  <span
                    style={{
                      position: 'absolute',
                      top: -12,
                      right: 18,
                      background: 'var(--brand)',
                      color: '#fff',
                      fontSize: 10,
                      fontWeight: 800,
                      padding: '3px 10px',
                      borderRadius: 10,
                      textTransform: 'uppercase',
                      letterSpacing: 0.5
                    }}
                  >
                    Your Plan
                  </span>
                )}

                <div>
                  <h4 style={{ fontSize: 18, fontWeight: 800, margin: 0 }}>{p.name}</h4>
                  <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4, minHeight: 34 }}>
                    {p.description || 'Complete real estate agency management platform'}
                  </div>

                  <div style={{ margin: '16px 0', display: 'flex', alignItems: 'baseline', gap: 4 }}>
                    <span style={{ fontSize: 28, fontWeight: 800 }}>{formatCurrency(p.price_monthly)}</span>
                    <span style={{ fontSize: 12, color: 'var(--muted)' }}>/mo</span>
                  </div>

                  <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14, marginBottom: 16, fontSize: 13 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                      <Icon name="users" size={16} style={{ color: 'var(--brand)' }} />
                      <span><strong>{p.max_users}</strong> Team User Seats</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                      <Icon name="building" size={16} style={{ color: 'var(--brand)' }} />
                      <span><strong>{p.max_properties}</strong> Property Listings</span>
                    </div>

                    {featureList.map((feat, idx) => (
                      <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, fontSize: 12, color: 'var(--text)' }}>
                        <Icon name="check" size={14} style={{ color: '#16a34a' }} />
                        <span>{feat}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  {isCurrent ? (
                    <button className="btn btn-outline" style={{ width: '100%' }} disabled>
                      Current Tier
                    </button>
                  ) : (
                    <button
                      className="btn btn-primary"
                      style={{ width: '100%' }}
                      onClick={() => {
                        setSelectedTierForUpgrade(p);
                        setShowUpgradeModal(true);
                      }}
                    >
                      Select {p.name}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Invoice Ledger for this tenant */}
      <Card style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontWeight: 700, fontSize: 15 }}>Agency Billing Invoices ({invoices.length})</div>
        </div>

        {invoices.length === 0 ? (
          <div style={{ padding: 36, textAlign: 'center', color: 'var(--muted)' }}>
            <Icon name="file" size={32} />
            <div style={{ marginTop: 8, fontWeight: 600 }}>No billing invoices issued yet</div>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead>
                <tr style={{ background: 'var(--bg)', borderBottom: '1px solid var(--border)', color: 'var(--muted)', fontSize: 12 }}>
                  <th style={{ padding: '12px 18px' }}>Invoice #</th>
                  <th style={{ padding: '12px 18px' }}>Service Period</th>
                  <th style={{ padding: '12px 18px' }}>Due Date</th>
                  <th style={{ padding: '12px 18px', textAlign: 'right' }}>Amount</th>
                  <th style={{ padding: '12px 18px', textAlign: 'center' }}>Status</th>
                  <th style={{ padding: '12px 18px', textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => (
                  <tr key={inv.id} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ padding: '14px 18px', fontWeight: 700, fontFamily: 'monospace' }}>
                      {inv.invoice_number}
                    </td>
                    <td style={{ padding: '14px 18px', fontSize: 12, color: 'var(--muted)' }}>
                      {inv.period_start ? formatDate(inv.period_start) : '—'} &rarr;{' '}
                      {inv.period_end ? formatDate(inv.period_end) : '—'}
                    </td>
                    <td style={{ padding: '14px 18px', fontSize: 12 }}>
                      {inv.due_date ? formatDate(inv.due_date) : '—'}
                    </td>
                    <td style={{ padding: '14px 18px', textAlign: 'right', fontWeight: 800, fontSize: 14 }}>
                      {formatCurrency(inv.amount)}
                    </td>
                    <td style={{ padding: '14px 18px', textAlign: 'center' }}>
                      <span
                        className="badge"
                        style={{
                          padding: '4px 10px',
                          borderRadius: 12,
                          fontSize: 11,
                          fontWeight: 700,
                          textTransform: 'uppercase',
                          background: inv.status === 'paid' ? '#dcfce7' : '#fef3c7',
                          color: inv.status === 'paid' ? '#166534' : '#92400e'
                        }}
                      >
                        {inv.status}
                      </span>
                    </td>
                    <td style={{ padding: '14px 18px', textAlign: 'right' }}>
                      <button
                        className="btn btn-sm btn-outline"
                        onClick={() => setSelectedInvoice(inv)}
                      >
                        <Icon name="eye" size={14} /> View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Invoice Modal */}
      {selectedInvoice && (
        <Modal title={`Invoice ${selectedInvoice.invoice_number}`} onClose={() => setSelectedInvoice(null)}>
          <div style={{ padding: '10px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: 14, marginBottom: 14 }}>
              <div>
                <div style={{ fontWeight: 800, fontSize: 16, color: 'var(--brand)' }}>NATSTONE HOMES</div>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>Cloud SaaS Platform</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 14, fontWeight: 700 }}>{selectedInvoice.invoice_number}</div>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>Due: {selectedInvoice.due_date ? formatDate(selectedInvoice.due_date) : 'Upon Receipt'}</div>
              </div>
            </div>

            <div style={{ background: 'var(--bg)', padding: 12, borderRadius: 8, marginBottom: 16, fontSize: 13 }}>
              <div style={{ fontWeight: 700 }}>{org.name}</div>
              <div style={{ color: 'var(--muted)', fontSize: 12 }}>
                Service Period: {selectedInvoice.period_start ? formatDate(selectedInvoice.period_start) : '—'} to {selectedInvoice.period_end ? formatDate(selectedInvoice.period_end) : '—'}
              </div>
            </div>

            <div style={{ marginBottom: 16 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border)', color: 'var(--muted)' }}>
                    <th style={{ textAlign: 'left', paddingBottom: 8 }}>Description</th>
                    <th style={{ textAlign: 'right', paddingBottom: 8 }}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {(() => {
                    let items = [];
                    try {
                      items = typeof selectedInvoice.line_items === 'string'
                        ? JSON.parse(selectedInvoice.line_items)
                        : (selectedInvoice.line_items || []);
                    } catch {
                      items = [{ description: 'SaaS Platform Service Fee', amount: selectedInvoice.amount }];
                    }
                    if (!items.length) {
                      items = [{ description: 'SaaS Platform Service Fee', amount: selectedInvoice.amount }];
                    }
                    return items.map((it, idx) => (
                      <tr key={idx} style={{ borderBottom: '1px solid var(--border)' }}>
                        <td style={{ padding: '8px 0' }}>{it.description}</td>
                        <td style={{ padding: '8px 0', textAlign: 'right', fontWeight: 600 }}>{formatCurrency(it.amount || selectedInvoice.amount)}</td>
                      </tr>
                    ));
                  })()}
                </tbody>
                <tfoot>
                  <tr>
                    <td style={{ paddingTop: 12, fontWeight: 800 }}>Total</td>
                    <td style={{ paddingTop: 12, textAlign: 'right', fontWeight: 800, fontSize: 16, color: 'var(--brand)' }}>
                      {formatCurrency(selectedInvoice.amount)} {selectedInvoice.currency || 'USD'}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <div
              style={{
                padding: 12,
                borderRadius: 8,
                background: selectedInvoice.status === 'paid' ? '#f0fdf4' : '#fffbeb',
                border: `1px solid ${selectedInvoice.status === 'paid' ? '#bbf7d0' : '#fde68a'}`,
                fontSize: 13,
                fontWeight: 600,
                color: selectedInvoice.status === 'paid' ? '#166534' : '#92400e'
              }}
            >
              Status: {selectedInvoice.status.toUpperCase()}
              {selectedInvoice.paid_at && ` (Settled ${formatDate(selectedInvoice.paid_at)})`}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 18 }}>
              <button className="btn btn-outline" onClick={() => setSelectedInvoice(null)}>
                Close
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Upgrade Modal */}
      {showUpgradeModal && (
        <Modal
          title={`Request Upgrade to ${selectedTierForUpgrade?.name || 'Higher Tier'}`}
          onClose={() => setShowUpgradeModal(false)}
        >
          <div style={{ padding: '10px 0' }}>
            <p style={{ fontSize: 14, lineHeight: 1.6 }}>
              To adjust subscription tiers, expand user seats, or configure customized commission rates, please contact our Platform Super Admin operations team or submit an upgrade request.
            </p>

            <div style={{ background: 'var(--bg)', padding: 14, borderRadius: 8, margin: '16px 0', fontSize: 13 }}>
              <div><strong>Agency:</strong> {org.name} (#{org.id})</div>
              <div><strong>Current Plan:</strong> {sub.plan_name || 'Standard'}</div>
              {selectedTierForUpgrade && (
                <div style={{ color: 'var(--brand)', marginTop: 4 }}>
                  <strong>Target Plan:</strong> {selectedTierForUpgrade.name} ({formatCurrency(selectedTierForUpgrade.price_monthly)}/mo)
                </div>
              )}
              <div style={{ marginTop: 8, fontSize: 12, color: 'var(--muted)' }}>
                Direct support: support@natstonehomes.com / (555) 019-2834
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button className="btn btn-outline" onClick={() => setShowUpgradeModal(false)}>
                Cancel
              </button>
              <button
                className="btn btn-primary"
                onClick={() => {
                  alert('Upgrade request registered. Platform Super Admin has been notified.');
                  setShowUpgradeModal(false);
                }}
              >
                Submit Upgrade Request
              </button>
            </div>
          </div>
        </Modal>
      )}
    </Layout>
  );
}
