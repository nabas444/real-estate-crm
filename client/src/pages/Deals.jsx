import { useEffect, useState, useCallback } from 'react';
import Layout from '../components/Layout.jsx';
import { Card, Button, Badge, Avatar, Modal, Tabs, PageLoading, EmptyState } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import Kanban from '../components/Kanban.jsx';
import DocGeneratorModal from '../components/DocGeneratorModal.jsx';
import { api } from '../api.js';
import { useAuth, can } from '../auth.jsx';
import { useToast } from '../components/Toast.jsx';
import { money, num, label as fmtLabel, dateShort, toInputDate } from '../format.js';

const STAGES = [
  { key: 'new', title: 'New', accent: '#6E4CF0' },
  { key: 'qualified', title: 'Qualified', accent: '#4C8BF0' },
  { key: 'viewing', title: 'Viewing', accent: '#22C7A9' },
  { key: 'negotiation', title: 'Negotiation', accent: '#FF9F5A' },
  { key: 'agreement', title: 'Agreement', accent: '#FFC24B' },
  { key: 'closed_won', title: 'Closed Won', accent: '#22C55E' },
  { key: 'closed_lost', title: 'Closed Lost', accent: '#F0506E' },
];
const PAYMENT = ['pending', 'partial', 'paid', 'overdue'];
const EMPTY = { title: '', client_id: '', property_id: '', agent_id: '', stage: 'new', value: '', commission: '', expected_close: '', payment_status: 'pending', notes: '' };

