import { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import { Card, Button, Badge, Avatar, Tabs, Modal, PageLoading, EmptyState, Skeleton, CardSkeleton, TableSkeleton } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import Kanban from '../components/Kanban.jsx';
import SmartMatchModal from '../components/SmartMatchModal.jsx';
import { api } from '../api.js';
import { useAuth, can } from '../auth.jsx';
import { useToast } from '../components/Toast.jsx';
import { money, num, dateShort, fromNow, label as fmtLabel, toInputDate } from '../format.js';

const STAGES = [
  { key: 'new', title: 'New', accent: '#6E4CF0' },
  { key: 'contacted', title: 'Contacted', accent: '#4C8BF0' },
  { key: 'interested', title: 'Interested', accent: '#22C7A9' },
  { key: 'viewing', title: 'Viewing', accent: '#FF9F5A' },
  { key: 'negotiation', title: 'Negotiation', accent: '#FFC24B' },
  { key: 'converted', title: 'Converted', accent: '#22C55E' },
  { key: 'lost', title: 'Lost', accent: '#F0506E' },
];
const SOURCES = ['website', 'referral', 'social', 'portal', 'walk_in', 'advertisement', 'other'];
const INTENTS = ['buy', 'rent', 'sell', 'invest'];

const EMPTY = { name: '', phone: '', email: '', source: 'website', intent: 'buy', property_type: '', budget_min: '', budget_max: '', preferred_location: '', status: 'new', score: 50, assigned_agent_id: '', notes: '', next_followup: '', interest_type: 'property', interested_vehicle_id: '', wants_financing: false };

export default function Leads() {
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const targetLeadId = searchParams.get('id');
  const [view, setView] = useState('pipeline'); // 'pipeline' | 'all' | 'followups' | 'converted'
  const [pipeline, setPipeline] = useState(null);
  const [list, setList] = useState(null);
  const [agents, setAgents] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [modal, setModal] = useState(null); // { mode:'new'|'edit', lead }
  const [matchLead, setMatchLead] = useState(null);
  const [q, setQ] = useState('');
  const [agentFilter, setAgentFilter] = useState('');
  const [interestFilter, setInterestFilter] = useState('all');

  const loadPipeline = useCallback(() => {
    const qParams = interestFilter !== 'all' ? `?interest_type=${interestFilter}` : '';
    api.get(`/leads/pipeline${qParams}`).then(setPipeline);
  }, [interestFilter]);

  const loadList = useCallback(() => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (interestFilter !== 'all') params.set('interest_type', interestFilter);
    const qs = params.toString() ? `?${params.toString()}` : '';
    api.get(`/leads${qs}`).then((r) => setList(r.items));
  }, [q, interestFilter]);

  useEffect(() => { loadPipeline(); }, [loadPipeline]);
  useEffect(() => { loadList(); }, [loadList]);
  useEffect(() => {
    api.get('/users').then((u) => setAgents(u.filter((x) => ['agent', 'manager', 'admin'].includes(x.role)))).catch(() => {});
    api.get('/vehicles?limit=100').then((r) => setVehicles(r.items || [])).catch(() => {});
  }, []);

  useEffect(() => {
    if (targetLeadId) {
      api.get(`/leads/${targetLeadId}`)
        .then((full) => {
          if (full && full.id) {
            setModal({ mode: 'edit', lead: full });
          }
        })
        .catch(() => {});
    }
  }, [targetLeadId]);

  const move = async (id, stage) => {
    setPipeline((pl) => {
      const next = {};
      let moved;
      for (const k of Object.keys(pl)) {
        next[k] = pl[k].filter((l) => { if (l.id === id) { moved = { ...l, status: stage }; return false; } return true; });
      }
      if (moved) next[stage] = [moved, ...(next[stage] || [])];
      return next;
    });
    try {
      await api.patch(`/leads/${id}/status`, { status: stage });
      loadList();
    } catch (e) {
      toast.error(e.message);
      loadPipeline();
    }
  };

  const openNew = () => setModal({ mode: 'new', lead: { ...EMPTY } });
  const openEdit = async (lead) => {
    const full = await api.get(`/leads/${lead.id}`);
    setModal({ mode: 'edit', lead: full });
  };

  const counts = pipeline ? Object.fromEntries(Object.entries(pipeline).map(([k, v]) => [k, v.length])) : {};
  const totalLeads = Object.values(counts).reduce((a, b) => a + b, 0);

  const todayStr = new Date().toISOString().slice(0, 10);
  const allItems = list || [];
  const dueFollowups = allItems.filter((l) => l.next_followup && l.next_followup.slice(0, 10) <= todayStr && l.status !== 'converted' && l.status !== 'lost');
  const convertedList = allItems.filter((l) => l.status === 'converted');

  const filteredList = (
    view === 'followups' ? dueFollowups :
    view === 'converted' ? convertedList :
    allItems
  ).filter((l) => !agentFilter || String(l.assigned_agent_id) === String(agentFilter));

  const renderCard = (l) => (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 6 }}>
        <span className="kc-title">{l.name}</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          {l.phone && (
            <a
              href={`https://wa.me/${l.phone.replace(/[^0-9]/g, '')}`}
              target="_blank"
              rel="noreferrer"
              title="Chat on WhatsApp"
              aria-label={`Chat with ${l.name} on WhatsApp`}
              style={{ color: '#16a34a', display: 'inline-flex' }}
              onClick={(e) => e.stopPropagation()}
            >
              <Icon name="messageCircle" size={14} />
            </a>
          )}
          <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--purple)' }}>{l.score ?? '—'}</span>
        </div>
      </div>
      <div className="kc-sub" style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        {l.interest_type === 'vehicle' ? (
          <span style={{ fontSize: 11, fontWeight: 700, background: '#fff7ed', color: '#c2410c', padding: '1px 6px', borderRadius: 4, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
            <Icon name="car" size={11} /> {l.vehicle_title || `${l.vehicle_year || ''} ${l.vehicle_make_name || ''} ${l.vehicle_model_name || ''}`.trim() || 'Vehicle Lead'}
          </span>
        ) : (
          <span>{l.preferred_location || l.property_type || fmtLabel(l.intent || 'buy')}</span>
        )}
      </div>
      <div className="kc-foot" style={{ marginTop: 8 }}>
        <span style={{ fontSize: 12, fontWeight: 800 }}>{money(l.budget_max, { compact: true })}</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            title="Smart Match properties"
            aria-label={`Smart Match properties for ${l.name}`}
            style={{
              background: '#f5f3ff',
              border: '1px solid #ddd6fe',
              borderRadius: 6,
              padding: '2px 6px',
              cursor: 'pointer',
              fontSize: 11,
              fontWeight: 700,
              color: 'var(--purple)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 3,
            }}
            onClick={(e) => {
              e.stopPropagation();
              setMatchLead(l);
            }}
          >
            <Icon name="sparkles" size={12} /> Match
          </button>
          {l.agent_name ? <Avatar name={l.agent_name} size={22} /> : <Badge status={l.source}>{fmtLabel(l.source)}</Badge>}
        </div>
      </div>
    </>
  );

  return (
    <Layout
      title="Leads"
      actions={<Button variant="primary" icon="plus" onClick={openNew}>Add Lead</Button>}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <Tabs
          tabs={[
            { value: 'pipeline', label: 'Pipeline' },
            { value: 'all', label: 'All Leads', count: totalLeads },
            { value: 'followups', label: 'Follow-ups Due', count: dueFollowups.length },
            { value: 'converted', label: 'Converted', count: convertedList.length },
          ]}
          active={view}
          onChange={setView}
        />

        <div className="filters" role="search" style={{ margin: 0, display: 'flex', gap: 8, alignItems: 'center' }}>
          <select
            value={interestFilter}
            onChange={(e) => setInterestFilter(e.target.value)}
            aria-label="Filter by lead interest"
            style={{ padding: '8px 12px', borderRadius: 10, border: '1px solid #e5e3ec', background: '#fff', fontSize: 13, fontWeight: 600 }}
          >
            <option value="all">All Modules</option>
            <option value="property">Properties</option>
            <option value="vehicle">Vehicles</option>
          </select>
          {view !== 'pipeline' && (
            <>
              <div className="search" style={{ minWidth: 0, flex: '1 1 180px', maxWidth: '100%' }}>
                <Icon name="search" size={15} />
                <input placeholder="Search leads…" aria-label="Search leads" value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
              <select
                value={agentFilter}
                onChange={(e) => setAgentFilter(e.target.value)}
                aria-label="Filter leads by agent"
                style={{ padding: '8px 12px', borderRadius: 10, border: '1px solid #e5e3ec', background: '#fff', fontSize: 13 }}
              >
                <option value="">All Agents</option>
                {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </>
          )}
        </div>
      </div>

      {view === 'pipeline' ? (
        !pipeline ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }} aria-busy="true">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="card" style={{ padding: 14 }}>
                <Skeleton height={20} width="60%" style={{ marginBottom: 12 }} />
                <CardSkeleton height={90} count={3} />
              </div>
            ))}
          </div>
        ) : (
          <Kanban
            columns={STAGES.map((s) => ({ ...s, meta: counts[s.key] || 0 }))}
            items={pipeline}
            getId={(l) => l.id}
            renderCard={renderCard}
            onMove={move}
            onCardClick={openEdit}
          />
        )
      ) : (
        !list ? (
          <Card aria-busy="true">
            <TableSkeleton rows={6} cols={6} />
          </Card>
        ) : filteredList.length === 0 ? (
          <Card><EmptyState icon="target" title="No leads found" action={<Button variant="primary" icon="plus" onClick={openNew}>Add Lead</Button>} /></Card>
        ) : (
          <Card>
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Contact</th>
                    <th>Source</th>
                    <th>Intent &amp; Location</th>
                    <th>Budget</th>
                    <th>Next Follow-up</th>
                    <th>Status</th>
                    <th>Agent</th>
                    <th className="right">Score</th>
                    <th className="right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredList.map((l) => (
                    <tr
                      key={l.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`View or edit lead ${l.name}`}
                      onClick={() => openEdit(l)}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openEdit(l); } }}
                      style={{ cursor: 'pointer' }}
                    >
                      <td className="cell-title">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span>{l.name}</span>
                          {l.phone && (
                            <a
                              href={`https://wa.me/${l.phone.replace(/[^0-9]/g, '')}`}
                              target="_blank"
                              rel="noreferrer"
                              title="Chat on WhatsApp"
                              aria-label={`Chat with ${l.name} on WhatsApp`}
                              style={{ color: '#16a34a', display: 'inline-flex' }}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <Icon name="messageCircle" size={15} />
                            </a>
                          )}
                        </div>
                      </td>
                      <td className="cell-sub">{l.phone || l.email || '—'}</td>
                      <td><Badge status={l.source}>{fmtLabel(l.source)}</Badge></td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontSize: 12.5, fontWeight: 700 }}>{fmtLabel(l.intent || 'buy')}</span>
                          {l.interest_type === 'vehicle' && (
                            <span style={{ fontSize: 10, fontWeight: 700, background: '#fff7ed', color: '#c2410c', padding: '1px 5px', borderRadius: 4, display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                              <Icon name="car" size={10} /> Car
                            </span>
                          )}
                        </div>
                        <div className="muted" style={{ fontSize: 11.5 }}>
                          {l.interest_type === 'vehicle'
                            ? (l.vehicle_title || `${l.vehicle_year || ''} ${l.vehicle_make_name || ''} ${l.vehicle_model_name || ''}`.trim() || 'Vehicle')
                            : (l.preferred_location || l.property_type || '—')}
                        </div>
                      </td>
                      <td>{money(l.budget_max, { compact: true })}</td>
                      <td>
                        {l.next_followup ? (
                          <span style={{
                            color: l.next_followup.slice(0, 10) <= todayStr ? '#dc2626' : 'inherit',
                            fontWeight: l.next_followup.slice(0, 10) <= todayStr ? 700 : 400,
                            fontSize: 12.5,
                          }}>
                            {dateShort(l.next_followup)}
                          </span>
                        ) : '—'}
                      </td>
                      <td><Badge status={l.status} /></td>
                      <td className="cell-sub">{l.agent_name || '—'}</td>
                      <td className="right cell-title">{l.score ?? '—'}</td>
                      <td className="right" onClick={(e) => e.stopPropagation()}>
                        <Button
                          variant="ghost"
                          size="sm"
                          icon="sparkles"
                          onClick={() => setMatchLead(l)}
                          title="Smart Match"
                          aria-label={`Smart match properties for ${l.name}`}
                        >
                          Match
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
        <LeadModal
          data={modal}
          agents={agents}
          vehicles={vehicles}
          onClose={() => setModal(null)}
          onMatch={(lead) => setMatchLead(lead)}
          onSaved={() => { setModal(null); loadPipeline(); loadList(); }}
        />
      )}

      {matchLead && (
        <SmartMatchModal
          lead={matchLead}
          onClose={() => setMatchLead(null)}
        />
      )}
    </Layout>
  );
}

