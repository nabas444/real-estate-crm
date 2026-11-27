import { useEffect, useState, useCallback } from 'react';
import Layout from '../../components/Layout.jsx';
import { Button, Card, CardHead, Badge, PageLoading, StatCard, EmptyState } from '../../components/ui.jsx';
import Icon from '../../components/Icon.jsx';
import { api } from '../../api.js';
import { useAuth, can } from '../../auth.jsx';
import { useToast } from '../../components/Toast.jsx';
import { money, num, label as fmtLabel } from '../../format.js';

export default function CarReports() {
  const { user } = useAuth();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState(null);
  const [aging, setAging] = useState([]);
  const [margins, setMargins] = useState([]);
  const [funnel, setFunnel] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [sumRes, agingRes, marginsRes, funnelRes] = await Promise.all([
        api.get('/vehicles/reports/summary').catch(() => null),
        api.get('/vehicles/reports/aging').catch(() => []),
        api.get('/vehicles/reports/margins').catch(() => []),
        api.get('/vehicles/reports/funnel').catch(() => null),
      ]);

      setSummary(sumRes);
      setAging(Array.isArray(agingRes) ? agingRes : []);
      setMargins(Array.isArray(marginsRes) ? marginsRes : []);
      setFunnel(funnelRes);
    } catch (err) {
      toast.error(err.message || 'Failed to load reports');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (loading) return <PageLoading />;

  return (
    <Layout title="Vehicles Analytics & Profitability Reports">
      {/* KPI Cards */}
      <div className="stat-grid" style={{ marginBottom: 20 }}>
        <StatCard
          icon="car"
          tone="purple"
          label="Total Inventory Value"
          value={summary ? money(summary.total_inventory_value || 0, 'ETB') : '—'}
        />
        <StatCard
          icon="checkCircle"
          tone="teal"
          label="Vehicles Sold"
          value={summary ? num(summary.sold_count || 0) : '—'}
        />
        <StatCard
          icon="trendUp"
          tone="purple"
          label="Realized Gross Profit"
          value={summary ? money(summary.total_gross_profit || 0, 'ETB') : '—'}
        />
        <StatCard
          icon="clock"
          tone="teal"
          label="Average Days on Lot"
          value={summary?.avg_days_to_sell ? `${Math.round(summary.avg_days_to_sell)} days` : '—'}
        />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18, marginBottom: 18 }}>
        {/* Aging Buckets Report */}
        <Card>
          <CardHead
            title="Inventory Aging Analysis"
            sub="Stock capital distribution by days on the showroom floor"
          />
          {aging.length === 0 ? (
            <div className="muted" style={{ padding: 20, textAlign: 'center' }}>No active inventory aging data.</div>
          ) : (
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Aging Bucket</th>
                    <th>Units</th>
                    <th>Locked Capital (ETB)</th>
                    <th>Risk Level</th>
                  </tr>
                </thead>
                <tbody>
                  {aging.map((b, idx) => (
                    <tr key={idx}>
                      <td style={{ fontWeight: 700 }}>{b.bucket || b.range}</td>
                      <td>{b.count} vehicles</td>
                      <td style={{ fontWeight: 800 }}>{money(b.total_value || 0, 'ETB')}</td>
                      <td>
                        <Badge
                          status={
                            idx >= 3 ? 'danger' : idx === 2 ? 'warning' : 'success'
                          }
                        >
                          {idx >= 3 ? 'High (Over 90d)' : idx === 2 ? 'Moderate' : 'Fresh Stock'}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {/* Lead & Sales Conversion Funnel */}
        <Card>
          <CardHead
            title="Marketplace Conversion Funnel"
            sub="Lead generation through to closed sales"
          />
          {funnel ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '8px 0' }}>
              <div style={{ padding: 12, borderRadius: 8, background: 'var(--card-subtle, #f8fafc)', border: '1px solid var(--line)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                  <span style={{ fontWeight: 700, fontSize: 13 }}>1. Web Inquiries</span>
                  <span style={{ fontWeight: 800 }}>{funnel.inquiries || 0}</span>
                </div>
                <div style={{ height: 8, background: 'var(--line)', borderRadius: 4, overflow: 'hidden' }}>
                  <div style={{ width: '100%', height: '100%', background: 'var(--purple)' }} />
                </div>
              </div>

              <div style={{ padding: 12, borderRadius: 8, background: 'var(--card-subtle, #f8fafc)', border: '1px solid var(--line)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                  <span style={{ fontWeight: 700, fontSize: 13 }}>2. Test Drives Completed</span>
                  <span style={{ fontWeight: 800 }}>{funnel.test_drives || 0}</span>
                </div>
                <div style={{ height: 8, background: 'var(--line)', borderRadius: 4, overflow: 'hidden' }}>
                  <div
                    style={{
                      width: funnel.inquiries ? `${Math.min(100, Math.round(((funnel.test_drives || 0) / funnel.inquiries) * 100))}%` : '40%',
                      height: '100%',
                      background: '#3b82f6',
                    }}
                  />
                </div>
              </div>

              <div style={{ padding: 12, borderRadius: 8, background: 'var(--card-subtle, #f8fafc)', border: '1px solid var(--line)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                  <span style={{ fontWeight: 700, fontSize: 13 }}>3. Price Offers & Negotiation Deals</span>
                  <span style={{ fontWeight: 800 }}>{funnel.offers || 0}</span>
                </div>
                <div style={{ height: 8, background: 'var(--line)', borderRadius: 4, overflow: 'hidden' }}>
                  <div
                    style={{
                      width: funnel.inquiries ? `${Math.min(100, Math.round(((funnel.offers || 0) / funnel.inquiries) * 100))}%` : '25%',
                      height: '100%',
                      background: '#f59e0b',
                    }}
                  />
                </div>
              </div>

              <div style={{ padding: 12, borderRadius: 8, background: 'var(--card-subtle, #f8fafc)', border: '1px solid var(--line)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                  <span style={{ fontWeight: 700, fontSize: 13, color: '#10b981' }}>4. Closed Sales (Won)</span>
                  <span style={{ fontWeight: 800, color: '#10b981' }}>{funnel.closed_won || 0}</span>
                </div>
                <div style={{ height: 8, background: 'var(--line)', borderRadius: 4, overflow: 'hidden' }}>
                  <div
                    style={{
                      width: funnel.inquiries ? `${Math.min(100, Math.round(((funnel.closed_won || 0) / funnel.inquiries) * 100))}%` : '15%',
                      height: '100%',
                      background: '#10b981',
                    }}
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="muted" style={{ padding: 20, textAlign: 'center' }}>No funnel data available yet.</div>
          )}
        </Card>
      </div>

      {/* Margin Breakdown by Brand & Acquisition Channel */}
      <Card>
        <CardHead
          title="Profit Margin Breakdown by Make & Sourcing Channel"
          sub="Identify the most profitable brands and acquisition methods"
        />
        {margins.length === 0 ? (
          <div className="muted" style={{ padding: 20, textAlign: 'center' }}>No sold vehicle margin records yet.</div>
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Vehicle Brand / Model</th>
                  <th>Channel</th>
                  <th>Units Sold</th>
                  <th>Revenue (Sold Price)</th>
                  <th>Acquisition & Expenses</th>
                  <th>Net Gross Margin</th>
                  <th>Margin %</th>
                </tr>
              </thead>
              <tbody>
                {margins.map((m, i) => (
                  <tr key={i}>
                    <td style={{ fontWeight: 700 }}>{m.make_name || 'All Brands'}</td>
                    <td>
                      <Badge status="info">{fmtLabel(m.acquisition_type || 'owned')}</Badge>
                    </td>
                    <td>{m.units_sold || 1}</td>
                    <td style={{ fontWeight: 700 }}>{money(m.revenue || 0, 'ETB')}</td>
                    <td style={{ color: 'var(--muted)' }}>{money(m.total_costs || 0, 'ETB')}</td>
                    <td style={{ fontWeight: 800, color: '#10b981' }}>{money(m.gross_margin || 0, 'ETB')}</td>
                    <td style={{ fontWeight: 800 }}>{m.margin_pct ? `${m.margin_pct}%` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </Layout>
  );
}
