import { useEffect, useState, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import Icon from '../components/Icon.jsx';
import { Card, CardHead, StatCard, Badge, Button, Modal, ConfirmModal, Avatar, PageLoading } from '../components/ui.jsx';
import { api } from '../api.js';
import { money, num, dateShort, dateTime, label as fmtLabel } from '../format.js';
import { useToast } from '../components/Toast.jsx';

export default function ProjectDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [confirmModal, setConfirmModal] = useState(null);
  const [activeTab, setActiveTab] = useState('inventory'); // 'inventory' | 'overview' | 'buildings' | 'construction' | 'finance' | 'reservations' | 'analytics'

  // Inventory view mode: 'matrix' (visual floor grid) | 'table' (tabular view)
  const [inventoryMode, setInventoryMode] = useState('matrix');
  const [unitStatusFilter, setUnitStatusFilter] = useState('all');
  const [unitBuildingFilter, setUnitBuildingFilter] = useState('all');

  // Modals state
  const [showProgressModal, setShowProgressModal] = useState(false);
  const [showUnitModal, setShowUnitModal] = useState(false);
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [showPhaseModal, setShowPhaseModal] = useState(false);
  const [showBuildingModal, setShowBuildingModal] = useState(false);
  const [showPlanModal, setShowPlanModal] = useState(false);
  const [showReservationModal, setShowReservationModal] = useState(false);
  const [selectedUnit, setSelectedUnit] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  // Forms
  const [progressForm, setProgressForm] = useState({ progress: 70, title: '', description: '', images: '' });
  const [unitForm, setUnitForm] = useState({
    unit_number: '',
    building_id: '',
    phase_id: '',
    unit_type: '2_bedroom',
    floor: 1,
    bedrooms: 2,
    bathrooms: 2,
    size_sqft: 1100,
    price: 150000,
    status: 'available',
    description: ''
  });
  const [batchForm, setBatchForm] = useState({
    building_id: '',
    phase_id: '',
    from_floor: 1,
    to_floor: 5,
    units_per_floor: 4,
    unit_prefix: '',
    unit_type: '2_bedroom',
    bedrooms: 2,
    bathrooms: 2,
    size_sqft: 1150,
    base_price: 145000,
    price_per_floor_increment: 2500
  });
  const [phaseForm, setPhaseForm] = useState({
    name: '',
    description: '',
    status: 'planning',
    progress: 0,
    start_date: '',
    expected_completion_date: ''
  });
  const [buildingForm, setBuildingForm] = useState({
    name: '',
    building_code: '',
    description: '',
    floors: 12,
    total_units: 48,
    status: 'under_development',
    construction_progress: 50,
    phase_id: ''
  });
  const [planForm, setPlanForm] = useState({
    name: 'Standard 10/40/50 Construction Milestone Plan',
    description: '10% Reservation, 40% Construction, 50% Handover',
    deposit_percentage: 10,
    construction_percentage: 40,
    handover_percentage: 50,
    is_default: true,
    milestones: [
      { stage: 'Booking / Reservation Deposit', percentage: 10, timing: 'Upon signing reservation' },
      { stage: 'Foundation & Substructure', percentage: 10, timing: 'Foundation certificate' },
      { stage: 'Superstructure Level 10', percentage: 15, timing: 'Structure certificate' },
      { stage: 'Roof Slab & Facade', percentage: 15, timing: 'Enclosure certificate' },
      { stage: 'Completion & Key Handover', percentage: 50, timing: 'At delivery & title deed' },
    ]
  });
  const [reservationForm, setReservationForm] = useState({
    property_id: '',
    client_name: '',
    client_email: '',
    client_phone: '',
    agreed_price: '',
    reservation_fee: 5000,
    payment_plan_id: '',
    expires_in_days: 14,
    notes: ''
  });

  const loadProject = async () => {
    try {
      setLoading(true);
      const res = await api.get(`/projects/${id}`);
      setData(res);
      setProgressForm((prev) => ({ ...prev, progress: res.project?.construction_progress || 0 }));
      setError(null);
    } catch (err) {
      setError(err.message || 'Failed to load project details');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProject();
  }, [id]);

  const project = data?.project;
  const phases = data?.phases || [];
  const buildings = data?.buildings || [];
  const units = data?.units || [];
  const updates = data?.updates || [];
  const assignedAgents = data?.assignedAgents || [];
  const paymentPlans = data?.paymentPlans || [];
  const reservations = data?.reservations || [];
  const reviews = data?.reviews || [];

  // Group units by building & floor for visual floor plan matrix
  const matrixData = useMemo(() => {
    const grouped = {};
    for (const bld of buildings) {
      grouped[bld.id] = { building: bld, floors: {} };
    }
    // Also catch units with no building
    grouped['unassigned'] = { building: { id: 'unassigned', name: 'Other / Standalone Units' }, floors: {} };

    for (const u of units) {
      const bldKey = u.building_id || 'unassigned';
      if (!grouped[bldKey]) {
        grouped[bldKey] = { building: { id: bldKey, name: u.building_name || 'Building' }, floors: {} };
      }
      const fl = u.floor || 1;
      if (!grouped[bldKey].floors[fl]) {
        grouped[bldKey].floors[fl] = [];
      }
      grouped[bldKey].floors[fl].push(u);
    }
    return grouped;
  }, [buildings, units]);

  // Filtered units list
  const filteredUnits = useMemo(() => {
    return units.filter((u) => {
      if (unitStatusFilter !== 'all' && u.status !== unitStatusFilter) return false;
      if (unitBuildingFilter !== 'all' && String(u.building_id) !== String(unitBuildingFilter)) return false;
      return true;
    });
  }, [units, unitStatusFilter, unitBuildingFilter]);

  // Handlers
  const handleUpdateProgress = async (e) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      const imagesArr = progressForm.images
        ? progressForm.images.split('\n').map((s) => s.trim()).filter(Boolean)
        : [];
      await api.post(`/projects/${id}/progress`, {
        progress: progressForm.progress,
        title: progressForm.title,
        description: progressForm.description,
        images: imagesArr
      });
      setShowProgressModal(false);
      toast.success('Progress updated successfully!');
      await loadProject();
    } catch (err) {
      toast.error('Failed to update progress: ' + err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateUnit = async (e) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      await api.post(`/projects/${id}/units`, unitForm);
      setShowUnitModal(false);
      toast.success('Unit created successfully!');
      await loadProject();
    } catch (err) {
      toast.error('Failed to create unit: ' + err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleBatchUnits = async (e) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      await api.post(`/projects/${id}/units/batch`, batchForm);
      setShowBatchModal(false);
      toast.success('Units generated successfully!');
      await loadProject();
    } catch (err) {
      toast.error('Failed to batch generate units: ' + err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreatePhase = async (e) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      await api.post(`/projects/${id}/phases`, phaseForm);
      setShowPhaseModal(false);
      toast.success('Phase created successfully!');
      await loadProject();
    } catch (err) {
      toast.error('Failed to create phase: ' + err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateBuilding = async (e) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      await api.post(`/projects/${id}/buildings`, buildingForm);
      setShowBuildingModal(false);
      toast.success('Building created successfully!');
      await loadProject();
    } catch (err) {
      toast.error('Failed to create building: ' + err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreatePlan = async (e) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      await api.post(`/projects/${id}/payment-plans`, planForm);
      setShowPlanModal(false);
      toast.success('Payment plan created successfully!');
      await loadProject();
    } catch (err) {
      toast.error('Failed to create payment plan: ' + err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleReserveUnit = async (e) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      // Create lead if client name provided
      let leadId = null;
      if (reservationForm.client_name) {
        const leadRes = await api.post('/leads', {
          name: reservationForm.client_name,
          email: reservationForm.client_email,
          phone: reservationForm.client_phone,
          source: 'unit_reservation',
          interested_property_id: reservationForm.property_id,
          interested_project_id: id,
          notes: `Reserved Unit ${selectedUnit?.unit_number} in ${project?.name}`
        });
        leadId = leadRes?.id;
      }

      await api.post(`/projects/${id}/reservations`, {
        property_id: reservationForm.property_id,
        lead_id: leadId,
        agreed_price: reservationForm.agreed_price,
        reservation_fee: reservationForm.reservation_fee,
        payment_plan_id: reservationForm.payment_plan_id || null,
        expires_in_days: reservationForm.expires_in_days,
        notes: reservationForm.notes
      });
      setShowReservationModal(false);
      setSelectedUnit(null);
      await loadProject();
      toast.success(`Unit ${selectedUnit?.unit_number} successfully reserved!`);
    } catch (err) {
      toast.error('Reservation failed: ' + err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleReservationStatusChange = (resId, nextStatus, convert = false) => {
    setConfirmModal({
      title: 'Update Reservation Status',
      message: `Update reservation status to "${nextStatus}"?${convert ? ' This will automatically convert the reservation into an active CRM Deal.' : ''}`,
      confirmText: 'Confirm Status Change',
      tone: nextStatus === 'cancelled' ? 'danger' : 'primary',
      onConfirm: async () => {
        try {
          await api.put(`/projects/${id}/reservations/${resId}/status`, {
            status: nextStatus,
            convert_to_deal: convert
          });
          toast.success(`Reservation status updated to "${nextStatus}"`);
          setConfirmModal(null);
          await loadProject();
        } catch (err) {
          toast.error('Status update failed: ' + err.message);
        }
      }
    });
  };

  const openReservationForUnit = (unit) => {
    setSelectedUnit(unit);
    setReservationForm({
      property_id: unit.id,
      client_name: '',
      client_email: '',
      client_phone: '',
      agreed_price: unit.price || '',
      reservation_fee: 5000,
      payment_plan_id: paymentPlans[0]?.id || '',
      expires_in_days: 14,
      notes: ''
    });
    setShowReservationModal(true);
  };

  if (loading) return <PageLoading />;
  if (error || !project) {
    return (
      <Layout title="Development Project" subtitle="Error loading project">
        <div style={{ padding: 24, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 12, color: '#991b1b' }}>
          {error || 'Project not found.'}
        </div>
      </Layout>
    );
  }

  const progress = project.construction_progress || 0;

  return (
    <Layout
      title={project.name}
      subtitle={`${project.developer || 'NATSTONE Developments'} • ${project.location || 'Addis Ababa'}`}
      actions={
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Button variant="ghost" icon="refreshCw" onClick={loadProject}>
            Refresh
          </Button>
          <Button variant="outline" icon="edit" onClick={() => navigate(`/projects/${id}/edit`)}>
            Edit Details
          </Button>
          <Button variant="primary" icon="trendingUp" onClick={() => setShowProgressModal(true)}>
            Update Progress ({progress}%)
          </Button>
          <a
            href={`/portal`}
            target="_blank"
            rel="noreferrer"
            className="btn ghost sm"
            style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '7px 12px' }}
          >
            <Icon name="globe" size={14} /> Public Portal
          </a>
        </div>
      }
    >
      {/* ── Top High-Level SaaS Project Metrics ── */}
      <div className="stat-grid mb-16">
        <StatCard
          icon="trendingUp"
          tone="purple"
          label="Construction Progress"
          value={`${progress}%`}
          delta={project.expected_completion_date ? `Due ${dateShort(project.expected_completion_date)}` : 'On Schedule'}
          deltaDir="up"
        />
        <StatCard
          icon="dollar"
          tone="teal"
          label="Project Gross Sales (GDV)"
          value={money(project.total_project_value || 0, { compact: true })}
          delta={`${money(project.sold_value || 0, { compact: true })} closed`}
          deltaDir="up"
        />
        <StatCard
          icon="building"
          tone="blue"
          label="Inventory Units"
          value={`${num(project.total_units_count || 0)} Units`}
          delta={`${project.available_units_count || 0} available`}
          deltaDir="up"
        />
        <StatCard
          icon="layers"
          tone="orange"
          label="Phases & Towers"
          value={`${buildings.length} Towers`}
          delta={`${phases.length} active phases`}
        />
      </div>

      {/* ── Visual Construction Progress Strip ── */}
      <Card style={{ marginBottom: 22, padding: '16px 20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 13, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--ink)' }}>
              Project Lifecycle Stage:
            </span>
            <Badge status={project.status === 'under_development' ? 'pending' : project.status === 'completed' ? 'active' : 'info'}>
              {fmtLabel(project.status)}
            </Badge>
          </div>
          <div style={{ fontSize: 13, fontWeight: 900, color: 'var(--purple)' }}>
            {progress}% Completed
          </div>
        </div>
        <div style={{ width: '100%', height: 10, background: '#e5e7eb', borderRadius: 8, overflow: 'hidden' }}>
          <div
            style={{
              width: `${progress}%`,
              height: '100%',
              background: progress >= 90 ? 'linear-gradient(90deg, #16a34a, #22c55e)' : 'linear-gradient(90deg, var(--purple-2), var(--purple))',
              borderRadius: 8,
              transition: 'width 0.4s ease'
            }}
          />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--muted)', marginTop: 8 }}>
          <span>Commenced: {project.start_date ? dateShort(project.start_date) : '2025'}</span>
          <span>Target Handover: {project.expected_completion_date ? dateShort(project.expected_completion_date) : '2027'}</span>
        </div>
      </Card>

      {/* ── Navigation Tabs ── */}
      <div className="tabs">
        {[
          { id: 'inventory', label: 'Unit Inventory & Floor Matrix', count: units.length },
          { id: 'overview', label: 'Overview & Amenities' },
          { id: 'buildings', label: 'Buildings & Phases', count: buildings.length },
          { id: 'construction', label: 'Construction Updates', count: updates.length },
          { id: 'finance', label: 'Payment Plans', count: paymentPlans.length },
          { id: 'reservations', label: 'Reservations & Deals', count: reservations.length },
          { id: 'analytics', label: 'Project Analytics' },
        ].map((tab) => (
          <button
            key={tab.id}
            className={activeTab === tab.id ? 'active' : ''}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
            {tab.count != null && <span style={{ marginLeft: 6, opacity: 0.65, fontSize: 11 }}>({tab.count})</span>}
          </button>
        ))}
      </div>

      {/* ──────────────────────────────────────────────────────────────────────────
          TAB 1: UNIT INVENTORY & FLOOR MATRIX
      ────────────────────────────────────────────────────────────────────────── */}
      {activeTab === 'inventory' && (
        <div>
          {/* Inventory Controls Bar */}
          <div className="filters">
            <div style={{ display: 'flex', gap: 6, background: '#f1eff8', padding: 4, borderRadius: 10 }}>
              <button
                className={`btn sm ${inventoryMode === 'matrix' ? 'primary' : 'ghost'}`}
                onClick={() => setInventoryMode('matrix')}
                style={{ padding: '6px 12px' }}
              >
                <Icon name="grid" size={13} /> Visual Floor Matrix
              </button>
              <button
                className={`btn sm ${inventoryMode === 'table' ? 'primary' : 'ghost'}`}
                onClick={() => setInventoryMode('table')}
                style={{ padding: '6px 12px' }}
              >
                <Icon name="fileText" size={13} /> Unit Directory Table
              </button>
            </div>

            <select
              value={unitBuildingFilter}
              onChange={(e) => setUnitBuildingFilter(e.target.value)}
              style={{ minWidth: 160 }}
            >
              <option value="all">All Buildings</option>
              {buildings.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.building_code})
                </option>
              ))}
            </select>

            <select
              value={unitStatusFilter}
              onChange={(e) => setUnitStatusFilter(e.target.value)}
            >
              <option value="all">All Statuses</option>
              <option value="available">Available</option>
              <option value="reserved">Reserved</option>
              <option value="sold">Sold</option>
              <option value="under_construction">Under Construction</option>
            </select>

            <div className="spacer" />

            <div style={{ display: 'flex', gap: 8 }}>
              <Button variant="outline" size="sm" icon="layers" onClick={() => setShowBatchModal(true)}>
                Batch Multi-Floor Builder
              </Button>
              <Button variant="primary" size="sm" icon="plus" onClick={() => setShowUnitModal(true)}>
                Add Single Unit
              </Button>
            </div>
          </div>

          {/* VISUAL FLOOR PLAN MATRIX (Section 14 requirement) */}
          {inventoryMode === 'matrix' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
              {Object.entries(matrixData)
                .filter(([bldId]) => unitBuildingFilter === 'all' || String(bldId) === String(unitBuildingFilter))
                .map(([bldId, bldGroup]) => {
                  const floorNums = Object.keys(bldGroup.floors)
                    .map(Number)
                    .sort((a, b) => b - a); // Top floors first (Penthouse on top!)

                  if (floorNums.length === 0) return null;

                  return (
                    <Card key={bldId}>
                      <CardHead
                        title={bldGroup.building.name}
                        sub={`Interactive floor-by-floor unit inventory matrix • ${bldGroup.building.floors || floorNums.length} floors`}
                      />

                      {/* Floor by floor horizontal shelf */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 10 }}>
                        {floorNums.map((flNum) => {
                          const floorUnits = bldGroup.floors[flNum] || [];
                          return (
                            <div
                              key={flNum}
                              className="matrix-floor-row"
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 16,
                                padding: '12px 14px',
                                background: '#faf9fd',
                                border: '1px solid var(--line)',
                                borderRadius: 12
                              }}
                            >
                              {/* Floor Label */}
                              <div
                                style={{
                                  width: 80,
                                  fontWeight: 800,
                                  fontSize: 12.5,
                                  color: 'var(--muted)',
                                  textTransform: 'uppercase',
                                  letterSpacing: '0.04em'
                                }}
                              >
                                {flNum === 18 ? 'Penthouse' : `Floor ${flNum}`}
                              </div>

                              {/* Unit Chips */}
                              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', flex: 1 }}>
                                {floorUnits.map((u) => {
                                  const isAvailable = u.status === 'available';
                                  const isReserved = u.status === 'reserved';
                                  const isSold = u.status === 'sold';

                                  const bg = isAvailable ? '#f0fdf4' : isReserved ? '#fffbeb' : '#f5f3ff';
                                  const border = isAvailable ? '#86efac' : isReserved ? '#fde68a' : '#ddd6fe';
                                  const textColor = isAvailable ? '#166534' : isReserved ? '#92400e' : '#5b21b6';

                                  return (
                                    <div
                                      key={u.id}
                                      onClick={() => isAvailable ? openReservationForUnit(u) : null}
                                      style={{
                                        padding: '10px 14px',
                                        background: bg,
                                        border: `1.5px solid ${border}`,
                                        borderRadius: 10,
                                        cursor: isAvailable ? 'pointer' : 'default',
                                        minWidth: 140,
                                        transition: 'transform 0.1s ease',
                                        boxShadow: '0 2px 4px rgba(0,0,0,0.03)'
                                      }}
                                      title={isAvailable ? 'Click to Reserve Unit' : `Unit is ${u.status}`}
                                    >
                                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                                        <span style={{ fontWeight: 800, fontSize: 13, color: textColor }}>
                                          {u.unit_number}
                                        </span>
                                        <Badge status={u.status} />
                                      </div>
                                      <div style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 600 }}>
                                        {u.unit_type?.replace('_', ' ')} • {u.size_sqft} sqft
                                      </div>
                                      <div style={{ fontWeight: 800, fontSize: 13, marginTop: 4, color: 'var(--ink)' }}>
                                        {money(u.price)}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </Card>
                  );
                })}
            </div>
          ) : (
            /* TABULAR UNIT DIRECTORY */
            <Card>
              <CardHead
                title={`Unit Directory (${filteredUnits.length} units)`}
                sub="Master property registry for individual development unit inventory"
              />
              <div className="table-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Unit #</th>
                      <th>Building & Phase</th>
                      <th>Floor</th>
                      <th>Unit Type</th>
                      <th>Bed / Bath</th>
                      <th>Area (sqft)</th>
                      <th>Price</th>
                      <th>Status</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUnits.length === 0 ? (
                      <tr>
                        <td colSpan={9} style={{ textAlign: 'center', padding: '36px 12px', color: 'var(--muted)' }}>
                          No units match the selected criteria.
                        </td>
                      </tr>
                    ) : (
                      filteredUnits.map((u) => (
                        <tr key={u.id}>
                          <td>
                            <span style={{ fontWeight: 800, fontFamily: 'monospace' }}>
                              {u.unit_number}
                            </span>
                          </td>
                          <td>
                            <div className="cell-title">{u.building_name || '—'}</div>
                            <div className="cell-sub">{u.phase_name || 'Standard'}</div>
                          </td>
                          <td>
                            <span style={{ fontWeight: 700 }}>Floor {u.floor}</span>
                          </td>
                          <td>
                            <span style={{ textTransform: 'capitalize', fontWeight: 600 }}>
                              {u.unit_type?.replace('_', ' ')}
                            </span>
                          </td>
                          <td>
                            <span>{u.bedrooms} bed / {u.bathrooms} bath</span>
                          </td>
                          <td>
                            <span>{u.size_sqft ? `${u.size_sqft} sqft` : '—'}</span>
                          </td>
                          <td>
                            <div style={{ fontWeight: 800, color: 'var(--ink)' }}>
                              {money(u.price)}
                            </div>
                          </td>
                          <td>
                            <Badge status={u.status} />
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                              {u.status === 'available' && (
                                <Button
                                  variant="primary"
                                  size="sm"
                                  onClick={() => openReservationForUnit(u)}
                                >
                                  Reserve
                                </Button>
                              )}
                              <Button
                                variant="ghost"
                                size="sm"
                                icon="eye"
                                onClick={() => navigate(`/properties/${u.id}`)}
                                title="View Property Record"
                              >
                                View
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      )}

      {/* ──────────────────────────────────────────────────────────────────────────
          TAB 2: OVERVIEW & SPECIFICATIONS
      ────────────────────────────────────────────────────────────────────────── */}
      {activeTab === 'overview' && (
        <div className="responsive-two-col" style={{ gap: 24 }}>
          <div>
            <Card style={{ marginBottom: 24 }}>
              <CardHead title="Project Specifications & Architectural Brief" />
              <p style={{ fontSize: 14, lineHeight: 1.6, color: 'var(--ink)', marginBottom: 20 }}>
                {project.description || 'No detailed marketing brief provided.'}
              </p>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 140px), 1fr))', gap: 14, marginBottom: 20 }}>
                <div style={{ padding: 14, background: '#faf9fd', border: '1px solid var(--line)', borderRadius: 10 }}>
                  <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', color: 'var(--muted)' }}>Total Land Area</div>
                  <div style={{ fontSize: 17, fontWeight: 800, marginTop: 4 }}>
                    {project.total_area ? `${num(project.total_area)} sq m` : '45,000 sq m'}
                  </div>
                </div>
                <div style={{ padding: 14, background: '#faf9fd', border: '1px solid var(--line)', borderRadius: 10 }}>
                  <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', color: 'var(--muted)' }}>Total Planned Units</div>
                  <div style={{ fontSize: 17, fontWeight: 800, marginTop: 4 }}>
                    {project.total_units || 150} Units
                  </div>
                </div>
                <div style={{ padding: 14, background: '#faf9fd', border: '1px solid var(--line)', borderRadius: 10 }}>
                  <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', color: 'var(--muted)' }}>Starting Price</div>
                  <div style={{ fontSize: 17, fontWeight: 800, color: 'var(--purple)', marginTop: 4 }}>
                    {money(project.starting_price)}
                  </div>
                </div>
              </div>

              {/* Amenities Grid */}
              <div style={{ marginTop: 24 }}>
                <div style={{ fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--muted)', marginBottom: 12 }}>
                  Community Amenities & Features
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 180px), 1fr))', gap: 10 }}>
                  {(project.amenities || []).map((am, i) => (
                    <div
                      key={i}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: '10px 14px',
                        background: '#f8fafc',
                        border: '1px solid var(--line)',
                        borderRadius: 10,
                        fontSize: 12.5,
                        fontWeight: 700,
                        color: 'var(--ink)'
                      }}
                    >
                      <Icon name="checkCircle" size={15} style={{ color: '#16a34a' }} />
                      <span>{am}</span>
                    </div>
                  ))}
                </div>
              </div>
            </Card>

            {/* Public Customer Reviews */}
            <Card>
              <CardHead
                title={`Approved Project Reviews (${reviews.length})`}
                sub="Public feedback verified by agency administrators"
              />
              {reviews.length === 0 ? (
                <div style={{ padding: 20, textAlign: 'center', color: 'var(--muted)' }}>
                  No customer reviews submitted yet.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {reviews.map((rev) => (
                    <div
                      key={rev.id}
                      style={{
                        padding: 16,
                        background: '#faf9fd',
                        border: '1px solid var(--line)',
                        borderRadius: 12
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                        <div>
                          <strong style={{ fontSize: 14, color: 'var(--ink)' }}>{rev.reviewer_name}</strong>
                          <span style={{ marginLeft: 8, fontSize: 11, color: 'var(--muted)', textTransform: 'capitalize' }}>
                            ({rev.reviewer_type})
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 2, color: '#f59e0b' }}>
                          {[1, 2, 3, 4, 5].map((s) => {
                            const filled = s <= (rev.rating || 5);
                            return (
                              <Icon
                                key={s}
                                name="star"
                                size={14}
                                style={{
                                  color: filled ? '#f59e0b' : '#cbd5e1',
                                  fill: filled ? '#f59e0b' : 'none',
                                }}
                              />
                            );
                          })}
                        </div>
                      </div>
                      <p style={{ fontSize: 13, color: 'var(--ink)', lineHeight: 1.5, margin: 0 }}>
                        "{rev.comment}"
                      </p>
                      <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 8 }}>
                        Submitted {dateShort(rev.created_at)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          {/* Right Column: Lead Agent & Location Card */}
          <div>
            <Card style={{ marginBottom: 24 }}>
              <CardHead title="Project Lead Advisor" />
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 16 }}>
                <Avatar name={project.lead_agent_name || 'Sarah Coldwell'} size={48} />
                <div>
                  <div style={{ fontWeight: 800, fontSize: 16 }}>{project.lead_agent_name || 'Sarah Coldwell'}</div>
                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>{project.lead_agent_title || 'Senior Development Broker'}</div>
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12.5, color: 'var(--ink)' }}>
                {project.lead_agent_email && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Icon name="mail" size={14} style={{ color: 'var(--muted)' }} />
                    <span>{project.lead_agent_email}</span>
                  </div>
                )}
                {project.lead_agent_phone && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Icon name="phone" size={14} style={{ color: 'var(--muted)' }} />
                    <span>{project.lead_agent_phone}</span>
                  </div>
                )}
              </div>
            </Card>

            <Card>
              <CardHead title="Development Sales Team" sub={`${assignedAgents.length} agents assigned`} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {assignedAgents.map((a) => (
                  <div
                    key={a.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '8px 10px',
                      background: '#faf9fd',
                      border: '1px solid var(--line)',
                      borderRadius: 10
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <Avatar name={a.name} size={32} />
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 700 }}>{a.name}</div>
                        <div style={{ fontSize: 11, color: 'var(--muted)' }}>{a.email}</div>
                      </div>
                    </div>
                    <Badge status="info">
                      {a.assignment_role === 'lead_agent' ? 'Lead' : 'Agent'}
                    </Badge>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* ──────────────────────────────────────────────────────────────────────────
          TAB 3: BUILDINGS & PHASES
      ────────────────────────────────────────────────────────────────────────── */}
      {activeTab === 'buildings' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          {/* Phases Section */}
          <Card>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Development Phases ({phases.length})</h3>
                <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                  Staged construction milestones and independent handover schedules
                </div>
              </div>
              <Button variant="primary" size="sm" icon="plus" onClick={() => setShowPhaseModal(true)}>
                Add Phase
              </Button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: 16 }}>
              {phases.map((ph) => (
                <div
                  key={ph.id}
                  style={{
                    padding: '18px 20px',
                    background: '#faf9fd',
                    border: '1px solid var(--line)',
                    borderRadius: 12
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
                    <strong style={{ fontSize: 15, color: 'var(--ink)' }}>{ph.name}</strong>
                    <Badge status={ph.status === 'completed' ? 'active' : 'pending'}>
                      {fmtLabel(ph.status)}
                    </Badge>
                  </div>
                  <p style={{ fontSize: 12.5, color: 'var(--muted)', margin: '0 0 14px' }}>
                    {ph.description || 'Staged construction envelope.'}
                  </p>
                  <div style={{ marginBottom: 10 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, fontWeight: 700, marginBottom: 4 }}>
                      <span>Phase Progress</span>
                      <span style={{ color: 'var(--purple)' }}>{ph.progress || 0}%</span>
                    </div>
                    <div style={{ height: 6, background: '#e5e7eb', borderRadius: 6, overflow: 'hidden' }}>
                      <div style={{ width: `${ph.progress || 0}%`, height: '100%', background: 'var(--purple)', borderRadius: 6 }} />
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--muted)' }}>
                    <span>Start: {ph.start_date ? dateShort(ph.start_date) : '—'}</span>
                    <span>Target: {ph.expected_completion_date ? dateShort(ph.expected_completion_date) : '—'}</span>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {/* Buildings Section */}
          <Card>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Towers & Buildings ({buildings.length})</h3>
                <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                  Physical structures, vertical elevations, and localized unit capacity
                </div>
              </div>
              <Button variant="primary" size="sm" icon="plus" onClick={() => setShowBuildingModal(true)}>
                Add Building
              </Button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: 16 }}>
              {buildings.map((b) => (
                <div
                  key={b.id}
                  style={{
                    padding: '18px 20px',
                    background: '#faf9fd',
                    border: '1px solid var(--line)',
                    borderRadius: 12
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
                    <div>
                      <strong style={{ fontSize: 15, color: 'var(--ink)' }}>{b.name}</strong>
                      <div style={{ fontSize: 11, color: 'var(--muted)', fontFamily: 'monospace' }}>Code: {b.building_code}</div>
                    </div>
                    <Badge status="info">{fmtLabel(b.status)}</Badge>
                  </div>
                  <p style={{ fontSize: 12.5, color: 'var(--muted)', margin: '0 0 14px' }}>
                    {b.description || 'High-rise residential structure.'}
                  </p>
                  <div style={{ display: 'flex', gap: 10, marginBottom: 12 }}>
                    <div style={{ flex: 1, padding: 8, background: '#fff', border: '1px solid var(--line)', borderRadius: 8, textAlign: 'center' }}>
                      <div style={{ fontSize: 10.5, color: 'var(--muted)', fontWeight: 700 }}>Floors</div>
                      <div style={{ fontSize: 14, fontWeight: 800 }}>{b.floors}</div>
                    </div>
                    <div style={{ flex: 1, padding: 8, background: '#fff', border: '1px solid var(--line)', borderRadius: 8, textAlign: 'center' }}>
                      <div style={{ fontSize: 10.5, color: 'var(--muted)', fontWeight: 700 }}>Total Units</div>
                      <div style={{ fontSize: 14, fontWeight: 800 }}>{b.units_count || b.total_units || 0}</div>
                    </div>
                    <div style={{ flex: 1, padding: 8, background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 8, textAlign: 'center' }}>
                      <div style={{ fontSize: 10.5, color: '#16a34a', fontWeight: 700 }}>Available</div>
                      <div style={{ fontSize: 14, fontWeight: 800, color: '#166534' }}>{b.available_units || 0}</div>
                    </div>
                  </div>
                  <div style={{ marginBottom: 4 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, fontWeight: 700, marginBottom: 4 }}>
                      <span>Structural Progress</span>
                      <span style={{ color: 'var(--purple)' }}>{b.construction_progress || 0}%</span>
                    </div>
                    <div style={{ height: 6, background: '#e5e7eb', borderRadius: 6, overflow: 'hidden' }}>
                      <div style={{ width: `${b.construction_progress || 0}%`, height: '100%', background: 'var(--purple)', borderRadius: 6 }} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* ──────────────────────────────────────────────────────────────────────────
          TAB 4: CONSTRUCTION UPDATES & TIMELINE
      ────────────────────────────────────────────────────────────────────────── */}
      {activeTab === 'construction' && (
        <Card>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>Construction Activity & Progress Timeline</h3>
              <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                Audit trail of verified construction milestones, structural progression, and site imaging
              </div>
            </div>
            <Button variant="primary" icon="plus" onClick={() => setShowProgressModal(true)}>
              Record Progress Update
            </Button>
          </div>

          <div style={{ position: 'relative', paddingLeft: 24, borderLeft: '2px solid var(--line)', marginLeft: 12 }}>
            {updates.length === 0 ? (
              <div style={{ padding: 20, color: 'var(--muted)' }}>No construction updates recorded yet.</div>
            ) : (
              updates.map((upd) => (
                <div key={upd.id} style={{ marginBottom: 28, position: 'relative' }}>
                  {/* Timeline bullet */}
                  <div
                    style={{
                      position: 'absolute',
                      left: -31,
                      top: 4,
                      width: 14,
                      height: 14,
                      borderRadius: '50%',
                      background: 'var(--purple)',
                      border: '3px solid #fff',
                      boxShadow: '0 0 0 2px var(--purple)'
                    }}
                  />

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 }}>
                    <div>
                      <h4 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: 'var(--ink)' }}>
                        {upd.title}
                      </h4>
                      <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                        {dateShort(upd.update_date)} • Reported by {upd.author_name || 'Site Engineering Team'}
                      </div>
                    </div>
                    <Badge status="info">
                      {upd.previous_percentage ? `${upd.previous_percentage}% → ` : ''}{upd.progress_percentage}%
                    </Badge>
                  </div>

                  <p style={{ fontSize: 13.5, color: 'var(--ink)', lineHeight: 1.5, margin: '8px 0 12px' }}>
                    {upd.description}
                  </p>

                  {/* Update Photos */}
                  {upd.images && upd.images.length > 0 && (
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 10 }}>
                      {upd.images.map((img, idx) => (
                        <a key={idx} href={img} target="_blank" rel="noreferrer">
                          <img
                            src={img}
                            alt="Site update"
                            style={{ width: 140, height: 95, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--line)' }}
                          />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </Card>
      )}

      {/* ──────────────────────────────────────────────────────────────────────────
          TAB 5: PAYMENT PLANS & MILESTONES
      ────────────────────────────────────────────────────────────────────────── */}
      {activeTab === 'finance' && (
        <Card>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>Development Payment Plans & Milestone Structures</h3>
              <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                Structured investor cashflow schedules linked to certified architectural construction stages
              </div>
            </div>
            <Button variant="primary" icon="plus" onClick={() => setShowPlanModal(true)}>
              Create Payment Plan
            </Button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: 20 }}>
            {paymentPlans.map((pl) => {
              let milestonesList = [];
              if (Array.isArray(pl.milestones)) milestonesList = pl.milestones;
              else if (typeof pl.milestones === 'string') {
                try { milestonesList = JSON.parse(pl.milestones); } catch { milestonesList = []; }
              }

              return (
                <div
                  key={pl.id}
                  style={{
                    padding: '22px 24px',
                    background: '#faf9fd',
                    border: pl.is_default ? '2px solid var(--purple-2)' : '1px solid var(--line)',
                    borderRadius: 14,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between'
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 }}>
                      <h4 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>{pl.name}</h4>
                      {pl.is_default && <Badge status="enterprise">Default Plan</Badge>}
                    </div>
                    <p style={{ fontSize: 12.5, color: 'var(--muted)', margin: '0 0 16px' }}>
                      {pl.description}
                    </p>

                    {/* Ratio Chips */}
                    <div style={{ display: 'flex', gap: 8, marginBottom: 18 }}>
                      <div style={{ flex: 1, padding: 8, background: '#fff', border: '1px solid var(--line)', borderRadius: 8, textAlign: 'center' }}>
                        <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--muted)' }}>BOOKING</div>
                        <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--purple)' }}>{pl.deposit_percentage}%</div>
                      </div>
                      <div style={{ flex: 1, padding: 8, background: '#fff', border: '1px solid var(--line)', borderRadius: 8, textAlign: 'center' }}>
                        <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--muted)' }}>DURING BUILD</div>
                        <div style={{ fontSize: 15, fontWeight: 800, color: '#d97706' }}>{pl.construction_percentage}%</div>
                      </div>
                      <div style={{ flex: 1, padding: 8, background: '#fff', border: '1px solid var(--line)', borderRadius: 8, textAlign: 'center' }}>
                        <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--muted)' }}>AT HANDOVER</div>
                        <div style={{ fontSize: 15, fontWeight: 800, color: '#16a34a' }}>{pl.handover_percentage}%</div>
                      </div>
                    </div>

                    {/* Milestones list */}
                    <div style={{ borderTop: '1px solid var(--line)', paddingTop: 14 }}>
                      <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', color: 'var(--muted)', marginBottom: 8 }}>
                        Milestone Schedule
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {milestonesList.map((m, idx) => (
                          <div
                            key={idx}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              fontSize: 12,
                              padding: '6px 8px',
                              background: '#fff',
                              borderRadius: 6
                            }}
                          >
                            <span>{m.stage || m.description}</span>
                            <strong style={{ color: 'var(--ink)' }}>{m.percentage}%</strong>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* ──────────────────────────────────────────────────────────────────────────
          TAB 6: RESERVATIONS & SALES DEALS
      ────────────────────────────────────────────────────────────────────────── */}
      {activeTab === 'reservations' && (
        <Card>
          <CardHead
            title={`Active Unit Reservations & Deals (${reservations.length})`}
            sub="Holding commitments, client buyer reservations, and converted sales contracts"
          />
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Unit Number</th>
                  <th>Purchaser / Client</th>
                  <th>Agreed Price</th>
                  <th>Holding Fee</th>
                  <th>Reservation Date</th>
                  <th>Expires</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {reservations.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: '36px 12px', color: 'var(--muted)' }}>
                      No active reservations logged for this development.
                    </td>
                  </tr>
                ) : (
                  reservations.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <span style={{ fontWeight: 800, fontFamily: 'monospace' }}>
                          {r.unit_number || 'Unit'}
                        </span>
                      </td>
                      <td>
                        <div className="cell-title">{r.client_name || r.lead_name || 'Prospective Buyer'}</div>
                        <div className="cell-sub">{r.client_email || r.client_phone || 'Direct'}</div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 800, color: 'var(--ink)' }}>
                          {money(r.agreed_price)}
                        </div>
                      </td>
                      <td>
                        <span style={{ color: '#16a34a', fontWeight: 700 }}>
                          {money(r.reservation_fee)}
                        </span>
                      </td>
                      <td>{dateShort(r.reservation_date)}</td>
                      <td>
                        <span style={{ color: r.status === 'reserved' ? '#d97706' : 'var(--muted)' }}>
                          {r.expires_at ? dateShort(r.expires_at) : '14 days'}
                        </span>
                      </td>
                      <td>
                        <Badge status={r.status === 'sold' ? 'active' : r.status === 'reserved' ? 'rented' : 'info'}>
                          {fmtLabel(r.status)}
                        </Badge>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                          {r.status === 'reserved' && (
                            <>
                              <Button
                                variant="primary"
                                size="sm"
                                onClick={() => handleReservationStatusChange(r.id, 'sold', true)}
                              >
                                Convert to Sale
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleReservationStatusChange(r.id, 'cancelled', false)}
                              >
                                Release
                              </Button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* ──────────────────────────────────────────────────────────────────────────
          TAB 7: PROJECT ANALYTICS & GDV INTELLIGENCE
      ────────────────────────────────────────────────────────────────────────── */}
      {activeTab === 'analytics' && (
        <div>
          <div className="stat-grid mb-16">
            <StatCard
              icon="dollar"
              tone="purple"
              label="Potential Gross Development Value"
              value={money(project.total_project_value || 0)}
              delta="Total inventory worth"
              deltaDir="up"
            />
            <StatCard
              icon="checkCircle"
              tone="green"
              label="Closed Sales Revenue"
              value={money(project.sold_value || 0)}
              delta={`${project.sold_units_count || 0} units converted`}
              deltaDir="up"
            />
            <StatCard
              icon="clock"
              tone="orange"
              label="Reserved Value in Pipeline"
              value={money(project.reserved_value || 0)}
              delta={`${project.reserved_units_count || 0} units pending contract`}
            />
            <StatCard
              icon="layers"
              tone="blue"
              label="Unsold Available Inventory"
              value={money(project.available_value || 0)}
              delta={`${project.available_units_count || 0} units for sale`}
            />
          </div>

          <Card>
            <CardHead title="Unit Inventory Absorption Distribution" />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 10 }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 700, marginBottom: 6 }}>
                  <span>Sold / Closed ({project.sold_units_count || 0} units)</span>
                  <strong style={{ color: 'var(--purple)' }}>
                    {project.total_units_count > 0 ? Math.round((project.sold_units_count / project.total_units_count) * 100) : 0}%
                  </strong>
                </div>
                <div style={{ height: 10, background: '#e5e7eb', borderRadius: 6, overflow: 'hidden' }}>
                  <div style={{ width: `${project.total_units_count > 0 ? (project.sold_units_count / project.total_units_count) * 100 : 0}%`, height: '100%', background: 'var(--purple)' }} />
                </div>
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 700, marginBottom: 6 }}>
                  <span>Reserved Under Contract ({project.reserved_units_count || 0} units)</span>
                  <strong style={{ color: '#d97706' }}>
                    {project.total_units_count > 0 ? Math.round((project.reserved_units_count / project.total_units_count) * 100) : 0}%
                  </strong>
                </div>
                <div style={{ height: 10, background: '#e5e7eb', borderRadius: 6, overflow: 'hidden' }}>
                  <div style={{ width: `${project.total_units_count > 0 ? (project.reserved_units_count / project.total_units_count) * 100 : 0}%`, height: '100%', background: '#d97706' }} />
                </div>
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 700, marginBottom: 6 }}>
                  <span>Available for Purchase ({project.available_units_count || 0} units)</span>
                  <strong style={{ color: '#16a34a' }}>
                    {project.total_units_count > 0 ? Math.round((project.available_units_count / project.total_units_count) * 100) : 0}%
                  </strong>
                </div>
                <div style={{ height: 10, background: '#e5e7eb', borderRadius: 6, overflow: 'hidden' }}>
                  <div style={{ width: `${project.total_units_count > 0 ? (project.available_units_count / project.total_units_count) * 100 : 0}%`, height: '100%', background: '#16a34a' }} />
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* ──────────────────────────────────────────────────────────────────────────
          MODALS
      ────────────────────────────────────────────────────────────────────────── */}

      {/* 1. Modal: Record Construction Progress */}
      {showProgressModal && (
        <Modal title="Record Construction Progress & Update" onClose={() => setShowProgressModal(false)}>
          <form onSubmit={handleUpdateProgress}>
            <div className="form-grid mb-16">
              <div className="field">
                <label>Overall Construction Progress (%) *</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  required
                  value={progressForm.progress}
                  onChange={(e) => setProgressForm({ ...progressForm, progress: e.target.value })}
                />
              </div>

              <div className="field">
                <label>Update Milestone Title *</label>
                <input
                  required
                  placeholder="e.g. Structure Level 14 Poured"
                  value={progressForm.title}
                  onChange={(e) => setProgressForm({ ...progressForm, title: e.target.value })}
                />
              </div>

              <div className="field full">
                <label>Engineering / Inspection Notes</label>
                <textarea
                  rows={3}
                  placeholder="Detailed observations, quality assurance certificates, or contractor milestones reached…"
                  value={progressForm.description}
                  onChange={(e) => setProgressForm({ ...progressForm, description: e.target.value })}
                />
              </div>

              <div className="field full">
                <label>Site Photo URLs (one per line)</label>
                <textarea
                  rows={2}
                  placeholder="https://images.unsplash.com/photo-..."
                  value={progressForm.images}
                  onChange={(e) => setProgressForm({ ...progressForm, images: e.target.value })}
                />
              </div>
            </div>

            <div className="modal-foot">
              <Button type="button" variant="outline" onClick={() => setShowProgressModal(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={submitting}>
                {submitting ? 'Recording…' : 'Publish Progress Update'}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* 2. Modal: Add Single Unit */}
      {showUnitModal && (
        <Modal title="Provision Single Development Unit" size="lg" onClose={() => setShowUnitModal(false)}>
          <form onSubmit={handleCreateUnit}>
            <div className="form-grid mb-16">
              <div className="field">
                <label>Unit Identifier / Number *</label>
                <input
                  required
                  placeholder="e.g. A-402"
                  value={unitForm.unit_number}
                  onChange={(e) => setUnitForm({ ...unitForm, unit_number: e.target.value })}
                />
              </div>

              <div className="field">
                <label>Assigned Building *</label>
                <select
                  required
                  value={unitForm.building_id}
                  onChange={(e) => setUnitForm({ ...unitForm, building_id: e.target.value })}
                >
                  <option value="">Select building tower…</option>
                  {buildings.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.building_code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>Floor Elevation</label>
                <input
                  type="number"
                  value={unitForm.floor}
                  onChange={(e) => setUnitForm({ ...unitForm, floor: e.target.value })}
                />
              </div>

              <div className="field">
                <label>Unit Configuration Type</label>
                <select
                  value={unitForm.unit_type}
                  onChange={(e) => setUnitForm({ ...unitForm, unit_type: e.target.value })}
                >
                  <option value="studio">Studio Suite</option>
                  <option value="1_bedroom">1 Bedroom Apartment</option>
                  <option value="2_bedroom">2 Bedroom Apartment</option>
                  <option value="3_bedroom">3 Bedroom Apartment</option>
                  <option value="4_bedroom">4 Bedroom Luxury Suite</option>
                  <option value="penthouse">Sky Penthouse</option>
                  <option value="villa">Waterfront / Garden Villa</option>
                </select>
              </div>

              <div className="field">
                <label>Bedrooms</label>
                <input
                  type="number"
                  value={unitForm.bedrooms}
                  onChange={(e) => setUnitForm({ ...unitForm, bedrooms: e.target.value })}
                />
              </div>

              <div className="field">
                <label>Bathrooms</label>
                <input
                  type="number"
                  step="0.5"
                  value={unitForm.bathrooms}
                  onChange={(e) => setUnitForm({ ...unitForm, bathrooms: e.target.value })}
                />
              </div>

              <div className="field">
                <label>Floor Area (sq ft)</label>
                <input
                  type="number"
                  value={unitForm.size_sqft}
                  onChange={(e) => setUnitForm({ ...unitForm, size_sqft: e.target.value })}
                />
              </div>

              <div className="field">
                <label>Offering Price ($) *</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={unitForm.price}
                  onChange={(e) => setUnitForm({ ...unitForm, price: e.target.value })}
                />
              </div>
            </div>

            <div className="modal-foot">
              <Button type="button" variant="outline" onClick={() => setShowUnitModal(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={submitting}>
                {submitting ? 'Saving…' : 'Create Unit'}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* 3. Modal: Batch Unit Builder */}
      {showBatchModal && (
        <Modal title="Batch Multi-Floor Unit Generator" size="lg" onClose={() => setShowBatchModal(false)}>
          <form onSubmit={handleBatchUnits}>
            <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 16 }}>
              Quickly generate standardized residences across multiple floor levels with automated price tiering.
            </p>

            <div className="form-grid mb-16">
              <div className="field">
                <label>Target Building *</label>
                <select
                  required
                  value={batchForm.building_id}
                  onChange={(e) => setBatchForm({ ...batchForm, building_id: e.target.value })}
                >
                  <option value="">Select building…</option>
                  {buildings.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.building_code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>Unit Prefix (optional)</label>
                <input
                  placeholder="e.g. A"
                  value={batchForm.unit_prefix}
                  onChange={(e) => setBatchForm({ ...batchForm, unit_prefix: e.target.value })}
                />
              </div>

              <div className="field">
                <label>Starting Floor</label>
                <input
                  type="number"
                  min="1"
                  value={batchForm.from_floor}
                  onChange={(e) => setBatchForm({ ...batchForm, from_floor: e.target.value })}
                />
              </div>

              <div className="field">
                <label>Ending Floor</label>
                <input
                  type="number"
                  min="1"
                  value={batchForm.to_floor}
                  onChange={(e) => setBatchForm({ ...batchForm, to_floor: e.target.value })}
                />
              </div>

              <div className="field">
                <label>Units Per Floor</label>
                <input
                  type="number"
                  min="1"
                  max="20"
                  value={batchForm.units_per_floor}
                  onChange={(e) => setBatchForm({ ...batchForm, units_per_floor: e.target.value })}
                />
              </div>

              <div className="field">
                <label>Base Price ($) (Floor 1)</label>
                <input
                  type="number"
                  value={batchForm.base_price}
                  onChange={(e) => setBatchForm({ ...batchForm, base_price: e.target.value })}
                />
              </div>

              <div className="field">
                <label>Floor Elevation Premium ($ / floor)</label>
                <input
                  type="number"
                  value={batchForm.price_per_floor_increment}
                  onChange={(e) => setBatchForm({ ...batchForm, price_per_floor_increment: e.target.value })}
                />
              </div>

              <div className="field">
                <label>Standard Area (sq ft)</label>
                <input
                  type="number"
                  value={batchForm.size_sqft}
                  onChange={(e) => setBatchForm({ ...batchForm, size_sqft: e.target.value })}
                />
              </div>
            </div>

            <div className="modal-foot">
              <Button type="button" variant="outline" onClick={() => setShowBatchModal(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={submitting}>
                {submitting ? 'Generating…' : 'Generate Units Fleet'}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* 4. Modal: Unit Reservation Workflow */}
      {showReservationModal && selectedUnit && (
        <Modal title={`Reserve Unit: ${selectedUnit.unit_number}`} size="lg" onClose={() => setShowReservationModal(false)}>
          <form onSubmit={handleReserveUnit}>
            <div style={{ background: '#faf9fd', border: '1px solid var(--line)', padding: 14, borderRadius: 10, marginBottom: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <strong style={{ fontSize: 16 }}>{selectedUnit.title}</strong>
                  <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                    Floor {selectedUnit.floor} • {selectedUnit.bedrooms} Beds • {selectedUnit.size_sqft} sq ft
                  </div>
                </div>
                <div style={{ fontSize: 18, fontWeight: 900, color: 'var(--purple)' }}>
                  {money(selectedUnit.price)}
                </div>
              </div>
            </div>

            <div className="form-grid mb-16">
              <div className="field">
                <label>Buyer / Client Full Name *</label>
                <input
                  required
                  placeholder="e.g. Henok Tadesse"
                  value={reservationForm.client_name}
                  onChange={(e) => setReservationForm({ ...reservationForm, client_name: e.target.value })}
                />
              </div>

              <div className="field">
                <label>Buyer Email</label>
                <input
                  type="email"
                  placeholder="buyer@client.com"
                  value={reservationForm.client_email}
                  onChange={(e) => setReservationForm({ ...reservationForm, client_email: e.target.value })}
                />
              </div>

              <div className="field">
                <label>Buyer Phone Number</label>
                <input
                  placeholder="+251 91 123 4567"
                  value={reservationForm.client_phone}
                  onChange={(e) => setReservationForm({ ...reservationForm, client_phone: e.target.value })}
                />
              </div>

              <div className="field">
                <label>Agreed Sale Price ($) *</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={reservationForm.agreed_price}
                  onChange={(e) => setReservationForm({ ...reservationForm, agreed_price: e.target.value })}
                />
              </div>

              <div className="field">
                <label>Holding Deposit Fee ($)</label>
                <input
                  type="number"
                  value={reservationForm.reservation_fee}
                  onChange={(e) => setReservationForm({ ...reservationForm, reservation_fee: e.target.value })}
                />
              </div>

              <div className="field">
                <label>Associated Payment Plan</label>
                <select
                  value={reservationForm.payment_plan_id}
                  onChange={(e) => setReservationForm({ ...reservationForm, payment_plan_id: e.target.value })}
                >
                  <option value="">Default Standard Schedule</option>
                  {paymentPlans.map((pl) => (
                    <option key={pl.id} value={pl.id}>
                      {pl.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field full">
                <label>Reservation Period (Days holding before contract)</label>
                <input
                  type="number"
                  value={reservationForm.expires_in_days}
                  onChange={(e) => setReservationForm({ ...reservationForm, expires_in_days: e.target.value })}
                />
              </div>
            </div>

            <div className="modal-foot">
              <Button type="button" variant="outline" onClick={() => setShowReservationModal(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={submitting}>
                {submitting ? 'Confirming…' : 'Lock Unit & Create Reservation'}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* 5. Modal: Add Phase */}
      {showPhaseModal && (
        <Modal title="Provision Project Phase" onClose={() => setShowPhaseModal(false)}>
          <form onSubmit={handleCreatePhase}>
            <div className="form-grid mb-16">
              <div className="field full">
                <label>Phase Name *</label>
                <input
                  required
                  placeholder="e.g. Phase 2 - Tower B & Penthouses"
                  value={phaseForm.name}
                  onChange={(e) => setPhaseForm({ ...phaseForm, name: e.target.value })}
                />
              </div>
              <div className="field full">
                <label>Description</label>
                <textarea
                  rows={2}
                  placeholder="Milestone scope and targets…"
                  value={phaseForm.description}
                  onChange={(e) => setPhaseForm({ ...phaseForm, description: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Target Start Date</label>
                <input
                  type="date"
                  value={phaseForm.start_date}
                  onChange={(e) => setPhaseForm({ ...phaseForm, start_date: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Expected Delivery</label>
                <input
                  type="date"
                  value={phaseForm.expected_completion_date}
                  onChange={(e) => setPhaseForm({ ...phaseForm, expected_completion_date: e.target.value })}
                />
              </div>
            </div>
            <div className="modal-foot">
              <Button type="button" variant="outline" onClick={() => setShowPhaseModal(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={submitting}>
                {submitting ? 'Creating…' : 'Create Phase'}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* 6. Modal: Add Building */}
      {showBuildingModal && (
        <Modal title="Provision Building / Tower" onClose={() => setShowBuildingModal(false)}>
          <form onSubmit={handleCreateBuilding}>
            <div className="form-grid mb-16">
              <div className="field">
                <label>Tower / Building Name *</label>
                <input
                  required
                  placeholder="e.g. Tower C (Sky Residences)"
                  value={buildingForm.name}
                  onChange={(e) => setBuildingForm({ ...buildingForm, name: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Identifier Code *</label>
                <input
                  required
                  placeholder="e.g. BLD-C"
                  value={buildingForm.building_code}
                  onChange={(e) => setBuildingForm({ ...buildingForm, building_code: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Total Elevation Floors</label>
                <input
                  type="number"
                  value={buildingForm.floors}
                  onChange={(e) => setBuildingForm({ ...buildingForm, floors: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Planned Unit Capacity</label>
                <input
                  type="number"
                  value={buildingForm.total_units}
                  onChange={(e) => setBuildingForm({ ...buildingForm, total_units: e.target.value })}
                />
              </div>
            </div>
            <div className="modal-foot">
              <Button type="button" variant="outline" onClick={() => setShowBuildingModal(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={submitting}>
                {submitting ? 'Creating…' : 'Create Building'}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* 7. Modal: Add Payment Plan */}
      {showPlanModal && (
        <Modal title="Create Off-Plan Payment Schedule" size="lg" onClose={() => setShowPlanModal(false)}>
          <form onSubmit={handleCreatePlan}>
            <div className="form-grid mb-16">
              <div className="field">
                <label>Plan Name *</label>
                <input
                  required
                  placeholder="e.g. 20/30/50 Construction Milestone Plan"
                  value={planForm.name}
                  onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Booking Deposit (%)</label>
                <input
                  type="number"
                  value={planForm.deposit_percentage}
                  onChange={(e) => setPlanForm({ ...planForm, deposit_percentage: e.target.value })}
                />
              </div>
              <div className="field">
                <label>During Construction (%)</label>
                <input
                  type="number"
                  value={planForm.construction_percentage}
                  onChange={(e) => setPlanForm({ ...planForm, construction_percentage: e.target.value })}
                />
              </div>
              <div className="field">
                <label>At Handover / Title Deed (%)</label>
                <input
                  type="number"
                  value={planForm.handover_percentage}
                  onChange={(e) => setPlanForm({ ...planForm, handover_percentage: e.target.value })}
                />
              </div>
              <div className="field full">
                <label>Marketing Description</label>
                <input
                  value={planForm.description}
                  onChange={(e) => setPlanForm({ ...planForm, description: e.target.value })}
                />
              </div>
            </div>
            <div className="modal-foot">
              <Button type="button" variant="outline" onClick={() => setShowPlanModal(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={submitting}>
                {submitting ? 'Saving…' : 'Save Payment Plan'}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Confirmation Modal */}
      {confirmModal && (
        <ConfirmModal
          isOpen={Boolean(confirmModal)}
          title={confirmModal.title}
          message={confirmModal.message}
          confirmText={confirmModal.confirmText}
          tone={confirmModal.tone}
          loading={submitting}
          onConfirm={confirmModal.onConfirm}
          onCancel={() => setConfirmModal(null)}
        />
      )}
    </Layout>
  );
}