function LeadModal({ data, agents, vehicles = [], onClose, onMatch, onSaved }) {
  const toast = useToast();
  const { user } = useAuth();
  const isPrivileged = user?.role === 'admin' || user?.role === 'manager';
  const editing = data.mode === 'edit';
  const defaultAgentId = editing
    ? (data.lead.assigned_agent_id ?? '')
    : (isPrivileged ? (data.lead.assigned_agent_id ?? '') : (user?.id || ''));

  const [form, setForm] = useState({
    ...EMPTY,
    ...data.lead,
    next_followup: toInputDate(data.lead.next_followup),
    budget_min: data.lead.budget_min ?? '',
    budget_max: data.lead.budget_max ?? '',
    assigned_agent_id: defaultAgentId,
    interest_type: data.lead.interest_type || (data.lead.interested_vehicle_id ? 'vehicle' : 'property'),
    interested_vehicle_id: data.lead.interested_vehicle_id ?? '',
    wants_financing: !!data.lead.wants_financing
  });
  const [comm, setComm] = useState({ type: 'call', subject: '', body: '' });
  const [tab, setTab] = useState('details');
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const payload = () => ({
    ...form,
    budget_min: form.budget_min === '' ? null : Number(form.budget_min),
    budget_max: form.budget_max === '' ? null : Number(form.budget_max),
    score: form.score === '' ? 0 : Number(form.score),
    assigned_agent_id: isPrivileged
      ? (form.assigned_agent_id === '' ? null : Number(form.assigned_agent_id))
      : (editing ? (data.lead.assigned_agent_id ?? null) : (user?.id || null)),
    next_followup: form.next_followup || null,
    interest_type: form.interest_type || 'property',
    interested_vehicle_id: form.interested_vehicle_id ? Number(form.interested_vehicle_id) : null,
    wants_financing: !!form.wants_financing,
  });

  const save = async () => {
    if (!form.name.trim()) return toast.error('Name is required');
    try {
      if (editing) await api.put(`/leads/${form.id}`, payload());
      else await api.post('/leads', payload());
      toast.success(editing ? 'Lead updated' : 'Lead created');
      onSaved();
    } catch (e) { toast.error(e.message); }
  };

  const addComm = async () => {
    if (!comm.body.trim()) return;
    await api.post(`/leads/${form.id}/communications`, comm);
    const full = await api.get(`/leads/${form.id}`);
    setForm((f) => ({ ...f, communications: full.communications }));
    setComm({ type: 'call', subject: '', body: '' });
    toast.success('Interaction logged');
  };

  const convert = async () => {
    await api.post(`/leads/${form.id}/convert`);
    toast.success('Lead converted to client');
    onSaved();
  };

  const del = async () => {
    await api.del(`/leads/${form.id}`);
    toast.success('Lead deleted');
    onSaved();
  };

  return (
    <Modal
      title={editing ? form.name : 'New Lead'}
      onClose={onClose}
      size="lg"
      footer={<>
        {editing && can(user, 'admin', 'manager', 'leads:delete') && <Button variant="danger" icon="trash" onClick={del}>Delete</Button>}
        {editing && (
          <Button
            variant="ghost"
            icon="sparkles"
            onClick={() => onMatch(form)}
          >
            Smart Match
          </Button>
        )}
        <div className="spacer" />
        {editing && form.status !== 'converted' && <Button icon="check" onClick={convert}>Convert to Client</Button>}
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon="check" onClick={save}>{editing ? 'Save' : 'Create'}</Button>
      </>}
    >
      {editing && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <Tabs
            tabs={[
              { value: 'details', label: 'Details' },
              { value: 'activity', label: 'Activity', count: form.communications?.length },
            ]}
            active={tab}
            onChange={setTab}
          />
          {form.phone && (
            <div style={{ display: 'flex', gap: 8 }}>
              <a
                href={`https://wa.me/${form.phone.replace(/[^0-9]/g, '')}`}
                target="_blank"
                rel="noreferrer"
                className="btn btn-ghost btn-sm"
                style={{ color: '#16a34a', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4 }}
              >
                <Icon name="messageCircle" size={14} /> WhatsApp
              </a>
              <a
                href={`tel:${form.phone}`}
                className="btn btn-ghost btn-sm"
                style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4 }}
              >
                <Icon name="phone" size={14} /> Call
              </a>
            </div>
          )}
        </div>
      )}

      {(!editing || tab === 'details') && (
        <div className="form-grid">
          <div className="field"><label>Name *</label><input value={form.name} onChange={(e) => set('name', e.target.value)} /></div>
          <div className="field"><label>Phone</label><input value={form.phone || ''} onChange={(e) => set('phone', e.target.value)} /></div>
          <div className="field"><label>Email</label><input value={form.email || ''} onChange={(e) => set('email', e.target.value)} /></div>
          <div className="field"><label>Source</label><select value={form.source} onChange={(e) => set('source', e.target.value)}>{SOURCES.map((s) => <option key={s} value={s}>{fmtLabel(s)}</option>)}</select></div>
          <div className="field"><label>Intent</label><select value={form.intent} onChange={(e) => set('intent', e.target.value)}>{INTENTS.map((s) => <option key={s} value={s}>{fmtLabel(s)}</option>)}</select></div>
          <div className="field">
            <label>Interest Category</label>
            <select value={form.interest_type || 'property'} onChange={(e) => set('interest_type', e.target.value)}>
              <option value="property">Real Estate Property</option>
              <option value="vehicle">Automotive Vehicle</option>
            </select>
          </div>
          {form.interest_type === 'vehicle' ? (
            <>
              <div className="field">
                <label>Interested Vehicle</label>
                <select value={form.interested_vehicle_id || ''} onChange={(e) => set('interested_vehicle_id', e.target.value)}>
                  <option value="">Any / General Vehicle Inquiry</option>
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      #{v.stock_number || v.id} {v.year} {v.make_name} {v.model_name} {v.trim || ''} ({money(v.price, { compact: true })})
                    </option>
                  ))}
                </select>
              </div>
              <div className="field" style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 24 }}>
                <input
                  type="checkbox"
                  id="wants_financing"
                  checked={!!form.wants_financing}
                  onChange={(e) => set('wants_financing', e.target.checked)}
                  style={{ width: 16, height: 16 }}
                />
                <label htmlFor="wants_financing" style={{ margin: 0, cursor: 'pointer', fontWeight: 600 }}>Interested in Financing</label>
              </div>
            </>
          ) : (
            <div className="field"><label>Property type</label><input value={form.property_type || ''} onChange={(e) => set('property_type', e.target.value)} /></div>
          )}
          <div className="field"><label>Budget min</label><input type="number" value={form.budget_min} onChange={(e) => set('budget_min', e.target.value)} /></div>
          <div className="field"><label>Budget max</label><input type="number" value={form.budget_max} onChange={(e) => set('budget_max', e.target.value)} /></div>
          <div className="field"><label>Preferred location</label><input value={form.preferred_location || ''} onChange={(e) => set('preferred_location', e.target.value)} /></div>
          <div className="field"><label>Status</label><select value={form.status} onChange={(e) => set('status', e.target.value)}>{STAGES.map((s) => <option key={s.key} value={s.key}>{s.title}</option>)}</select></div>
          <div className="field">
            <label>
              Assigned agent {!isPrivileged && <span style={{ fontSize: 11, color: 'var(--text-sub)' }}>({editing ? 'Admin managed' : 'Auto-assigned to you'})</span>}
            </label>
            <select
              value={form.assigned_agent_id}
              onChange={(e) => set('assigned_agent_id', e.target.value)}
              disabled={!isPrivileged}
              title={!isPrivileged ? "Only admins and managers can reassign leads" : undefined}
            >
              <option value="">Unassigned</option>
              {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          <div className="field"><label>Next follow-up</label><input type="date" value={form.next_followup || ''} onChange={(e) => set('next_followup', e.target.value)} /></div>
          <div className="field full"><label>Notes</label><textarea value={form.notes || ''} onChange={(e) => set('notes', e.target.value)} /></div>
        </div>
      )}

      {editing && tab === 'activity' && (
        <div>
          <div className="form-grid" style={{ marginBottom: 16 }}>
            <div className="field"><label>Type</label><select value={comm.type} onChange={(e) => setComm({ ...comm, type: e.target.value })}>{['call', 'email', 'sms', 'meeting', 'note', 'whatsapp'].map((t) => <option key={t} value={t}>{fmtLabel(t)}</option>)}</select></div>
            <div className="field"><label>Subject</label><input value={comm.subject} onChange={(e) => setComm({ ...comm, subject: e.target.value })} /></div>
            <div className="field full"><label>Details</label><textarea value={comm.body} onChange={(e) => setComm({ ...comm, body: e.target.value })} placeholder="What was discussed?" /></div>
            <div><Button icon="send" onClick={addComm}>Log interaction</Button></div>
          </div>
          <div className="timeline">
            {(form.communications || []).map((c) => (
              <div className="tl-item" key={c.id}>
                <div className="tl-body"><strong>{fmtLabel(c.type)}</strong>{c.subject ? ` · ${c.subject}` : ''} — {c.body}</div>
                <div className="tl-meta">{c.user_name} · {fromNow(c.occurred_at)}</div>
              </div>
            ))}
            {(form.communications || []).length === 0 && <div className="muted" style={{ fontSize: 13 }}>No interactions logged yet.</div>}
          </div>
        </div>
      )}
    </Modal>
  );
}
