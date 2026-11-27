import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import Layout from '../../components/Layout.jsx';
import { Button, Card, CardHead, PageLoading, Modal, EmptyState, StatCard } from '../../components/ui.jsx';
import Icon from '../../components/Icon.jsx';
import { api } from '../../api.js';
import { useAuth, can } from '../../auth.jsx';
import { useToast } from '../../components/Toast.jsx';
import { money, num, label as fmtLabel } from '../../format.js';
import Kanban from '../../components/Kanban.jsx';

const DEAL_STAGES = [
  { key: 'new', title: 'New Leads', accent: '#94a3b8' },
  { key: 'qualified', title: 'Test Drive Set', accent: '#3b82f6' },
  { key: 'viewing', title: 'Inspected', accent: '#8b5cf6' },
  { key: 'negotiation', title: 'Offer / Negotiation', accent: '#f59e0b' },
  { key: 'agreement', title: 'Deposit / Contract', accent: '#ec4899' },
  { key: 'closed_won', title: 'Sold / Won', accent: '#10b981' },
  { key: 'closed_lost', title: 'Lost', accent: '#ef4444' },
];

export default function CarDeals() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [deals, setDeals] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [clients, setClients] = useState([]);
  const [agents, setAgents] = useState([]);

  // Create Modal
  const [createModal, setCreateModal] = useState(false);
  const [form, setForm] = useState({
    title: '',
    vehicle_id: '',
    client_id: '',
    agent_id: user?.id || '',
    stage: 'new',
    value: '',
    expected_close: '',
    notes: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [dealsRes, vehRes, clientsRes, agentsRes] = await Promise.all([
        api.get('/deals?pipeline=vehicle'),
        api.get('/vehicles?limit=100').catch(() => ({ items: [] })),
        api.get('/clients?limit=100').catch(() => ({ items: [] })),
        api.get('/agents').catch(() => []),
      ]);

      setDeals(dealsRes.items || []);
      setVehicles(vehRes.items || []);
      setClients(clientsRes.items || []);
      setAgents(Array.isArray(agentsRes) ? agentsRes : agentsRes.items || []);
    } catch (err) {
      toast.error(err.message || 'Failed to load vehicle deals');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleStageMove = async (dealId, toStage) => {
    try {
      await api.patch(`/deals/${dealId}`, { stage: toStage });
      toast.success(`Deal stage updated to ${fmtLabel(toStage)}`);
      loadData();
    } catch (err) {
      toast.error(err.message || 'Failed to move deal');
    }
  };

  const handleVehicleSelect = (vehicleId) => {
    const v = vehicles.find((x) => String(x.id) === String(vehicleId));
    if (v) {
      setForm((prev) => ({
        ...prev,
        vehicle_id: v.id,
        title: `${v.year} ${v.make_name} ${v.model_name} Deal`,
        value: v.price || '',
      }));
    } else {
      setForm((prev) => ({ ...prev, vehicle_id: vehicleId }));
    }
  };

  const handleCreateDeal = async (e) => {
    e.preventDefault();
    if (!form.title) return toast.error('Deal title is required');
    try {
      await api.post('/deals', {
        ...form,
        pipeline: 'vehicle',
        vehicle_id: form.vehicle_id ? parseInt(form.vehicle_id, 10) : null,
        client_id: form.client_id ? parseInt(form.client_id, 10) : null,
        agent_id: form.agent_id ? parseInt(form.agent_id, 10) : user?.id,
        value: form.value ? parseFloat(form.value) : 0,
      });
      toast.success('Vehicle deal created');
      setCreateModal(false);
      loadData();
    } catch (err) {
      toast.error(err.message || 'Failed to create deal');
    }
  };

  if (loading) return <PageLoading />;

  // Group items by stage
  const itemsByStage = {};
  DEAL_STAGES.forEach((s) => {
    itemsByStage[s.key] = deals.filter((d) => d.stage === s.key);
  });

  const totalPipelineValue = deals
    .filter((d) => d.stage !== 'closed_lost')
    .reduce((acc, d) => acc + (parseFloat(d.value) || 0), 0);

  const wonValue = deals
    .filter((d) => d.stage === 'closed_won')
    .reduce((acc, d) => acc + (parseFloat(d.value) || 0), 0);

  return (
    <Layout
      title="Car Sales Pipeline"
      actions={
        can(user, 'deals:write') && (
          <Button variant="primary" icon="plus" onClick={() => setCreateModal(true)}>
            New Vehicle Deal
          </Button>
        )
      }
    >
      {/* Pipeline KPIs */}
      <div className="stat-grid" style={{ marginBottom: 18 }}>
        <StatCard icon="briefcase" tone="purple" label="Active Vehicle Deals" value={num(deals.filter((d) => !['closed_won', 'closed_lost'].includes(d.stage)).length)} />
        <StatCard icon="dollar" tone="teal" label="Pipeline Deal Value" value={money(totalPipelineValue, 'ETB')} />
        <StatCard icon="trendUp" tone="purple" label="Closed Won Sales" value={money(wonValue, 'ETB')} />
        <StatCard icon="car" tone="teal" label="Vehicles in Deals" value={num(new Set(deals.map((d) => d.vehicle_id).filter(Boolean)).size)} />
      </div>

      {deals.length === 0 ? (
        <EmptyState
          icon="briefcase"
          title="No car deals in pipeline"
          sub="When buyers submit offers, test drive requests, or inquiries, create and manage deals here."
          action={
            can(user, 'deals:write')
              ? { label: 'Create First Car Deal', onClick: () => setCreateModal(true) }
              : null
          }
        />
      ) : (
        <Kanban
          columns={DEAL_STAGES}
          items={itemsByStage}
          getId={(d) => d.id}
          onMove={handleStageMove}
          renderCard={(d) => (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ fontWeight: 800, fontSize: 13, color: 'var(--ink)' }}>
                {d.title}
              </div>

              {d.vehicle_make && (
                <div style={{ fontSize: 12, color: 'var(--purple)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5 }}>
                  <Icon name="car" size={13} /> {d.vehicle_year} {d.vehicle_make} {d.vehicle_model}
                  {d.vehicle_stock_no ? ` (${d.vehicle_stock_no})` : ''}
                </div>
              )}

              <div style={{ fontSize: 12, color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: 5 }}>
                <Icon name="user" size={13} /> {d.client_name || 'Prospect'}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                <span style={{ fontWeight: 800, fontSize: 14 }}>
                  {money(d.value, 'ETB')}
                </span>
                <span style={{ fontSize: 11, color: 'var(--muted)' }}>
                  {d.agent_name || 'Staff'}
                </span>
              </div>
            </div>
          )}
        />
      )}

      {/* New Deal Modal */}
      {createModal && (
        <Modal
          title="Create Car Sales Deal"
          onClose={() => setCreateModal(false)}
          size="md"
          footer={
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, width: '100%' }}>
              <Button variant="ghost" onClick={() => setCreateModal(false)}>Cancel</Button>
              <Button variant="primary" onClick={handleCreateDeal}>Create Deal</Button>
            </div>
          }
        >
          <form onSubmit={handleCreateDeal} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label>Link to Vehicle</label>
              <select
                value={form.vehicle_id}
                onChange={(e) => handleVehicleSelect(e.target.value)}
                style={{ width: '100%' }}
              >
                <option value="">Select vehicle from inventory</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.stock_no} — {v.year} {v.make_name} {v.model_name} ({money(v.price, v.currency || 'ETB')})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="required">Deal Title</label>
              <input
                type="text"
                placeholder="e.g. Sale of 2023 RAV4 to Client Name"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                required
                style={{ width: '100%' }}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label>Buyer Client</label>
                <select
                  value={form.client_id}
                  onChange={(e) => setForm({ ...form, client_id: e.target.value })}
                  style={{ width: '100%' }}
                >
                  <option value="">Select Client</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.phone || c.email})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label>Assigned Agent</label>
                <select
                  value={form.agent_id}
                  onChange={(e) => setForm({ ...form, agent_id: e.target.value })}
                  style={{ width: '100%' }}
                >
                  {agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label>Agreed / Estimated Deal Value (ETB)</label>
                <input
                  type="number"
                  placeholder="Deal value"
                  value={form.value}
                  onChange={(e) => setForm({ ...form, value: e.target.value })}
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label>Initial Pipeline Stage</label>
                <select
                  value={form.stage}
                  onChange={(e) => setForm({ ...form, stage: e.target.value })}
                  style={{ width: '100%' }}
                >
                  {DEAL_STAGES.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label>Expected Closing Date</label>
              <input
                type="date"
                value={form.expected_close}
                onChange={(e) => setForm({ ...form, expected_close: e.target.value })}
                style={{ width: '100%' }}
              />
            </div>

            <div>
              <label>Internal Notes</label>
              <textarea
                rows={2}
                placeholder="Financing status, down payment agreed, trade-in details..."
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
