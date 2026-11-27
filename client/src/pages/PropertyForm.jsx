import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import { Card, CardHead, Button, PageLoading } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import FileUploader from '../components/FileUploader.jsx';
import { api } from '../api.js';
import { useAuth, can } from '../auth.jsx';
import { useToast } from '../components/Toast.jsx';
import { toInputDate } from '../format.js';

const TYPES = ['house', 'apartment', 'condo', 'villa', 'townhouse', 'land', 'commercial', 'office'];
const STATUSES = ['available', 'reserved', 'pending', 'sold', 'rented', 'off_market'];

const EMPTY = {
  title: '', type: 'house', listing_type: 'sale', price: '', currency: 'ETB', status: 'available',
  location: '', address: '', neighborhood: '', bedrooms: '', bathrooms: '', floor: '',
  parking: '', size_sqft: '', year_built: '', furnished: false, featured: false, published: true,
  lead_source: '', latitude: '', longitude: '', agent_id: '', description: '', features: [],
  listing_expiry: '',
};

export default function PropertyForm() {
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState(EMPTY);
  const [agents, setAgents] = useState([]);
  const [featureInput, setFeatureInput] = useState('');
  const [loading, setLoading] = useState(editing);
  const [saving, setSaving] = useState(false);
  const [pendingPhotos, setPendingPhotos] = useState([]);

  useEffect(() => {
    api.get('/users').then((u) => setAgents(u.filter((x) => ['agent', 'manager', 'admin'].includes(x.role) && x.active !== false))).catch(() => {});
    if (editing) {
      api.get(`/properties/${id}`).then((p) => {
        setForm({
          ...EMPTY,
          ...p,
          price: p.price ?? '',
          currency: p.currency || 'ETB',
          bedrooms: p.bedrooms ?? '',
          bathrooms: p.bathrooms ?? '',
          floor: p.floor ?? '',
          parking: p.parking ?? '',
          size_sqft: p.size_sqft ?? '',
          year_built: p.year_built ?? '',
          latitude: p.latitude ?? '',
          longitude: p.longitude ?? '',
          agent_id: p.agent_id ?? '',
          features: p.features || [],
          listing_expiry: toInputDate(p.listing_expiry),
          lead_source: p.lead_source ?? '',
          neighborhood: p.neighborhood ?? '',
        });
        setLoading(false);
      }).catch(() => { toast.error('Could not load property'); navigate('/properties'); });
    }
  }, [id, editing]);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const addFeature = () => {
    const v = featureInput.trim();
    if (v && !form.features.includes(v)) set('features', [...form.features, v]);
    setFeatureInput('');
  };

  const isPrivileged = can(user, 'admin', 'manager');

  const payload = () => ({
    ...form,
    price: form.price === '' ? 0 : Number(form.price),
    currency: form.currency || 'ETB',
    bedrooms: form.bedrooms === '' ? 0 : Number(form.bedrooms),
    bathrooms: form.bathrooms === '' ? 0 : Number(form.bathrooms),
    floor: form.floor === '' ? null : Number(form.floor),
    parking: form.parking === '' ? 0 : Number(form.parking),
    size_sqft: form.size_sqft === '' ? null : Number(form.size_sqft),
    year_built: form.year_built === '' ? null : Number(form.year_built),
    latitude: form.latitude === '' ? null : Number(form.latitude),
    longitude: form.longitude === '' ? null : Number(form.longitude),
    agent_id: isPrivileged
      ? (form.agent_id === '' ? null : Number(form.agent_id))
      : (editing ? (form.agent_id ? Number(form.agent_id) : null) : (user?.id ? Number(user.id) : null)),
    featured: isPrivileged ? Boolean(form.featured) : (editing ? Boolean(form.featured) : false),
    listing_expiry: form.listing_expiry || null,
  });

  const submit = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) return toast.error('Title is required');
    setSaving(true);
    try {
      if (editing) {
        await api.put(`/properties/${id}`, payload());
        toast.success('Property updated');
        navigate(`/properties/${id}`);
      } else {
        const created = await api.post('/properties', payload());
        if (pendingPhotos.length) {
          const fd = new FormData();
          pendingPhotos.forEach((f) => fd.append('files', f));
          fd.append('entity_type', 'property');
          fd.append('entity_id', String(created.id));
          fd.append('category', 'photo');
          await api.upload('/files', fd);
        }
        toast.success('Property created');
        navigate(`/properties/${created.id}`);
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Layout title="Edit Property"><PageLoading /></Layout>;

  return (
    <Layout
      title={editing ? (form.title ? `Edit: ${form.title}` : 'Edit Property') : 'New Property'}
      actions={<Button variant="ghost" icon="chevronLeft" onClick={() => navigate(-1)}>Back</Button>}
    >
      <form onSubmit={submit}>
        <div className="grid" style={{ gridTemplateColumns: '1fr', gap: 20, maxWidth: 960 }}>
          <Card>
            <CardHead title="Basic Information" />
            <div className="form-grid">
              <div className="field full">
                <label>Title *</label>
                <input value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. The Hawthorne Residence" required />
              </div>
              <div className="field">
                <label>Property Type</label>
                <select value={form.type} onChange={(e) => set('type', e.target.value)}>
                  {TYPES.map((t) => <option key={t} value={t}>{t[0].toUpperCase() + t.slice(1)}</option>)}
                </select>
              </div>
              <div className="field">
                <label>Listing Type</label>
                <select value={form.listing_type} onChange={(e) => set('listing_type', e.target.value)}>
                  <option value="sale">For Sale</option>
                  <option value="rent">For Rent</option>
                </select>
              </div>
              <div className="field">
                <label>Currency</label>
                <select value={form.currency || 'ETB'} onChange={(e) => set('currency', e.target.value)}>
                  <option value="ETB">ETB — Ethiopian Birr (ብር)</option>
                  <option value="USD">USD — US Dollar ($)</option>
                  <option value="EUR">EUR — Euro (€)</option>
                  <option value="GBP">GBP — British Pound (£)</option>
                  <option value="AED">AED — UAE Dirham (د.إ)</option>
                  <option value="SAR">SAR — Saudi Riyal (﷼)</option>
                </select>
              </div>
              <div className="field">
                <label>Listing Price ({form.currency || 'ETB'})</label>
                <input type="number" value={form.price} onChange={(e) => set('price', e.target.value)} placeholder="0" />
              </div>
              <div className="field">
                <label>Status</label>
                <select value={form.status} onChange={(e) => set('status', e.target.value)}>
                  {STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
                </select>
              </div>
              <div className="field full">
                <label>Description</label>
                <textarea value={form.description || ''} onChange={(e) => set('description', e.target.value)} placeholder="Describe the property…" />
              </div>
            </div>
          </Card>

          <Card>
            <CardHead title="Location" />
            <div className="form-grid">
              <div className="field">
                <label>Location / City</label>
                <input value={form.location || ''} onChange={(e) => set('location', e.target.value)} placeholder="e.g. Kensington, London" />
              </div>
              <div className="field">
                <label>Neighborhood</label>
                <input value={form.neighborhood || ''} onChange={(e) => set('neighborhood', e.target.value)} />
              </div>
              <div className="field full">
                <label>Address</label>
                <input value={form.address || ''} onChange={(e) => set('address', e.target.value)} placeholder="Street address" />
              </div>
              <div className="field">
                <label>Latitude</label>
                <input type="number" step="any" value={form.latitude} onChange={(e) => set('latitude', e.target.value)} placeholder="51.5074" />
              </div>
              <div className="field">
                <label>Longitude</label>
                <input type="number" step="any" value={form.longitude} onChange={(e) => set('longitude', e.target.value)} placeholder="-0.1278" />
              </div>
            </div>
          </Card>

          <Card>
            <CardHead title="Details" />
            <div className="form-grid">
              <div className="field"><label>Bedrooms</label><input type="number" value={form.bedrooms} onChange={(e) => set('bedrooms', e.target.value)} /></div>
              <div className="field"><label>Bathrooms</label><input type="number" value={form.bathrooms} onChange={(e) => set('bathrooms', e.target.value)} /></div>
              <div className="field"><label>Size (sqft)</label><input type="number" value={form.size_sqft} onChange={(e) => set('size_sqft', e.target.value)} /></div>
              <div className="field"><label>Floor</label><input type="number" value={form.floor} onChange={(e) => set('floor', e.target.value)} /></div>
              <div className="field"><label>Parking spots</label><input type="number" value={form.parking} onChange={(e) => set('parking', e.target.value)} /></div>
              <div className="field"><label>Year built</label><input type="number" value={form.year_built} onChange={(e) => set('year_built', e.target.value)} /></div>
              <div className="field"><label>Lead source</label><input value={form.lead_source || ''} onChange={(e) => set('lead_source', e.target.value)} placeholder="Website, Referral…" /></div>
              <div className="field"><label>Listing expiry</label><input type="date" value={form.listing_expiry || ''} onChange={(e) => set('listing_expiry', e.target.value)} /></div>
              <div className="field">
                <label>
                  Assigned agent {!isPrivileged && <span style={{ fontSize: 11, color: 'var(--text-sub)' }}>({editing ? 'Admin managed' : 'Auto-assigned to you'})</span>}
                </label>
                <select
                  value={isPrivileged ? form.agent_id : (editing ? (form.agent_id || '') : (user?.id || ''))}
                  onChange={(e) => set('agent_id', e.target.value)}
                  disabled={!isPrivileged}
                  title={!isPrivileged ? "Only admins and managers can reassign property agents" : undefined}
                >
                  <option value="">Unassigned</option>
                  {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </div>
              <div className="field full">
                <label>Features &amp; amenities</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    value={featureInput}
                    onChange={(e) => setFeatureInput(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addFeature(); } }}
                    placeholder="Type a feature and press Enter"
                  />
                  <Button type="button" icon="plus" onClick={addFeature}>Add</Button>
                </div>
                <div style={{ marginTop: 10 }}>
                  {form.features.map((f) => (
                    <span className="tag" key={f} style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }} onClick={() => set('features', form.features.filter((x) => x !== f))}>
                      <span>{f}</span>
                      <Icon name="x" size={11} />
                    </span>
                  ))}
                </div>
              </div>
              <label className="checkbox"><input type="checkbox" checked={!!form.furnished} onChange={(e) => set('furnished', e.target.checked)} /> Furnished</label>
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={!!form.featured}
                  onChange={(e) => set('featured', e.target.checked)}
                  disabled={!isPrivileged}
                />
                Featured listing {!isPrivileged && <span style={{ fontSize: 11, color: 'var(--text-sub)' }}>(Admin only)</span>}
              </label>
              <label className="checkbox"><input type="checkbox" checked={!!form.published} onChange={(e) => set('published', e.target.checked)} /> Published</label>
            </div>
          </Card>

          <Card>
            <CardHead title="Photos & Media" />
            {editing ? (
              <div className="grid" style={{ gap: 18 }}>
                <div>
                  <div className="section-title" style={{ marginTop: 0 }}>Photos</div>
                  <FileUploader entityType="property" entityId={id} category="photo" accept="image/*" label="Add property photos" hint="JPG / PNG · multiple allowed" />
                </div>
                <div>
                  <div className="section-title">Floor plans</div>
                  <FileUploader entityType="property" entityId={id} category="floorplan" accept="image/*,application/pdf" label="Add floor plans" hint="Images or PDF" />
                </div>
                <div>
                  <div className="section-title">Videos</div>
                  <FileUploader entityType="property" entityId={id} category="video" accept="video/*" label="Add videos" hint="MP4 / MOV / WebM" />
                </div>
                <div>
                  <div className="section-title">Documents</div>
                  <FileUploader entityType="property" entityId={id} category="document" label="Add documents" hint="PDF, Word, Excel…" />
                </div>
              </div>
            ) : (
              <>
                <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>Add photos now — floor plans, videos & documents can be added after saving.</p>
                <FileUploader entityType="property" category="photo" accept="image/*" onChange={setPendingPhotos} label="Select property photos" hint="JPG / PNG · multiple allowed" />
              </>
            )}
          </Card>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <Button type="button" variant="ghost" onClick={() => navigate(-1)}>Cancel</Button>
            <Button type="submit" variant="primary" icon="check" disabled={saving}>
              {saving ? 'Saving…' : editing ? 'Save Changes' : 'Create Listing'}
            </Button>
          </div>
        </div>
      </form>
    </Layout>
  );
}
