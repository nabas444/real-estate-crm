import { useEffect, useState, useCallback, useMemo } from 'react';
import Layout from '../components/Layout.jsx';
import { Card, CardHead, StatCard, Button, Badge, Tabs, Modal, PageLoading, EmptyState, Printable, printSection } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import { AreaChart, DonutChart } from '../components/charts.jsx';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { money, num, dateShort, label as fmtLabel, toInputDate } from '../format.js';

const PALETTE = ['#6E4CF0', '#22C7A9', '#FF9F5A', '#FF6F91', '#4C8BF0', '#FFC24B', '#8A6CF7', '#22C55E'];
const TX_INCOME_CATS = ['commission', 'rental_income', 'listing_fee', 'consultation', 'other_income'];
const TX_EXPENSE_CATS = ['salary', 'marketing', 'office_rent', 'utilities', 'maintenance', 'travel', 'software', 'other_expense'];
const PAY_METHODS = ['bank_transfer', 'cash', 'card', 'cheque', 'online'];
const PAY_STATUS = ['pending', 'partial', 'paid', 'overdue'];

const monthLabel = (m) => new Date(m + '-01T00:00').toLocaleDateString('en-US', { month: 'short' });

export default function Finance() {
  const toast = useToast();
  const [tab, setTab] = useState('overview');
  const [summary, setSummary] = useState(null);
  const [transactions, setTransactions] = useState(null);
  const [payments, setPayments] = useState(null);
  const [finReport, setFinReport] = useState(null);
  const [refs, setRefs] = useState({ clients: [], properties: [], agents: [], deals: [] });
  const [txModal, setTxModal] = useState(null);
  const [payModal, setPayModal] = useState(null);

  const loadSummary = useCallback(() => api.get('/finance/summary').then(setSummary), []);
  const loadTx = useCallback(() => api.get('/finance/transactions').then((r) => setTransactions(r.items)), []);
  const loadPay = useCallback(() => api.get('/finance/payments').then((r) => setPayments(r.items)), []);
  const loadFinReport = useCallback(() => api.get('/reports/financial').then((r) => setFinReport(r.months || [])).catch(() => {}), []);

  useEffect(() => { loadSummary(); loadTx(); loadPay(); }, [loadSummary, loadTx, loadPay]);
  useEffect(() => { if (tab === 'reports') loadFinReport(); }, [tab, loadFinReport]);
  useEffect(() => {
    Promise.all([
      api.get('/clients?limit=500').then((r) => r.items).catch(() => []),
      api.get('/properties?limit=500').then((r) => r.items).catch(() => []),
      api.get('/users').then((u) => u.filter((x) => ['agent', 'manager', 'admin'].includes(x.role))).catch(() => []),
      api.get('/deals/pipeline').then((p) => Object.values(p).flatMap((v) => v.items)).catch(() => []),
    ]).then(([clients, properties, agents, deals]) => setRefs({ clients, properties, agents, deals }));
  }, []);

  const t = summary?.totals;
  const incomeSeries = useMemo(() => (summary?.byMonth || []).map((m) => ({ label: monthLabel(m.month), value: Number(m.income || 0) })), [summary]);
  const expenseSeries = useMemo(() => (summary?.byMonth || []).map((m) => ({ label: monthLabel(m.month), value: Number(m.expense || 0) })), [summary]);
  const chartMax = useMemo(() => Math.max(1, ...incomeSeries.map((d) => d.value), ...expenseSeries.map((d) => d.value)), [incomeSeries, expenseSeries]);
  const expenseDonut = useMemo(() => (summary?.byCategory || []).filter((c) => c.kind === 'expense').slice(0, 6).map((c, i) => ({ label: fmtLabel(c.category), value: Number(c.total || 0), color: PALETTE[i % PALETTE.length] })), [summary]);

  const markPaid = async (p) => { await api.patch(`/finance/payments/${p.id}/status`, { status: 'paid' }); toast.success('Marked as paid'); loadPay(); loadSummary(); };
  const delTx = async (id) => { await api.del(`/finance/transactions/${id}`); toast.success('Transaction deleted'); loadTx(); loadSummary(); };
  const delPay = async (id) => { await api.del(`/finance/payments/${id}`); toast.success('Payment deleted'); loadPay(); loadSummary(); };

  const right = summary && (
    <>
      <div className="balance-card">
        <div className="bc-label">Net Profit</div>
        <div className="bc-value">{money(t.net_profit)}</div>
        <div className="bc-row"><span>Income</span><strong>{money(t.total_income, { compact: true })}</strong></div>
        <div className="bc-row"><span>Expenses</span><strong>{money(t.total_expenses, { compact: true })}</strong></div>
        <div className="bc-row"><span>Commission earned</span><strong>{money(t.commission_earned, { compact: true })}</strong></div>
      </div>
      <Card>
        <CardHead title="Expenses by Category" />
        {expenseDonut.length ? (
          <DonutChart data={expenseDonut} size={180} thickness={22} />
        ) : <div className="muted" style={{ fontSize: 13 }}>No expenses recorded.</div>}
      </Card>
      <Card>
        <CardHead title="Agent Revenue" />
        {(summary.byAgent || []).slice(0, 6).map((a) => (
          <div className="lrow" key={a.id}>
            <div style={{ flex: 1 }}>
              <div className="lead-name">{a.name}</div>
              <div className="lead-sub">{num(a.deals_closed)} deals closed</div>
            </div>
            <div className="cell-title">{money(a.revenue, { compact: true })}</div>
          </div>
        ))}
      </Card>
    </>
  );

  return (
    <Layout
      title="Finance"
      subtitle="Income, expenses & payments"
      right={right}
      actions={
        tab === 'payments'
          ? <Button variant="primary" icon="plus" onClick={() => setPayModal({ client_id: '', property_id: '', deal_id: '', amount: '', method: 'bank_transfer', due_date: '', status: 'pending', reference: '', notes: '' })}>Record Payment</Button>
          : tab === 'reports'
          ? <Button variant="primary" icon="printer" onClick={() => printSection('finance-pnl')}>Print Statement</Button>
          : <Button variant="primary" icon="plus" onClick={() => setTxModal({ kind: 'income', category: 'commission', amount: '', date: toInputDate(new Date()), description: '', property_id: '', agent_id: '', deal_id: '' })}>New Transaction</Button>
      }
    >
      <Tabs
        tabs={[
          { value: 'overview', label: 'Overview' },
          { value: 'transactions', label: 'Transactions' },
          { value: 'payments', label: 'Payments' },
          { value: 'reports', label: 'Profit & Loss Statement' },
        ]}
        active={tab}
        onChange={setTab}
      />

      {tab === 'overview' && (!summary ? <PageLoading /> : (
        <>
          <div className="stat-grid">
            <StatCard icon="trendUp" tone="green" label="Total Income" value={money(t.total_income, { compact: true })} />
            <StatCard icon="dollar" tone="red" label="Total Expenses" value={money(t.total_expenses, { compact: true })} />
            <StatCard icon="briefcase" tone="purple" label="Net Profit" value={money(t.net_profit, { compact: true })} />
            <StatCard icon="clock" tone="orange" label="Outstanding" value={money(Number(t.outstanding) + Number(t.overdue), { compact: true })} />
          </div>
          <Card>
            <CardHead title="Income vs Expenses" sub="Last 12 months">
              <div style={{ display: 'flex', gap: 14, fontSize: 12, fontWeight: 700 }}>
                <span style={{ color: 'var(--teal)' }}>● Income</span>
                <span style={{ color: 'var(--pink)' }}>● Expenses</span>
              </div>
            </CardHead>
            {incomeSeries.length ? (
              <div style={{ position: 'relative' }}>
                <AreaChart data={incomeSeries} height={240} color="#22C7A9" gradientId="finIncome" max={chartMax} />
                <div style={{ position: 'absolute', inset: 0 }}>
                  <AreaChart data={expenseSeries} height={240} color="#FF6F91" gradientId="finExpense" max={chartMax} fillOpacity={0.1} />
                </div>
              </div>
            ) : <EmptyState icon="chart" title="No data yet" sub="Record transactions to see trends." />}
          </Card>
        </>
      ))}

      {tab === 'transactions' && (!transactions ? <PageLoading /> : (
        <Card>
          {transactions.length === 0 ? <EmptyState icon="dollar" title="No transactions" /> : (
            <div className="table-wrap">
              <table className="tbl">
                <thead><tr><th>Date</th><th>Category</th><th>Description</th><th>Agent</th><th>Type</th><th className="right">Amount</th><th></th></tr></thead>
                <tbody>
                  {transactions.map((tx) => (
                    <tr key={tx.id} onClick={() => setTxModal({ ...tx, amount: tx.amount ?? '', date: toInputDate(tx.date), property_id: tx.property_id ?? '', agent_id: tx.agent_id ?? '', deal_id: tx.deal_id ?? '' })}>
                      <td className="cell-sub">{dateShort(tx.date)}</td>
                      <td className="cell-title">{fmtLabel(tx.category)}</td>
                      <td className="cell-sub">{tx.description || '—'}</td>
                      <td className="cell-sub">{tx.agent_name || '—'}</td>
                      <td><Badge status={tx.kind === 'income' ? 'available' : 'lost'}>{fmtLabel(tx.kind)}</Badge></td>
                      <td className="right cell-title" style={{ color: tx.kind === 'income' ? 'var(--green)' : 'var(--red)' }}>{tx.kind === 'income' ? '+' : '−'}{money(tx.amount, { fromCurrency: tx.currency, showOriginal: true })}</td>
                      <td className="right"><button className="icon-btn sm" onClick={(e) => { e.stopPropagation(); delTx(tx.id); }} title="Delete"><Icon name="trash" size={15} /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ))}

      {tab === 'payments' && (!payments ? <PageLoading /> : (
        <Card>
          {payments.length === 0 ? <EmptyState icon="dollar" title="No payments" /> : (
            <div className="table-wrap">
              <table className="tbl">
                <thead><tr><th>Reference</th><th>Client</th><th>Method</th><th>Due</th><th>Status</th><th className="right">Amount</th><th></th></tr></thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.id} onClick={() => setPayModal({ ...p, amount: p.amount ?? '', client_id: p.client_id ?? '', property_id: p.property_id ?? '', deal_id: p.deal_id ?? '', due_date: toInputDate(p.due_date) })}>
                      <td className="cell-title">{p.reference || `Payment #${p.id}`}</td>
                      <td className="cell-sub">{p.client_name || '—'}</td>
                      <td className="cell-sub">{fmtLabel(p.method || '—')}</td>
                      <td className="cell-sub">{p.due_date ? dateShort(p.due_date) : '—'}</td>
                      <td><Badge status={p.status} /></td>
                      <td className="right cell-title">{money(p.amount, { fromCurrency: p.currency, showOriginal: true })}</td>
                      <td className="right" onClick={(e) => e.stopPropagation()}>
                        {p.status !== 'paid' && <button className="icon-btn sm" onClick={() => markPaid(p)} title="Mark paid" style={{ color: 'var(--green)' }}><Icon name="check" size={15} /></button>}
                        <button className="icon-btn sm" onClick={() => delPay(p.id)} title="Delete"><Icon name="trash" size={15} /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ))}

      {tab === 'reports' && (!finReport ? <PageLoading /> : (
        <>
          <div className="stat-grid mb-16">
            <StatCard icon="trendUp" tone="green" label="12-Mo Gross Revenue" value={money(finReport.reduce((s, m) => s + Number(m.revenue || 0), 0), { compact: true })} />
            <StatCard icon="dollar" tone="red" label="12-Mo Operating Costs" value={money(finReport.reduce((s, m) => s + Number(m.expenses || 0), 0), { compact: true })} />
            <StatCard icon="award" tone="purple" label="12-Mo Commission Total" value={money(finReport.reduce((s, m) => s + Number(m.commission || 0), 0), { compact: true })} />
            <StatCard icon="briefcase" tone="teal" label="12-Mo Net Income" value={money(finReport.reduce((s, m) => s + Number(m.net_profit || 0), 0), { compact: true })} />
          </div>

          <Printable id="finance-pnl">
            <Card>
              <CardHead title="Monthly Profit &amp; Loss Statement (P&amp;L)">
                <Button variant="ghost" size="sm" icon="printer" onClick={() => printSection('finance-pnl')}>Print P&amp;L</Button>
              </CardHead>
              <div className="table-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Month</th>
                      <th className="right">Gross Revenue</th>
                      <th className="right">Operating Expenses</th>
                      <th className="right">Commission Earned</th>
                      <th className="right">Net Profit / Loss</th>
                      <th className="right">Profit Margin</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {finReport.map((m) => {
                      const rev = Number(m.revenue || 0);
                      const exp = Number(m.expenses || 0);
                      const net = Number(m.net_profit || 0);
                      const margin = rev > 0 ? ((net / rev) * 100).toFixed(1) + '%' : '—';
                      return (
                        <tr key={m.month}>
                          <td className="cell-title">{m.label}</td>
                          <td className="right cell-title" style={{ color: '#16a34a' }}>{money(rev)}</td>
                          <td className="right cell-sub" style={{ color: '#dc2626' }}>{money(exp)}</td>
                          <td className="right cell-sub">{money(m.commission)}</td>
                          <td className="right cell-title" style={{ color: net >= 0 ? 'var(--purple)' : '#dc2626', fontWeight: 800 }}>
                            {net >= 0 ? '+' : ''}{money(net)}
                          </td>
                          <td className="right cell-sub" style={{ fontWeight: 700 }}>{margin}</td>
                          <td>
                            <Badge status={net >= 0 ? 'available' : 'lost'}>
                              {net >= 0 ? 'Profitable' : 'Deficit'}
                            </Badge>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          </Printable>
        </>
      ))}

      {txModal && <TxModal data={txModal} refs={refs} onClose={() => setTxModal(null)} onSaved={() => { setTxModal(null); loadTx(); loadSummary(); }} />}
      {payModal && <PayModal data={payModal} refs={refs} onClose={() => setPayModal(null)} onSaved={() => { setPayModal(null); loadPay(); loadSummary(); }} />}
    </Layout>
  );
}

function TxModal({ data, refs, onClose, onSaved }) {
  const toast = useToast();
  const editing = Boolean(data.id);
  const [form, setForm] = useState(data);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const cats = form.kind === 'income' ? TX_INCOME_CATS : TX_EXPENSE_CATS;

  const save = async () => {
    if (!form.category) return toast.error('Category is required');
    const body = { ...form, amount: form.amount === '' ? 0 : Number(form.amount), currency: form.currency || 'ETB', date: form.date || null, property_id: form.property_id === '' ? null : Number(form.property_id), agent_id: form.agent_id === '' ? null : Number(form.agent_id), deal_id: form.deal_id === '' ? null : Number(form.deal_id) };
    try {
      if (editing) await api.put(`/finance/transactions/${form.id}`, body);
      else await api.post('/finance/transactions', body);
      toast.success(editing ? 'Transaction updated' : 'Transaction recorded');
      onSaved();
    } catch (e) { toast.error(e.message); }
  };

  return (
    <Modal
      title={editing ? 'Edit Transaction' : 'New Transaction'}
      onClose={onClose}
      footer={<><div className="spacer" /><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" icon="check" onClick={save}>{editing ? 'Save' : 'Record'}</Button></>}
    >
      <div className="form-grid">
        <div className="field"><label>Type</label><select value={form.kind} onChange={(e) => { const kind = e.target.value; setForm((f) => ({ ...f, kind, category: (kind === 'income' ? TX_INCOME_CATS : TX_EXPENSE_CATS)[0] })); }}><option value="income">Income</option><option value="expense">Expense</option></select></div>
        <div className="field"><label>Category</label><select value={form.category} onChange={(e) => set('category', e.target.value)}>{cats.map((c) => <option key={c} value={c}>{fmtLabel(c)}</option>)}</select></div>
        <div className="field"><label>Currency</label><select value={form.currency || 'ETB'} onChange={(e) => set('currency', e.target.value)}><option value="ETB">ETB — Birr (ብር)</option><option value="USD">USD ($)</option><option value="EUR">EUR (€)</option><option value="GBP">GBP (£)</option><option value="AED">AED (د.إ)</option><option value="SAR">SAR (﷼)</option></select></div>
        <div className="field"><label>Amount ({form.currency || 'ETB'})</label><input type="number" value={form.amount} onChange={(e) => set('amount', e.target.value)} /></div>
        <div className="field"><label>Date</label><input type="date" value={form.date || ''} onChange={(e) => set('date', e.target.value)} /></div>
        <div className="field"><label>Agent</label><select value={form.agent_id} onChange={(e) => set('agent_id', e.target.value)}><option value="">—</option>{refs.agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
        <div className="field"><label>Property</label><select value={form.property_id} onChange={(e) => set('property_id', e.target.value)}><option value="">—</option>{refs.properties.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select></div>
        <div className="field full"><label>Description</label><textarea value={form.description || ''} onChange={(e) => set('description', e.target.value)} /></div>
      </div>
    </Modal>
  );
}

function PayModal({ data, refs, onClose, onSaved }) {
  const toast = useToast();
  const editing = Boolean(data.id);
  const [form, setForm] = useState(data);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    const body = { ...form, amount: form.amount === '' ? 0 : Number(form.amount), client_id: form.client_id === '' ? null : Number(form.client_id), property_id: form.property_id === '' ? null : Number(form.property_id), deal_id: form.deal_id === '' ? null : Number(form.deal_id), due_date: form.due_date || null };
    try {
      if (editing) await api.put(`/finance/payments/${form.id}`, body);
      else await api.post('/finance/payments', body);
      toast.success(editing ? 'Payment updated' : 'Payment recorded');
      onSaved();
    } catch (e) { toast.error(e.message); }
  };

  return (
    <Modal
      title={editing ? 'Edit Payment' : 'Record Payment'}
      onClose={onClose}
      footer={<><div className="spacer" /><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" icon="check" onClick={save}>{editing ? 'Save' : 'Record'}</Button></>}
    >
      <div className="form-grid">
        <div className="field"><label>Client</label><select value={form.client_id} onChange={(e) => set('client_id', e.target.value)}><option value="">—</option>{refs.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        <div className="field"><label>Property</label><select value={form.property_id} onChange={(e) => set('property_id', e.target.value)}><option value="">—</option>{refs.properties.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select></div>
        <div className="field"><label>Amount</label><input type="number" value={form.amount} onChange={(e) => set('amount', e.target.value)} /></div>
        <div className="field"><label>Method</label><select value={form.method} onChange={(e) => set('method', e.target.value)}>{PAY_METHODS.map((m) => <option key={m} value={m}>{fmtLabel(m)}</option>)}</select></div>
        <div className="field"><label>Due date</label><input type="date" value={form.due_date || ''} onChange={(e) => set('due_date', e.target.value)} /></div>
        <div className="field"><label>Status</label><select value={form.status} onChange={(e) => set('status', e.target.value)}>{PAY_STATUS.map((s) => <option key={s} value={s}>{fmtLabel(s)}</option>)}</select></div>
        <div className="field"><label>Reference</label><input value={form.reference || ''} onChange={(e) => set('reference', e.target.value)} /></div>
        <div className="field full"><label>Notes</label><textarea value={form.notes || ''} onChange={(e) => set('notes', e.target.value)} /></div>
      </div>
    </Modal>
  );
}
