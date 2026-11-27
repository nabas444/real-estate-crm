import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import Icon from '../components/Icon.jsx';
import { Card, CardHead, Button, PageLoading } from '../components/ui.jsx';
import { api } from '../api.js';
import { useAuth, can } from '../auth.jsx';

const PROJECT_TYPES = [
  { value: 'residential', label: 'Residential' },
  { value: 'commercial', label: 'Commercial' },
  { value: 'mixed_use', label: 'Mixed-Use Development' },
  { value: 'villa_development', label: 'Villa Community / Enclave' },
  { value: 'apartment_complex', label: 'Apartment Towers' },
  { value: 'office_development', label: 'Office Complex' },
  { value: 'retail', label: 'Retail Promenade / Mall' },
  { value: 'industrial', label: 'Industrial / Logistics Park' },
  { value: 'land_development', label: 'Master-Planned Land Community' },
  { value: 'hospitality', label: 'Hospitality & Resort' },
  { value: 'other', label: 'Other Real Estate Project' },
];

const STATUS_OPTIONS = [
  { value: 'planning', label: 'Planning & Master Plan Concept' },
  { value: 'pre_launch', label: 'Pre-Launch / Ground Breaking' },
  { value: 'under_development', label: 'Under Active Construction' },
  { value: 'near_completion', label: 'Near Completion / Fit-Out' },
  { value: 'completed', label: 'Completed & Handed Over' },
  { value: 'available', label: 'Operational & Available' },
  { value: 'on_hold', label: 'On Hold' },
  { value: 'cancelled', label: 'Cancelled' },
];

const PRESET_AMENITIES = [
  'Infinity Sky Pool', 'Fitness & Wellness Spa', 'Concierge & Valet Service',
  'Underground Multi-Level Parking', 'Private Cinema & Clubroom', 'Children Play Arena',
  '24/7 Redundant Power & Security', 'Rooftop Helipad', 'Smart Home Integration',
  'Private Beach Access', 'Tennis Courts', 'Electric Vehicle Charging Stations',
  'Executive Conference Suites', 'Lush Landscaped Gardens'
];

