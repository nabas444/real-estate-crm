import { useEffect, useState, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import { Card, CardHead, StatCard, Button, Badge, Avatar, Modal, PageLoading } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import { api } from '../api.js';
import { useAuth, can } from '../auth.jsx';
import { useToast } from '../components/Toast.jsx';
import { money, num, dateShort, label as fmtLabel } from '../format.js';

const ROLES = ['admin', 'manager', 'agent', 'accountant'];

export default function AgentDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { user, setUser } = useAuth();
  const [a, setA] = useState(null);
  const [modal, setModal] = useState(false);
  const isAdmin = can(user, 'admin');
  const isSelf = user?.id === Number(id);

  const load = useCallback(() => api.get(`/users/${id}`).then(setA).catch(() => { toast.error('Not found'); navigate('/agents'); }), [id]);
  useEffect(() => { load(); }, [load]);

  const onAvatar = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      const updated = await api.upload('/files/avatar', fd);
      setUser((prev) => ({ ...prev, ...updated }));
      toast.success('Photo updated');
      load();
    } catch (err) { toast.error(err.message); }
  };

  if (!a) return <Layout title="Team member"><PageLoading /></Layout>;
  const p = a.performance || {};
  const convRate = p.leads_received ? Math.round((p.leads_converted / p.leads_received) * 100) : 0;

  const right = (
    <Card>
      <div style={{ textAlign: 'center' }}>
        <Avatar src={a.avatar_url} name={a.name} size={84} />
        <h2 style={{ margin: '12px 0 2px', fontSize: 19 }}>{a.name}</h2>
        <div className="muted" style={{ fontWeight: 600 }}>{a.title || fmtLabel(a.role)}</div>
        <div style={{ marginTop: 8 }}><Badge status={a.active ? 'available' : 'off_market'}>{a.active ? 'Active' : 'Inactive'}</Badge></div>
      </div>
      <div className="divider" />
      <div className="kv"><span className="k">Role</span><span className="v">{fmtLabel(a.role)}</span></div>
      <div className="kv"><span className="k">Email</span><span className="v">{a.email}</span></div>
      <div className="kv"><span className="k">Phone</span><span className="v">{a.phone || '—'}</span></div>
      {a.commission_rate != null && (
        <div className="kv"><span className="k">Commission</span><span className="v">{num(a.commission_rate)}%</span></div>
      )}
      <div className="kv"><span className="k">Joined</span><span className="v">{dateShort(a.created_at)}</span></div>
      {(isAdmin || isSelf) && (
        <>
          <div className="divider" />
          {isSelf && (
            <label className="btn ghost block" style={{ cursor: 'pointer', marginBottom: 10 }}>
              <Icon name="camera" size={16} /> Update photo
              <input type="file" accept="image/*" hidden onChange={onAvatar} />
            </label>
          )}
          {isAdmin && <Button variant="ghost" icon="edit" className="block" onClick={() => setModal(true)}>Edit member</Button>}
        </>
      )}
    </Card>
  );

  return (
    <Layout
      title={a.name}
      subtitle={`${fmtLabel(a.role)} · ${a.email}`}
      right={right}
      actions={<Button variant="ghost" icon="chevronLeft" onClick={() => navigate('/agents')}>All Team</Button>}
    >
      <div className="stat-grid">
        <StatCard icon="briefcase" tone="purple" label="Deals Closed" value={num(p.deals_closed)} />
        <StatCard icon="dollar" tone="green" label="Revenue Generated" value={money(p.revenue_generated, { compact: true })} />
        {p.commission_earned != null && (
          <StatCard icon="award" tone="orange" label="Commission Earned" value={money(p.commission_earned, { compact: true })} />
        )}
        <StatCard icon="home" tone="teal" label="Active Listings" value={num(p.listings)} />
      </div>

      <div className="row" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <Card>
          <CardHead title="Lead Performance" />
          <div className="kv"><span className="k">Leads received</span><span className="v">{num(p.leads_received)}</span></div>
          <div className="kv"><span className="k">Leads converted</span><span className="v">{num(p.leads_converted)}</span></div>
          <div className="kv"><span className="k">Conversion rate</span><span className="v">{convRate}%</span></div>
          <div className="progress" style={{ marginTop: 10 }}><span style={{ width: `${convRate}%` }} /></div>
        </Card>
        <Card>
          <CardHead title="Activity" />
          <div className="kv"><span className="k">Viewings conducted</span><span className="v">{num(p.viewings)}</span></div>
          <div className="kv"><span className="k">Listings managed</span><span className="v">{num(p.listings)}</span></div>
          <div className="kv"><span className="k">Deals won</span><span className="v">{num(p.deals_closed)}</span></div>
        </Card>
      </div>

      {modal && <EditModal data={a} onClose={() => setModal(false)} onSaved={() => { setModal(false); load(); }} />}
    </Layout>
  );
}

function EditModal({ data, onClose, onSaved }) {
  const toast = useToast();
  const { user } = useAuth();
  const [form, setForm] = useState({ name: data.name, email: data.email, phone: data.phone || '', role: data.role, title: data.title || '', commission_rate: data.commission_rate, active: data.active, password: '' });
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    const body = { ...form, commission_rate: Number(form.commission_rate) || 0 };
    if (!body.password) delete body.password;
    try {
      await api.put(`/users/${data.id}`, body);
      toast.success('Member updated');
      onSaved();
    } catch (e) { toast.error(e.message); }
  };

  const deactivate = async () => {
    try { await api.del(`/users/${data.id}`); toast.success('Member deactivated'); onSaved(); }
    catch (e) { toast.error(e.message); }
  };

  return (
    <Modal
      title={`Edit ${data.name}`}
      onClose={onClose}
      footer={<>
        {data.id !== user?.id && data.active && <Button variant="danger" icon="trash" onClick={deactivate}>Deactivate</Button>}
        <div className="spacer" />
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon="check" onClick={save}>Save</Button>
      </>}
    >
      <div className="form-grid">
        <div className="field"><label>Full name</label><input value={form.name} onChange={(e) => set('name', e.target.value)} /></div>
        <div className="field"><label>Email</label><input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} /></div>
        <div className="field"><label>Phone</label><input value={form.phone} onChange={(e) => set('phone', e.target.value)} /></div>
        <div className="field"><label>Role</label><select value={form.role} onChange={(e) => set('role', e.target.value)}>{ROLES.map((r) => <option key={r} value={r}>{fmtLabel(r)}</option>)}</select></div>
        <div className="field"><label>Job title</label><input value={form.title} onChange={(e) => set('title', e.target.value)} /></div>
        <div className="field"><label>Commission rate (%)</label><input type="number" step="0.1" value={form.commission_rate} onChange={(e) => set('commission_rate', e.target.value)} /></div>
        <div className="field"><label>Status</label><select value={form.active ? '1' : '0'} onChange={(e) => set('active', e.target.value === '1')}><option value="1">Active</option><option value="0">Inactive</option></select></div>
        <div className="field"><label>Reset password</label><input type="password" value={form.password} onChange={(e) => set('password', e.target.value)} placeholder="Leave blank to keep" /></div>
      </div>
    </Modal>
  );
}
