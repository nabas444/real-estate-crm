import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import { Card, Button, Badge, Avatar, Modal, PageLoading, EmptyState } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useToast } from '../components/Toast.jsx';
import { num, dateShort, label as fmtLabel } from '../format.js';

const TYPES = ['buyer', 'seller', 'tenant', 'landlord', 'owner', 'investor', 'agent', 'other'];
const EMPTY = { name: '', type: 'buyer', phone: '', email: '', address: '', company: '', notes: '', assigned_agent_id: '' };

export default function Clients() {
  const navigate = useNavigate();
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [agents, setAgents] = useState([]);
  const [filters, setFilters] = useState({ q: '', type: '' });
  const [modal, setModal] = useState(null);

  const load = useCallback(async () => {
    const qs = new URLSearchParams();
    if (filters.q) qs.set('q', filters.q);
    if (filters.type) qs.set('type', filters.type);
    const r = await api.get(`/clients?${qs}`);
    setItems(r.items);
  }, [filters]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { api.get('/users').then((u) => setAgents(u.filter((x) => ['agent', 'manager', 'admin'].includes(x.role)))).catch(() => {}); }, []);

  return (
    <Layout
      title="Clients"
      actions={<Button variant="primary" icon="plus" onClick={() => setModal({ ...EMPTY })}>Add Client</Button>}
    >
      <div className="filters">
        <div className="search">
          <Icon name="search" size={15} />
          <input placeholder="Search name, phone, email…" value={filters.q} onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))} />
        </div>
        <select value={filters.type} onChange={(e) => setFilters((f) => ({ ...f, type: e.target.value }))}>
          <option value="">All types</option>
          {TYPES.map((t) => <option key={t} value={t}>{fmtLabel(t)}</option>)}
        </select>
      </div>

      {!items ? <PageLoading /> : items.length === 0 ? (
        <Card><EmptyState icon="users" title="No clients yet" action={<Button variant="primary" icon="plus" onClick={() => setModal({ ...EMPTY })}>Add Client</Button>} /></Card>
      ) : (
        <Card>
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>Client</th><th>Type</th><th>Contact</th><th>Agent</th><th className="right">Deals</th><th>Since</th></tr></thead>
              <tbody>
                {items.map((c) => (
                  <tr key={c.id} onClick={() => navigate(`/clients/${c.id}`)}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <Avatar name={c.name} size={40} />
                        <div>
                          <div className="cell-title">{c.name}</div>
                          {c.company && <div className="cell-sub">{c.company}</div>}
                        </div>
                      </div>
                    </td>
                    <td><Badge status={c.type}>{fmtLabel(c.type)}</Badge></td>
                    <td className="cell-sub">{c.phone || c.email || '—'}</td>
                    <td className="cell-sub">{c.agent_name || '—'}</td>
                    <td className="right cell-title">{num(c.deal_count)}</td>
                    <td className="cell-sub">{dateShort(c.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {modal && (
        <ClientModal
          data={modal}
          agents={agents}
          onClose={() => setModal(null)}
          onSaved={() => { setModal(null); load(); }}
        />
      )}
    </Layout>
  );
}

function ClientModal({ data, agents, onClose, onSaved }) {
  const toast = useToast();
  const { user } = useAuth();
  const isPrivileged = user?.role === 'admin' || user?.role === 'manager' || user?.role === 'super_admin';
  const editing = Boolean(data.id);
  const defaultAgentId = editing
    ? (data.assigned_agent_id ?? '')
    : (isPrivileged ? (data.assigned_agent_id ?? '') : (user?.id || ''));

  const [form, setForm] = useState({ ...data, assigned_agent_id: defaultAgentId });
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    if (!form.name.trim()) return toast.error('Name is required');
    try {
      const payload = {
        ...form,
        assigned_agent_id: isPrivileged
          ? (form.assigned_agent_id === '' ? null : Number(form.assigned_agent_id))
          : (editing ? (data.assigned_agent_id ?? null) : (user?.id || null))
      };
      if (editing) {
        await api.put(`/clients/${data.id}`, payload);
        toast.success('Client updated');
      } else {
        await api.post('/clients', payload);
        toast.success('Client added');
      }
      onSaved();
    } catch (e) { toast.error(e.message); }
  };

  return (
    <Modal
      title={editing ? 'Edit Client' : 'New Client'}
      onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" icon="check" onClick={save}>{editing ? 'Save' : 'Create'}</Button></>}
    >
      <div className="form-grid">
        <div className="field"><label>Name *</label><input value={form.name} onChange={(e) => set('name', e.target.value)} /></div>
        <div className="field"><label>Type</label><select value={form.type} onChange={(e) => set('type', e.target.value)}>{TYPES.map((t) => <option key={t} value={t}>{fmtLabel(t)}</option>)}</select></div>
        <div className="field"><label>Phone</label><input value={form.phone || ''} onChange={(e) => set('phone', e.target.value)} /></div>
        <div className="field"><label>Email</label><input value={form.email || ''} onChange={(e) => set('email', e.target.value)} /></div>
        <div className="field"><label>Company</label><input value={form.company || ''} onChange={(e) => set('company', e.target.value)} /></div>
        <div className="field">
          <label>
            Assigned agent {!isPrivileged && <span style={{ fontSize: 11, color: 'var(--text-sub)' }}>({editing ? 'Admin managed' : 'Auto-assigned to you'})</span>}
          </label>
          <select
            value={form.assigned_agent_id}
            onChange={(e) => set('assigned_agent_id', e.target.value)}
            disabled={!isPrivileged}
            title={!isPrivileged ? "Only admins and managers can reassign clients" : undefined}
          >
            <option value="">Unassigned</option>
            {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </div>
        <div className="field full"><label>Address</label><input value={form.address || ''} onChange={(e) => set('address', e.target.value)} /></div>
        <div className="field full"><label>Notes</label><textarea value={form.notes || ''} onChange={(e) => set('notes', e.target.value)} /></div>
      </div>
    </Modal>
  );
}
