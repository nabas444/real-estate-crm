import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Layout from '../../components/Layout.jsx';
import Icon from '../../components/Icon.jsx';
import { Card, CardHead, StatCard, Badge, Button, PageLoading } from '../../components/ui.jsx';
import { api } from '../../api.js';
import { money, num, fromNow } from '../../format.js';

export default function PlatformDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const navigate = useNavigate();

  const loadMetrics = async () => {
    try {
      setLoading(true);
      const res = await api.get('/platform/dashboard');
      setData(res);
      setError(null);
    } catch (err) {
      setError(err.message || 'Failed to load platform dashboard');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMetrics();
  }, []);

  if (loading) return <PageLoading />;

  const counts = data?.counts || {};
  const planBreakdown = data?.planBreakdown || [];
  const billingBreakdown = data?.billingBreakdown || [];
  const recentAgencies = data?.recentAgencies || [];
  const recentInvoices = data?.recentInvoices || [];
  const recentActivities = data?.recentActivities || [];

  return (
    <Layout
      title="Platform Overview"
      subtitle="NATSTONE HOMES • Executive SaaS telemetry, multi-tenant fleet operations & platform health"
      actions={
        <div style={{ display: 'flex', gap: 10 }}>
          <Button variant="ghost" icon="refreshCw" onClick={loadMetrics}>
            Refresh
          </Button>
          <Button variant="primary" icon="plus" onClick={() => navigate('/admin/organizations?action=new')}>
            Provision Agency
          </Button>
        </div>
      }
    >
      {error && (
        <div className="card" style={{ marginBottom: 20, background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', display: 'flex', alignItems: 'center', gap: 10 }}>
          <Icon name="shield" size={18} /> {error}
        </div>
      )}

      {/* ── High-Level SaaS Financial & Growth KPIs ── */}
      <div className="stat-grid mb-16">
        <StatCard
          icon="dollar"
          tone="purple"
          label="Monthly Recurring Revenue"
          value={money(counts.mrr || 0)}
          delta={`ARR: ${money(counts.arr || 0, { compact: true })}`}
          deltaDir="up"
        />

        <StatCard
          icon="building"
          tone="teal"
          label="Tenant Agencies"
          value={num(counts.total_agencies || 0)}
          delta={`${num(counts.active_agencies || 0)} active`}
          deltaDir="up"
        />

        <StatCard
          icon="users"
          tone="blue"
          label="Platform Active Users"
          value={num(counts.total_users || 0)}
          delta="Across all agencies"
        />

        <StatCard
          icon="briefcase"
          tone="orange"
          label="Portfolio Listings"
          value={`${num(counts.total_properties || 0)} units`}
          delta={`Vol: ${money(counts.total_deal_volume || 0, { compact: true })}`}
          deltaDir="up"
        />
      </div>

      {/* ── Platform Status Strip ── */}
      <div
        style={{
          display: 'flex',
          gap: 12,
          flexWrap: 'wrap',
          marginBottom: 20,
          padding: '12px 18px',
          background: '#ffffff',
          borderRadius: 16,
          border: '1px solid var(--line)',
          alignItems: 'center',
          boxShadow: 'var(--shadow)',
        }}
      >
        <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--muted)', letterSpacing: '0.04em' }}>
          PLATFORM FLEET:
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#ecfdf5', color: '#047857', padding: '4px 12px', borderRadius: 20, fontSize: 12, fontWeight: 700 }}>
          <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#10b981' }} />
          {num(counts.active_agencies || 0)} Active Agencies
        </span>
        {Number(counts.trial_agencies || 0) > 0 && (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#fffbeb', color: '#b45309', padding: '4px 12px', borderRadius: 20, fontSize: 12, fontWeight: 700 }}>
            ● {num(counts.trial_agencies)} In Trial Period
          </span>
        )}
        {Number(counts.suspended_agencies || 0) > 0 && (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#fef2f2', color: '#dc2626', padding: '4px 12px', borderRadius: 20, fontSize: 12, fontWeight: 700 }}>
            ● {num(counts.suspended_agencies)} Suspended
          </span>
        )}
        <span style={{ height: 16, width: 1, background: 'var(--line)', margin: '0 4px' }} />
        <span style={{ fontSize: 12, color: '#16a34a', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <Icon name="shield" size={14} /> 99.99% Multi-Tenant Cloud Uptime
        </span>
      </div>

      {/* ── Plan Subscriptions & Billing Models Row ── */}
      <div className="grid mb-20 responsive-two-col">
        <Card>
          <CardHead
            title="SaaS Subscriptions by Plan Tier"
            sub="Agency distribution across active platform service tiers"
          >
            <Button size="sm" variant="ghost" onClick={() => navigate('/admin/plans')}>
              Manage Plans →
            </Button>
          </CardHead>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 14 }}>
            {planBreakdown.map((p) => (
              <div
                key={p.code}
                style={{
                  padding: '16px 14px',
                  borderRadius: 16,
                  border: '1px solid var(--line)',
                  background: 'var(--bg)',
                  textAlign: 'center',
                  transition: 'transform 0.15s ease',
                }}
              >
                <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  {p.plan_name}
                </div>
                <div style={{ fontSize: 24, fontWeight: 800, margin: '6px 0', color: 'var(--ink)' }}>
                  {num(p.tenant_count)}{' '}
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted)' }}>orgs</span>
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--purple)', fontWeight: 800 }}>
                  {money(p.plan_mrr || 0)}/mo
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <CardHead
            title="Tenant Billing Framework"
            sub="Breakdown of agency monetization agreements"
          />

          <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 16 }}>
            {billingBreakdown.map((b) => (
              <div
                key={b.billing_model}
                style={{
                  flex: 1,
                  padding: '14px 12px',
                  borderRadius: 14,
                  border: '1px solid var(--line)',
                  background: 'var(--bg)',
                  textAlign: 'center',
                }}
              >
                <div style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--muted)', textTransform: 'capitalize' }}>
                  {b.billing_model}
                </div>
                <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--ink)', marginTop: 4 }}>
                  {num(b.count)}{' '}
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--muted)' }}>agencies</span>
                </div>
              </div>
            ))}
          </div>
          <p style={{ fontSize: 12.5, color: 'var(--muted)', margin: 0, lineHeight: 1.6, fontWeight: 500 }}>
            Configured with isolated workspace encryption, custom seat overrides, and commission tracking on qualifying closed deals.
          </p>
        </Card>
      </div>

      {/* ── Registered Tenant Agencies Table ── */}
      <Card style={{ marginBottom: 20 }}>
        <CardHead
          title="Tenant Agencies & Organizations"
          sub="Live multi-tenant instances currently active on the platform"
        >
          <Button size="sm" variant="ghost" onClick={() => navigate('/admin/organizations')}>
            View All Agencies →
          </Button>
        </CardHead>

        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Agency Workspace</th>
                <th>Location</th>
                <th>Service Plan</th>
                <th>Billing Model</th>
                <th>Users</th>
                <th>Listings</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {recentAgencies.map((agency) => (
                <tr key={agency.id} onClick={() => navigate(`/admin/organizations?id=${agency.id}`)}>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <div
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: 10,
                          background: 'linear-gradient(135deg, var(--purple-2), var(--purple-dark))',
                          color: '#fff',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 800,
                          fontSize: 14,
                          boxShadow: '0 4px 10px rgba(110, 76, 240, 0.25)',
                        }}
                      >
                        {agency.name.charAt(0)}
                      </div>
                      <div>
                        <div className="cell-title">{agency.name}</div>
                        <div className="cell-sub">slug: {agency.slug}</div>
                      </div>
                    </div>
                  </td>
                  <td>{agency.city || '—'}</td>
                  <td>
                    <span className="badge pending">{agency.plan_name || 'Professional'}</span>
                  </td>
                  <td>
                    <span style={{ textTransform: 'capitalize', fontSize: 12.5, fontWeight: 700 }}>
                      {agency.billing_model}
                    </span>
                  </td>
                  <td>{num(agency.user_count || 0)}</td>
                  <td>{num(agency.property_count || 0)}</td>
                  <td>
                    <Badge status={agency.status}>{agency.status}</Badge>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate(`/admin/organizations?id=${agency.id}`);
                      }}
                    >
                      Manage
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* ── Recent SaaS Invoices & Platform Activity ── */}
      <div className="grid responsive-two-col">
        <Card>
          <CardHead
            title="Recent Platform Invoices"
            sub="Latest SaaS billing statements and settlements"
          >
            <Button size="sm" variant="ghost" onClick={() => navigate('/admin/invoices')}>
              View Invoices →
            </Button>
          </CardHead>

          {recentInvoices.length === 0 ? (
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>
              No platform invoices generated yet
            </div>
          ) : (
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th>Agency</th>
                    <th>Amount</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {recentInvoices.map((inv) => (
                    <tr key={inv.id} onClick={() => navigate('/admin/invoices')}>
                      <td style={{ fontWeight: 800 }}>{inv.invoice_number}</td>
                      <td>{inv.tenant_name}</td>
                      <td style={{ fontWeight: 800, color: 'var(--ink)' }}>{money(inv.amount)}</td>
                      <td>
                        <Badge status={inv.status}>{inv.status}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card>
          <CardHead
            title="Global Security & Audit Stream"
            sub="Recent administrative and tenant activities"
          >
            <Button size="sm" variant="ghost" onClick={() => navigate('/admin/audit-logs')}>
              Full Logs →
            </Button>
          </CardHead>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {recentActivities.slice(0, 6).map((act) => (
              <div
                key={act.id}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  padding: '8px 0',
                  borderBottom: '1px solid var(--line)',
                  gap: 12,
                }}
              >
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink)' }}>
                    {act.description || `${act.action} on ${act.entity_type}`}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>
                    {act.tenant_name ? <strong style={{ color: 'var(--purple)' }}>{act.tenant_name} • </strong> : ''}
                    {act.user_name || 'System Operator'}
                  </div>
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--muted)', whiteSpace: 'nowrap', fontWeight: 600 }}>
                  {fromNow(act.created_at)}
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </Layout>
  );
}
