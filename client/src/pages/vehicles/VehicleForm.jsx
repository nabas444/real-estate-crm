import { useEffect, useState, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Layout from '../../components/Layout.jsx';
import { Button, Card, CardHead, PageLoading, Tabs } from '../../components/ui.jsx';
import Icon from '../../components/Icon.jsx';
import { api, assetUrl } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { useToast } from '../../components/Toast.jsx';
import FileUploader from '../../components/FileUploader.jsx';

const BODY_TYPES = [
  'suv', 'sedan', 'hatchback', 'pickup', 'coupe', 'wagon',
  'van', 'minivan', 'truck', 'crossover', 'convertible'
];

const FUEL_TYPES = [
  'petrol', 'diesel', 'hybrid', 'electric', 'plug_in_hybrid'
];

const TRANSMISSIONS = ['automatic', 'manual'];
const DRIVETRAINS = ['fwd', 'rwd', 'awd', '4wd'];
const CONDITIONS = ['new', 'used', 'certified_pre_owned'];
const DUTY_STATUSES = [
  { value: 'duty_paid', label: 'Duty Paid (Standard Commercial)' },
  { value: 'duty_free', label: 'Duty Free (Yellow Plate / NGO / Diplomatic)' },
  { value: 'duty_unpaid', label: 'Duty Unpaid (Customs / In Transit)' },
];

const STEERING_OPTIONS = [
  { value: 'lhd', label: 'Left Hand Drive (LHD - Ethiopian Standard)' },
  { value: 'rhd', label: 'Right Hand Drive (RHD)' },
];

const FORM_TABS = [
  { value: 'basics', label: '1. Basics & Identity' },
  { value: 'specs', label: '2. Technical Specs' },
  { value: 'pricing', label: '3. Pricing & Duty' },
  { value: 'features', label: '4. Highlights & Features' },
  { value: 'media', label: '5. Photos & Media' },
  { value: 'publishing', label: '6. Publishing & Location' },
];

export default function VehicleForm() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const toast = useToast();

  const [tab, setTab] = useState('basics');
  const [loading, setLoading] = useState(isEdit);
  const [submitting, setSubmitting] = useState(false);

  // Catalogs
  const [makes, setMakes] = useState([]);
  const [models, setModels] = useState([]);
  const [allFeatures, setAllFeatures] = useState([]);
  const [clients, setClients] = useState([]);

  // Form State
  const [form, setForm] = useState({
    stock_no: '',
    make_id: '',
    model_id: '',
    year: new Date().getFullYear(),
    trim: '',
    condition: 'used',
    vin: '',
    plate_number: '',
    title: '',

    body_type: 'suv',
    fuel_type: 'petrol',
    transmission: 'automatic',
    drivetrain: '4wd',
    engine_cc: '',
    engine_liters: '',
    power_hp: '',
    mileage_km: '',
    exterior_color: '',
    interior_color: '',
    seats: 5,
    doors: 4,
    steering: 'lhd',

    currency: 'ETB',
    price: '',
    price_negotiable: true,
    min_price: '',
    purchase_price: '',
    duty_status: 'duty_paid',
    acquisition_type: 'owned',
    consignor_id: '',
    consignment_commission: '',

    highlights: ['', '', ''],
    features: [],

    description: '',
    video_url: '',
    location: 'Bole, Addis Ababa',
    status: 'draft',
    published: false,
    featured: false,
  });

  const loadCatalogs = useCallback(async () => {
    try {
      const [makesRes, featuresRes, clientsRes] = await Promise.all([
        api.get('/vehicle-catalog/makes'),
        api.get('/vehicle-catalog/features'),
        api.get('/clients?limit=100').catch(() => ({ items: [] })),
      ]);
      setMakes(Array.isArray(makesRes) ? makesRes : makesRes.items || []);
      setAllFeatures(Array.isArray(featuresRes) ? featuresRes : featuresRes.items || []);
      setClients(clientsRes.items || []);
    } catch (_) {}
  }, []);

  const loadModels = useCallback(async (makeId) => {
    if (!makeId) {
      setModels([]);
      return;
    }
    try {
      const res = await api.get(`/vehicle-catalog/models?make_id=${makeId}`);
      setModels(Array.isArray(res) ? res : res.items || []);
    } catch (_) {
      setModels([]);
    }
  }, []);

  const loadVehicle = useCallback(async () => {
    if (!isEdit) return;
    try {
      const v = await api.get(`/vehicles/${id}`);
      setForm({
        stock_no: v.stock_no || '',
        make_id: v.make_id || '',
        model_id: v.model_id || '',
        year: v.year || new Date().getFullYear(),
        trim: v.trim || '',
        condition: v.condition || 'used',
        vin: v.vin || '',
        plate_number: v.plate_number || '',
        title: v.title || '',

        body_type: v.body_type || 'suv',
        fuel_type: v.fuel_type || 'petrol',
        transmission: v.transmission || 'automatic',
        drivetrain: v.drivetrain || '4wd',
        engine_cc: v.engine_cc || '',
        engine_liters: v.engine_liters || '',
        power_hp: v.power_hp || '',
        mileage_km: v.mileage_km != null ? v.mileage_km : '',
        exterior_color: v.exterior_color || '',
        interior_color: v.interior_color || '',
        seats: v.seats || 5,
        doors: v.doors || 4,
        steering: v.steering || 'lhd',

        currency: v.currency || 'ETB',
        price: v.price || '',
        price_negotiable: v.price_negotiable !== false,
        min_price: v.min_price || '',
        purchase_price: v.purchase_price || '',
        duty_status: v.duty_status || 'duty_paid',
        acquisition_type: v.acquisition_type || 'owned',
        consignor_id: v.consignor_id || '',
        consignment_commission: v.consignment_commission || '',

        highlights: Array.isArray(v.highlights) && v.highlights.length ? v.highlights : ['', '', ''],
        features: Array.isArray(v.features) ? v.features : [],

        description: v.description || '',
        video_url: v.video_url || '',
        location: v.location || 'Bole, Addis Ababa',
        status: v.status || 'draft',
        published: Boolean(v.published),
        featured: Boolean(v.featured),
      });

      if (v.make_id) {
        loadModels(v.make_id);
      }
    } catch (err) {
      toast.error(err.message || 'Failed to load vehicle');
    } finally {
      setLoading(false);
    }
  }, [id, isEdit, loadModels, toast]);

  useEffect(() => {
    loadCatalogs();
  }, [loadCatalogs]);

  useEffect(() => {
    loadVehicle();
  }, [loadVehicle]);

  const update = (key, val) => setForm((prev) => ({ ...prev, [key]: val }));

  const handleMakeChange = (e) => {
    const makeId = e.target.value;
    update('make_id', makeId);
    update('model_id', '');
    loadModels(makeId);
  };

  const handleHighlightChange = (idx, val) => {
    const list = [...form.highlights];
    list[idx] = val;
    update('highlights', list);
  };

  const addHighlightSlot = () => {
    update('highlights', [...form.highlights, '']);
  };

  const toggleFeature = (key) => {
    const current = new Set(form.features || []);
    if (current.has(key)) current.delete(key);
    else current.add(key);
    update('features', Array.from(current));
  };

  const handleSubmit = async (e) => {
    e?.preventDefault();
    if (!form.make_id) return toast.error('Make is required');
    if (!form.model_id) return toast.error('Model is required');
    if (!form.year) return toast.error('Year is required');
    if (!form.price) return toast.error('Price is required');

    setSubmitting(true);
    try {
      const payload = {
        ...form,
        year: parseInt(form.year, 10),
        price: parseFloat(form.price),
        min_price: form.min_price ? parseFloat(form.min_price) : null,
        purchase_price: form.purchase_price ? parseFloat(form.purchase_price) : null,
        mileage_km: form.mileage_km !== '' ? parseInt(form.mileage_km, 10) : 0,
        engine_cc: form.engine_cc ? parseInt(form.engine_cc, 10) : null,
        engine_liters: form.engine_liters ? parseFloat(form.engine_liters) : null,
        power_hp: form.power_hp ? parseInt(form.power_hp, 10) : null,
        seats: parseInt(form.seats, 10) || 5,
        doors: parseInt(form.doors, 10) || 4,
        highlights: form.highlights.filter((h) => h && h.trim().length > 0),
        make_id: parseInt(form.make_id, 10),
        model_id: parseInt(form.model_id, 10),
        consignor_id: form.consignor_id ? parseInt(form.consignor_id, 10) : null,
        consignment_commission: form.consignment_commission ? parseFloat(form.consignment_commission) : null,
      };

      if (!payload.stock_no) delete payload.stock_no;

      if (isEdit) {
        await api.put(`/vehicles/${id}`, payload);
        toast.success('Vehicle listing updated successfully');
        navigate(`/vehicles/${id}`);
      } else {
        const created = await api.post('/vehicles', payload);
        toast.success(`Vehicle created (${created.stock_no})`);
        navigate(`/vehicles/${created.id}`);
      }
    } catch (err) {
      toast.error(err.message || 'Failed to save vehicle');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <PageLoading />;

  // Features grouped by category
  const featuresByCategory = allFeatures.reduce((acc, feat) => {
    const cat = feat.category || 'General';
    if (!acc[cat]) acc[cat] = [];
    acc[cat].push(feat);
    return acc;
  }, {});

  return (
    <Layout
      title={isEdit ? `Edit Vehicle (${form.stock_no || 'Car'})` : 'Add New Vehicle'}
      actions={
        <div style={{ display: 'flex', gap: 10 }}>
          <Button variant="ghost" onClick={() => navigate('/vehicles')} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="primary" icon="check" onClick={handleSubmit} disabled={submitting}>
            {submitting ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Vehicle'}
          </Button>
        </div>
      }
    >
      <div style={{ marginBottom: 16 }}>
        <Tabs tabs={FORM_TABS} active={tab} onChange={setTab} />
      </div>

      <form onSubmit={handleSubmit}>
        {/* TAB 1: BASICS */}
        {tab === 'basics' && (
          <Card>
            <CardHead title="Vehicle Identification & Basics" sub="Brand, model, year, and registration numbers" />
            <div className="form-grid">
              <div>
                <label className="required">Make / Brand</label>
                <select value={form.make_id} onChange={handleMakeChange} required>
                  <option value="">Select Make</option>
                  {makes.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.country || 'Global'})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="required">Model</label>
                <select
                  value={form.model_id}
                  onChange={(e) => update('model_id', e.target.value)}
                  disabled={!form.make_id}
                  required
                >
                  <option value="">Select Model</option>
                  {models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.body_type})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="required">Manufacturing Year</label>
                <input
                  type="number"
                  min="1960"
                  max={new Date().getFullYear() + 2}
                  value={form.year}
                  onChange={(e) => update('year', e.target.value)}
                  required
                />
              </div>

              <div>
                <label>Trim / Edition / Badge</label>
                <input
                  type="text"
                  placeholder="e.g. Limited, GR Sport, VXR, Premium"
                  value={form.trim}
                  onChange={(e) => update('trim', e.target.value)}
                />
              </div>

              <div>
                <label>Vehicle Condition</label>
                <select value={form.condition} onChange={(e) => update('condition', e.target.value)}>
                  {CONDITIONS.map((c) => (
                    <option key={c} value={c}>
                      {c === 'certified_pre_owned' ? 'Certified Pre-Owned (Agency Inspected)' : c.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label>Stock Number (Leave empty to auto-generate)</label>
                <input
                  type="text"
                  placeholder="CAR-XXXXXX"
                  value={form.stock_no}
                  onChange={(e) => update('stock_no', e.target.value.toUpperCase())}
                />
              </div>

              <div>
                <label>VIN / Chassis Number (Internal Private)</label>
                <input
                  type="text"
                  placeholder="17-character VIN"
                  value={form.vin}
                  onChange={(e) => update('vin', e.target.value.toUpperCase())}
                />
              </div>

              <div>
                <label>Plate Number (Internal Private)</label>
                <input
                  type="text"
                  placeholder="e.g. AA 2-B12345"
                  value={form.plate_number}
                  onChange={(e) => update('plate_number', e.target.value)}
                />
              </div>

              <div style={{ gridColumn: 'span 2' }}>
                <label>Custom Title (Optional override)</label>
                <input
                  type="text"
                  placeholder="Leave empty to auto-generate e.g. '2023 Toyota RAV4 Adventure AWD'"
                  value={form.title}
                  onChange={(e) => update('title', e.target.value)}
                />
              </div>
            </div>
          </Card>
        )}

        {/* TAB 2: SPECS */}
        {tab === 'specs' && (
          <Card>
            <CardHead title="Technical Specifications" sub="Engine, transmission, dimensions and steering setup" />
            <div className="form-grid">
              <div>
                <label>Body Type</label>
                <select value={form.body_type} onChange={(e) => update('body_type', e.target.value)}>
                  {BODY_TYPES.map((b) => (
                    <option key={b} value={b}>
                      {b.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label>Fuel Type / Powertrain</label>
                <select value={form.fuel_type} onChange={(e) => update('fuel_type', e.target.value)}>
                  {FUEL_TYPES.map((f) => (
                    <option key={f} value={f}>
                      {f.replace(/_/g, ' ').toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label>Transmission</label>
                <select value={form.transmission} onChange={(e) => update('transmission', e.target.value)}>
                  {TRANSMISSIONS.map((t) => (
                    <option key={t} value={t}>
                      {t.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label>Drivetrain</label>
                <select value={form.drivetrain} onChange={(e) => update('drivetrain', e.target.value)}>
                  {DRIVETRAINS.map((d) => (
                    <option key={d} value={d}>
                      {d.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label>Mileage (in kilometers)</label>
                <input
                  type="number"
                  min="0"
                  placeholder="0 for brand new"
                  value={form.mileage_km}
                  onChange={(e) => update('mileage_km', e.target.value)}
                />
              </div>

              <div>
                <label>Steering Wheel Orientation</label>
                <select value={form.steering} onChange={(e) => update('steering', e.target.value)}>
                  {STEERING_OPTIONS.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label>Engine Capacity (CC / Liters)</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <input
                    type="number"
                    placeholder="CC (e.g. 1987)"
                    value={form.engine_cc}
                    onChange={(e) => update('engine_cc', e.target.value)}
                  />
                  <input
                    type="number"
                    step="0.1"
                    placeholder="Liters (e.g. 2.0)"
                    value={form.engine_liters}
                    onChange={(e) => update('engine_liters', e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label>Power Output (Horsepower / HP)</label>
                <input
                  type="number"
                  placeholder="e.g. 203"
                  value={form.power_hp}
                  onChange={(e) => update('power_hp', e.target.value)}
                />
              </div>

              <div>
                <label>Exterior Color</label>
                <input
                  type="text"
                  placeholder="e.g. Pearl White, Lunar Rock, Metallic Silver"
                  value={form.exterior_color}
                  onChange={(e) => update('exterior_color', e.target.value)}
                />
              </div>

              <div>
                <label>Interior Color & Material</label>
                <input
                  type="text"
                  placeholder="e.g. Black Leather, Beige Cloth"
                  value={form.interior_color}
                  onChange={(e) => update('interior_color', e.target.value)}
                />
              </div>

              <div>
                <label>Number of Seats</label>
                <input
                  type="number"
                  min="1"
                  max="50"
                  value={form.seats}
                  onChange={(e) => update('seats', e.target.value)}
                />
              </div>

              <div>
                <label>Number of Doors</label>
                <input
                  type="number"
                  min="2"
                  max="6"
                  value={form.doors}
                  onChange={(e) => update('doors', e.target.value)}
                />
              </div>
            </div>
          </Card>
        )}

        {/* TAB 3: PRICING & DUTY */}
        {tab === 'pricing' && (
          <Card>
            <CardHead title="Pricing, Duty & Acquisition" sub="Market price, private baseline, and tax status" />
            <div className="form-grid">
              <div>
                <label className="required">Listing Price (Public)</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <select
                    style={{ width: 100 }}
                    value={form.currency}
                    onChange={(e) => update('currency', e.target.value)}
                  >
                    <option value="ETB">ETB</option>
                    <option value="USD">USD</option>
                  </select>
                  <input
                    type="number"
                    placeholder="Price in ETB"
                    value={form.price}
                    onChange={(e) => update('price', e.target.value)}
                    required
                    style={{ flex: 1 }}
                  />
                </div>
              </div>

              <div>
                <label>Price Negotiable</label>
                <div style={{ display: 'flex', alignItems: 'center', height: 42 }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={form.price_negotiable}
                      onChange={(e) => update('price_negotiable', e.target.checked)}
                    />
                    Display "Negotiable" badge on public marketplace
                  </label>
                </div>
              </div>

              <div>
                <label>Minimum Floor Price (Private / Deal Threshold)</label>
                <input
                  type="number"
                  placeholder="Lowest acceptable price"
                  value={form.min_price}
                  onChange={(e) => update('min_price', e.target.value)}
                />
              </div>

              <div>
                <label>Purchase / Acquisition Cost (Private)</label>
                <input
                  type="number"
                  placeholder="What the agency bought it for"
                  value={form.purchase_price}
                  onChange={(e) => update('purchase_price', e.target.value)}
                />
              </div>

              <div>
                <label>Duty & Customs Status</label>
                <select value={form.duty_status} onChange={(e) => update('duty_status', e.target.value)}>
                  {DUTY_STATUSES.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label>Acquisition Channel</label>
                <select value={form.acquisition_type} onChange={(e) => update('acquisition_type', e.target.value)}>
                  <option value="owned">Owned Stock (Direct Agency Asset)</option>
                  <option value="consignment">Consignment (Client Owned)</option>
                  <option value="trade_in">Trade-In Exchange</option>
                </select>
              </div>

              {form.acquisition_type === 'consignment' && (
                <>
                  <div>
                    <label>Consignor / Owner Client</label>
                    <select value={form.consignor_id} onChange={(e) => update('consignor_id', e.target.value)}>
                      <option value="">Select Client</option>
                      {clients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.phone || c.email})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label>Consignment Commission (%)</label>
                    <input
                      type="number"
                      step="0.1"
                      placeholder="e.g. 2.5%"
                      value={form.consignment_commission}
                      onChange={(e) => update('consignment_commission', e.target.value)}
                    />
                  </div>
                </>
              )}
            </div>
          </Card>
        )}

        {/* TAB 4: FEATURES & HIGHLIGHTS */}
        {tab === 'features' && (
          <Card>
            <CardHead title="Key Highlights & Feature Catalog" sub="Bullet points and searchable equipment tags" />
            
            <div style={{ marginBottom: 24 }}>
              <label style={{ fontSize: 13, fontWeight: 700, display: 'block', marginBottom: 8 }}>
                Top Highlights (Shown prominently on top of the listing)
              </label>
              {form.highlights.map((h, i) => (
                <div key={i} style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                  <input
                    type="text"
                    placeholder={`Highlight #${i + 1} (e.g. Clean Libre and Bolo, Full Service History)`}
                    value={h}
                    onChange={(e) => handleHighlightChange(i, e.target.value)}
                    style={{ flex: 1 }}
                  />
                  {form.highlights.length > 1 && (
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => update('highlights', form.highlights.filter((_, idx) => idx !== i))}
                    >
                      <Icon name="x" size={16} />
                    </button>
                  )}
                </div>
              ))}
              <Button type="button" variant="ghost" size="sm" icon="plus" onClick={addHighlightSlot}>
                Add Highlight
              </Button>
            </div>

            <hr style={{ border: 'none', borderTop: '1px solid var(--line)', margin: '24px 0' }} />

            <div>
              <label style={{ fontSize: 13, fontWeight: 700, display: 'block', marginBottom: 12 }}>
                Equipped Features & Packages ({form.features?.length || 0} selected)
              </label>

              {Object.entries(featuresByCategory).map(([cat, feats]) => (
                <div key={cat} style={{ marginBottom: 18 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', marginBottom: 8 }}>
                    {cat}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 8 }}>
                    {feats.map((f) => {
                      const checked = (form.features || []).includes(f.key);
                      return (
                        <label
                          key={f.key}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            padding: '6px 10px',
                            borderRadius: 6,
                            background: checked ? 'var(--purple-subtle, #ede9fe)' : 'var(--card-subtle, #f8fafc)',
                            border: `1px solid ${checked ? '#c4b5fd' : 'var(--line)'}`,
                            cursor: 'pointer',
                            fontSize: 13,
                            fontWeight: checked ? 700 : 500,
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleFeature(f.key)}
                          />
                          <span>{f.name}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* TAB 5: MEDIA & FILES */}
        {tab === 'media' && (
          <Card>
            <CardHead title="Vehicle Media & Documentation" sub="Photos, video walkarounds, and private inspection books" />
            
            <div style={{ marginBottom: 20 }}>
              <label>YouTube / Video Walkaround URL</label>
              <input
                type="url"
                placeholder="https://www.youtube.com/watch?v=..."
                value={form.video_url}
                onChange={(e) => update('video_url', e.target.value)}
              />
            </div>

            {isEdit ? (
              <>
                <div style={{ marginBottom: 24 }}>
                  <label style={{ fontSize: 13, fontWeight: 700, display: 'block', marginBottom: 8 }}>
                    Exterior & Interior Photos (Public)
                  </label>
                  <FileUploader
                    entityType="vehicle"
                    entityId={id}
                    category="photo"
                    accept="image/*"
                    label="Upload vehicle photos"
                    hint="Drag photos here. The first photo or selected cover is featured."
                  />
                </div>

                <div>
                  <label style={{ fontSize: 13, fontWeight: 700, display: 'block', marginBottom: 8 }}>
                    Vehicle Documents (Private — Libre, Bolo, Customs Declaration, Inspection)
                  </label>
                  <FileUploader
                    entityType="vehicle"
                    entityId={id}
                    category="document"
                    label="Upload title, libre or inspection scans"
                    hint="Documents uploaded here are marked private and never exposed publicly."
                  />
                </div>
              </>
            ) : (
              <div
                style={{
                  padding: 24,
                  borderRadius: 8,
                  background: 'var(--card-subtle, #f8fafc)',
                  border: '1px dashed var(--line)',
                  textAlign: 'center',
                  color: 'var(--muted)',
                }}
              >
                <Icon name="upload" size={32} style={{ marginBottom: 8 }} />
                <div style={{ fontWeight: 700, fontSize: 14 }}>Create vehicle draft first to upload media files</div>
                <div style={{ fontSize: 12, marginTop: 4 }}>
                  Save this vehicle record, then upload high-resolution photos and title documents.
                </div>
              </div>
            )}
          </Card>
        )}

        {/* TAB 6: PUBLISHING & LOCATION */}
        {tab === 'publishing' && (
          <Card>
            <CardHead title="Public Visibility & Location" sub="Showroom address, description, and status" />
            <div className="form-grid">
              <div>
                <label>Lifecycle Status</label>
                <select value={form.status} onChange={(e) => update('status', e.target.value)}>
                  <option value="draft">Draft (Private Preparation)</option>
                  <option value="available">Available For Sale</option>
                  <option value="reserved">Reserved (Deposit Underway)</option>
                  <option value="in_transit">In Transit (Shipping / Customs)</option>
                  <option value="on_hold">On Hold</option>
                  <option value="sold">Sold</option>
                  <option value="archived">Archived</option>
                </select>
              </div>

              <div>
                <label>Location / Showroom</label>
                <input
                  type="text"
                  placeholder="e.g. Bole Showroom, Addis Ababa"
                  value={form.location}
                  onChange={(e) => update('location', e.target.value)}
                />
              </div>

              <div style={{ gridColumn: 'span 2' }}>
                <label>Detailed Description</label>
                <textarea
                  rows={6}
                  placeholder="Detailed description of the vehicle condition, previous ownership, warranty, servicing history..."
                  value={form.description}
                  onChange={(e) => update('description', e.target.value)}
                />
              </div>

              <div style={{ gridColumn: 'span 2', display: 'flex', gap: 24, padding: '12px 0' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={form.published}
                    onChange={(e) => update('published', e.target.checked)}
                  />
                  Publish to Public /cars Marketplace
                </label>

                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={form.featured}
                    onChange={(e) => update('featured', e.target.checked)}
                  />
                  Feature on Cars Homepage Carousel
                </label>
              </div>
            </div>
          </Card>
        )}

        <div style={{ marginTop: 20, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <Button type="button" variant="ghost" onClick={() => navigate('/vehicles')} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" icon="check" disabled={submitting}>
            {submitting ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Vehicle'}
          </Button>
        </div>
      </form>
    </Layout>
  );
}
