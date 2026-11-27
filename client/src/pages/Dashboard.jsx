import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import { Card, CardHead, StatCard, Badge, Avatar, PageLoading, Button, Skeleton, CardSkeleton, TableSkeleton } from '../components/ui.jsx';
import { AreaChart, DonutChart } from '../components/charts.jsx';
import Icon from '../components/Icon.jsx';
import { api, assetUrl } from '../api.js';
import { useAuth } from '../auth.jsx';
import { money, num, fromNow, label as fmtLabel } from '../format.js';

const SRC_COLORS = ['#6E4CF0', '#22C7A9', '#FF9F5A', '#FF6F91', '#4C8BF0', '#FFC24B', '#948FA3'];

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [leadTab, setLeadTab] = useState('top'); // 'top' | 'recent'
  const [carsEnabled, setCarsEnabled] = useState(false);
  const [carStats, setCarStats] = useState(null);

  useEffect(() => {
    api.get('/dashboard').then(setData).catch(() => setData({ error: true }));
    api.get('/settings').then((s) => {
      const enabled = s?.['modules.cars_enabled'] === true || s?.['modules.cars_enabled'] === 'true';
      setCarsEnabled(enabled);
      if (enabled) {
        Promise.all([
          api.get('/vehicles/reports/summary').catch(() => null),
          api.get('/appointments?type=test_drive&status=scheduled').catch(() => ({ items: [] })),
        ]).then(([sum, appt]) => {
          setCarStats({
            summary: sum,
            upcomingTestDrives: appt.items?.length || 0,
          });
        });
      }
    }).catch(() => {});
  }, []);

  if (!data) {
    return (
      <Layout title="Dashboard">
        <div className="stat-grid mb-16" aria-busy="true">
          <CardSkeleton height={100} count={4} />
        </div>
        <div className="grid mb-20" style={{ gridTemplateColumns: '1.55fr 1fr' }} aria-busy="true">
          <div className="card" style={{ padding: 20 }}>
            <Skeleton height={20} width="40%" style={{ marginBottom: 16 }} />
            <Skeleton height={180} />
          </div>
          <div className="card" style={{ padding: 20 }}>
            <Skeleton height={20} width="50%" style={{ marginBottom: 16 }} />
            <Skeleton height={180} />
          </div>
        </div>
        <div className="grid" style={{ gridTemplateColumns: '1.55fr 1fr' }} aria-busy="true">
          <div className="card" style={{ padding: 20 }}>
            <Skeleton height={20} width="35%" style={{ marginBottom: 16 }} />
            <TableSkeleton rows={4} cols={4} />
          </div>
          <div className="card" style={{ padding: 20 }}>
            <Skeleton height={20} width="35%" style={{ marginBottom: 16 }} />
            <TableSkeleton rows={4} cols={3} />
          </div>
        </div>
      </Layout>
    );
  }

  const { stats = {}, featured, recentProperties = [], topLeads = [], recentLeads = [], recentActivities = [], revenueTrend = [], leadsBySource = [] } = data;
  const today = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  const firstName = (user?.name || '').split(' ')[0];
  const hasFinanceAccess = stats.monthly_revenue !== null && stats.monthly_revenue !== undefined;

  const trend = revenueTrend.map((r) => ({ label: r.label, value: Number(r.income) || 0 }));
  const donut = leadsBySource.map((s, i) => ({ label: fmtLabel(s.source || 'Other'), value: s.count, color: SRC_COLORS[i % SRC_COLORS.length] }));

  const right = (
    <>
      {hasFinanceAccess && (
        <div className="balance-card">
          <div className="bc-top">
            <span>Total Revenue</span>
            <Icon name="trendUp" size={16} style={{ color: '#fff' }} />
          </div>
          <div className="amount">{money(stats.total_revenue)}</div>
          <div className="profit-row">
            <div>
              <div className="profit-label">Net profit</div>
              <div className="profit-val">{money(stats.net_profit)}</div>
            </div>
            <span className="pill-up">▲ {money(stats.weekly_commissions, { compact: true })} / wk</span>
          </div>
        </div>
      )}

      <Card>
        <CardHead title="Leads by Source" />
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <DonutChart data={donut} size={150} thickness={22} />
          <div style={{ flex: 1 }}>
            {donut.length === 0 && <div className="muted" style={{ fontSize: 13 }}>No leads yet</div>}
            {donut.map((d) => (
              <div key={d.label} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 0' }}>
                <span style={{ width: 10, height: 10, borderRadius: 3, background: d.color }} />
                <span style={{ fontSize: 12.5, fontWeight: 700, flex: 1 }}>{d.label}</span>
                <span style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--muted)' }}>{d.value}</span>
              </div>
            ))}
          </div>
        </div>
      </Card>

      <Card>
        <CardHead title="Recent Activity">
          <Link to="/activities" className="link" style={{ fontSize: 12 }}>Audit Log</Link>
        </CardHead>
        {recentActivities.length === 0 && <div className="muted" style={{ fontSize: 13 }}>No activity</div>}
        <div className="timeline">
          {recentActivities.slice(0, 6).map((a) => (
            <div className="tl-item" key={a.id}>
              <div className="tl-body">
                <strong>{a.user_name || 'System'}</strong> {a.action?.replace(/_/g, ' ')}{' '}
                {a.entity_type && <span className="muted">· {a.entity_type?.replace(/_/g, ' ')}</span>}
              </div>
              <div className="tl-meta">{fromNow(a.created_at)}</div>
            </div>
          ))}
        </div>
      </Card>
    </>
  );

  return (
    <Layout
      title={`Good day, ${firstName || 'there'}`}
      right={right}
      actions={<Button variant="primary" icon="plus" onClick={() => navigate('/properties/new')}>Add Listing</Button>}
    >
      <div className="stat-grid mb-16">
        <StatCard icon="building" tone="purple" label="Total Properties" value={num(stats.total_properties)} delta={`${num(stats.available)} available`} deltaDir="up" />
        <StatCard icon="target" tone="orange" label="Active Leads" value={num(stats.total_leads)} delta={`${num(stats.new_leads)} new`} deltaDir="up" />
        <StatCard icon="briefcase" tone="teal" label="Deals in Progress" value={num(stats.active_deals)} delta={`${num(stats.upcoming_appointments)} appointments`} deltaDir="up" />
        {hasFinanceAccess ? (
          <StatCard icon="dollar" tone="pink" label="Monthly Revenue" value={money(stats.monthly_revenue, { compact: true })} delta={money(stats.monthly_net_profit, { compact: true })} deltaDir={Number(stats.monthly_net_profit) >= 0 ? 'up' : 'down'} />
        ) : (
          <StatCard icon="users" tone="blue" label="Active Clients" value={num(stats.active_clients)} delta={`${num(stats.followups_today)} followups due`} deltaDir="up" />
        )}
      </div>

      {/* Mini status pills row */}
      <div
        style={{
          display: 'flex',
          gap: 10,
          flexWrap: 'wrap',
          marginBottom: 20,
          padding: '12px 16px',
          background: '#fff',
          borderRadius: 16,
          border: '1px solid #eeeaf6',
          alignItems: 'center',
        }}
      >
        <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--muted)' }}>PORTFOLIO STATUS:</span>
        <button
          onClick={() => navigate('/properties?status=available')}
          style={{ border: 'none', background: '#ecfdf5', color: '#047857', padding: '4px 10px', borderRadius: 20, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
        >
          {num(stats.available)} Available
        </button>
        <button
          onClick={() => navigate('/properties?status=reserved')}
          style={{ border: 'none', background: '#fffbeb', color: '#b45309', padding: '4px 10px', borderRadius: 20, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
        >
          {num(stats.reserved)} Reserved
        </button>
        <button
          onClick={() => navigate('/properties?status=sold')}
          style={{ border: 'none', background: '#eff6ff', color: '#1d4ed8', padding: '4px 10px', borderRadius: 20, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
        >
          {num(stats.sold)} Sold
        </button>
        <button
          onClick={() => navigate('/properties?status=rented')}
          style={{ border: 'none', background: '#f5f3ff', color: 'var(--purple)', padding: '4px 10px', borderRadius: 20, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
        >
          {num(stats.rented)} Rented
        </button>
        <span style={{ height: 16, width: 1, background: '#e5e7eb', margin: '0 4px' }} />
        <button
          onClick={() => navigate('/leads')}
          style={{ border: 'none', background: Number(stats.followups_today) > 0 ? '#fef2f2' : '#f9fafb', color: Number(stats.followups_today) > 0 ? '#dc2626' : '#4b5563', padding: '4px 10px', borderRadius: 20, fontSize: 12, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5 }}
        >
          <Icon name="clock" size={13} /> {num(stats.followups_today)} Follow-ups Due
        </button>
        {hasFinanceAccess && Number(stats.overdue_payments) > 0 && (
          <button
            onClick={() => navigate('/finance')}
            style={{ border: 'none', background: '#fef2f2', color: '#b91c1c', padding: '4px 10px', borderRadius: 20, fontSize: 12, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5 }}
          >
            <Icon name="alertTriangle" size={13} /> {money(stats.overdue_payments, { compact: true })} Overdue
          </button>
        )}
      </div>

      {carsEnabled && (
        <div
          className="card"
          style={{
            padding: '14px 20px',
            marginBottom: 20,
            background: 'linear-gradient(135deg, #f5f3ff 0%, #ede9fe 100%)',
            border: '1.5px solid #ddd6fe',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 12,
                background: 'var(--purple)',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="car" size={22} />
            </div>
            <div>
              <div style={{ fontWeight: 800, fontSize: 15, color: 'var(--ink)' }}>
                Automotive Showroom & Inventory
              </div>
              <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 2 }}>
                {carStats?.summary?.total_vehicles || 0} vehicles in stock • {carStats?.summary?.sold_count || 0} sold • {carStats?.upcomingTestDrives || 0} upcoming test drives
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <Button
              variant="ghost"
              size="sm"
              icon="calendar"
              onClick={() => navigate('/vehicles/test-drives')}
            >
              Test Drives ({carStats?.upcomingTestDrives || 0})
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon="car"
              onClick={() => navigate('/vehicles')}
            >
              Manage Cars Inventory
            </Button>
          </div>
        </div>
      )}

      <div className={`grid mb-20 dashboard-charts-grid ${hasFinanceAccess ? 'has-finance' : ''}`} style={{ gridTemplateColumns: hasFinanceAccess ? 'repeat(auto-fit, minmax(320px, 1fr))' : '1fr' }}>
        {hasFinanceAccess && (
          <Card style={{ minWidth: 0 }}>
            <CardHead title="Revenue Overview">
              <span className="muted" style={{ fontSize: 12.5, fontWeight: 700 }}>Last 7 days</span>
            </CardHead>
            <AreaChart data={trend} height={210} />
          </Card>
        )}

        <Card style={{ display: 'flex', flexDirection: 'column' }}>
          <CardHead title="Featured Listing" />
          {featured ? (
            <div
              className="hero-photo"
              role="button"
              tabIndex={0}
              aria-label={`Featured listing: ${featured.title}`}
              style={{ backgroundImage: `url(${assetUrl(featured.cover) || ''})`, cursor: 'pointer', flex: 1, minHeight: 220 }}
              onClick={() => navigate(`/properties/${featured.id}`)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigate(`/properties/${featured.id}`); } }}
            >
              <div className="h-badges">
                <span className="h-badge feat" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Icon name="star" size={11} style={{ fill: 'currentColor' }} />
                  <span>Featured</span>
                </span>
                {featured.status && <span className="h-badge new">{fmtLabel(featured.status)}</span>}
              </div>
              <div className="h-overlay">
                <div className="h-addr">{featured.title}</div>
                <div className="h-meta">
                  <span className="price-tag">
                    <Icon name="dollar" size={15} /> {money(featured.price)}
                  </span>
                  <span className="inquiry-pill">{num(featured.inquiries)} inquiries</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="muted" style={{ fontSize: 13, padding: 20 }}>No featured listing</div>
          )}
        </Card>
      </div>

      <div className="grid dashboard-bottom-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))' }}>
        <Card style={{ minWidth: 0, overflow: 'hidden' }}>
          <CardHead title="Recent Listings">
            <Link className="link" to="/properties" style={{ fontSize: 12.5 }}>View all</Link>
          </CardHead>
          <div className="table-wrap">
            <table className="tbl tbl-summary">
              <thead>
                <tr>
                  <th>Property</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th className="right">Views</th>
                  <th className="right">Price</th>
                </tr>
              </thead>
              <tbody>
                {recentProperties.map((p) => (
                  <tr
                    key={p.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`View property ${p.title}`}
                    onClick={() => navigate(`/properties/${p.id}`)}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigate(`/properties/${p.id}`); } }}
                    style={{ cursor: 'pointer' }}
                  >
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div style={{ width: 42, height: 42, borderRadius: 10, backgroundSize: 'cover', backgroundPosition: 'center', background: `#efeafc url(${assetUrl(p.cover) || ''}) center/cover` }} />
                        <div className="cell-title">{p.title}</div>
                      </div>
                    </td>
                    <td>{fmtLabel(p.type)}</td>
                    <td><Badge status={p.status} /></td>
                    <td className="right">{num(p.views)}</td>
                    <td className="right cell-title">{money(p.price)}</td>
                  </tr>
                ))}
                {recentProperties.length === 0 && (
                  <tr><td colSpan={5} className="muted" style={{ textAlign: 'center', padding: 24 }}>No properties yet</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>

        <Card style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <div style={{ display: 'flex', gap: 6 }} role="tablist" aria-label="Lead filters">
              <button
                type="button"
                role="tab"
                aria-selected={leadTab === 'top'}
                onClick={() => setLeadTab('top')}
                style={{
                  border: 'none',
                  background: leadTab === 'top' ? '#efebfc' : 'transparent',
                  color: leadTab === 'top' ? 'var(--purple)' : 'var(--muted)',
                  padding: '4px 10px',
                  borderRadius: 8,
                  fontSize: 13,
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                Top Leads
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={leadTab === 'recent'}
                onClick={() => setLeadTab('recent')}
                style={{
                  border: 'none',
                  background: leadTab === 'recent' ? '#efebfc' : 'transparent',
                  color: leadTab === 'recent' ? 'var(--purple)' : 'var(--muted)',
                  padding: '4px 10px',
                  borderRadius: 8,
                  fontSize: 13,
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                Recent Leads
              </button>
            </div>
            <Link className="link" to="/leads" style={{ fontSize: 12.5 }}>View all</Link>
          </div>

          {leadTab === 'top' ? (
            topLeads.length === 0 ? (
              <div className="muted" style={{ fontSize: 13 }}>No active leads</div>
            ) : (
              topLeads.map((l, i) => (
                <div
                  className={`lrow ${i === topLeads.length - 1 ? 'last' : ''}`}
                  key={l.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`View lead ${l.name}`}
                  onClick={() => navigate('/leads')}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigate('/leads'); } }}
                  style={{ cursor: 'pointer' }}
                >
                  <span className="lead-bar" style={{ background: SRC_COLORS[i % SRC_COLORS.length] }} />
                  <Avatar name={l.name} size={38} />
                  <div>
                    <div className="lead-name">{l.name}</div>
                    <div className="lead-sub">{money(l.budget_max, { compact: true })} budget · <Badge status={l.status} /></div>
                  </div>
                  <div className="lead-score">{l.score ?? '—'}</div>
                </div>
              ))
            )
          ) : (
            recentLeads.length === 0 ? (
              <div className="muted" style={{ fontSize: 13 }}>No recent leads</div>
            ) : (
              recentLeads.map((l, i) => (
                <div
                  className={`lrow ${i === recentLeads.length - 1 ? 'last' : ''}`}
                  key={l.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`View lead ${l.name}`}
                  onClick={() => navigate('/leads')}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigate('/leads'); } }}
                  style={{ cursor: 'pointer' }}
                >
                  <span className="lead-bar" style={{ background: SRC_COLORS[i % SRC_COLORS.length] }} />
                  <Avatar name={l.name} size={38} />
                  <div style={{ flex: 1 }}>
                    <div className="lead-name">{l.name}</div>
                    <div className="lead-sub">{fromNow(l.created_at)} · <Badge status={l.source}>{fmtLabel(l.source)}</Badge></div>
                  </div>
                  <Badge status={l.status} />
                </div>
              ))
            )
          )}
        </Card>
      </div>
    </Layout>
  );
}
