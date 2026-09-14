import { useEffect, useState, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import { Card, CardHead, StatCard, Button, Badge, Avatar, Tabs, Modal, PageLoading, EmptyState } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import FileUploader from '../components/FileUploader.jsx';
import { api, assetUrl } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { money, num, dateShort, fromNow, label as fmtLabel } from '../format.js';

const TYPES = ['owner', 'landlord', 'investor'];

export default function OwnerDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [owner, setOwner] = useState(null);
  const [tab, setTab] = useState('properties');
  const [comm, setComm] = useState({ type: 'call', subject: '', body: '' });
  const [assignModal, setAssignModal] = useState(false);
  const [allProperties, setAllProperties] = useState([]);
  const [selectedPropId, setSelectedPropId] = useState('');
  const [editModal, setEditModal] = useState(false);

  const load = useCallback(() => {
    api.get(`/owners/${id}`)
      .then(setOwner)
      .catch(() => {
        toast.error('Owner not found');
        navigate('/owners');
      });
  }, [id, navigate, toast]);

  useEffect(() => { load(); }, [load]);

  const loadUnassignedProps = async () => {
    try {
      const res = await api.get('/properties?limit=200');
      setAllProperties(res.items || []);
    } catch {
      setAllProperties([]);
    }
  };

  const assignProperty = async () => {
    if (!selectedPropId) return toast.error('Select a property');
    try {
      await api.put(`/properties/${selectedPropId}`, { owner_id: Number(id) });
      toast.success('Property linked to owner');
      setAssignModal(false);
      setSelectedPropId('');
      load();
    } catch (e) {
      toast.error(e.message);
    }
  };

  const removeProperty = async (propId) => {
    try {
      await api.put(`/properties/${propId}`, { owner_id: null });
      toast.success('Property unlinked');
      load();
    } catch (e) {
      toast.error(e.message);
    }
  };

  const addComm = async () => {
    if (!comm.body.trim()) return;
    try {
      await api.post(`/clients/${id}/communications`, comm);
      setComm({ type: 'call', subject: '', body: '' });
      toast.success('Interaction logged');
      load();
    } catch (e) {
      toast.error(e.message);
    }
  };

  if (!owner) return <Layout title="Owner"><PageLoading /></Layout>;

  const props = owner.properties || [];
  const payments = owner.payments || [];
  const maintenance = owner.maintenance || [];
  const documents = owner.documents || [];
  const comms = owner.communications || [];

  const totalPortfolioValue = props.reduce((s, p) => s + Number(p.price || 0), 0);
  const monthlyRentalIncome = props
    .filter((p) => p.listing_type === 'rent')
    .reduce((s, p) => s + Number(p.price || 0), 0);
  const activeMaint = maintenance.filter((m) => m.status !== 'completed').length;

  const right = (
    <>
      <Card>
        <div style={{ textAlign: 'center' }}>
          <Avatar name={owner.name} size={72} />
          <h2 style={{ margin: '12px 0 4px', fontSize: 18 }}>{owner.name}</h2>
          {owner.company && <div className="muted" style={{ fontSize: 13, marginBottom: 8 }}>{owner.company}</div>}
          <Badge status={owner.type === 'landlord' ? 'rented' : 'available'}>{fmtLabel(owner.type)}</Badge>
        </div>
        <div className="divider" />
        <div className="kv"><span className="k">Phone</span><span className="v">{owner.phone || '—'}</span></div>
        <div className="kv"><span className="k">Email</span><span className="v">{owner.email || '—'}</span></div>
        <div className="kv"><span className="k">Address</span><span className="v">{owner.address || '—'}</span></div>
        <div className="kv"><span className="k">Assigned Agent</span><span className="v">{owner.agent_name || 'Unassigned'}</span></div>
        <div className="kv"><span className="k">Client Since</span><span className="v">{dateShort(owner.created_at)}</span></div>
        <div className="divider" />
        <div style={{ display: 'flex', gap: 8 }}>
          {owner.phone && (
            <a
              href={`https://wa.me/${owner.phone.replace(/[^0-9]/g, '')}`}
              target="_blank"
              rel="noreferrer"
              className="btn sm"
              style={{ flex: 1, background: '#25D366', color: '#fff', textAlign: 'center', justifyContent: 'center' }}
            >
              <Icon name="messageCircle" size={14} /> WhatsApp
            </a>
          )}
          {owner.email && (
            <a href={`mailto:${owner.email}`} className="btn ghost sm" style={{ flex: 1, justifyContent: 'center' }}>
              <Icon name="mail" size={14} /> Email
            </a>
          )}
        </div>
        <Button variant="ghost" icon="edit" className="block" style={{ marginTop: 10 }} onClick={() => setEditModal(true)}>
          Edit Owner Details
        </Button>
      </Card>

      <Card>
        <CardHead title="Log Interaction" />
        <div className="field" style={{ marginBottom: 10 }}>
          <select value={comm.type} onChange={(e) => setComm({ ...comm, type: e.target.value })}>
            {['call', 'email', 'sms', 'meeting', 'note', 'whatsapp'].map((t) => (
              <option key={t} value={t}>{fmtLabel(t)}</option>
            ))}
          </select>
        </div>
        <div className="field" style={{ marginBottom: 10 }}>
          <input placeholder="Subject" value={comm.subject} onChange={(e) => setComm({ ...comm, subject: e.target.value })} />
        </div>
        <div className="field" style={{ marginBottom: 10 }}>
          <textarea placeholder="Details discussed with owner…" value={comm.body} onChange={(e) => setComm({ ...comm, body: e.target.value })} />
        </div>
        <Button variant="primary" icon="send" onClick={addComm} className="block">Log Interaction</Button>
      </Card>
    </>
  );

  return (
    <Layout
      title={owner.name}
      subtitle={`${fmtLabel(owner.type)} · ${owner.company || owner.address || ''}`}
      right={right}
      actions={
        <>
          <Button variant="ghost" icon="chevronLeft" onClick={() => navigate('/owners')}>All Owners</Button>
          <Button variant="primary" icon="plus" onClick={() => { loadUnassignedProps(); setAssignModal(true); }}>Link Property</Button>
        </>
      }
    >
      <div className="stat-grid mb-20">
        <StatCard icon="building" tone="purple" label="Properties Owned" value={num(props.length)} />
        <StatCard icon="dollar" tone="teal" label="Portfolio Value" value={money(totalPortfolioValue, { compact: true })} />
        <StatCard icon="dollar" tone="orange" label="Monthly Rental Income" value={money(monthlyRentalIncome, { compact: true })} />
        <StatCard icon="wrench" tone="pink" label="Active Repairs" value={num(activeMaint)} deltaDir={activeMaint > 0 ? 'down' : 'up'} />
      </div>

      <Card>
        <Tabs
          tabs={[
            { value: 'properties', label: 'Properties Owned', count: props.length },
            { value: 'income', label: 'Rental & Payments', count: payments.length },
            { value: 'maintenance', label: 'Maintenance Orders', count: maintenance.length },
            { value: 'documents', label: 'Agreements & Deeds', count: documents.length },
            { value: 'activity', label: 'Activity Timeline', count: comms.length },
          ]}
          active={tab}
          onChange={setTab}
        />

        {tab === 'properties' && (
          props.length === 0 ? (
            <EmptyState
              icon="building"
              title="No properties linked to this owner"
              sub="Link existing listings or assign new properties to this owner profile."
              action={<Button variant="primary" icon="plus" onClick={() => { loadUnassignedProps(); setAssignModal(true); }}>Link Property</Button>}
            />
          ) : (
            <div className="prop-grid">
              {props.map((p) => (
                <div className="prop-card" key={p.id}>
                  <div className="photo" style={{ backgroundImage: `url(${assetUrl(p.cover) || ''})`, cursor: 'pointer' }} onClick={() => navigate(`/properties/${p.id}`)}>
                    <div className="badges">
                      <Badge status={p.status} />
                      <Badge status={p.listing_type === 'rent' ? 'rented' : 'available'}>{p.listing_type === 'rent' ? 'For Rent' : 'For Sale'}</Badge>
                    </div>
                    <div className="price">{money(p.price)}{p.listing_type === 'rent' ? '/mo' : ''}</div>
                  </div>
                  <div className="body">
                    <div className="title" style={{ cursor: 'pointer' }} onClick={() => navigate(`/properties/${p.id}`)}>{p.title}</div>
                    <div className="loc"><Icon name="pin" size={13} /> {p.location || p.address}</div>
                    <div className="specs">
                      <span><Icon name="bed" size={14} /> {num(p.bedrooms)} bed</span>
                      <span><Icon name="bath" size={14} /> {num(p.bathrooms)} bath</span>
                      <span><Icon name="ruler" size={14} /> {num(p.size_sqft)} sqft</span>
                    </div>
                    <div className="divider" style={{ margin: '10px 0' }} />
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Button variant="ghost" icon="eye" onClick={() => navigate(`/properties/${p.id}`)} style={{ fontSize: 12 }}>View Listing</Button>
                      <button className="icon-btn sm" onClick={() => removeProperty(p.id)} title="Unlink property" style={{ color: 'var(--red)' }}>
                        <Icon name="trash" size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )
        )}

        {tab === 'income' && (
          payments.length === 0 ? (
            <EmptyState icon="dollar" title="No payments recorded for this owner's properties" />
          ) : (
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr><th>Property</th><th>Payer / Tenant</th><th>Method</th><th>Due Date</th><th>Status</th><th className="right">Amount</th></tr>
                </thead>
                <tbody>
                  {payments.map((pm) => (
                    <tr key={pm.id}>
                      <td className="cell-title">{pm.property_title || '—'}</td>
                      <td className="cell-sub">{pm.tenant_name || '—'}</td>
                      <td className="cell-sub">{fmtLabel(pm.method || '—')}</td>
                      <td className="cell-sub">{pm.due_date ? dateShort(pm.due_date) : '—'}</td>
                      <td><Badge status={pm.status} /></td>
                      <td className="right cell-title" style={{ color: pm.status === 'paid' ? 'var(--green)' : 'inherit' }}>{money(pm.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {tab === 'maintenance' && (
          maintenance.length === 0 ? (
            <EmptyState icon="wrench" title="No maintenance work orders" sub="All properties in good standing." />
          ) : (
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr><th>Work Order</th><th>Property</th><th>Priority</th><th>Assignee</th><th>Status</th><th className="right">Cost</th></tr>
                </thead>
                <tbody>
                  {maintenance.map((m) => (
                    <tr key={m.id} onClick={() => navigate('/maintenance')}>
                      <td className="cell-title">{m.title}</td>
                      <td className="cell-sub">{m.property_title || '—'}</td>
                      <td><Badge status={m.priority}>{fmtLabel(m.priority)}</Badge></td>
                      <td className="cell-sub">{m.assignee_name || '—'}</td>
                      <td><Badge status={m.status} /></td>
                      <td className="right cell-title">{money(m.cost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {tab === 'documents' && (
          <div>
            <FileUploader
              entityType="client"
              entityId={id}
              category="document"
              label="Upload Owner Document / Agreement"
              hint="Ownership deeds, management agreements, power of attorney, lease contracts…"
            />
            {documents.length > 0 && (
              <div style={{ marginTop: 24 }}>
                <div className="section-title">Attached Documents ({documents.length})</div>
                <div className="table-wrap">
                  <table className="tbl">
                    <thead><tr><th>Document</th><th>Belongs To</th><th>Type</th><th>Uploaded</th><th className="right">Actions</th></tr></thead>
                    <tbody>
                      {documents.map((d) => (
                        <tr key={d.id}>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              <div className="ico purple" style={{ width: 34, height: 34 }}><Icon name="file" size={16} /></div>
                              <div>
                                <div className="cell-title">{d.original_name}</div>
                                {d.notes && <div className="cell-sub">{d.notes}</div>}
                              </div>
                            </div>
                          </td>
                          <td className="cell-sub">{d.entity_name || d.entity_type}</td>
                          <td><span className="tag">{fmtLabel(d.doc_type || 'Document')}</span></td>
                          <td className="cell-sub">{dateShort(d.created_at)}</td>
                          <td className="right">
                            <a href={assetUrl(d.url)} target="_blank" rel="noreferrer" className="btn ghost sm">
                              <Icon name="download" size={14} /> Download
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'activity' && (
          <div className="timeline">
            {comms.map((c) => (
              <div className="tl-item" key={c.id}>
                <div className="tl-body">
                  <strong>{fmtLabel(c.type)}</strong>{c.subject ? ` · ${c.subject}` : ''} — {c.body}
                </div>
                <div className="tl-meta">{c.user_name} · {fromNow(c.occurred_at)}</div>
              </div>
            ))}
            {comms.length === 0 && <div className="muted" style={{ fontSize: 13, padding: 20 }}>No communication history logged yet.</div>}
          </div>
        )}
      </Card>

      {assignModal && (
        <Modal
          title="Link Property to Owner"
          onClose={() => setAssignModal(false)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setAssignModal(false)}>Cancel</Button>
              <Button variant="primary" icon="check" onClick={assignProperty}>Link Property</Button>
            </>
          }
        >
          <div className="field">
            <label>Select Property</label>
            <select value={selectedPropId} onChange={(e) => setSelectedPropId(e.target.value)}>
              <option value="">-- Choose a property --</option>
              {allProperties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title} ({p.ref_code}) — {money(p.price)}{p.listing_type === 'rent' ? '/mo' : ''} {p.owner_name ? `[Current: ${p.owner_name}]` : ''}
                </option>
              ))}
            </select>
          </div>
        </Modal>
      )}

      {editModal && (
        <OwnerEditModal
          owner={owner}
          onClose={() => setEditModal(false)}
          onSaved={() => { setEditModal(false); load(); }}
        />
      )}
    </Layout>
  );
}

function OwnerEditModal({ owner, onClose, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState({
    name: owner.name,
    type: owner.type || 'owner',
    phone: owner.phone || '',
    email: owner.email || '',
    company: owner.company || '',
    address: owner.address || '',
    notes: owner.notes || '',
  });
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    try {
      await api.put(`/owners/${owner.id}`, form);
      toast.success('Owner profile updated');
      onSaved();
    } catch (e) {
      toast.error(e.message);
    }
  };

  return (
    <Modal
      title="Edit Owner Details"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" icon="check" onClick={save}>Save Changes</Button>
        </>
      }
    >
      <div className="form-grid">
        <div className="field"><label>Owner Name</label><input value={form.name} onChange={(e) => set('name', e.target.value)} /></div>
        <div className="field"><label>Type</label><select value={form.type} onChange={(e) => set('type', e.target.value)}>{TYPES.map((t) => <option key={t} value={t}>{fmtLabel(t)}</option>)}</select></div>
        <div className="field"><label>Phone</label><input value={form.phone} onChange={(e) => set('phone', e.target.value)} /></div>
        <div className="field"><label>Email</label><input value={form.email} onChange={(e) => set('email', e.target.value)} /></div>
        <div className="field"><label>Company</label><input value={form.company} onChange={(e) => set('company', e.target.value)} /></div>
        <div className="field full"><label>Address</label><input value={form.address} onChange={(e) => set('address', e.target.value)} /></div>
        <div className="field full"><label>Notes</label><textarea value={form.notes} onChange={(e) => set('notes', e.target.value)} /></div>
      </div>
    </Modal>
  );
}