export default function Deals() {
  const toast = useToast();
  const { user } = useAuth();
  const [view, setView] = useState('pipeline'); // 'pipeline' | 'closed' | 'all'
  const [pipeline, setPipeline] = useState(null);
  const [allDeals, setAllDeals] = useState([]);
  const [modal, setModal] = useState(null);
  const [docDeal, setDocDeal] = useState(null);
  const [q, setQ] = useState('');
  const [refs, setRefs] = useState({ clients: [], properties: [], agents: [] });

  const loadPipeline = useCallback(() => api.get('/deals/pipeline').then(setPipeline), []);
  const loadList = useCallback(() => api.get(`/deals?q=${encodeURIComponent(q)}`).then((r) => setAllDeals(r.items || [])), [q]);

  useEffect(() => { loadPipeline(); }, [loadPipeline]);
  useEffect(() => { loadList(); }, [loadList]);

  useEffect(() => {
    Promise.all([
      api.get('/clients?limit=500').then((r) => r.items).catch(() => []),
      api.get('/properties?limit=500').then((r) => r.items).catch(() => []),
      api.get('/users').then((u) => u.filter((x) => ['agent', 'manager', 'admin'].includes(x.role))).catch(() => []),
    ]).then(([clients, properties, agents]) => setRefs({ clients, properties, agents }));
  }, []);

  const items = pipeline ? Object.fromEntries(Object.entries(pipeline).map(([k, v]) => [k, v.items])) : {};
  const totalValue = pipeline ? Object.values(pipeline).reduce((s, v) => s + Number(v.value || 0), 0) : 0;
  const wonValue = pipeline?.closed_won?.value || 0;
  const wonCount = pipeline?.closed_won?.count || 0;

  const move = async (id, stage) => {
    let moved;
    setPipeline((pl) => {
      const next = {};
      for (const k of Object.keys(pl)) {
        const kept = pl[k].items.filter((d) => { if (d.id === id) { moved = { ...d, stage }; return false; } return true; });
        next[k] = { items: kept, count: kept.length, value: kept.reduce((s, d) => s + Number(d.value || 0), 0) };
      }
      if (moved) {
        const arr = [moved, ...next[stage].items];
        next[stage] = { items: arr, count: arr.length, value: arr.reduce((s, d) => s + Number(d.value || 0), 0) };
      }
      return next;
    });
    try {
      await api.patch(`/deals/${id}/stage`, { stage });
      if (stage === 'closed_won') toast.success('Deal won! 🎉 Commission recorded.');
      loadList();
    } catch (e) {
      toast.error(e.message);
      loadPipeline();
    }
  };

  const renderCard = (d) => (
    <>
      <div className="kc-title">{d.title}</div>
      <div className="kc-sub">{d.client_name || 'No client'}{d.property_title ? ` · ${d.property_title}` : ''}</div>
      <div className="kc-foot">
        <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--purple)' }}>{money(d.value, { compact: true })}</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            title="Generate Agreement / Contract"
            style={{
              background: '#f5f3ff',
              border: '1px solid #ddd6fe',
              borderRadius: 6,
              padding: '2px 5px',
              cursor: 'pointer',
              color: 'var(--purple)',
              display: 'inline-flex',
              alignItems: 'center',
            }}
            onClick={(e) => {
              e.stopPropagation();
              setDocDeal(d);
            }}
          >
            <Icon name="printer" size={12} />
          </button>
          {d.agent_name ? <Avatar name={d.agent_name} size={24} /> : <Badge status={d.payment_status} />}
        </div>
      </div>
    </>
  );

  const closedDeals = allDeals.filter((d) => ['closed_won', 'closed_lost'].includes(d.stage));
  const displayList = view === 'closed' ? closedDeals : allDeals;

  return (
    <Layout
      title="Sales &amp; Deals"
      actions={
        <div style={{ display: 'flex', gap: 8 }}>
          <Button variant="ghost" icon="printer" onClick={() => setDocDeal({})}>Doc Generator</Button>
          <Button variant="primary" icon="plus" onClick={() => setModal({ ...EMPTY, agent_id: user?.role === 'agent' ? user.id : '' })}>New Deal</Button>
        </div>
      }
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <Tabs
          tabs={[
            { value: 'pipeline', label: 'Pipeline' },
            { value: 'closed', label: 'Closed Deals', count: closedDeals.length },
            { value: 'all', label: 'All Deals', count: allDeals.length },
          ]}
          active={view}
          onChange={setView}
        />

        {view !== 'pipeline' && (
          <div className="filters" style={{ margin: 0 }}>
            <div className="search" style={{ minWidth: 0, flex: '1 1 200px', maxWidth: '100%' }}>
              <Icon name="search" size={15} />
              <input placeholder="Search deals…" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          </div>
        )}
      </div>

      {view === 'pipeline' ? (
        !pipeline ? <PageLoading /> : (
          <Kanban
            columns={STAGES.map((s) => ({ ...s, meta: `${pipeline[s.key]?.count || 0} · ${money(pipeline[s.key]?.value || 0, { compact: true })}` }))}
            items={items}
            getId={(d) => d.id}
            renderCard={renderCard}
            onMove={move}
            onCardClick={(d) => setModal({ ...EMPTY, ...d, client_id: d.client_id ?? '', property_id: d.property_id ?? '', agent_id: d.agent_id ?? '', value: d.value ?? '', commission: d.commission ?? '', expected_close: toInputDate(d.expected_close) })}
          />
        )
      ) : (
        displayList.length === 0 ? (
          <Card><EmptyState icon="briefcase" title="No deals found" action={<Button variant="primary" icon="plus" onClick={() => setModal({ ...EMPTY })}>New Deal</Button>} /></Card>
        ) : (
          <Card>
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Deal Title</th>
                    <th>Client</th>
                    <th>Property</th>
                    <th>Stage</th>
                    <th>Agent</th>
                    <th>Expected Close</th>
                    <th>Payment</th>
                    <th className="right">Value</th>
                    <th className="right">Commission</th>
                    <th className="right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {displayList.map((d) => (
                    <tr
                      key={d.id}
                      onClick={() => setModal({ ...EMPTY, ...d, client_id: d.client_id ?? '', property_id: d.property_id ?? '', agent_id: d.agent_id ?? '', value: d.value ?? '', commission: d.commission ?? '', expected_close: toInputDate(d.expected_close) })}
                      style={{ cursor: 'pointer' }}
                    >
                      <td className="cell-title">{d.title}</td>
                      <td className="cell-sub">{d.client_name || '—'}</td>
                      <td className="cell-sub">{d.property_title || '—'}</td>
                      <td><Badge status={d.stage} /></td>
                      <td className="cell-sub">{d.agent_name || '—'}</td>
                      <td className="cell-sub">{dateShort(d.expected_close)}</td>
                      <td><Badge status={d.payment_status} /></td>
                      <td className="right cell-title">{money(d.value)}</td>
                      <td className="right cell-sub" style={{ color: '#16a34a', fontWeight: 700 }}>{money(d.commission)}</td>
                      <td className="right" onClick={(e) => e.stopPropagation()}>
                        <Button
                          variant="ghost"
                          size="sm"
                          icon="printer"
                          onClick={() => setDocDeal(d)}
                          title="Generate Agreement"
                        >
                          Doc
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )
      )}

      {modal && (
        <DealModal
          data={modal}
          refs={refs}
          canDelete={can(user, 'admin', 'manager')}
          onClose={() => setModal(null)}
          onGenerateDoc={(d) => {
            setModal(null);
            setDocDeal(d);
          }}
          onSaved={() => { setModal(null); loadPipeline(); loadList(); }}
        />
      )}

      {docDeal && (
        <DocGeneratorModal
          initialProperty={refs.properties.find((p) => p.id === docDeal.property_id)}
          initialClient={refs.clients.find((c) => c.id === docDeal.client_id)}
          initialAmount={docDeal.value}
          onClose={() => setDocDeal(null)}
          onSaved={() => {
            setDocDeal(null);
            loadPipeline();
            loadList();
          }}
        />
      )}
    </Layout>
  );
}

