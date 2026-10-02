import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import { Card, Button, Badge, Avatar, Modal, PageLoading, EmptyState } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import { api } from '../api.js';
import { useAuth, can } from '../auth.jsx';
import { useToast } from '../components/Toast.jsx';
import { num, label as fmtLabel } from '../format.js';

const ROLES = ['admin', 'manager', 'agent', 'accountant'];
const EMPTY = { name: '', email: '', password: '', phone: '', role: 'agent', title: '', commission_rate: 2.5 };

export default function Agents() {
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const [items, setItems] = useState(null);
  const [role, setRole] = useState('');
  const [modal, setModal] = useState(null);
  const isAdmin = can(user, 'admin');

  const load = useCallback(() => api.get('/users').then(setItems), []);
  useEffect(() => { load(); }, [load]);

  const filtered = (items || []).filter((u) => !role || u.role === role);

  return (
    <Layout
      title="Team"
      actions={isAdmin && <Button variant="primary" icon="plus" onClick={() => setModal({ ...EMPTY })}>Add Member</Button>}
    >
      <div className="filters">
        <div className="seg">
          <button className={role === '' ? 'active' : ''} onClick={() => setRole('')}>All</button>
          {ROLES.map((r) => <button key={r} className={role === r ? 'active' : ''} onClick={() => setRole(r)}>{fmtLabel(r)}</button>)}
        </div>
      </div>

      {!items ? <PageLoading /> : filtered.length === 0 ? (
        <Card><EmptyState icon="users" title="No team members" /></Card>
      ) : (
        <div className="agent-grid">
          {filtered.map((u) => (
            <div className="agent-card" key={u.id} onClick={() => navigate(`/agents/${u.id}`)}>
              <div className="ac-top">
                <Avatar src={u.avatar_url} name={u.name} size={56} />
                <Badge status={u.active ? 'available' : 'off_market'}>{u.active ? 'Active' : 'Inactive'}</Badge>
              </div>
              <div className="ac-name">{u.name}</div>
              <div className="ac-title">{u.title || fmtLabel(u.role)}</div>
              <div className="ac-meta">
                <span><Icon name="mail" size={13} /> {u.email}</span>
                {u.phone && <span><Icon name="phone" size={13} /> {u.phone}</span>}
              </div>
              <div className="ac-foot">
                <Badge status={u.role === 'admin' ? 'negotiation' : u.role === 'manager' ? 'viewing' : u.role === 'accountant' ? 'agreement' : 'new'}>{fmtLabel(u.role)}</Badge>
                {u.commission_rate != null && (
                  <span className="muted" style={{ fontSize: 12, fontWeight: 700 }}>{num(u.commission_rate)}% comm.</span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {modal && <AgentModal data={modal} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }} />}
    </Layout>
  );
}

function AgentModal({ data, onClose, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState(data);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    if (!form.name.trim() || !form.email.trim() || !form.password) return toast.error('Name, email and password are required');
    try {
      await api.post('/users', { ...form, commission_rate: Number(form.commission_rate) || 0 });
      toast.success('Team member added');
      onSaved();
    } catch (e) { toast.error(e.message); }
  };

  return (
    <Modal
      title="Add Team Member"
      onClose={onClose}
      footer={<><div className="spacer" /><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" icon="check" onClick={save}>Create</Button></>}
    >
      <div className="form-grid">
        <div className="field"><label>Full name *</label><input value={form.name} onChange={(e) => set('name', e.target.value)} /></div>
        <div className="field"><label>Email *</label><input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} /></div>
        <div className="field"><label>Password *</label><input type="password" value={form.password} onChange={(e) => set('password', e.target.value)} /></div>
        <div className="field"><label>Phone</label><input value={form.phone} onChange={(e) => set('phone', e.target.value)} /></div>
        <div className="field"><label>Role</label><select value={form.role} onChange={(e) => set('role', e.target.value)}>{ROLES.map((r) => <option key={r} value={r}>{fmtLabel(r)}</option>)}</select></div>
        <div className="field"><label>Job title</label><input value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. Senior Agent" /></div>
        <div className="field"><label>Commission rate (%)</label><input type="number" step="0.1" value={form.commission_rate} onChange={(e) => set('commission_rate', e.target.value)} /></div>
      </div>
    </Modal>
  );
}
