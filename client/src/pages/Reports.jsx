import { useEffect, useState, useMemo } from 'react';
import Layout from '../components/Layout.jsx';
import { Card, CardHead, StatCard, Button, Badge, Tabs, PageLoading, EmptyState } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import { AreaChart, BarChart, DonutChart } from '../components/charts.jsx';
import { api } from '../api.js';
import { money, num, label as fmtLabel } from '../format.js';

const PALETTE = ['#6E4CF0', '#22C7A9', '#FF9F5A', '#FF6F91', '#4C8BF0', '#FFC24B', '#8A6CF7', '#22C55E'];
const monthLabel = (m) => new Date(m + '-01T00:00').toLocaleDateString('en-US', { month: 'short' });

export default function Reports() {
  const [tab, setTab] = useState('sales');
  const [sales, setSales] = useState(null);
  const [props, setProps] = useState(null);
  const [leads, setLeads] = useState(null);

  useEffect(() => { api.get('/reports/sales').then(setSales); }, []);
  useEffect(() => { api.get('/reports/properties').then(setProps); }, []);
  useEffect(() => { api.get('/reports/leads').then(setLeads); }, []);

  const salesSeries = useMemo(() => (sales?.byMonth || []).map((m) => ({ label: monthLabel(m.month), value: Number(m.value || 0) })), [sales]);
  const totalRevenue = useMemo(() => (sales?.byMonth || []).reduce((s, m) => s + Number(m.value || 0), 0), [sales]);
  const totalCommission = useMemo(() => (sales?.byMonth || []).reduce((s, m) => s + Number(m.commission || 0), 0), [sales]);
  const totalDeals = useMemo(() => (sales?.byMonth || []).reduce((s, m) => s + Number(m.deals || 0), 0), [sales]);

  const typeDonut = useMemo(() => (props?.byType || []).map((r, i) => ({ label: fmtLabel(r.type), value: r.count, color: PALETTE[i % PALETTE.length] })), [props]);
  const sourceDonut = useMemo(() => (leads?.bySource || []).map((r, i) => ({ label: fmtLabel(r.source), value: r.count, color: PALETTE[i % PALETTE.length] })), [leads]);

  const right = (
    <>
      <div className="balance-card">
        <div className="bc-label">Total Revenue (closed)</div>
        <div className="bc-value">{money(totalRevenue)}</div>
        <div className="bc-row"><span>Commission</span><strong>{money(totalCommission, { compact: true })}</strong></div>
        <div className="bc-row"><span>Deals won</span><strong>{num(totalDeals)}</strong></div>
        {leads && <div className="bc-row"><span>Lead conversion</span><strong>{leads.totals.conversion_rate}%</strong></div>}
      </div>
      {tab === 'sales' && sales && (
        <Card>
          <CardHead title="Top Agents" />
          {(sales.byAgent || []).slice(0, 6).map((a, i) => (
            <div className="lrow" key={i}>
              <div className="rank">{i + 1}</div>
              <div style={{ flex: 1 }}>
                <div className="lead-name">{a.name}</div>
                <div className="lead-sub">{num(a.deals_closed)} deals</div>
              </div>
              <div className="cell-title">{money(a.revenue, { compact: true })}</div>
            </div>
          ))}
        </Card>
      )}
      {tab === 'properties' && props && (
        <Card>
          <CardHead title="By Type" />
          {typeDonut.length ? <DonutChart data={typeDonut} size={180} thickness={22} /> : <div className="muted" style={{ fontSize: 13 }}>No data.</div>}
          <Legend data={typeDonut} />
        </Card>
      )}
      {tab === 'leads' && leads && (
        <Card>
          <CardHead title="By Source" />
          {sourceDonut.length ? <DonutChart data={sourceDonut} size={180} thickness={22} /> : <div className="muted" style={{ fontSize: 13 }}>No data.</div>}
          <Legend data={sourceDonut} />
        </Card>
      )}
    </>
  );

  return (
    <Layout title="Reports & Analytics" right={right}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
        <Tabs
          tabs={[{ value: 'sales', label: 'Sales' }, { value: 'properties', label: 'Properties' }, { value: 'leads', label: 'Leads' }]}
          active={tab}
          onChange={setTab}
        />
        <a
          href="/vehicles/reports"
          className="btn btn-outline btn-sm"
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, textDecoration: 'none', color: '#ea580c', borderColor: '#fed7aa', fontWeight: 700 }}
        >
          <Icon name="car" size={14} /> Automotive Reports →
        </a>
      </div>

      {tab === 'sales' && (!sales ? <PageLoading /> : (
        <>
          <div className="stat-grid">
            <StatCard icon="dollar" tone="green" label="Revenue (won)" value={money(totalRevenue, { compact: true })} />
            <StatCard icon="award" tone="purple" label="Commission" value={money(totalCommission, { compact: true })} />
            <StatCard icon="briefcase" tone="teal" label="Deals Closed" value={num(totalDeals)} />
            <StatCard icon="trendUp" tone="orange" label="Avg Deal" value={money(totalDeals ? totalRevenue / totalDeals : 0, { compact: true })} />
          </div>
          <Card>
            <CardHead title="Revenue by Month" sub="Closed-won deals" />
            {salesSeries.length ? <AreaChart data={salesSeries} height={260} color="#6E4CF0" gradientId="repSales" /> : <EmptyState icon="chart" title="No closed deals yet" />}
          </Card>
          <Card>
            <CardHead title="Sales by Property Type" />
            {(sales.byType || []).length ? (
              <table className="tbl">
                <thead><tr><th>Type</th><th className="right">Deals</th><th className="right">Value</th></tr></thead>
                <tbody>
                  {sales.byType.map((r, i) => (
                    <tr key={i}><td className="cell-title">{fmtLabel(r.type)}</td><td className="right">{num(r.deals)}</td><td className="right cell-title">{money(r.value)}</td></tr>
                  ))}
                </tbody>
              </table>
            ) : <div className="muted" style={{ fontSize: 13 }}>No data.</div>}
          </Card>
        </>
      ))}

      {tab === 'properties' && (!props ? <PageLoading /> : (
        <>
          <div className="stat-grid">
            {(props.byStatus || []).slice(0, 4).map((s, i) => (
              <StatCard key={s.status} icon="home" tone={['purple', 'teal', 'orange', 'pink'][i % 4]} label={fmtLabel(s.status)} value={num(s.count)} />
            ))}
          </div>
          <Card>
            <CardHead title="Most Viewed Listings" />
            <table className="tbl">
              <thead><tr><th>Property</th><th className="right">Views</th><th className="right">Inquiries</th><th className="right">Price</th></tr></thead>
              <tbody>
                {(props.mostViewed || []).map((p) => (
                  <tr key={p.id}><td className="cell-title">{p.title}</td><td className="right">{num(p.views)}</td><td className="right">{num(p.inquiries)}</td><td className="right cell-title">{money(p.price, { compact: true })}</td></tr>
                ))}
              </tbody>
            </table>
          </Card>
          <Card>
            <CardHead title="Most Requested" sub="By inquiry volume" />
            <table className="tbl">
              <thead><tr><th>Property</th><th className="right">Inquiries</th><th className="right">Views</th></tr></thead>
              <tbody>
                {(props.mostRequested || []).map((p) => (
                  <tr key={p.id}><td className="cell-title">{p.title}</td><td className="right">{num(p.inquiries)}</td><td className="right">{num(p.views)}</td></tr>
                ))}
              </tbody>
            </table>
          </Card>
        </>
      ))}

      {tab === 'leads' && (!leads ? <PageLoading /> : (
        <>
          <div className="stat-grid">
            <StatCard icon="target" tone="purple" label="Total Leads" value={num(leads.totals.total)} />
            <StatCard icon="check" tone="green" label="Converted" value={num(leads.totals.converted)} />
            <StatCard icon="trendUp" tone="teal" label="Conversion Rate" value={`${leads.totals.conversion_rate}%`} />
            <StatCard icon="x" tone="red" label="Lost" value={num(leads.totals.lost)} />
          </div>
          <Card>
            <CardHead title="Source Performance" sub="Which channels convert best" />
            <table className="tbl">
              <thead><tr><th>Source</th><th className="right">Leads</th><th className="right">Converted</th><th className="right">Rate</th></tr></thead>
              <tbody>
                {(leads.sourcePerformance || []).map((r, i) => (
                  <tr key={i}>
                    <td className="cell-title">{fmtLabel(r.source)}</td>
                    <td className="right">{num(r.leads)}</td>
                    <td className="right">{num(r.converted)}</td>
                    <td className="right"><Badge status={r.leads && (r.converted / r.leads) >= 0.3 ? 'available' : 'pending'}>{r.leads ? Math.round((r.converted / r.leads) * 100) : 0}%</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <Card>
            <CardHead title="Pipeline by Stage" />
            {(leads.byStatus || []).length ? (
              <BarChart data={leads.byStatus.map((s) => ({ label: fmtLabel(s.status), value: s.count }))} height={220} color="#8A6CF7" />
            ) : <div className="muted" style={{ fontSize: 13 }}>No data.</div>}
          </Card>
        </>
      ))}
    </Layout>
  );
}

function Legend({ data }) {
  if (!data?.length) return null;
  return (
    <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
      {data.map((d, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
          <span style={{ width: 10, height: 10, borderRadius: 3, background: d.color }} />
          <span style={{ flex: 1, color: 'var(--ink)', fontWeight: 600 }}>{d.label}</span>
          <span style={{ color: 'var(--muted)', fontWeight: 700 }}>{d.value}</span>
        </div>
      ))}
    </div>
  );
}