function DealModal({ data, refs, canDelete, onClose, onGenerateDoc, onSaved }) {
  const toast = useToast();
  const { user } = useAuth();
  const isPrivileged = user?.role === 'admin' || user?.role === 'manager' || user?.role === 'super_admin';
  const canEditFinance = isPrivileged || user?.role === 'accountant';
  const editing = Boolean(data.id);
  const defaultAgentId = editing
    ? (data.agent_id ?? '')
    : (isPrivileged ? (data.agent_id ?? '') : (user?.id || ''));

  const [form, setForm] = useState({ ...data, agent_id: defaultAgentId });
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const payload = () => ({
    ...form,
    client_id: form.client_id === '' ? null : Number(form.client_id),
    property_id: form.property_id === '' ? null : Number(form.property_id),
    agent_id: isPrivileged
      ? (form.agent_id === '' ? null : Number(form.agent_id))
      : (editing ? (data.agent_id ?? null) : (user?.id || null)),
    value: form.value === '' ? 0 : Number(form.value),
    commission: canEditFinance ? (form.commission === '' ? 0 : Number(form.commission)) : Number(data.commission || 0),
    payment_status: canEditFinance ? form.payment_status : (data.payment_status || 'pending'),
    expected_close: form.expected_close || null,
  });

  const save = async () => {
    if (!form.title.trim()) return toast.error('Title is required');
    try {
      if (editing) await api.put(`/deals/${form.id}`, payload());
      else await api.post('/deals', payload());
      toast.success(editing ? 'Deal updated' : 'Deal created');
      onSaved();
    } catch (e) { toast.error(e.message); }
  };

  const del = async () => { await api.del(`/deals/${form.id}`); toast.success('Deal deleted'); onSaved(); };

  const onValue = (v) => {
    set('value', v);
    if (canEditFinance && !form.commission && v) set('commission', Math.round(Number(v) * 0.025));
  };

  return (
    <Modal
      title={editing ? form.title : 'New Deal'}
      onClose={onClose}
      footer={<>
        {editing && canDelete && <Button variant="danger" icon="trash" onClick={del}>Delete</Button>}
        {editing && (
          <Button variant="ghost" icon="printer" onClick={() => onGenerateDoc(form)}>
            Generate Agreement
          </Button>
        )}
        <div className="spacer" />
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon="check" onClick={save}>{editing ? 'Save' : 'Create'}</Button>
      </>}
    >
      <div className="form-grid">
        <div className="field full"><label>Title *</label><input value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. Hawthorne sale — Chen" /></div>
        <div className="field"><label>Client</label><select value={form.client_id} onChange={(e) => set('client_id', e.target.value)}><option value="">—</option>{refs.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        <div className="field"><label>Property</label><select value={form.property_id} onChange={(e) => set('property_id', e.target.value)}><option value="">—</option>{refs.properties.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select></div>
        <div className="field">
          <label>
            Agent {!isPrivileged && <span style={{ fontSize: 11, color: 'var(--text-sub)' }}>({editing ? 'Admin managed' : 'Auto-assigned to you'})</span>}
          </label>
          <select
            value={form.agent_id}
            onChange={(e) => set('agent_id', e.target.value)}
            disabled={!isPrivileged}
            title={!isPrivileged ? "Only admins and managers can reassign deals" : undefined}
          >
            <option value="">—</option>
            {refs.agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </div>
        <div className="field"><label>Stage</label><select value={form.stage} onChange={(e) => set('stage', e.target.value)}>{STAGES.map((s) => <option key={s.key} value={s.key}>{s.title}</option>)}</select></div>
        <div className="field"><label>Deal value</label><input type="number" value={form.value} onChange={(e) => onValue(e.target.value)} /></div>
        <div className="field">
          <label>
            Commission {!canEditFinance && <span style={{ fontSize: 11, color: 'var(--text-sub)' }}>(Admin managed)</span>}
          </label>
          <input
            type="number"
            value={form.commission}
            onChange={(e) => set('commission', e.target.value)}
            disabled={!canEditFinance}
            title={!canEditFinance ? "Commission is managed by administrators and accountants" : undefined}
          />
        </div>
        <div className="field"><label>Expected close</label><input type="date" value={form.expected_close || ''} onChange={(e) => set('expected_close', e.target.value)} /></div>
        <div className="field">
          <label>
            Payment status {!canEditFinance && <span style={{ fontSize: 11, color: 'var(--text-sub)' }}>(Admin managed)</span>}
          </label>
          <select
            value={form.payment_status}
            onChange={(e) => set('payment_status', e.target.value)}
            disabled={!canEditFinance}
            title={!canEditFinance ? "Payment status is managed by administrators and accountants" : undefined}
          >
            {PAYMENT.map((p) => <option key={p} value={p}>{fmtLabel(p)}</option>)}
          </select>
        </div>
        <div className="field full"><label>Notes</label><textarea value={form.notes || ''} onChange={(e) => set('notes', e.target.value)} /></div>
      </div>
    </Modal>
  );
}
