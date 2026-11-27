import { useEffect, useMemo, useState, useCallback } from 'react';
import Layout from '../components/Layout.jsx';
import { Card, CardHead, Button, Badge, Modal, Tabs, PageLoading, EmptyState } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import { api } from '../api.js';
import { useAuth, can } from '../auth.jsx';
import { useToast } from '../components/Toast.jsx';
import { timeOnly, dateShort, label as fmtLabel, toInputDateTime } from '../format.js';

const TYPES = ['viewing', 'test_drive', 'meeting', 'call', 'other'];
const STATUSES = ['scheduled', 'confirmed', 'completed', 'cancelled', 'no_show'];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function ymd(d) {
  const dt = new Date(d);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export default function Calendar() {
  const toast = useToast();
  const { user } = useAuth();
  const [view, setView] = useState('calendar'); // 'calendar' | 'appointments' | 'viewings' | 'test_drives' | 'tasks'
  const [cursor, setCursor] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [items, setItems] = useState(null);
  const [allAppts, setAllAppts] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [selected, setSelected] = useState(ymd(new Date()));
  const [modal, setModal] = useState(null);
  const [taskModal, setTaskModal] = useState(null);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [refs, setRefs] = useState({ clients: [], properties: [], vehicles: [], agents: [] });

  const monthStart = cursor;
  const gridStart = useMemo(() => { const d = new Date(monthStart); d.setDate(1 - d.getDay()); return d; }, [monthStart]);
  const gridEnd = useMemo(() => { const d = new Date(gridStart); d.setDate(d.getDate() + 42); return d; }, [gridStart]);

  const loadGrid = useCallback(() => {
    api.get(`/appointments?from=${gridStart.toISOString()}&to=${gridEnd.toISOString()}`).then((r) => setItems(r.items || []));
  }, [gridStart, gridEnd]);

  const loadAll = useCallback(() => {
    api.get('/appointments').then((r) => setAllAppts(r.items || [])).catch(() => {});
    api.get('/tasks?scope=upcoming').then((r) => setTasks(r.items || [])).catch(() => {});
  }, []);

  useEffect(() => { loadGrid(); }, [loadGrid]);
  useEffect(() => { loadAll(); }, [loadAll]);

  useEffect(() => {
    Promise.all([
      api.get('/clients?limit=500').then((r) => r.items).catch(() => []),
      api.get('/properties?limit=500').then((r) => r.items).catch(() => []),
      api.get('/vehicles?limit=500').then((r) => r.items).catch(() => []),
      api.get('/users').then((u) => u.filter((x) => ['agent', 'manager', 'admin'].includes(x.role))).catch(() => []),
    ]).then(([clients, properties, vehicles, agents]) => setRefs({ clients, properties, vehicles, agents }));
  }, []);

  const byDay = useMemo(() => {
    const m = {};
    (items || []).forEach((a) => { const k = ymd(a.starts_at); (m[k] || (m[k] = [])).push(a); });
    return m;
  }, [items]);

  const cells = useMemo(() => {
    const arr = [];
    for (let i = 0; i < 42; i++) { const d = new Date(gridStart); d.setDate(d.getDate() + i); arr.push(d); }
    return arr;
  }, [gridStart]);

  const todayStr = ymd(new Date());
  const dayItems = (byDay[selected] || []).sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at));

  const openNew = (dateStr) => {
    const base = dateStr ? new Date(`${dateStr}T10:00`) : new Date();
    setModal({ title: '', client_id: '', property_id: '', agent_id: user?.id || '', starts_at: toInputDateTime(base), ends_at: '', location: '', type: 'viewing', status: 'scheduled', notes: '' });
  };

  const toggleTask = async (t, e) => {
    e.stopPropagation();
    await api.patch(`/tasks/${t.id}/complete`);
    loadAll();
    toast.success('Task status updated');
  };

  const filteredAppts = allAppts
    .filter((a) => (
      view === 'viewings' ? a.type === 'viewing' :
      view === 'test_drives' ? (a.type === 'test_drive' || Boolean(a.vehicle_id)) :
      true
    ))
    .filter((a) => !statusFilter || a.status === statusFilter)
    .filter((a) => !q || (a.title + ' ' + (a.client_name || '') + ' ' + (a.property_title || '') + ' ' + (a.vehicle_make || '') + ' ' + (a.vehicle_model || '')).toLowerCase().includes(q.toLowerCase()));

  const right = view === 'calendar' ? (
    <Card>
      <CardHead title={new Date(selected + 'T00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}>
        <button className="icon-btn" style={{ width: 34, height: 34 }} onClick={() => openNew(selected)}><Icon name="plus" size={16} /></button>
      </CardHead>
      {dayItems.length === 0 && <div className="muted" style={{ fontSize: 13 }}>No appointments this day.</div>}
      {dayItems.map((a) => {
        const isCar = a.type === 'test_drive' || Boolean(a.vehicle_id);
        return (
          <div className="lrow" key={a.id} style={{ cursor: 'pointer' }} onClick={() => setModal({ ...a, client_id: a.client_id ?? '', property_id: a.property_id ?? '', vehicle_id: a.vehicle_id ?? '', agent_id: a.agent_id ?? '', starts_at: toInputDateTime(a.starts_at), ends_at: toInputDateTime(a.ends_at) })}>
            <span className="lead-bar" style={{ background: a.status === 'cancelled' ? 'var(--red)' : isCar ? '#ea580c' : 'var(--purple)' }} />
            <div style={{ flex: 1 }}>
              <div className="lead-name" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span>{a.title}</span>
                {isCar && <span style={{ fontSize: 10, fontWeight: 700, background: '#fff7ed', color: '#c2410c', padding: '1px 5px', borderRadius: 4 }}>Car</span>}
              </div>
              <div className="lead-sub">{timeOnly(a.starts_at)} · {a.client_name || fmtLabel(a.type)}</div>
            </div>
            <Badge status={a.status} />
          </div>
        );
      })}
    </Card>
  ) : (
    <Card>
      <CardHead title="Schedule Overview" />
      <div className="kv"><span className="k">Total Appointments</span><span className="v">{allAppts.length}</span></div>
      <div className="kv"><span className="k">Property Viewings</span><span className="v">{allAppts.filter((a) => a.type === 'viewing').length}</span></div>
      <div className="kv"><span className="k">Test Drives</span><span className="v">{allAppts.filter((a) => a.type === 'test_drive' || a.vehicle_id).length}</span></div>
      <div className="kv"><span className="k">Confirmed</span><span className="v">{allAppts.filter((a) => a.status === 'confirmed').length}</span></div>
      <div className="kv"><span className="k">Upcoming Tasks</span><span className="v">{tasks.filter((t) => t.status !== 'completed').length}</span></div>
    </Card>
  );

  return (
    <Layout
      title="Calendar &amp; Appointments"
      right={right}
      actions={
        <div style={{ display: 'flex', gap: 8 }}>
          <Button variant="primary" icon="plus" onClick={() => openNew(selected)}>New Appointment</Button>
        </div>
      }
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <Tabs
          tabs={[
            { value: 'calendar', label: 'Calendar View' },
            { value: 'appointments', label: 'All Appointments', count: allAppts.length },
            { value: 'viewings', label: 'Viewings', count: allAppts.filter((a) => a.type === 'viewing').length },
            { value: 'test_drives', label: 'Test Drives', count: allAppts.filter((a) => a.type === 'test_drive' || a.vehicle_id).length },
            { value: 'tasks', label: 'Tasks Due', count: tasks.filter((t) => t.status !== 'completed').length },
          ]}
          active={view}
          onChange={setView}
        />

        {['appointments', 'viewings', 'test_drives'].includes(view) && (
          <div className="filters" style={{ margin: 0, display: 'flex', gap: 8 }}>
            <div className="search" style={{ minWidth: 0, flex: '1 1 180px', maxWidth: '100%' }}>
              <Icon name="search" size={15} />
              <input placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: 10, border: '1px solid #e5e3ec', background: '#fff', fontSize: 13 }}
            >
              <option value="">All Statuses</option>
              {STATUSES.map((s) => <option key={s} value={s}>{fmtLabel(s)}</option>)}
            </select>
          </div>
        )}
      </div>

      {view === 'calendar' ? (
        <Card>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
            <h2 style={{ margin: 0, fontSize: 18 }}>{monthStart.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</h2>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="icon-btn" onClick={() => setCursor(new Date(monthStart.getFullYear(), monthStart.getMonth() - 1, 1))}><Icon name="chevronLeft" size={18} /></button>
              <Button variant="ghost" onClick={() => { const d = new Date(); setCursor(new Date(d.getFullYear(), d.getMonth(), 1)); setSelected(ymd(d)); }}>Today</Button>
              <button className="icon-btn" onClick={() => setCursor(new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 1))}><Icon name="chevronRight" size={18} /></button>
            </div>
          </div>

          {!items ? <PageLoading /> : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6 }}>
              {DOW.map((d) => <div key={d} style={{ textAlign: 'center', fontSize: 11, fontWeight: 800, color: 'var(--muted)', padding: '4px 0' }}>{d}</div>)}
              {cells.map((d) => {
                const k = ymd(d);
                const inMonth = d.getMonth() === monthStart.getMonth();
                const list = byDay[k] || [];
                return (
                  <div
                    key={k}
                    onClick={() => setSelected(k)}
                    style={{
                      minHeight: 84, borderRadius: 12, padding: 8, cursor: 'pointer',
                      background: selected === k ? '#efebfc' : inMonth ? '#fbfaff' : 'transparent',
                      border: k === todayStr ? '1.5px solid var(--purple-2)' : '1.5px solid transparent',
                      opacity: inMonth ? 1 : 0.4,
                    }}
                  >
                    <div style={{ fontSize: 12.5, fontWeight: 800, marginBottom: 4, color: k === todayStr ? 'var(--purple)' : 'var(--ink)' }}>{d.getDate()}</div>
                    {list.slice(0, 3).map((a) => {
                      const isCar = a.type === 'test_drive' || Boolean(a.vehicle_id);
                      return (
                        <div
                          key={a.id}
                          style={{
                            fontSize: 10.5,
                            fontWeight: 700,
                            background: a.status === 'cancelled' ? '#fde8ed' : isCar ? '#ffedd5' : '#efebfc',
                            color: a.status === 'cancelled' ? 'var(--red)' : isCar ? '#c2410c' : 'var(--purple)',
                            borderRadius: 6,
                            padding: '2px 5px',
                            marginBottom: 3,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {timeOnly(a.starts_at)} {a.title}
                        </div>
                      );
                    })}
                    {list.length > 3 && <div style={{ fontSize: 10, color: 'var(--muted)', fontWeight: 700 }}>+{list.length - 3} more</div>}
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      ) : ['appointments', 'viewings', 'test_drives'].includes(view) ? (
        filteredAppts.length === 0 ? (
          <Card><EmptyState icon="calendar" title="No appointments found" action={<Button variant="primary" icon="plus" onClick={() => openNew()}>Schedule One</Button>} /></Card>
        ) : (
          <Card>
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Title</th>
                    <th>Type</th>
                    <th>Date &amp; Time</th>
                    <th>Client</th>
                    <th>Related Asset</th>
                    <th>Location</th>
                    <th>Agent</th>
                    <th>Status</th>
                    <th className="right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAppts.map((a) => (
                    <tr
                      key={a.id}
                      onClick={() => setModal({ ...a, client_id: a.client_id ?? '', property_id: a.property_id ?? '', vehicle_id: a.vehicle_id ?? '', agent_id: a.agent_id ?? '', starts_at: toInputDateTime(a.starts_at), ends_at: toInputDateTime(a.ends_at) })}
                      style={{ cursor: 'pointer' }}
                    >
                      <td className="cell-title">{a.title}</td>
                      <td>
                        <Badge status={a.type === 'test_drive' ? 'orange' : a.type}>
                          {a.type === 'test_drive' ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <Icon name="car" size={11} /> Test Drive
                            </span>
                          ) : fmtLabel(a.type)}
                        </Badge>
                      </td>
                      <td>
                        <div style={{ fontWeight: 700, fontSize: 12.5 }}>{dateShort(a.starts_at)}</div>
                        <div className="muted" style={{ fontSize: 11.5 }}>{timeOnly(a.starts_at)}</div>
                      </td>
                      <td className="cell-sub">{a.client_name || '—'}</td>
                      <td className="cell-sub">
                        {a.property_title ? (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                            <Icon name="home" size={13} style={{ color: 'var(--purple)' }} />
                            <span>{a.property_title}</span>
                          </span>
                        ) : (a.vehicle_make || a.vehicle_model || a.vehicle_stock_no) ? (
                          <span style={{ color: '#c2410c', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                            <Icon name="car" size={13} />
                            <span>#{a.vehicle_stock_no || ''} {a.vehicle_year || ''} {a.vehicle_make || ''} {a.vehicle_model || ''}</span>
                          </span>
                        ) : '—'}
                      </td>
                      <td className="cell-sub">{a.location || '—'}</td>
                      <td className="cell-sub">{a.agent_name || '—'}</td>
                      <td><Badge status={a.status} /></td>
                      <td className="right" onClick={(e) => e.stopPropagation()}>
                        <Button
                          variant="ghost"
                          size="sm"
                          icon="edit"
                          onClick={() => setModal({ ...a, client_id: a.client_id ?? '', property_id: a.property_id ?? '', vehicle_id: a.vehicle_id ?? '', agent_id: a.agent_id ?? '', starts_at: toInputDateTime(a.starts_at), ends_at: toInputDateTime(a.ends_at) })}
                        >
                          Edit
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )
      ) : (
        /* Tasks view */
        tasks.length === 0 ? (
          <Card><EmptyState icon="checkSquare" title="No upcoming tasks" sub="You're completely on track." /></Card>
        ) : (
          <Card>
            {tasks.map((t) => (
              <div
                className="lrow"
                key={t.id}
                style={{ cursor: 'pointer' }}
              >
                <button
                  onClick={(e) => toggleTask(t, e)}
                  className="icon-btn"
                  style={{
                    width: 30,
                    height: 30,
                    boxShadow: 'none',
                    background: t.status === 'completed' ? 'var(--green)' : '#f1eff8',
                    color: t.status === 'completed' ? '#fff' : 'var(--muted-2)',
                  }}
                  title="Toggle complete"
                >
                  <Icon name="check" size={16} />
                </button>
                <div style={{ flex: 1, marginLeft: 12 }}>
                  <div className="lead-name" style={{ textDecoration: t.status === 'completed' ? 'line-through' : 'none' }}>
                    {t.title}
                  </div>
                  <div className="lead-sub">
                    {t.due_date ? dateShort(t.due_date) : 'No due date'} · Assigned to {t.assignee_name || 'Unassigned'}
                  </div>
                </div>
                <Badge status={t.priority}>{fmtLabel(t.priority)}</Badge>
              </div>
            ))}
          </Card>
        )
      )}

      {modal && (
        <ApptModal
          data={modal}
          refs={refs}
          onClose={() => setModal(null)}
          onSaved={() => { setModal(null); loadGrid(); loadAll(); }}
        />
      )}
    </Layout>
  );
}

function ApptModal({ data, refs, onClose, onSaved }) {
  const toast = useToast();
  const { user } = useAuth();
  const isPrivileged = user?.role === 'admin' || user?.role === 'manager';
  const editing = Boolean(data.id);
  const defaultAgentId = editing
    ? (data.agent_id ?? '')
    : (isPrivileged ? (data.agent_id ?? '') : (user?.id || ''));

  const [form, setForm] = useState({ ...data, agent_id: defaultAgentId });
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    if (!form.title.trim() || !form.starts_at) return toast.error('Title and start time are required');
    const body = {
      ...form,
      client_id: form.client_id === '' ? null : Number(form.client_id),
      property_id: form.property_id === '' ? null : Number(form.property_id),
      vehicle_id: form.vehicle_id === '' ? null : Number(form.vehicle_id),
      agent_id: isPrivileged
        ? (form.agent_id === '' ? null : Number(form.agent_id))
        : (editing ? (data.agent_id ? Number(data.agent_id) : null) : (user?.id || null)),
      starts_at: new Date(form.starts_at).toISOString(),
      ends_at: form.ends_at ? new Date(form.ends_at).toISOString() : null,
    };
    try {
      if (editing) await api.put(`/appointments/${form.id}`, body);
      else await api.post('/appointments', body);
      toast.success(editing ? 'Appointment updated' : 'Appointment scheduled');
      onSaved();
    } catch (e) { toast.error(e.message); }
  };

  const del = async () => { await api.del(`/appointments/${form.id}`); toast.success('Appointment deleted'); onSaved(); };

  return (
    <Modal
      title={editing ? 'Edit Appointment' : 'New Appointment'}
      onClose={onClose}
      footer={<>
        {editing && can(user, 'admin', 'manager', 'appointments:delete') && <Button variant="danger" icon="trash" onClick={del}>Delete</Button>}
        <div className="spacer" />
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon="check" onClick={save}>{editing ? 'Save' : 'Schedule'}</Button>
      </>}
    >
      <div className="form-grid">
        <div className="field full"><label>Title *</label><input value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. Viewing — Hawthorne Residence" /></div>
        <div className="field"><label>Type</label><select value={form.type} onChange={(e) => set('type', e.target.value)}>{TYPES.map((t) => <option key={t} value={t}>{fmtLabel(t)}</option>)}</select></div>
        <div className="field"><label>Status</label><select value={form.status} onChange={(e) => set('status', e.target.value)}>{STATUSES.map((s) => <option key={s} value={s}>{fmtLabel(s)}</option>)}</select></div>
        <div className="field"><label>Starts</label><input type="datetime-local" value={form.starts_at || ''} onChange={(e) => set('starts_at', e.target.value)} /></div>
        <div className="field"><label>Ends</label><input type="datetime-local" value={form.ends_at || ''} onChange={(e) => set('ends_at', e.target.value)} /></div>
        <div className="field"><label>Client</label><select value={form.client_id} onChange={(e) => set('client_id', e.target.value)}><option value="">—</option>{refs.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        {form.type === 'test_drive' ? (
          <div className="field">
            <label>Vehicle (for Test Drive) *</label>
            <select value={form.vehicle_id || ''} onChange={(e) => set('vehicle_id', e.target.value)}>
              <option value="">— Select Vehicle —</option>
              {(refs.vehicles || []).map((v) => (
                <option key={v.id} value={v.id}>
                  #{v.stock_number || v.id} {v.year} {v.make_name} {v.model_name} {v.trim || ''}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="field">
            <label>Property</label>
            <select value={form.property_id || ''} onChange={(e) => set('property_id', e.target.value)}>
              <option value="">—</option>
              {refs.properties.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
          </div>
        )}
        <div className="field">
          <label>
            Agent {!isPrivileged && <span style={{ fontSize: 11, color: 'var(--text-sub)' }}>({editing ? 'Admin managed' : 'Auto-assigned to you'})</span>}
          </label>
          <select
            value={form.agent_id}
            onChange={(e) => set('agent_id', e.target.value)}
            disabled={!isPrivileged}
            title={!isPrivileged ? "Only admins and managers can reassign appointments" : undefined}
          >
            <option value="">—</option>
            {refs.agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </div>
        <div className="field"><label>Location</label><input value={form.location || ''} onChange={(e) => set('location', e.target.value)} /></div>
        <div className="field full"><label>Notes</label><textarea value={form.notes || ''} onChange={(e) => set('notes', e.target.value)} /></div>
      </div>
    </Modal>
  );
}
