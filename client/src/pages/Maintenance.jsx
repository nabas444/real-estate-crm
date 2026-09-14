import { useEffect, useState, useCallback } from 'react';
import Layout from '../components/Layout.jsx';
import { Card, Button, Badge, Tabs, Modal, PageLoading, EmptyState } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { money, dateShort, label as fmtLabel } from '../format.js';

const STATUSES = ['reported', 'assigned', 'in_progress', 'completed'];
const PRIORITIES = ['low', 'medium', 'high'];
const TABS = [{ value: '', label: 'All' }, ...STATUSES.map((s) => ({ value: s, label: fmtLabel(s) }))];
const EMPTY = { property_id: '', tenant_client_id: '', title: '', problem: '', priority: 'medium', assigned_to: '', cost: '', status: 'reported', notes: '' };

export default function Maintenance() {
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [status, setStatus] = useState('');
  const [modal, setModal] = useState(null);
  const [refs, setRefs] = useState({ properties: [], clients: [], agents: [] });

  const load = useCallback(() => {
    const qs = status ? `?status=${status}` : '';
    return api.get(`/maintenance${qs}`).then((r) => setItems(r.items));
  }, [status]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    Promise.all([
      api.get('/properties?limit=500').then((r) => r.items).catch(() => []),
      api.get('/clients?limit=500').then((r) => r.items).catch(() => []),
      api.get('/users').then((u) => u.filter((x) => ['agent', 'manager', 'admin'].includes(x.role))).catch(() => []),
    ]).then(([properties, clients, agents]) => setRefs({ properties, clients, agents }));
  }, []);

  const advance = async (m, e) => {
    e.stopPropagation();
    const idx = STATUSES.indexOf(m.status);
    const next = STATUSES[Math.min(idx + 1, STATUSES.length - 1)];
    if (next === m.status) return;
    const body = { status: next };
    if (next === 'completed') body.completed_at = new Date().toISOString().slice(0, 10);
    await api.put(`/maintenance/${m.id}`, body);
    toast.success(`Marked ${fmtLabel(next)}`);
    load();
  };

  return (
    <Layout
      title="Maintenance"
      subtitle="Property upkeep & work orders"
      actions={<Button variant="primary" icon="plus" onClick={() => setModal({ ...EMPTY })}>New Request</Button>}
    >
      <Tabs tabs={TABS} active={status} onChange={setStatus} />

      {!items ? <PageLoading /> : items.length === 0 ? (
        <Card><EmptyState icon="wrench" title="No maintenance requests" sub="Log the first work order to track it here." /></Card>
      ) : (
        <Card>
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>Request</th><th>Property</th><th>Priority</th><th>Assignee</th><th>Status</th><th className="right">Cost</th><th></th></tr></thead>
              <tbody>
                {items.map((m) => (
                  <tr key={m.id} onClick={() => setModal({ ...EMPTY, ...m, property_id: m.property_id ?? '', tenant_client_id: m.tenant_client_id ?? '', assigned_to: m.assigned_to ?? '', cost: m.cost ?? '' })}>
                    <td>
                      <div className="cell-title">{m.title}</div>
                      {m.problem && <div className="cell-sub">{m.problem.slice(0, 48)}{m.problem.length > 48 ? '…' : ''}</div>}
                    </td>
                    <td className="cell-sub">{m.property_title || '—'}</td>
                    <td><Badge status={m.priority}>{fmtLabel(m.priority)}</Badge></td>
                    <td className="cell-sub">{m.assignee_name || '—'}</td>
                    <td><Badge status={m.status} /></td>
                    <td className="right cell-title">{money(m.cost)}</td>
                    <td className="right" onClick={(e) => e.stopPropagation()}>
                      {m.status !== 'completed' && <button className="icon-btn sm" onClick={(e) => advance(m, e)} title="Advance status" style={{ color: 'var(--purple)' }}><Icon name="chevronRight" size={16} /></button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {modal && <MaintModal data={modal} refs={refs} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }} />}
    </Layout>
  );
}

function MaintModal({ data, refs, onClose, onSaved }) {
  const toast = useToast();
  const editing = Boolean(data.id);
  const [form, setForm] = useState(data);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    if (!form.title.trim()) return toast.error('Title is required');
    const body = {
      ...form,
      property_id: form.property_id === '' ? null : Number(form.property_id),
      tenant_client_id: form.tenant_client_id === '' ? null : Number(form.tenant_client_id),
      assigned_to: form.assigned_to === '' ? null : Number(form.assigned_to),
      cost: form.cost === '' ? 0 : Number(form.cost),
    };
    if (form.status === 'completed' && !form.completed_at) body.completed_at = new Date().toISOString().slice(0, 10);
    try {
      if (editing) await api.put(`/maintenance/${form.id}`, body);
      else await api.post('/maintenance', body);
      toast.success(editing ? 'Request updated' : 'Request logged');
      onSaved();
    } catch (e) { toast.error(e.message); }
  };

  const del = async () => { await api.del(`/maintenance/${form.id}`); toast.success('Request deleted'); onSaved(); };

  return (
    <Modal
      title={editing ? 'Edit Request' : 'New Maintenance Request'}
      onClose={onClose}
      footer={<>
        {editing && <Button variant="danger" icon="trash" onClick={del}>Delete</Button>}
        <div className="spacer" />
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon="check" onClick={save}>{editing ? 'Save' : 'Create'}</Button>
      </>}
    >
      <div className="form-grid">
        <div className="field full"><label>Title *</label><input value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. Leaking kitchen faucet" /></div>
        <div className="field"><label>Property</label><select value={form.property_id} onChange={(e) => set('property_id', e.target.value)}><option value="">—</option>{refs.properties.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select></div>
        <div className="field"><label>Tenant / reporter</label><select value={form.tenant_client_id} onChange={(e) => set('tenant_client_id', e.target.value)}><option value="">—</option>{refs.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        <div className="field"><label>Priority</label><select value={form.priority} onChange={(e) => set('priority', e.target.value)}>{PRIORITIES.map((p) => <option key={p} value={p}>{fmtLabel(p)}</option>)}</select></div>
        <div className="field"><label>Status</label><select value={form.status} onChange={(e) => set('status', e.target.value)}>{STATUSES.map((s) => <option key={s} value={s}>{fmtLabel(s)}</option>)}</select></div>
        <div className="field"><label>Assigned to</label><select value={form.assigned_to} onChange={(e) => set('assigned_to', e.target.value)}><option value="">—</option>{refs.agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
        <div className="field"><label>Estimated cost</label><input type="number" value={form.cost} onChange={(e) => set('cost', e.target.value)} /></div>
        <div className="field full"><label>Problem details</label><textarea value={form.problem || ''} onChange={(e) => set('problem', e.target.value)} /></div>
        <div className="field full"><label>Notes</label><textarea value={form.notes || ''} onChange={(e) => set('notes', e.target.value)} /></div>
      </div>
    </Modal>
  );
}
