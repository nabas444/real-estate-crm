import { useEffect, useState, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import { Card, CardHead, Button, Badge, Avatar, Tabs, Modal, PageLoading } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import FileUploader from '../components/FileUploader.jsx';
import { api, assetUrl } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useToast } from '../components/Toast.jsx';
import { money, num, dateShort, fromNow, label as fmtLabel } from '../format.js';

export default function ClientDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const [c, setC] = useState(null);
  const [tab, setTab] = useState('overview');
  const [comm, setComm] = useState({ type: 'call', subject: '', body: '' });
  const [addPropModal, setAddPropModal] = useState(false);
  const [editModal, setEditModal] = useState(false);
  const [agents, setAgents] = useState([]);

  useEffect(() => {
    api.get('/users').then((u) => setAgents(u.filter((x) => ['agent', 'manager', 'admin'].includes(x.role)))).catch(() => {});
  }, []);

  const load = useCallback(() => api.get(`/clients/${id}`).then(setC).catch(() => { toast.error('Client not found'); navigate('/clients'); }), [id]);
  useEffect(() => { load(); }, [load]);

  if (!c) return <Layout title="Client"><PageLoading /></Layout>;

  const addComm = async () => {
    if (!comm.body.trim()) return;
    await api.post(`/clients/${id}/communications`, comm);
    setComm({ type: 'call', subject: '', body: '' });
    toast.success('Interaction logged');
    load();
  };

  const removeFavorite = async (assetId, type = 'property') => {
    try {
      const q = type === 'vehicle' ? '?type=vehicle' : '';
      await api.del(`/clients/${id}/favorites/${assetId}${q}`);
      toast.success(`${type === 'vehicle' ? 'Vehicle' : 'Property'} removed from shortlist`);
      load();
    } catch (e) {
      toast.error(e.message);
    }
  };

  const totalPaid = (c.payments || []).filter((p) => p.status === 'paid').reduce((s, p) => s + Number(p.amount || 0), 0);

  const right = (
    <>
      <Card>
        <div style={{ textAlign: 'center' }}>
          <Avatar name={c.name} size={72} />
          <h2 style={{ margin: '12px 0 2px', fontSize: 18 }}>{c.name}</h2>
          <Badge status={c.type}>{fmtLabel(c.type)}</Badge>

          {c.phone && (
            <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 14 }}>
              <a
                href={`https://wa.me/${c.phone.replace(/[^0-9]/g, '')}`}
                target="_blank"
                rel="noreferrer"
                className="btn btn-ghost btn-sm"
                style={{ color: '#16a34a', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4 }}
              >
                <Icon name="messageCircle" size={14} /> WhatsApp
              </a>
              <a
                href={`tel:${c.phone}`}
                className="btn btn-ghost btn-sm"
                style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4 }}
              >
                <Icon name="phone" size={14} /> Call
              </a>
            </div>
          )}
        </div>
        <div className="divider" />
        <div className="kv"><span className="k">Phone</span><span className="v">{c.phone || '—'}</span></div>
        <div className="kv"><span className="k">Email</span><span className="v">{c.email || '—'}</span></div>
        <div className="kv"><span className="k">Company</span><span className="v">{c.company || '—'}</span></div>
        <div className="kv"><span className="k">Agent</span><span className="v">{c.agent_name || '—'}</span></div>
        <div className="kv"><span className="k">Client since</span><span className="v">{dateShort(c.created_at)}</span></div>
        <div className="kv"><span className="k">Total paid</span><span className="v">{money(totalPaid)}</span></div>
      </Card>

      <Card>
        <CardHead title="Log Interaction" />
        <div className="field" style={{ marginBottom: 10 }}>
          <select value={comm.type} onChange={(e) => setComm({ ...comm, type: e.target.value })}>
            {['call', 'email', 'sms', 'meeting', 'note', 'whatsapp'].map((t) => <option key={t} value={t}>{fmtLabel(t)}</option>)}
          </select>
        </div>
        <div className="field" style={{ marginBottom: 10 }}><input placeholder="Subject" value={comm.subject} onChange={(e) => setComm({ ...comm, subject: e.target.value })} /></div>
        <div className="field" style={{ marginBottom: 10 }}><textarea placeholder="Details…" value={comm.body} onChange={(e) => setComm({ ...comm, body: e.target.value })} /></div>
        <Button variant="primary" icon="send" onClick={addComm} className="block">Log</Button>
      </Card>
    </>
  );

  return (
    <Layout
      title={c.name}
      subtitle={`${fmtLabel(c.type)} · ${c.email || c.phone || ''}`}
      right={right}
      actions={
        <div style={{ display: 'flex', gap: 8 }}>
          <Button variant="ghost" icon="chevronLeft" onClick={() => navigate('/clients')}>All Clients</Button>
          <Button variant="ghost" icon="edit" onClick={() => setEditModal(true)}>Edit Details</Button>
          {(c.favorites || []).length >= 2 && (
            <Button
              variant="ghost"
              icon="scale"
              onClick={() => navigate(`/compare?ids=${c.favorites.map((f) => f.id).join(',')}`)}
            >
              Compare Shortlist
            </Button>
          )}
        </div>
      }
    >
      <Card>
        <Tabs
          tabs={[
            { value: 'overview', label: 'Overview' },
            { value: 'deals', label: 'Deals', count: c.deals?.length },
            { value: 'payments', label: 'Payments', count: c.payments?.length },
            { value: 'activity', label: 'Activity', count: c.communications?.length },
            { value: 'favorites', label: 'Shortlist', count: c.favorites?.length },
            { value: 'documents', label: 'Documents', count: c.documents?.length },
          ]}
          active={tab}
          onChange={setTab}
        />

        {tab === 'overview' && (
          <div className="grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <div>
              <div className="section-title" style={{ marginTop: 0 }}>Active Deals</div>
              {(c.deals || []).length === 0 && <div className="muted" style={{ fontSize: 13 }}>No deals</div>}
              {(c.deals || []).map((d) => (
                <div className="lrow" key={d.id}>
                  <div className="ico purple" style={{ width: 36, height: 36 }}><Icon name={d.vehicle_id ? 'car' : 'briefcase'} size={16} /></div>
                  <div style={{ flex: 1 }}>
                    <div className="lead-name">{d.title}</div>
                    <div className="lead-sub">
                      {d.vehicle_title ? (
                        <span style={{ color: '#c2410c', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <Icon name="car" size={13} /> {d.vehicle_year || ''} {d.vehicle_make_name || ''} {d.vehicle_title}
                        </span>
                      ) : (
                        d.property_title || '—'
                      )}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="cell-title">{money(d.value, { compact: true })}</div>
                    <Badge status={d.stage} />
                  </div>
                </div>
              ))}
            </div>
            <div>
              <div className="section-title" style={{ marginTop: 0 }}>Upcoming Appointments</div>
              {(c.appointments || []).length === 0 && <div className="muted" style={{ fontSize: 13 }}>No appointments</div>}
              {(c.appointments || []).map((a) => (
                <div className="lrow" key={a.id}>
                  <div className="ico teal" style={{ width: 36, height: 36 }}><Icon name={a.vehicle_id ? 'car' : 'calendar'} size={16} /></div>
                  <div style={{ flex: 1 }}>
                    <div className="lead-name">{a.title || fmtLabel(a.type)}</div>
                    <div className="lead-sub">
                      {a.vehicle_title ? (
                        <span style={{ color: '#c2410c', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <Icon name="car" size={13} /> {a.vehicle_year || ''} {a.vehicle_make_name || ''} {a.vehicle_title}
                        </span>
                      ) : (
                        a.property_title || ''
                      )}
                    </div>
                  </div>
                  <div className="cell-sub">{dateShort(a.starts_at)}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'deals' && (
          (c.deals || []).length ? (
            <table className="tbl">
              <thead><tr><th>Deal</th><th>Property / Asset</th><th>Stage</th><th className="right">Value</th><th>Payment</th></tr></thead>
              <tbody>
                {c.deals.map((d) => (
                  <tr key={d.id}>
                    <td className="cell-title">{d.title}</td>
                    <td className="cell-sub">
                      {d.vehicle_title ? (
                        <span style={{ color: '#c2410c', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <Icon name="car" size={13} /> {d.vehicle_year || ''} {d.vehicle_make_name || ''} {d.vehicle_title}
                        </span>
                      ) : (
                        d.property_title || '—'
                      )}
                    </td>
                    <td><Badge status={d.stage} /></td>
                    <td className="right cell-title">{money(d.value)}</td>
                    <td><Badge status={d.payment_status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <div className="muted" style={{ fontSize: 13 }}>No deals yet.</div>
        )}

        {tab === 'payments' && (
          (c.payments || []).length ? (
            <table className="tbl">
              <thead><tr><th>Reference</th><th>Method</th><th>Due</th><th>Status</th><th className="right">Amount</th></tr></thead>
              <tbody>
                {c.payments.map((p) => (
                  <tr key={p.id}>
                    <td className="cell-title">{p.reference || `Payment #${p.id}`}</td>
                    <td className="cell-sub">{fmtLabel(p.method || '—')}</td>
                    <td className="cell-sub">{dateShort(p.due_date)}</td>
                    <td><Badge status={p.status} /></td>
                    <td className="right cell-title">{money(p.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <div className="muted" style={{ fontSize: 13 }}>No payments recorded.</div>
        )}

        {tab === 'activity' && (
          <div className="timeline">
            {(c.communications || []).map((cm) => (
              <div className="tl-item" key={cm.id}>
                <div className="tl-body"><strong>{fmtLabel(cm.type)}</strong>{cm.subject ? ` · ${cm.subject}` : ''} — {cm.body}</div>
                <div className="tl-meta">{cm.user_name} · {fromNow(cm.occurred_at)}</div>
              </div>
            ))}
            {(c.communications || []).length === 0 && <div className="muted" style={{ fontSize: 13 }}>No interactions logged yet.</div>}
          </div>
        )}

        {tab === 'favorites' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ fontSize: 14, fontWeight: 700 }}>
                {c.favorites?.length || 0} Property Shortlist
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                {(c.favorites || []).length >= 2 && (
                  <Button
                    variant="primary"
                    size="sm"
                    icon="scale"
                    onClick={() => navigate(`/compare?ids=${c.favorites.map((f) => f.id).join(',')}`)}
                  >
                    Compare All ({c.favorites.length})
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  icon="plus"
                  onClick={() => setAddPropModal(true)}
                >
                  Add Property
                </Button>
              </div>
            </div>

            {(c.favorites || []).length ? (
              <div className="prop-grid">
                {c.favorites.map((p) => {
                  const isCar = p.module === 'vehicle' || Boolean(p.vehicle_id);
                  const targetId = isCar ? p.vehicle_id : p.id;
                  const targetTitle = isCar ? (p.vehicle_title || `${p.vehicle_year || ''} ${p.vehicle_make_name || ''} ${p.vehicle_model_name || ''}`.trim()) : p.title;
                  const targetPrice = isCar ? p.vehicle_price : p.price;
                  return (
                    <div className="prop-card" key={p.favorite_id} onClick={() => navigate(isCar ? `/vehicles/${targetId}` : `/properties/${targetId}`)}>
                      <div
                        className="photo"
                        style={{
                          backgroundImage: p.cover ? `url(${assetUrl(p.cover)})` : undefined,
                          backgroundSize: 'cover',
                          backgroundPosition: 'center',
                          height: 140,
                          backgroundColor: '#efeafc',
                          position: 'relative'
                        }}
                      >
                        {isCar && (
                          <span style={{ position: 'absolute', top: 8, left: 8, background: '#ea580c', color: '#fff', fontSize: 10, fontWeight: 700, padding: '2px 6px', borderRadius: 4, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <Icon name="car" size={11} /> Vehicle
                          </span>
                        )}
                      </div>
                      <div className="body">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                          <div className="title" style={{ flex: 1 }}>{targetTitle}</div>
                          <button
                            className="btn-icon"
                            title="Remove from shortlist"
                            style={{
                              border: 'none',
                              background: 'transparent',
                              color: '#9ca3af',
                              cursor: 'pointer',
                              padding: 2,
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              removeFavorite(targetId, isCar ? 'vehicle' : 'property');
                            }}
                          >
                            <Icon name="trash" size={15} />
                          </button>
                        </div>
                        <div className="loc"><Icon name="pin" size={13} /> {p.location || p.address || 'Showroom'}</div>
                        <div style={{ marginTop: 8, fontWeight: 800, color: 'var(--purple)', fontSize: 16 }}>
                          {money(targetPrice)}{p.listing_type === 'rent' ? '/mo' : ''}
                        </div>
                        {p.note && (
                          <div style={{
                            background: '#f8f7fd',
                            borderRadius: 8,
                            padding: '6px 8px',
                            fontSize: 12,
                            marginTop: 8,
                            color: '#5b5478',
                            borderLeft: '3px solid var(--purple)',
                          }}>
                            <strong>Client note:</strong> {p.note}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="muted" style={{ fontSize: 13 }}>
                No shortlisted properties or vehicles. Click &quot;Add Property&quot; to save items to this client&apos;s shortlist.
              </div>
            )}
          </div>
        )}

        {tab === 'documents' && (
          <FileUploader entityType="client" entityId={id} category="document" label="Upload client documents" hint="Contracts, IDs, agreements…" />
        )}
      </Card>

      {addPropModal && (
        <AddFavoriteModal
          clientId={id}
          onClose={() => setAddPropModal(false)}
          onAdded={() => {
            setAddPropModal(false);
            load();
          }}
        />
      )}

      {editModal && (
        <EditClientModal
          client={c}
          agents={agents}
          user={user}
          onClose={() => setEditModal(false)}
          onSaved={() => {
            setEditModal(false);
            load();
          }}
        />
      )}
    </Layout>
  );
}

const CLIENT_TYPES = ['buyer', 'seller', 'tenant', 'landlord', 'owner', 'investor', 'agent', 'other'];

function EditClientModal({ client, agents, user, onClose, onSaved }) {
  const toast = useToast();
  const isPrivileged = user?.role === 'admin' || user?.role === 'manager';
  const [form, setForm] = useState({
    name: client.name || '',
    type: client.type || 'buyer',
    phone: client.phone || '',
    email: client.email || '',
    company: client.company || '',
    address: client.address || '',
    notes: client.notes || '',
    assigned_agent_id: client.assigned_agent_id ?? ''
  });
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    if (!form.name.trim()) return toast.error('Name is required');
    setSaving(true);
    try {
      const payload = {
        ...form,
        assigned_agent_id: isPrivileged
          ? (form.assigned_agent_id === '' ? null : Number(form.assigned_agent_id))
          : (client.assigned_agent_id ?? null)
      };
      await api.put(`/clients/${client.id}`, payload);
      toast.success('Client updated');
      onSaved();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Edit Client Details"
      onClose={onClose}
      footer={<>
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon="check" onClick={save} disabled={saving}>Save Changes</Button>
      </>}
    >
      <div className="form-grid">
        <div className="field"><label>Name *</label><input value={form.name} onChange={(e) => set('name', e.target.value)} /></div>
        <div className="field"><label>Type</label><select value={form.type} onChange={(e) => set('type', e.target.value)}>{CLIENT_TYPES.map((t) => <option key={t} value={t}>{fmtLabel(t)}</option>)}</select></div>
        <div className="field"><label>Phone</label><input value={form.phone || ''} onChange={(e) => set('phone', e.target.value)} /></div>
        <div className="field"><label>Email</label><input value={form.email || ''} onChange={(e) => set('email', e.target.value)} /></div>
        <div className="field"><label>Company</label><input value={form.company || ''} onChange={(e) => set('company', e.target.value)} /></div>
        <div className="field">
          <label>
            Assigned agent {!isPrivileged && <span style={{ fontSize: 11, color: 'var(--text-sub)' }}>(Admin managed)</span>}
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

function AddFavoriteModal({ clientId, onClose, onAdded }) {
  const toast = useToast();
  const [props, setProps] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.get('/properties?limit=100').then((r) => setProps(r.items || [])).catch(() => {});
  }, []);

  const save = async () => {
    if (!selectedId) return toast.error('Please select a property');
    setSaving(true);
    try {
      await api.post(`/clients/${clientId}/favorites`, { property_id: Number(selectedId), note });
      toast.success('Property added to shortlist');
      onAdded();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Add Property to Shortlist"
      onClose={onClose}
      footer={<>
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon="check" onClick={save} disabled={saving}>Add to Shortlist</Button>
      </>}
    >
      <div className="form-grid">
        <div className="field full">
          <label>Select Property *</label>
          <select value={selectedId} onChange={(e) => setSelectedId(e.target.value)}>
            <option value="">-- Choose a property --</option>
            {props.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title} ({p.ref_code}) — {money(p.price)}
              </option>
            ))}
          </select>
        </div>
        <div className="field full">
          <label>Client Notes / Preferences for this Property</label>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. Loved the kitchen, requested another viewing next Tuesday..."
          />
        </div>
      </div>
    </Modal>
  );
}
