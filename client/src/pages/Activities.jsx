import { useEffect, useState, useCallback } from 'react';
import Layout from '../components/Layout.jsx';
import { Card, Avatar, Badge, PageLoading, EmptyState } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import { api } from '../api.js';
import { fromNow, label as fmtLabel, dateShort } from '../format.js';

const ENTITIES = ['property', 'client', 'lead', 'deal', 'task', 'appointment', 'transaction', 'payment', 'maintenance', 'user'];

export default function Activities() {
  const [items, setItems] = useState(null);
  const [users, setUsers] = useState([]);
  const [filters, setFilters] = useState({ q: '', entity_type: '', user_id: '' });

  const load = useCallback(async () => {
    const qs = new URLSearchParams();
    if (filters.q) qs.set('q', filters.q);
    if (filters.entity_type) qs.set('entity_type', filters.entity_type);
    if (filters.user_id) qs.set('user_id', filters.user_id);
    try {
      const res = await api.get(`/activities?${qs.toString()}`);
      setItems(res.items || []);
    } catch {
      setItems([]);
    }
  }, [filters]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    api.get('/users').then(setUsers).catch(() => {});
  }, []);

  return (
    <Layout
      title="System Activity & Audit Log"
      subtitle="Complete chronological history of user actions, status changes, and records"
    >
      <div className="filters">
        <div className="search">
          <Icon name="search" size={15} />
          <input
            placeholder="Search action, description…"
            value={filters.q}
            onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))}
          />
        </div>
        <select value={filters.entity_type} onChange={(e) => setFilters((f) => ({ ...f, entity_type: e.target.value }))}>
          <option value="">All Entities</option>
          {ENTITIES.map((e) => <option key={e} value={e}>{fmtLabel(e)}</option>)}
        </select>
        <select value={filters.user_id} onChange={(e) => setFilters((f) => ({ ...f, user_id: e.target.value }))}>
          <option value="">All Team Members</option>
          {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
      </div>

      {!items ? (
        <PageLoading />
      ) : items.length === 0 ? (
        <Card>
          <EmptyState icon="activity" title="No activity recorded" sub="Actions taken by team members will be logged here." />
        </Card>
      ) : (
        <Card>
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Action</th>
                  <th>Entity</th>
                  <th>Details</th>
                  <th className="right">Timestamp</th>
                </tr>
              </thead>
              <tbody>
                {items.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <Avatar src={a.avatar_url} name={a.user_name || 'System'} size={34} />
                        <span className="cell-title">{a.user_name || 'System'}</span>
                      </div>
                    </td>
                    <td>
                      <span className="tag" style={{ textTransform: 'capitalize' }}>
                        {a.action?.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td>
                      {a.entity_type ? (
                        <span className="cell-sub" style={{ fontWeight: 700 }}>
                          {fmtLabel(a.entity_type)} {a.entity_id ? `#${a.entity_id}` : ''}
                        </span>
                      ) : '—'}
                    </td>
                    <td style={{ maxWidth: 360, wordBreak: 'break-word' }}>
                      {a.description || 'Action performed'}
                    </td>
                    <td className="right cell-sub" title={dateShort(a.created_at)}>
                      {fromNow(a.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </Layout>
  );
}
