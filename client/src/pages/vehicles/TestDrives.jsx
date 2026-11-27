import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import Layout from '../../components/Layout.jsx';
import { Button, Card, CardHead, Tabs, Badge, PageLoading, Modal, EmptyState } from '../../components/ui.jsx';
import Icon from '../../components/Icon.jsx';
import { api } from '../../api.js';
import { useAuth, can } from '../../auth.jsx';
import { useToast } from '../../components/Toast.jsx';
import { dateTime, label as fmtLabel } from '../../format.js';

const STATUS_TABS = [
  { value: '', label: 'All Test Drives' },
  { value: 'scheduled', label: 'Upcoming / Scheduled' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

export default function TestDrives() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [agents, setAgents] = useState([]);
  const [clients, setClients] = useState([]);

  const [statusFilter, setStatusFilter] = useState('');

  // Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({
    vehicle_id: '',
    client_id: '',
    title: 'Vehicle Test Drive',
    starts_at: '',
    ends_at: '',
    location: 'Main Showroom',
    agent_id: user?.id || '',
    notes: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [apptRes, vehRes, agentsRes, clientsRes] = await Promise.all([
        api.get('/appointments?type=test_drive'),
        api.get('/vehicles?limit=100').catch(() => ({ items: [] })),
        api.get('/agents').catch(() => []),
        api.get('/clients?limit=100').catch(() => ({ items: [] })),
      ]);

      setItems(apptRes.items || []);
      setVehicles(vehRes.items || []);
      setAgents(Array.isArray(agentsRes) ? agentsRes : agentsRes.items || []);
      setClients(clientsRes.items || []);
    } catch (err) {
      toast.error(err.message || 'Failed to load test drives');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleStatusChange = async (id, newStatus) => {
    try {
      await api.patch(`/appointments/${id}`, { status: newStatus });
      toast.success(`Test drive status updated to ${newStatus}`);
      loadData();
    } catch (err) {
      toast.error(err.message || 'Failed to update status');
    }
  };

  const openNew = () => {
    setEditingId(null);
    const now = new Date();
    now.setHours(now.getHours() + 2);
    const startIso = now.toISOString().slice(0, 16);
    now.setHours(now.getHours() + 1);
    const endIso = now.toISOString().slice(0, 16);

    setForm({
      vehicle_id: vehicles[0]?.id || '',
      client_id: clients[0]?.id || '',
      title: 'Vehicle Test Drive',
      starts_at: startIso,
      ends_at: endIso,
      location: 'Bole Showroom, Addis Ababa',
      agent_id: user?.id || '',
      notes: '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.starts_at) return toast.error('Start time is required');
    try {
      const payload = {
        ...form,
        type: 'test_drive',
        vehicle_id: form.vehicle_id ? parseInt(form.vehicle_id, 10) : null,
        client_id: form.client_id ? parseInt(form.client_id, 10) : null,
        agent_id: form.agent_id ? parseInt(form.agent_id, 10) : user?.id,
      };

      if (editingId) {
        await api.patch(`/appointments/${editingId}`, payload);
        toast.success('Test drive appointment updated');
      } else {
        await api.post('/appointments', payload);
        toast.success('Test drive scheduled');
      }
      setModalOpen(false);
      loadData();
    } catch (err) {
      toast.error(err.message || 'Failed to schedule test drive');
    }
  };

  if (loading) return <PageLoading />;

  const filtered = statusFilter
    ? items.filter((i) => i.status === statusFilter)
    : items;

  return (
    <Layout
      title="Test Drives & Showroom Viewings"
      actions={
        can(user, 'appointments:write') && (
          <Button variant="primary" icon="plus" onClick={openNew}>
            Book Test Drive
          </Button>
        )
      }
    >
      <div style={{ marginBottom: 16 }}>
        <Tabs tabs={STATUS_TABS} active={statusFilter} onChange={setStatusFilter} />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon="car"
          title="No test drives found"
          sub="Test drive requests submitted from the public marketplace or booked by staff will show here."
          action={
            can(user, 'appointments:write')
              ? { label: 'Book Test Drive', onClick: openNew }
              : null
          }
        />
      ) : (
        <div className="table-wrap card" style={{ padding: 0 }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>Date & Time</th>
                <th>Vehicle</th>
                <th>Client / Contact</th>
                <th>Assigned Agent</th>
                <th>Location</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((appt) => (
                <tr key={appt.id}>
                  <td>
                    <div style={{ fontWeight: 700 }}>{dateTime(appt.starts_at)}</div>
                    <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                      {appt.ends_at ? `Until ${dateTime(appt.ends_at)}` : ''}
                    </div>
                  </td>
                  <td>
                    {appt.vehicle_id ? (
                      <div>
                        <a
                          href={`/vehicles/${appt.vehicle_id}`}
                          onClick={(e) => {
                            e.preventDefault();
                            navigate(`/vehicles/${appt.vehicle_id}`);
                          }}
                          style={{ fontWeight: 800, color: 'var(--purple)' }}
                        >
                          {appt.vehicle_year} {appt.vehicle_make} {appt.vehicle_model}
                        </a>
                        <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>
                          Stock: {appt.vehicle_stock_no}
                        </div>
                      </div>
                    ) : (
                      <span className="muted">General Showroom</span>
                    )}
                  </td>
                  <td>
                    <div style={{ fontWeight: 700 }}>{appt.client_name || 'Walk-in Client'}</div>
                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                      {appt.client_phone || appt.client_email || '—'}
                    </div>
                  </td>
                  <td>{appt.agent_name || 'Unassigned'}</td>
                  <td style={{ fontSize: 13 }}>{appt.location || 'Showroom'}</td>
                  <td>
                    <Badge status={appt.status}>{fmtLabel(appt.status)}</Badge>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    {can(user, 'appointments:write') && (
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        {appt.status !== 'confirmed' && appt.status !== 'completed' && (
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost"
                            onClick={() => handleStatusChange(appt.id, 'confirmed')}
                            title="Confirm booking"
                          >
                            Confirm
                          </button>
                        )}
                        {appt.status !== 'completed' && (
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() => handleStatusChange(appt.id, 'completed')}
                            title="Mark completed"
                          >
                            Completed
                          </button>
                        )}
                        {appt.status !== 'cancelled' && (
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ color: '#ef4444' }}
                            onClick={() => handleStatusChange(appt.id, 'cancelled')}
                            title="Cancel appointment"
                          >
                            <Icon name="x" size={14} />
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Book Test Drive Modal */}
      {modalOpen && (
        <Modal
          title={editingId ? 'Edit Test Drive' : 'Book Vehicle Test Drive'}
          onClose={() => setModalOpen(false)}
          size="md"
          footer={
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, width: '100%' }}>
              <Button variant="ghost" onClick={() => setModalOpen(false)}>Cancel</Button>
              <Button variant="primary" onClick={handleSave}>Confirm Appointment</Button>
            </div>
          }
        >
          <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <label className="required">Vehicle to Test Drive</label>
              <select
                value={form.vehicle_id}
                onChange={(e) => setForm({ ...form, vehicle_id: e.target.value })}
                required
                style={{ width: '100%' }}
              >
                <option value="">Select Vehicle</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.stock_no} — {v.year} {v.make_name} {v.model_name}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label>Client</label>
                <select
                  value={form.client_id}
                  onChange={(e) => setForm({ ...form, client_id: e.target.value })}
                  style={{ width: '100%' }}
                >
                  <option value="">Walk-in or New Prospect</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.phone || c.email})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label>Assigned Staff Member</label>
                <select
                  value={form.agent_id}
                  onChange={(e) => setForm({ ...form, agent_id: e.target.value })}
                  style={{ width: '100%' }}
                >
                  {agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.role})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label className="required">Starts At</label>
                <input
                  type="datetime-local"
                  value={form.starts_at}
                  onChange={(e) => setForm({ ...form, starts_at: e.target.value })}
                  required
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label>Ends At</label>
                <input
                  type="datetime-local"
                  value={form.ends_at}
                  onChange={(e) => setForm({ ...form, ends_at: e.target.value })}
                  style={{ width: '100%' }}
                />
              </div>
            </div>

            <div>
              <label>Location / Meeting Point</label>
              <input
                type="text"
                placeholder="Showroom location"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                style={{ width: '100%' }}
              />
            </div>

            <div>
              <label>Notes & Requirements (e.g. Valid Driver's License checked)</label>
              <textarea
                rows={2}
                placeholder="Driver's license number, specific route or buyer questions..."
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                style={{ width: '100%' }}
              />
            </div>
          </form>
        </Modal>
      )}
    </Layout>
  );
}
