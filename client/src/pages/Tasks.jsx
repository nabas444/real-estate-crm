import { useEffect, useState, useCallback } from 'react';
import Layout from '../components/Layout.jsx';
import { Card, Button, Badge, Avatar, Tabs, Modal, PageLoading, EmptyState } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import { api } from '../api.js';
import { useAuth, can } from '../auth.jsx';
import { useToast } from '../components/Toast.jsx';
import { dateShort, fromNow, label as fmtLabel, toInputDateTime } from '../format.js';

const SCOPES = [
  { value: 'today', label: 'Today' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'completed', label: 'Completed' },
  { value: '', label: 'All' },
];
const TYPES = ['follow_up', 'call', 'viewing', 'document', 'email', 'other'];
const PRIORITIES = ['low', 'medium', 'high'];
const EMPTY = { title: '', description: '', type: 'follow_up', priority: 'medium', assigned_to: '', due_date: '' };

export default function Tasks() {
  const toast = useToast();
  const { user } = useAuth();
  const [scope, setScope] = useState('today');
  const [items, setItems] = useState(null);
  const [agents, setAgents] = useState([]);
  const [modal, setModal] = useState(null);

  const load = useCallback(() => api.get(`/tasks?scope=${scope}`).then((r) => setItems(r.items)), [scope]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { api.get('/users').then(setAgents).catch(() => {}); }, []);

  const toggle = async (t, e) => {
    e.stopPropagation();
    await api.patch(`/tasks/${t.id}/complete`);
    load();
  };

  return (
    <Layout
      title="Tasks & Follow-ups"
      actions={<Button variant="primary" icon="plus" onClick={() => setModal({ ...EMPTY, assigned_to: user?.id || '' })}>New Task</Button>}
    >
      <Tabs tabs={SCOPES} active={scope} onChange={setScope} />

      {!items ? <PageLoading /> : items.length === 0 ? (
        <Card><EmptyState icon="checkSquare" title="Nothing here" sub="You're all caught up." /></Card>
      ) : (
        <Card>
          {items.map((t) => (
            <div className="lrow" key={t.id} onClick={() => setModal({ ...EMPTY, ...t, assigned_to: t.assigned_to ?? '', due_date: toInputDateTime(t.due_date) })} style={{ cursor: 'pointer' }}>
              <button
                onClick={(e) => toggle(t, e)}
                className="icon-btn"
                style={{ width: 30, height: 30, boxShadow: 'none', background: t.status === 'completed' ? 'var(--green)' : '#f1eff8', color: t.status === 'completed' ? '#fff' : 'var(--muted-2)' }}
                title="Toggle complete"
              >
                <Icon name="check" size={16} />
              </button>
              <div style={{ flex: 1 }}>
                <div className="lead-name" style={{ textDecoration: t.status === 'completed' ? 'line-through' : 'none', opacity: t.status === 'completed' ? 0.55 : 1 }}>{t.title}</div>
                <div className="lead-sub">{fmtLabel(t.type)}{t.assignee_name ? ` · ${t.assignee_name}` : ''}</div>
              </div>
              <Badge status={t.priority}>{fmtLabel(t.priority)}</Badge>
              <div className="cell-sub" style={{ minWidth: 90, textAlign: 'right' }}>{t.due_date ? dateShort(t.due_date) : '—'}</div>
            </div>
          ))}
        </Card>
      )}

      {modal && (
        <TaskModal data={modal} agents={agents} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }} />
      )}
    </Layout>
  );
}

function TaskModal({ data, agents, onClose, onSaved }) {
  const toast = useToast();
  const { user } = useAuth();
  const isPrivileged = user?.role === 'admin' || user?.role === 'manager' || user?.role === 'super_admin';
  const editing = Boolean(data.id);
  const defaultAssignedTo = editing
    ? (data.assigned_to ?? '')
    : (isPrivileged ? (data.assigned_to ?? '') : (user?.id || ''));

  const [form, setForm] = useState({ ...data, assigned_to: defaultAssignedTo });
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    if (!form.title.trim()) return toast.error('Title is required');
    const body = {
      ...form,
      assigned_to: isPrivileged
        ? (form.assigned_to === '' ? null : Number(form.assigned_to))
        : (editing ? (data.assigned_to ? Number(data.assigned_to) : null) : (user?.id || null)),
      due_date: form.due_date || null
    };
    try {
      if (editing) await api.put(`/tasks/${form.id}`, body);
      else await api.post('/tasks', body);
      toast.success(editing ? 'Task updated' : 'Task created');
      onSaved();
    } catch (e) { toast.error(e.message); }
  };

  const del = async () => { await api.del(`/tasks/${form.id}`); toast.success('Task deleted'); onSaved(); };

  return (
    <Modal
      title={editing ? 'Edit Task' : 'New Task'}
      onClose={onClose}
      footer={<>
        {editing && can(user, 'admin', 'manager', 'tasks:delete') && <Button variant="danger" icon="trash" onClick={del}>Delete</Button>}
        <div className="spacer" />
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon="check" onClick={save}>{editing ? 'Save' : 'Create'}</Button>
      </>}
    >
      <div className="form-grid">
        <div className="field full"><label>Title *</label><input value={form.title} onChange={(e) => set('title', e.target.value)} /></div>
        <div className="field"><label>Type</label><select value={form.type} onChange={(e) => set('type', e.target.value)}>{TYPES.map((t) => <option key={t} value={t}>{fmtLabel(t)}</option>)}</select></div>
        <div className="field"><label>Priority</label><select value={form.priority} onChange={(e) => set('priority', e.target.value)}>{PRIORITIES.map((p) => <option key={p} value={p}>{fmtLabel(p)}</option>)}</select></div>
        <div className="field">
          <label>
            Assigned to {!isPrivileged && <span style={{ fontSize: 11, color: 'var(--text-sub)' }}>({editing ? 'Admin managed' : 'Auto-assigned to you'})</span>}
          </label>
          <select
            value={form.assigned_to}
            onChange={(e) => set('assigned_agent_id' in form ? 'assigned_agent_id' : 'assigned_to', e.target.value)}
            disabled={!isPrivileged}
            title={!isPrivileged ? "Only admins and managers can reassign tasks" : undefined}
          >
            <option value="">—</option>
            {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </div>
        <div className="field"><label>Due date</label><input type="datetime-local" value={form.due_date || ''} onChange={(e) => set('due_date', e.target.value)} /></div>
        <div className="field full"><label>Description</label><textarea value={form.description || ''} onChange={(e) => set('description', e.target.value)} /></div>
      </div>
    </Modal>
  );
}
