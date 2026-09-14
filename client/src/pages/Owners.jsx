import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import { Card, StatCard, Button, Badge, Avatar, Modal, PageLoading, EmptyState } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { money, num, dateShort, label as fmtLabel } from '../format.js';

const TYPES = ['owner', 'landlord', 'investor'];
const EMPTY = { name: '', type: 'owner', phone: '', email: '', address: '', company: '', notes: '', assigned_agent_id: '' };

export default function Owners() {
  const navigate = useNavigate();
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [agents, setAgents] = useState([]);
  const [view, setView] = useState('grid');
  const [filters, setFilters] = useState({ q: '', type: '' });
  const [modal, setModal] = useState(null);

  const load = useCallback(async () => {
    const qs = new URLSearchParams();
    if (filters.q) qs.set('q', filters.q);
    if (filters.type) qs.set('type', filters.type);
    try {
      const r = await api.get(`/owners?${qs}`);
      setItems(r.items || []);
    } catch {
      // Fallback to clients endpoint filtering by type if needed
      try {
        const r = await api.get(`/clients?type=${filters.type || 'owner'}&q=${filters.q}`);
        setItems(r.items || []);
      } catch {
        setItems([]);
      }
    }
  }, [filters]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    api.get('/users').then((u) => setAgents(u.filter((x) => ['agent', 'manager', 'admin'].includes(x.role)))).catch(() => {});
  }, []);

  const totalProps = (items || []).reduce((s, o) => s + Number(o.property_count || 0), 0);
  const totalVal = (items || []).reduce((s, o) => s + Number(o.total_portfolio_value || 0), 0);
  const totalRent = (items || []).reduce((s, o) => s + Number(o.monthly_rental_income || 0), 0);
  const activeMaint = (items || []).reduce((s, o) => s + Number(o.active_maintenance || 0), 0);

  return (
    <Layout
      title="Property Owners & Landlords"
      subtitle={items ? `${num(items.length)} owners & landlords managed` : 'Loading…'}
      actions={<Button variant="primary" icon="plus" onClick={() => setModal({ ...EMPTY })}>Add Owner</Button>}
    >
      <div className="stat-grid mb-20">
        <StatCard icon="user" tone="purple" label="Total Owners" value={num((items || []).length)} delta={`${num(totalProps)} properties`} deltaDir="up" />
        <StatCard icon="building" tone="teal" label="Properties Managed" value={num(totalProps)} delta={money(totalVal, { compact: true })} deltaDir="up" />
        <StatCard icon="dollar" tone="orange" label="Monthly Rental Income" value={money(totalRent, { compact: true })} />
        <StatCard icon="wrench" tone="pink" label="Active Maintenance" value={num(activeMaint)} delta="work orders" deltaDir={activeMaint > 0 ? 'down' : 'up'} />
      </div>

      <div className="filters">
        <div className="search">
          <Icon name="search" size={15} />
          <input
            placeholder="Search owners, phone, email…"
            value={filters.q}
            onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))}
          />
        </div>
        <select value={filters.type} onChange={(e) => setFilters((f) => ({ ...f, type: e.target.value }))}>
          <option value="">All owner types</option>
          {TYPES.map((t) => <option key={t} value={t}>{fmtLabel(t)}</option>)}
        </select>
        <div className="spacer" />
        <button className="icon-btn" onClick={() => setView('grid')} title="Grid View" style={{ color: view === 'grid' ? 'var(--purple)' : 'var(--muted-2)' }}>
          <Icon name="grid" size={18} />
        </button>
        <button className="icon-btn" onClick={() => setView('list')} title="List View" style={{ color: view === 'list' ? 'var(--purple)' : 'var(--muted-2)' }}>
          <Icon name="list" size={18} />
        </button>
      </div>

      {!items ? (
        <PageLoading />
      ) : items.length === 0 ? (
        <Card>
          <EmptyState
            icon="building"
            title="No property owners or landlords found"
            sub="Add property owners to manage their properties, rental income, and agreements."
            action={<Button variant="primary" icon="plus" onClick={() => setModal({ ...EMPTY })}>Add Owner</Button>}
          />
        </Card>
      ) : view === 'grid' ? (
        <div className="agent-grid">
          {items.map((o) => (
            <div className="agent-card" key={o.id} onClick={() => navigate(`/owners/${o.id}`)}>
              <div className="ac-top">
                <Avatar name={o.name} size={54} />
                <Badge status={o.type === 'landlord' ? 'rented' : o.type === 'investor' ? 'negotiation' : 'available'}>
                  {fmtLabel(o.type)}
                </Badge>
              </div>
              <div className="ac-name">{o.name}</div>
              {o.company && <div className="ac-title">{o.company}</div>}
              <div className="ac-meta">
                <span><Icon name="mail" size={13} /> {o.email || 'No email'}</span>
                {o.phone && <span><Icon name="phone" size={13} /> {o.phone}</span>}
              </div>
              <div className="divider" style={{ margin: '14px 0 10px' }} />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 12 }}>
                <div>
                  <div className="muted" style={{ fontSize: 11, fontWeight: 700 }}>PROPERTIES</div>
                  <div style={{ fontWeight: 800, fontSize: 14, color: 'var(--ink)' }}>{num(o.property_count || 0)}</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className="muted" style={{ fontSize: 11, fontWeight: 700 }}>RENT / MO</div>
                  <div style={{ fontWeight: 800, fontSize: 14, color: 'var(--purple)' }}>{money(o.monthly_rental_income, { compact: true })}</div>
                </div>
              </div>
              <div className="ac-foot" style={{ marginTop: 12 }}>
                <span className="cell-sub">{o.agent_name ? `Agent: ${o.agent_name}` : 'Unassigned'}</span>
                {o.active_maintenance > 0 && (
                  <span className="badge lost" style={{ fontSize: 11 }}>{o.active_maintenance} repair</span>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <Card>
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Owner / Landlord</th>
                  <th>Type</th>
                  <th>Contact</th>
                  <th>Agent</th>
                  <th className="right">Properties</th>
                  <th className="right">Monthly Rent</th>
                  <th className="right">Repairs</th>
                  <th>Since</th>
                </tr>
              </thead>
              <tbody>
                {items.map((o) => (
                  <tr key={o.id} onClick={() => navigate(`/owners/${o.id}`)}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <Avatar name={o.name} size={40} />
                        <div>
                          <div className="cell-title">{o.name}</div>
                          {o.company && <div className="cell-sub">{o.company}</div>}
                        </div>
                      </div>
                    </td>
                    <td>
                      <Badge status={o.type === 'landlord' ? 'rented' : o.type === 'investor' ? 'negotiation' : 'available'}>
                        {fmtLabel(o.type)}
                      </Badge>
                    </td>
                    <td className="cell-sub">{o.phone || o.email || '—'}</td>
                    <td className="cell-sub">{o.agent_name || '—'}</td>
                    <td className="right cell-title">{num(o.property_count || 0)}</td>
                    <td className="right cell-title" style={{ color: 'var(--purple)' }}>{money(o.monthly_rental_income, { compact: true })}</td>
                    <td className="right">
                      {o.active_maintenance > 0 ? (
                        <span className="badge lost">{o.active_maintenance}</span>
                      ) : (
                        <span className="muted" style={{ fontSize: 12 }}>0</span>
                      )}
                    </td>
                    <td className="cell-sub">{dateShort(o.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {modal && (
        <OwnerModal
          data={modal}
          agents={agents}
          onClose={() => setModal(null)}
          onSaved={() => { setModal(null); load(); }}
        />
      )}
    </Layout>
  );
}

function OwnerModal({ data, agents, onClose, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState({ ...data, assigned_agent_id: data.assigned_agent_id ?? '' });
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    if (!form.name.trim()) return toast.error('Name is required');
    try {
      await api.post('/owners', {
        ...form,
        assigned_agent_id: form.assigned_agent_id === '' ? null : Number(form.assigned_agent_id),
      });
      toast.success('Owner profile created');
      onSaved();
    } catch (e) {
      toast.error(e.message);
    }
  };

  return (
    <Modal
      title="Add Property Owner / Landlord"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" icon="check" onClick={save}>Create Profile</Button>
        </>
      }
    >
      <div className="form-grid">
        <div className="field"><label>Owner / Company Name *</label><input value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. James Okoro" /></div>
        <div className="field"><label>Owner Type</label><select value={form.type} onChange={(e) => set('type', e.target.value)}>{TYPES.map((t) => <option key={t} value={t}>{fmtLabel(t)}</option>)}</select></div>
        <div className="field"><label>Phone Number</label><input value={form.phone || ''} onChange={(e) => set('phone', e.target.value)} placeholder="+1 202 555 0199" /></div>
        <div className="field"><label>Email Address</label><input value={form.email || ''} onChange={(e) => set('email', e.target.value)} placeholder="owner@example.com" /></div>
        <div className="field"><label>Company / Organization</label><input value={form.company || ''} onChange={(e) => set('company', e.target.value)} placeholder="e.g. Okoro Holdings LLC" /></div>
        <div className="field"><label>Assigned Agent</label><select value={form.assigned_agent_id} onChange={(e) => set('assigned_agent_id', e.target.value)}><option value="">Unassigned</option>{agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
        <div className="field full"><label>Mailing Address</label><input value={form.address || ''} onChange={(e) => set('address', e.target.value)} /></div>
        <div className="field full"><label>Notes / Agreements Terms</label><textarea value={form.notes || ''} onChange={(e) => set('notes', e.target.value)} placeholder="e.g. Manages 3 rental apartments. 10% management fee." /></div>
      </div>
    </Modal>
  );
}
