import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import Icon from '../components/Icon.jsx';
import { Card, CardHead, StatCard, Badge, Button, PageLoading, EmptyState } from '../components/ui.jsx';
import { api, assetUrl } from '../api.js';
import { money, num, dateShort, label as fmtLabel } from '../format.js';

const PROJECT_TYPES = [
  { value: 'all', label: 'All Project Types' },
  { value: 'residential', label: 'Residential' },
  { value: 'commercial', label: 'Commercial' },
  { value: 'mixed_use', label: 'Mixed-Use Development' },
  { value: 'villa_development', label: 'Villa Community' },
  { value: 'apartment_complex', label: 'Apartment Complex' },
  { value: 'office_development', label: 'Office Complex' },
  { value: 'retail', label: 'Retail & Mall' },
  { value: 'industrial', label: 'Industrial Park' },
  { value: 'land_development', label: 'Master-Planned Land' },
];

const STATUS_TABS = [
  { id: 'all', label: 'All Projects' },
  { id: 'planning', label: 'Planning' },
  { id: 'pre_launch', label: 'Pre-Launch' },
  { id: 'under_development', label: 'Under Development' },
  { id: 'near_completion', label: 'Near Completion' },
  { id: 'completed', label: 'Completed' },
];

export default function Projects() {
  const navigate = useNavigate();
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');

  const loadProjects = async () => {
    try {
      setLoading(true);
      const res = await api.get('/projects');
      setProjects(res.items || []);
      setError(null);
    } catch (err) {
      setError(err.message || 'Failed to load development projects');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProjects();
  }, []);

  const filtered = projects.filter((p) => {
    if (statusFilter !== 'all' && p.status !== statusFilter) return false;
    if (typeFilter !== 'all' && p.project_type !== typeFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      const nameMatch = p.name?.toLowerCase().includes(q);
      const locMatch = p.location?.toLowerCase().includes(q);
      const devMatch = p.developer?.toLowerCase().includes(q);
      if (!nameMatch && !locMatch && !devMatch) return false;
    }
    return true;
  });

  // Calculate portfolio totals
  const totalProjects = projects.length;
  const activeDevCount = projects.filter((p) => p.status === 'under_development' || p.status === 'pre_launch').length;
  const totalUnits = projects.reduce((sum, p) => sum + (p.total_units_count || 0), 0);
  const availableUnits = projects.reduce((sum, p) => sum + (p.available_units_count || 0), 0);
  const totalGDV = projects.reduce((sum, p) => sum + Number(p.total_project_value || 0), 0);

  if (loading) return <PageLoading />;

  return (
    <Layout
      title="Development Projects & Off-Plan"
      subtitle="Master-planned communities, under-construction towers, off-plan unit inventory and construction lifecycle"
      actions={
        <div style={{ display: 'flex', gap: 10 }}>
          <Button variant="ghost" icon="refreshCw" onClick={loadProjects}>
            Refresh
          </Button>
          <Button variant="primary" icon="plus" onClick={() => navigate('/projects/new')}>
            New Development Project
          </Button>
        </div>
      }
    >
      {error && (
        <div style={{ marginBottom: 20, padding: '12px 16px', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 12, color: '#991b1b', display: 'flex', alignItems: 'center', gap: 10 }}>
          <Icon name="shield" size={18} /> {error}
        </div>
      )}

      {/* ── Metric Highlights ── */}
      <div className="stat-grid mb-16">
        <StatCard
          icon="layers"
          tone="purple"
          label="Active Developments"
          value={num(activeDevCount)}
          delta={`${totalProjects} projects in portfolio`}
          deltaDir="up"
        />
        <StatCard
          icon="building"
          tone="teal"
          label="Total Off-Plan Inventory"
          value={`${num(totalUnits)} units`}
          delta="Across all developments"
          deltaDir="up"
        />
        <StatCard
          icon="checkCircle"
          tone="green"
          label="Available For Sale"
          value={`${num(availableUnits)} units`}
          delta={`${totalUnits > 0 ? Math.round((availableUnits / totalUnits) * 100) : 0}% unreserved`}
        />
        <StatCard
          icon="dollar"
          tone="orange"
          label="Portfolio Potential GDV"
          value={money(totalGDV, { compact: true })}
          delta="Gross development value"
          deltaDir="up"
        />
      </div>

      {/* ── Search & Filter Controls ── */}
      <div className="filters">
        <div className="search" style={{ minWidth: 260, flex: 1 }}>
          <Icon name="search" />
          <input
            placeholder="Search projects by name, location, developer…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          style={{ minWidth: 190 }}
        >
          {PROJECT_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>

        <div className="tabs" style={{ margin: 0 }}>
          {STATUS_TABS.map((tab) => {
            const count = tab.id === 'all'
              ? projects.length
              : projects.filter((p) => p.status === tab.id).length;
            return (
              <button
                key={tab.id}
                className={statusFilter === tab.id ? 'active' : ''}
                onClick={() => setStatusFilter(tab.id)}
              >
                {tab.label}
                <span style={{ marginLeft: 6, opacity: 0.65, fontSize: 11 }}>({count})</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Project Cards Grid ── */}
      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon="layers"
            title="No development projects found"
            sub="Try adjusting your search criteria or create a new development project."
            action={
              <Button variant="primary" icon="plus" onClick={() => navigate('/projects/new')}>
                Create First Development Project
              </Button>
            }
          />
        </Card>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: 24 }}>
          {filtered.map((proj) => {
            const progress = proj.construction_progress || 0;
            const hasUnits = proj.total_units_count > 0;

            return (
              <div
                key={proj.id}
                className="card"
                style={{
                  padding: 0,
                  overflow: 'hidden',
                  display: 'flex',
                  flexDirection: 'column',
                  transition: 'transform 0.15s ease, box-shadow 0.15s ease',
                  cursor: 'pointer'
                }}
                onClick={() => navigate(`/projects/${proj.id}`)}
              >
                {/* Photo & Status Banner */}
                <div
                  style={{
                    height: 200,
                    position: 'relative',
                    backgroundImage: `url(${proj.cover_image || 'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&w=800&q=80'})`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                    backgroundColor: '#efeafc'
                  }}
                >
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      background: 'linear-gradient(to bottom, rgba(15,10,40,0.2) 0%, rgba(15,10,40,0.7) 100%)'
                    }}
                  />

                  {/* Badges Top */}
                  <div style={{ position: 'absolute', top: 14, left: 14, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <Badge status={proj.status === 'under_development' ? 'pending' : proj.status === 'completed' ? 'active' : 'info'}>
                      {fmtLabel(proj.status)}
                    </Badge>
                    <Badge status="starter">
                      {fmtLabel(proj.project_type)}
                    </Badge>
                  </div>

                  {proj.featured && (
                    <div
                      style={{
                        position: 'absolute',
                        top: 14,
                        right: 14,
                        background: '#eab308',
                        color: '#000',
                        fontWeight: 800,
                        fontSize: 10,
                        textTransform: 'uppercase',
                        padding: '3px 8px',
                        borderRadius: 12,
                        letterSpacing: '0.05em'
                      }}
                    >
                      Featured
                    </div>
                  )}

                  {/* Price Tag Bottom */}
                  <div style={{ position: 'absolute', bottom: 12, left: 14, right: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', color: '#fff' }}>
                    <div>
                      <div style={{ fontSize: 11, textTransform: 'uppercase', opacity: 0.85, fontWeight: 700 }}>Starting Price</div>
                      <div style={{ fontSize: 20, fontWeight: 900, textShadow: '0 2px 4px rgba(0,0,0,0.5)' }}>
                        {proj.starting_price > 0 ? money(proj.starting_price) : 'Price Upon Inquiry'}
                      </div>
                    </div>
                    {proj.expected_completion_date && (
                      <div style={{ textAlign: 'right', fontSize: 11, opacity: 0.9, fontWeight: 600 }}>
                        Delivery: {dateShort(proj.expected_completion_date)}
                      </div>
                    )}
                  </div>
                </div>

                {/* Card Body */}
                <div style={{ padding: '20px 22px', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                  <div>
                    <h3 style={{ margin: '0 0 6px', fontSize: 18, fontWeight: 800, color: 'var(--ink)' }}>
                      {proj.name}
                    </h3>
                    <div style={{ fontSize: 12.5, color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: 5, marginBottom: 12 }}>
                      <Icon name="mapPin" size={13} style={{ color: 'var(--purple)' }} />
                      <span>{proj.location || proj.address || 'Unspecified location'}</span>
                    </div>

                    {proj.developer && (
                      <div style={{ fontSize: 11.5, color: 'var(--muted-2)', marginBottom: 14 }}>
                        Developer: <strong style={{ color: 'var(--ink)' }}>{proj.developer}</strong>
                      </div>
                    )}

                    {/* Visual Construction Progress Bar */}
                    <div style={{ background: '#faf9fd', border: '1px solid var(--line)', padding: '12px 14px', borderRadius: 12, marginBottom: 16 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <span style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--muted)' }}>
                          Construction Progress
                        </span>
                        <span style={{ fontSize: 12, fontWeight: 900, color: 'var(--purple)' }}>
                          {progress}%
                        </span>
                      </div>
                      <div style={{ width: '100%', height: 8, background: '#e5e7eb', borderRadius: 6, overflow: 'hidden' }}>
                        <div
                          style={{
                            width: `${progress}%`,
                            height: '100%',
                            background: progress >= 90 ? 'linear-gradient(90deg, #16a34a, #22c55e)' : 'linear-gradient(90deg, var(--purple-2), var(--purple))',
                            borderRadius: 6,
                            transition: 'width 0.4s ease'
                          }}
                        />
                      </div>
                    </div>

                    {/* Inventory Breakdown Chip Strip */}
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
                      <div style={{ flex: 1, minWidth: 90, padding: '8px 10px', background: '#f8fafc', border: '1px solid var(--line)', borderRadius: 10, textAlign: 'center' }}>
                        <div style={{ fontSize: 10.5, color: 'var(--muted)', fontWeight: 700 }}>Total Units</div>
                        <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--ink)' }}>
                          {proj.total_units_count || proj.total_units || 0}
                        </div>
                      </div>
                      <div style={{ flex: 1, minWidth: 90, padding: '8px 10px', background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 10, textAlign: 'center' }}>
                        <div style={{ fontSize: 10.5, color: '#16a34a', fontWeight: 700 }}>Available</div>
                        <div style={{ fontSize: 15, fontWeight: 800, color: '#166534' }}>
                          {proj.available_units_count || 0}
                        </div>
                      </div>
                      <div style={{ flex: 1, minWidth: 90, padding: '8px 10px', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 10, textAlign: 'center' }}>
                        <div style={{ fontSize: 10.5, color: '#d97706', fontWeight: 700 }}>Reserved</div>
                        <div style={{ fontSize: 15, fontWeight: 800, color: '#92400e' }}>
                          {proj.reserved_units_count || 0}
                        </div>
                      </div>
                      <div style={{ flex: 1, minWidth: 90, padding: '8px 10px', background: '#f5f3ff', border: '1px solid #ddd6fe', borderRadius: 10, textAlign: 'center' }}>
                        <div style={{ fontSize: 10.5, color: 'var(--purple)', fontWeight: 700 }}>Sold</div>
                        <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--purple-dark)' }}>
                          {proj.sold_units_count || 0}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Card Foot Actions */}
                  <div
                    style={{
                      borderTop: '1px solid var(--line)',
                      paddingTop: 14,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center'
                    }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div style={{ fontSize: 12, color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Icon name="layers" size={14} />
                      <span>{proj.buildings_count || 1} Buildings</span>
                    </div>

                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        className="btn sm ghost btn-icon"
                        title="Edit Project Configuration"
                        onClick={() => navigate(`/projects/${proj.id}/edit`)}
                      >
                        <Icon name="edit" size={14} />
                      </button>
                      <Button
                        variant="primary"
                        size="sm"
                        icon="eye"
                        onClick={() => navigate(`/projects/${proj.id}`)}
                      >
                        Manage 360°
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Layout>
  );
}