export default function ProjectForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isPrivileged = can(user, 'admin', 'manager');
  const isEdit = Boolean(id);

  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [agents, setAgents] = useState([]);

  const [form, setForm] = useState({
    name: '',
    slug: '',
    description: '',
    project_type: 'mixed_use',
    status: 'under_development',
    developer: 'NATSTONE Developments Group',
    location: 'Bole Subcity, Addis Ababa',
    address: '100 Airport Road, Bole',
    latitude: '',
    longitude: '',
    total_area: 45000,
    total_buildings: 3,
    total_units: 150,
    construction_progress: 50,
    start_date: '2025-03-01',
    expected_completion_date: '2027-06-30',
    starting_price: 120000,
    currency: 'USD',
    featured: true,
    published: true,
    lead_agent_id: '',
    amenities: ['Infinity Sky Pool', 'Fitness & Wellness Spa', '24/7 Redundant Power & Security', 'Underground Multi-Level Parking'],
    cover_image: 'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&w=1200&q=80'
  });

  useEffect(() => {
    const init = async () => {
      try {
        setLoading(true);
        const [agentsRes, projRes] = await Promise.all([
          api.get('/users?role=agent,admin,manager'),
          isEdit ? api.get(`/projects/${id}`) : Promise.resolve(null)
        ]);

        setAgents(agentsRes.items || agentsRes || []);

        if (projRes && projRes.project) {
          const p = projRes.project;
          setForm({
            name: p.name || '',
            slug: p.slug || '',
            description: p.description || '',
            project_type: p.project_type || 'residential',
            status: p.status || 'planning',
            developer: p.developer || '',
            location: p.location || '',
            address: p.address || '',
            latitude: p.latitude || '',
            longitude: p.longitude || '',
            total_area: p.total_area || '',
            total_buildings: p.total_buildings || 1,
            total_units: p.total_units || 0,
            construction_progress: p.construction_progress || 0,
            start_date: p.start_date ? p.start_date.slice(0, 10) : '',
            expected_completion_date: p.expected_completion_date ? p.expected_completion_date.slice(0, 10) : '',
            starting_price: p.starting_price || 0,
            currency: p.currency || 'USD',
            featured: Boolean(p.featured),
            published: Boolean(p.published),
            lead_agent_id: p.lead_agent_id || '',
            amenities: Array.isArray(p.amenities) ? p.amenities : [],
            cover_image: p.cover_image || ''
          });
        }
      } catch (err) {
        setError(err.message || 'Failed to initialize form');
      } finally {
        setLoading(false);
      }
    };
    init();
  }, [id, isEdit]);

  const toggleAmenity = (item) => {
    setForm((prev) => {
      const exists = prev.amenities.includes(item);
      const updated = exists ? prev.amenities.filter((a) => a !== item) : [...prev.amenities, item];
      return { ...prev, amenities: updated };
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      setSaving(true);
      setError(null);

      const payload = {
        ...form,
        latitude: form.latitude ? parseFloat(form.latitude) : null,
        longitude: form.longitude ? parseFloat(form.longitude) : null,
        total_area: form.total_area ? parseFloat(form.total_area) : null,
        total_buildings: parseInt(form.total_buildings, 10) || 1,
        total_units: parseInt(form.total_units, 10) || 0,
        construction_progress: Math.min(100, Math.max(0, parseInt(form.construction_progress, 10) || 0)),
        starting_price: parseFloat(form.starting_price) || 0,
        lead_agent_id: isPrivileged
          ? (form.lead_agent_id ? parseInt(form.lead_agent_id, 10) : null)
          : (isEdit ? (form.lead_agent_id ? parseInt(form.lead_agent_id, 10) : null) : (user?.id ? Number(user.id) : null)),
        featured: isPrivileged ? Boolean(form.featured) : (isEdit ? Boolean(form.featured) : false),
      };

      if (isEdit) {
        await api.put(`/projects/${id}`, payload);
        navigate(`/projects/${id}`);
      } else {
        const created = await api.post('/projects', payload);
        navigate(`/projects/${created.id}`);
      }
    } catch (err) {
      setError(err.message || 'Failed to save development project');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <PageLoading />;

  return (
    <Layout
      title={isEdit ? `Configure: ${form.name}` : 'Provision New Development Project'}
      actions={
        <Button variant="ghost" onClick={() => navigate(isEdit ? `/projects/${id}` : '/projects')}>
          Cancel
        </Button>
      }
    >
      {error && (
        <div style={{ marginBottom: 20, padding: '12px 16px', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 12, color: '#991b1b', display: 'flex', alignItems: 'center', gap: 10 }}>
          <Icon name="shield" size={18} /> {error}
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <Card style={{ marginBottom: 24 }}>
          <CardHead title="1. Project Identification & Master Brand" />
          <div className="form-grid mb-16">
            <div className="field">
              <label>Project Name *</label>
              <input
                required
                placeholder="e.g. NATSTONE HEIGHTS Luxury Residences"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>

            <div className="field">
              <label>Project Classification / Type</label>
              <select
                value={form.project_type}
                onChange={(e) => setForm({ ...form, project_type: e.target.value })}
              >
                {PROJECT_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label>Master Developer / Entity</label>
              <input
                placeholder="e.g. NATSTONE Developments Group"
                value={form.developer}
                onChange={(e) => setForm({ ...form, developer: e.target.value })}
              />
            </div>

            <div className="field">
              <label>Development Lifecycle Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
              >
                {STATUS_OPTIONS.map((st) => (
                  <option key={st.value} value={st.value}>
                    {st.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="field full">
              <label>Architectural Brief & Marketing Overview</label>
              <textarea
                rows={4}
                placeholder="Comprehensive description of the master-planned vertical community, architectural highlights, finishes, and investor value proposition…"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
          </div>
        </Card>

        <Card style={{ marginBottom: 24 }}>
          <CardHead title="2. Geographical Location & Site Coordinates" />
          <div className="form-grid mb-16">
            <div className="field">
              <label>City, Region / Subcity *</label>
              <input
                required
                placeholder="e.g. Bole Subcity, Addis Ababa"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
              />
            </div>

            <div className="field">
              <label>Street Address / Plot Identifier</label>
              <input
                placeholder="100 Airport Road, Bole"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
            </div>

            <div className="field">
              <label>Latitude (GPS)</label>
              <input
                type="number"
                step="0.000001"
                placeholder="9.005401"
                value={form.latitude}
                onChange={(e) => setForm({ ...form, latitude: e.target.value })}
              />
            </div>

            <div className="field">
              <label>Longitude (GPS)</label>
              <input
                type="number"
                step="0.000001"
                placeholder="38.785002"
                value={form.longitude}
                onChange={(e) => setForm({ ...form, longitude: e.target.value })}
              />
            </div>
          </div>
        </Card>

        <Card style={{ marginBottom: 24 }}>
          <CardHead title="3. Construction Milestones & Physical Metrics" />
          <div className="form-grid mb-16">
            <div className="field">
              <label>Current Construction Progress (%)</label>
              <input
                type="number"
                min="0"
                max="100"
                value={form.construction_progress}
                onChange={(e) => setForm({ ...form, construction_progress: e.target.value })}
              />
            </div>

            <div className="field">
              <label>Starting Unit Offering Price ($)</label>
              <input
                type="number"
                step="0.01"
                placeholder="120000"
                value={form.starting_price}
                onChange={(e) => setForm({ ...form, starting_price: e.target.value })}
              />
            </div>

            <div className="field">
              <label>Groundbreaking / Start Date</label>
              <input
                type="date"
                value={form.start_date}
                onChange={(e) => setForm({ ...form, start_date: e.target.value })}
              />
            </div>

            <div className="field">
              <label>Expected Delivery / Handover Date</label>
              <input
                type="date"
                value={form.expected_completion_date}
                onChange={(e) => setForm({ ...form, expected_completion_date: e.target.value })}
              />
            </div>

            <div className="field">
              <label>Total Planned Buildings / Towers</label>
              <input
                type="number"
                value={form.total_buildings}
                onChange={(e) => setForm({ ...form, total_buildings: e.target.value })}
              />
            </div>

            <div className="field">
              <label>Total Projected Units Fleet</label>
              <input
                type="number"
                value={form.total_units}
                onChange={(e) => setForm({ ...form, total_units: e.target.value })}
              />
            </div>

            <div className="field">
              <label>Total Footprint Area (sq m)</label>
              <input
                type="number"
                value={form.total_area}
                onChange={(e) => setForm({ ...form, total_area: e.target.value })}
              />
            </div>

            <div className="field">
              <label>
                Lead Project Advisor {!isPrivileged && <span style={{ fontSize: 11, color: 'var(--text-sub)' }}>({isEdit ? 'Admin managed' : 'Auto-assigned to you'})</span>}
              </label>
              <select
                value={isPrivileged ? form.lead_agent_id : (isEdit ? (form.lead_agent_id || '') : (user?.id || ''))}
                onChange={(e) => setForm({ ...form, lead_agent_id: e.target.value })}
                disabled={!isPrivileged}
                title={!isPrivileged ? "Only admins and managers can reassign lead project advisors" : undefined}
              >
                <option value="">Select lead broker…</option>
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.role})
                  </option>
                ))}
              </select>
            </div>
          </div>
        </Card>

        <Card style={{ marginBottom: 24 }}>
          <CardHead title="4. Media & Community Amenities" />
          <div className="field full mb-16">
            <label>Master Cover Image URL</label>
            <input
              placeholder="https://images.unsplash.com/photo-..."
              value={form.cover_image}
              onChange={(e) => setForm({ ...form, cover_image: e.target.value })}
            />
          </div>

          <div style={{ marginBottom: 16 }}>
            <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 10 }}>
              Select Included Community Amenities
            </label>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {PRESET_AMENITIES.map((am) => {
                const active = form.amenities.includes(am);
                return (
                  <button
                    key={am}
                    type="button"
                    onClick={() => toggleAmenity(am)}
                    style={{
                      padding: '8px 14px',
                      borderRadius: 20,
                      fontSize: 12.5,
                      fontWeight: 700,
                      border: `1.5px solid ${active ? 'var(--purple)' : 'var(--line)'}`,
                      background: active ? 'var(--purple)' : '#faf9fd',
                      color: active ? '#fff' : 'var(--ink)',
                      cursor: 'pointer',
                      transition: 'all 0.1s ease',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                    }}
                  >
                    {active ? <Icon name="check" size={12} /> : <span>+</span>}
                    <span>{am}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 20, marginTop: 20, borderTop: '1px solid var(--line)', paddingTop: 16 }}>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={form.published}
                onChange={(e) => setForm({ ...form, published: e.target.checked })}
              />
              <span>Publish in Public Marketing Portal (Discoverable by prospective buyers)</span>
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={form.featured}
                onChange={(e) => setForm({ ...form, featured: e.target.checked })}
                disabled={!isPrivileged}
              />
              <span>Featured Development Showcase {!isPrivileged && <span style={{ fontSize: 11, color: 'var(--text-sub)' }}>(Admin only)</span>}</span>
            </label>
          </div>
        </Card>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, marginBottom: 40 }}>
          <Button type="button" variant="outline" onClick={() => navigate('/projects')}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? 'Saving Project…' : isEdit ? 'Update Development Project' : 'Provision Development Project'}
          </Button>
        </div>
      </form>
    </Layout>
  );
}
