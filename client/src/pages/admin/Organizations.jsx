import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Layout from '../../components/Layout.jsx';
import Icon from '../../components/Icon.jsx';
import { Card, CardHead, StatCard, Badge, Button, Modal, ConfirmModal, Avatar, PageLoading } from '../../components/ui.jsx';
import { api } from '../../api.js';
import { money, num } from '../../format.js';
import { useToast } from '../../components/Toast.jsx';

export default function Organizations() {
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const [orgs, setOrgs] = useState([]);
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterAccountType, setFilterAccountType] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Modals state
  const [confirmModal, setConfirmModal] = useState(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedOrg, setSelectedOrg] = useState(null);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showFeatureModal, setShowFeatureModal] = useState(false);
  const [featureOrg, setFeatureOrg] = useState(null);
  const [featureDuration, setFeatureDuration] = useState(30);
  const [featureAmount, setFeatureAmount] = useState('0');
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState(null);

  // New Agency Form
  const [newOrgForm, setNewOrgForm] = useState({
    name: '',
    slug: '',
    email: '',
    phone: '',
    city: '',
    address: '',
    website: '',
    billing_model: 'subscription',
    account_type: 'agency',
    plan_id: 2,
    custom_price: '',
    custom_commission_rate: '',
    max_users: '',
    max_properties: '',
    admin_name: '',
    admin_email: '',
    admin_password: '',
  });

  // Edit Agency Form
  const [editForm, setEditForm] = useState({
    name: '',
    email: '',
    phone: '',
    city: '',
    address: '',
    website: '',
    status: 'active',
    billing_model: 'subscription',
    plan_id: 2,
    custom_price: '',
    custom_commission_rate: '',
    max_users: '',
    max_properties: '',
  });

  const loadData = async () => {
    try {
      setLoading(true);
      const [orgsRes, plansRes] = await Promise.all([
        api.get('/platform/organizations'),
        api.get('/platform/plans')
      ]);
      setOrgs(orgsRes || []);
      setPlans(plansRes || []);
    } catch (err) {
      console.error('Failed to load organizations:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    if (searchParams.get('action') === 'new') {
      setShowCreateModal(true);
    }
  }, []);

  const openDetails = async (org) => {
    try {
      const full = await api.get(`/platform/organizations/${org.id}`);
      setSelectedOrg(full);
      setShowDetailModal(true);
    } catch (err) {
      toast.error('Failed to load agency details: ' + err.message);
    }
  };

  const openEdit = (org) => {
    setEditForm({
      name: org.name,
      email: org.email,
      phone: org.phone || '',
      city: org.city || '',
      address: org.address || '',
      website: org.website || '',
      status: org.status,
      billing_model: org.billing_model,
      account_type: org.account_type || 'agency',
      plan_id: org.plan_id || 2,
      custom_price: org.sub_custom_price || org.custom_price || '',
      custom_commission_rate: org.custom_commission_rate || '',
      max_users: org.max_users || '',
      max_properties: org.max_properties || '',
    });
    setSelectedOrg(org);
    setShowEditModal(true);
    setActionError(null);
  };

  const handleCreateAgency = async (e) => {
    e.preventDefault();
    try {
      if (newOrgForm.admin_password && newOrgForm.admin_password.length < 10) {
        setActionError('Temporary password must be at least 10 characters');
        return;
      }
      setSaving(true);
      setActionError(null);
      const payload = {
        ...newOrgForm,
        plan_id: parseInt(newOrgForm.plan_id, 10),
        custom_price: newOrgForm.custom_price ? parseFloat(newOrgForm.custom_price) : null,
        custom_commission_rate: newOrgForm.custom_commission_rate ? parseFloat(newOrgForm.custom_commission_rate) : null,
        max_users: newOrgForm.max_users ? parseInt(newOrgForm.max_users, 10) : null,
        max_properties: newOrgForm.max_properties ? parseInt(newOrgForm.max_properties, 10) : null,
      };
      await api.post('/platform/organizations', payload);
      setShowCreateModal(false);
      loadData();
      toast.success(`Account "${newOrgForm.name}" created successfully with initial Admin user!`);
    } catch (err) {
      setActionError(err.message || 'Failed to create account');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateAgency = async (e) => {
    e.preventDefault();
    try {
      setSaving(true);
      setActionError(null);
      const payload = {
        ...editForm,
        plan_id: parseInt(editForm.plan_id, 10),
        custom_price: editForm.custom_price ? parseFloat(editForm.custom_price) : null,
        custom_commission_rate: editForm.custom_commission_rate ? parseFloat(editForm.custom_commission_rate) : null,
        max_users: editForm.max_users ? parseInt(editForm.max_users, 10) : null,
        max_properties: editForm.max_properties ? parseInt(editForm.max_properties, 10) : null,
      };
      await api.put(`/platform/organizations/${selectedOrg.id}`, payload);
      setShowEditModal(false);
      toast.success('Agency details updated successfully!');
      loadData();
    } catch (err) {
      setActionError(err.message || 'Failed to update agency');
    } finally {
      setSaving(false);
    }
  };

  const toggleAgencyStatus = (org) => {
    const nextStatus = org.status === 'active' ? 'suspended' : 'active';
    const isSuspending = org.status === 'active';
    setConfirmModal({
      title: isSuspending ? 'Suspend Agency Account' : 'Reactivate Agency Account',
      message: isSuspending
        ? `Are you sure you want to SUSPEND "${org.name}"? Staff members will lose platform access immediately.`
        : `Reactivate "${org.name}" and restore platform access?`,
      confirmText: isSuspending ? 'Suspend Agency' : 'Reactivate Agency',
      tone: isSuspending ? 'danger' : 'primary',
      onConfirm: async () => {
        try {
          await api.put(`/platform/organizations/${org.id}`, { status: nextStatus });
          toast.success(`Agency "${org.name}" has been ${nextStatus === 'active' ? 'reactivated' : 'suspended'}.`);
          setConfirmModal(null);
          loadData();
        } catch (err) {
          toast.error('Failed to change agency status: ' + err.message);
        }
      }
    });
  };

  const handleApproveAgency = (org) => {
    setConfirmModal({
      title: 'Approve Agency Application',
      message: `Approve prospect application for "${org.name}"? This will activate the agency, provision a trial subscription, and enable the administrator login.`,
      confirmText: 'Approve & Activate',
      tone: 'primary',
      onConfirm: async () => {
        try {
          setLoading(true);
          const res = await api.post(`/platform/organizations/${org.id}/approve`);
          toast.success(res.message || `Agency "${org.name}" has been approved and activated!`);
          setConfirmModal(null);
          loadData();
        } catch (err) {
          toast.error('Approval failed: ' + (err.message || 'Unknown error'));
          setLoading(false);
        }
      }
    });
  };

  const openFeatureModal = (org) => {
    setFeatureOrg(org);
    setFeatureDuration(30);
    setFeatureAmount('0');
    setShowFeatureModal(true);
  };

  const handleSaveFeature = async (e) => {
    e.preventDefault();
    if (!featureOrg) return;
    try {
      setSaving(true);
      await api.post('/platform/featured', {
        target_type: 'organization',
        target_id: featureOrg.id,
        duration_days: parseInt(featureDuration, 10),
        amount: parseFloat(featureAmount) || 0,
      });
      setShowFeatureModal(false);
      loadData();
      toast.success(`Featured placement granted for "${featureOrg.name}" (${featureDuration} days)!`);
    } catch (err) {
      toast.error('Failed to grant featured placement: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const filtered = orgs.filter((o) => {
    if (filterStatus !== 'all' && o.status !== filterStatus) return false;
    if (filterAccountType !== 'all' && (o.account_type || 'agency') !== filterAccountType) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return (
        o.name.toLowerCase().includes(q) ||
        o.slug.toLowerCase().includes(q) ||
        (o.city && o.city.toLowerCase().includes(q)) ||
        o.email.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const activeCount = orgs.filter((o) => o.status === 'active').length;
  const trialCount = orgs.filter((o) => o.status === 'trial').length;
  const prospectCount = orgs.filter((o) => o.status === 'prospect').length;
  const suspendedCount = orgs.filter((o) => o.status === 'suspended').length;
  const agencyCount = orgs.filter((o) => (o.account_type || 'agency') === 'agency').length;
  const soloCount = orgs.filter((o) => o.account_type === 'individual').length;

  if (loading) return <PageLoading />;

  return (
    <Layout
      title="Tenant Organizations"
      actions={
        <Button variant="primary" icon="plus" onClick={() => { setActionError(null); setShowCreateModal(true); }}>
          Provision New Agency
        </Button>
      }
    >
      {/* ── Metric Highlights ── */}
      <div className="stat-grid mb-16">
        <StatCard
          icon="building"
          tone="purple"
          label="Total Tenant Agencies"
          value={num(orgs.length)}
          delta={`${activeCount} active`}
          deltaDir="up"
        />
        <StatCard
          icon="checkCircle"
          tone="teal"
          label="Active Brokers"
          value={num(activeCount)}
          delta={`${orgs.length > 0 ? Math.round((activeCount / orgs.length) * 100) : 0}% operational`}
          deltaDir="up"
        />
        <StatCard
          icon="clock"
          tone="orange"
          label="Trial Accounts"
          value={num(trialCount)}
          delta="Evaluation period"
        />
        <StatCard
          icon="alertTriangle"
          tone={suspendedCount > 0 ? 'pink' : 'green'}
          label="Suspended / Inactive"
          value={num(suspendedCount)}
          delta={suspendedCount > 0 ? 'Access revoked' : 'None flagged'}
        />
      </div>

      {/* Pending Prospects Alert Banner */}
      {prospectCount > 0 && (
        <div
          style={{
            background: '#ecfdf5',
            border: '1px solid #a7f3d0',
            padding: '12px 18px',
            borderRadius: 8,
            marginBottom: 16,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 200, flex: 1 }}>
            <Icon name="checkCircle" size={20} style={{ color: '#059669', flexShrink: 0 }} />
            <div>
              <strong style={{ color: '#065f46', fontSize: 14 }}>
                {prospectCount} Agency Application{prospectCount > 1 ? 's' : ''} Pending Review
              </strong>
              <div style={{ color: '#047857', fontSize: 12.5, marginTop: 2 }}>
                Brokerages have applied through the marketplace self-service portal and are awaiting platform approval.
              </div>
            </div>
          </div>
          <button
            className="btn btn-sm"
            style={{ background: '#059669', color: '#fff', border: 'none', fontWeight: 700, whiteSpace: 'nowrap' }}
            onClick={() => setFilterStatus('prospect')}
          >
            Review Applications
          </button>
        </div>
      )}

      {/* ── Search & Filter Controls ── */}
      <div className="filters" style={{ flexWrap: 'wrap', gap: 12 }}>
        <div className="search" style={{ minWidth: 200, flex: 1 }}>
          <Icon name="search" />
          <input
            placeholder="Search agencies by name, slug, city, or email…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div className="tabs" style={{ margin: 0 }}>
          {[
            { id: 'all', label: 'All Account Types', count: orgs.length },
            { id: 'agency', label: 'Agencies / Teams', count: agencyCount },
            { id: 'individual', label: 'Solo Agents', count: soloCount },
          ].map((tab) => (
            <button
              key={tab.id}
              className={filterAccountType === tab.id ? 'active' : ''}
              onClick={() => setFilterAccountType(tab.id)}
            >
              {tab.label}
              <span style={{ marginLeft: 6, opacity: 0.65, fontSize: 11 }}>({tab.count})</span>
            </button>
          ))}
        </div>

        <div className="tabs" style={{ margin: 0 }}>
          {[
            { id: 'all', label: 'All Statuses', count: orgs.length },
            { id: 'active', label: 'Active', count: activeCount },
            { id: 'prospect', label: 'Prospects', count: prospectCount },
            { id: 'trial', label: 'Trial', count: trialCount },
            { id: 'suspended', label: 'Suspended', count: suspendedCount },
          ].map((tab) => (
            <button
              key={tab.id}
              className={filterStatus === tab.id ? 'active' : ''}
              onClick={() => setFilterStatus(tab.id)}
            >
              {tab.label}
              <span style={{ marginLeft: 6, opacity: 0.65, fontSize: 11 }}>({tab.count})</span>
            </button>
          ))}
        </div>
      </div>

      {/* ── Tenant Agencies Master Table ── */}
      <Card>
        <CardHead
          title={`All Brokerages & Accounts (${filtered.length})`}
          sub="Master registry of tenant companies, account tiers, license limits, and current active states"
        />
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Agency / Account</th>
                <th>Account Type</th>
                <th>Location</th>
                <th>Plan Tier</th>
                <th>Pricing / Billing</th>
                <th>Seat Quota</th>
                <th>Listings Quota</th>
                <th>Status</th>
                <th style={{ textAlign: 'right', minWidth: 200 }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: '36px 12px', color: 'var(--muted)' }}>
                    No tenant agencies match your criteria.
                  </td>
                </tr>
              ) : (
                filtered.map((org) => {
                  const effectivePrice = org.sub_custom_price || org.custom_price || org.plan_price || 0;
                  const isFeatured = Boolean(org.featured_until && new Date(org.featured_until) > new Date());
                  return (
                    <tr key={org.id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                          <Avatar name={org.name} size={38} square />
                          <div>
                            <div className="cell-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              {org.name}
                              {org.id === 1 && <Badge status="starter">Flagship</Badge>}
                              {isFeatured && (
                                <span style={{ fontSize: 10.5, fontWeight: 800, color: '#b45309', background: '#fef3c7', border: '1px solid #fde68a', padding: '1px 6px', borderRadius: 4 }}>
                                  ⭐ FEATURED
                                </span>
                              )}
                            </div>
                            <div className="cell-sub">
                              {org.email} • <span style={{ fontFamily: 'monospace' }}>/{org.slug}</span>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        {org.account_type === 'individual' ? (
                          <span style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            padding: '3px 8px',
                            borderRadius: 6,
                            background: '#eff6ff',
                            color: '#1d4ed8',
                            fontSize: 12,
                            fontWeight: 700,
                            border: '1px solid #bfdbfe'
                          }}>
                            <Icon name="user" size={12} /> Solo Agent
                          </span>
                        ) : (
                          <span style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            padding: '3px 8px',
                            borderRadius: 6,
                            background: '#f5f3ff',
                            color: '#6d28d9',
                            fontSize: 12,
                            fontWeight: 700,
                            border: '1px solid #ddd6fe'
                          }}>
                            <Icon name="users" size={12} /> Team / Agency
                          </span>
                        )}
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{org.city || '—'}</div>
                        {org.address && <div className="cell-sub">{org.address}</div>}
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontWeight: 700 }}>{org.plan_name || 'Free'}</span>
                          <span style={{ fontSize: 11, color: 'var(--muted)', textTransform: 'capitalize' }}>
                            ({org.sub_billing_interval || 'monthly'})
                          </span>
                        </div>
                        <div className="cell-sub">
                          Tier: <strong style={{ color: 'var(--ink)' }}>{org.plan_code || 'standard'}</strong>
                        </div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 800, color: 'var(--purple)' }}>
                          {money(effectivePrice)}
                          <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)' }}>/mo</span>
                        </div>
                        {org.custom_commission_rate > 0 && (
                          <div className="cell-sub">+{org.custom_commission_rate}% deal split</div>
                        )}
                      </td>
                      <td>
                        <div style={{ fontWeight: 700 }}>
                          {org.users_count || 0}
                          <span style={{ color: 'var(--muted)', fontWeight: 500, fontSize: 12 }}>
                            {' '}/ {org.max_users || 25}
                          </span>
                        </div>
                        <div className="cell-sub">users enrolled</div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 700 }}>
                          {org.properties_count || 0}
                          <span style={{ color: 'var(--muted)', fontWeight: 500, fontSize: 12 }}>
                            {' '}/ {org.max_properties || 100}
                          </span>
                        </div>
                        <div className="cell-sub">properties</div>
                      </td>
                      <td>
                        {org.status === 'prospect' ? (
                          <Badge status="orange">Application</Badge>
                        ) : (
                          <Badge status={org.status} />
                        )}
                      </td>
                      <td style={{ textAlign: 'right', minWidth: 200 }}>
                        <div className="tbl-actions" style={{ justifyContent: 'flex-end' }}>
                          {org.status === 'prospect' ? (
                            <button
                              className="btn sm"
                              style={{
                                background: '#10b981',
                                color: '#ffffff',
                                border: 'none',
                                fontWeight: 700,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                padding: '5px 12px',
                                fontSize: 12,
                                boxShadow: '0 0 10px rgba(16, 185, 129, 0.4)',
                                cursor: 'pointer',
                              }}
                              onClick={() => handleApproveAgency(org)}
                              title="Approve prospect application and activate agency"
                            >
                              <Icon name="check" size={13} /> Approve
                            </button>
                          ) : (
                            <button
                              className="btn sm"
                              style={{
                                background: isFeatured ? '#fef3c7' : '#f8fafc',
                                color: isFeatured ? '#b45309' : 'var(--ink)',
                                border: isFeatured ? '1px solid #fde68a' : '1px solid #e2e8f0',
                                fontWeight: isFeatured ? 700 : 600,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                padding: '5px 9px',
                                fontSize: 11.5,
                                cursor: 'pointer',
                              }}
                              onClick={() => openFeatureModal(org)}
                              title={isFeatured ? `Featured boost until ${new Date(org.featured_until).toLocaleDateString()}` : 'Grant Featured Placement Boost'}
                            >
                              <Icon name="star" size={12} style={{ color: isFeatured ? '#eab308' : '#94a3b8' }} />
                              <span>{isFeatured ? 'Featured' : 'Feature'}</span>
                            </button>
                          )}
                          <button
                            className="btn ghost sm btn-icon"
                            onClick={() => openDetails(org)}
                            title="Inspect Agency 360°"
                          >
                            <Icon name="eye" size={14} />
                          </button>
                          <button
                            className="btn ghost sm btn-icon"
                            onClick={() => openEdit(org)}
                            title="Edit Plan & Limits"
                          >
                            <Icon name="edit" size={14} />
                          </button>
                          {org.id !== 1 && org.status !== 'prospect' && (
                            <button
                              className={`btn sm ${org.status === 'active' ? 'danger' : 'outline'}`}
                              onClick={() => toggleAgencyStatus(org)}
                              title={org.status === 'active' ? 'Suspend Agency' : 'Reactivate Agency'}
                              style={{ padding: '5px 10px', fontSize: 11.5 }}
                            >
                              {org.status === 'active' ? 'Suspend' : 'Activate'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* ── Modal: Provision New Agency ── */}
      {showCreateModal && (
        <Modal title="Provision New Tenant Agency" size="lg" onClose={() => setShowCreateModal(false)}>
          <form onSubmit={handleCreateAgency}>
            {actionError && (
              <div style={{ marginBottom: 16, padding: '10px 14px', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 10, color: '#991b1b', fontSize: 13, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Icon name="alertTriangle" size={16} />
                <span>{actionError}</span>
              </div>
            )}

            <div className="form-section-title">
              1. Account Classification & Profile
            </div>
            <div className="form-grid mb-16">
              <div className="field">
                <label>Account Type *</label>
                <select
                  value={newOrgForm.account_type}
                  onChange={(e) => {
                    const type = e.target.value;
                    const soloPlan = plans.find((p) => p.code === 'solo' || p.audience === 'individual');
                    const agencyPlan = plans.find((p) => p.audience === 'agency' || p.audience === 'both');
                    setNewOrgForm({
                      ...newOrgForm,
                      account_type: type,
                      plan_id: type === 'individual' && soloPlan ? soloPlan.id : (agencyPlan ? agencyPlan.id : newOrgForm.plan_id),
                    });
                  }}
                >
                  <option value="agency">Team / Agency (Can invite agents & staff)</option>
                  <option value="individual">Solo Agent (Independent, 1 user only)</option>
                </select>
              </div>
              <div className="field">
                <label>Agency / Business Name *</label>
                <input
                  required
                  placeholder="e.g. Pacific Coast Luxury Realty"
                  value={newOrgForm.name}
                  onChange={(e) => setNewOrgForm({ ...newOrgForm, name: e.target.value })}
                />
              </div>
              <div className="field">
                <label>URL Slug (identifier)</label>
                <input
                  placeholder="auto-generated from name if blank"
                  value={newOrgForm.slug}
                  onChange={(e) => setNewOrgForm({ ...newOrgForm, slug: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Official Email *</label>
                <input
                  type="email"
                  required
                  placeholder="brokerage@agency.com"
                  value={newOrgForm.email}
                  onChange={(e) => setNewOrgForm({ ...newOrgForm, email: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Phone Number</label>
                <input
                  placeholder="+1 (310) 555-0199"
                  value={newOrgForm.phone}
                  onChange={(e) => setNewOrgForm({ ...newOrgForm, phone: e.target.value })}
                />
              </div>
              <div className="field">
                <label>City, State / Region</label>
                <input
                  placeholder="e.g. Newport Beach, CA"
                  value={newOrgForm.city}
                  onChange={(e) => setNewOrgForm({ ...newOrgForm, city: e.target.value })}
                />
              </div>
              <div className="field full">
                <label>Office Address</label>
                <input
                  placeholder="100 Ocean Blvd, Suite 400"
                  value={newOrgForm.address}
                  onChange={(e) => setNewOrgForm({ ...newOrgForm, address: e.target.value })}
                />
              </div>
            </div>

            <div className="form-section-title">
              2. Subscription Tier & Quota Limits
            </div>
            <div className="form-grid mb-16">
              <div className="field">
                <label>Assigned Plan Tier</label>
                <select
                  value={newOrgForm.plan_id}
                  onChange={(e) => setNewOrgForm({ ...newOrgForm, plan_id: e.target.value })}
                >
                  {plans
                    .filter((p) => !p.audience || p.audience === 'both' || p.audience === newOrgForm.account_type)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({money(p.price_monthly)}/mo) — {p.max_users} users, {p.max_properties} listings
                      </option>
                    ))}
                </select>
              </div>
              <div className="field">
                <label>Billing Model</label>
                <select
                  value={newOrgForm.billing_model}
                  onChange={(e) => setNewOrgForm({ ...newOrgForm, billing_model: e.target.value })}
                >
                  <option value="subscription">Fixed Subscription Fee</option>
                  <option value="commission">Commission Split / Revenue Share</option>
                  <option value="hybrid">Hybrid (Base Subscription + Commission %)</option>
                  <option value="custom">Custom Partner Agreement</option>
                </select>
              </div>
              <div className="field">
                <label>Custom Monthly Price ($/mo override)</label>
                <input
                  type="number"
                  step="0.01"
                  placeholder="Leave empty for plan default"
                  value={newOrgForm.custom_price}
                  onChange={(e) => setNewOrgForm({ ...newOrgForm, custom_price: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Custom Deal Commission Rate (%)</label>
                <input
                  type="number"
                  step="0.05"
                  placeholder="e.g. 0.50% of closed sales"
                  value={newOrgForm.custom_commission_rate}
                  onChange={(e) => setNewOrgForm({ ...newOrgForm, custom_commission_rate: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Max User Seats (override)</label>
                <input
                  type="number"
                  placeholder="Default according to plan"
                  value={newOrgForm.max_users}
                  onChange={(e) => setNewOrgForm({ ...newOrgForm, max_users: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Max Property Listings (override)</label>
                <input
                  type="number"
                  placeholder="Default according to plan"
                  value={newOrgForm.max_properties}
                  onChange={(e) => setNewOrgForm({ ...newOrgForm, max_properties: e.target.value })}
                />
              </div>
            </div>

            <div className="form-section-title">
              3. Initial Principal Admin Account
            </div>
            <div className="form-grid mb-16">
              <div className="field">
                <label>Admin Full Name</label>
                <input
                  placeholder="e.g. Victoria Sterling"
                  value={newOrgForm.admin_name}
                  onChange={(e) => setNewOrgForm({ ...newOrgForm, admin_name: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Admin Email *</label>
                <input
                  type="email"
                  required
                  placeholder="admin@agency.com"
                  value={newOrgForm.admin_email}
                  onChange={(e) => setNewOrgForm({ ...newOrgForm, admin_email: e.target.value })}
                />
              </div>
              <div className="field full">
                <label>Temporary Password *</label>
                <input
                  type="password"
                  required
                  placeholder="Secure login password (min 10 characters)"
                  value={newOrgForm.admin_password}
                  onChange={(e) => setNewOrgForm({ ...newOrgForm, admin_password: e.target.value })}
                />
              </div>
            </div>

            <div className="modal-foot">
              <Button type="button" variant="outline" onClick={() => setShowCreateModal(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={saving}>
                {saving ? 'Provisioning…' : 'Provision Agency & Admin'}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* ── Modal: Edit Agency Configuration ── */}
      {showEditModal && selectedOrg && (
        <Modal title={`Configure: ${selectedOrg.name}`} size="lg" onClose={() => setShowEditModal(false)}>
          <form onSubmit={handleUpdateAgency}>
            {actionError && (
              <div style={{ marginBottom: 16, padding: '10px 14px', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 10, color: '#991b1b', fontSize: 13, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Icon name="alertTriangle" size={16} />
                <span>{actionError}</span>
              </div>
            )}

            <div className="form-section-title">
              1. Organization Identity & Status
            </div>
            <div className="form-grid mb-16">
              <div className="field">
                <label>Account Type</label>
                <select
                  value={editForm.account_type || 'agency'}
                  onChange={(e) => setEditForm({ ...editForm, account_type: e.target.value })}
                >
                  <option value="agency">Team / Agency</option>
                  <option value="individual">Solo Agent (Independent)</option>
                </select>
              </div>
              <div className="field">
                <label>Agency Name</label>
                <input
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Account Status</label>
                <select
                  value={editForm.status}
                  onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                >
                  <option value="active">Active (Operational)</option>
                  <option value="trial">Trial Evaluation</option>
                  <option value="suspended">Suspended (Access Revoked)</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
            </div>

            <div className="form-section-title">
              2. Plan, Billing & Limit Overrides
            </div>
            <div className="form-grid mb-16">
              <div className="field">
                <label>Assigned Plan Tier</label>
                <select
                  value={editForm.plan_id}
                  onChange={(e) => setEditForm({ ...editForm, plan_id: e.target.value })}
                >
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({money(p.price_monthly)}/mo)
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Billing Model</label>
                <select
                  value={editForm.billing_model}
                  onChange={(e) => setEditForm({ ...editForm, billing_model: e.target.value })}
                >
                  <option value="subscription">Fixed Subscription</option>
                  <option value="commission">Commission-Based</option>
                  <option value="hybrid">Hybrid (Base + Commission)</option>
                  <option value="custom">Custom Partner Agreement</option>
                </select>
              </div>
              <div className="field">
                <label>Custom Monthly Price ($/mo override)</label>
                <input
                  type="number"
                  step="0.01"
                  placeholder="Default plan price"
                  value={editForm.custom_price}
                  onChange={(e) => setEditForm({ ...editForm, custom_price: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Custom Commission Cut (%)</label>
                <input
                  type="number"
                  step="0.05"
                  placeholder="e.g. 0.50%"
                  value={editForm.custom_commission_rate}
                  onChange={(e) => setEditForm({ ...editForm, custom_commission_rate: e.target.value })}
                />
              </div>
              <div className="field">
                <label>User Seat Limit Override</label>
                <input
                  type="number"
                  placeholder="Leave empty for plan default"
                  value={editForm.max_users}
                  onChange={(e) => setEditForm({ ...editForm, max_users: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Property Listings Limit Override</label>
                <input
                  type="number"
                  placeholder="Leave empty for plan default"
                  value={editForm.max_properties}
                  onChange={(e) => setEditForm({ ...editForm, max_properties: e.target.value })}
                />
              </div>
            </div>

            <div className="modal-foot">
              <Button type="button" variant="outline" onClick={() => setShowEditModal(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={saving}>
                {saving ? 'Saving…' : 'Save Changes'}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* ── Modal: Agency 360° Inspection ── */}
      {showDetailModal && selectedOrg && (
        <Modal title={`Agency 360° • ${selectedOrg.organization?.name}`} size="lg" onClose={() => setShowDetailModal(false)}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
            {selectedOrg.organization?.account_type === 'individual' ? (
              <span style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '3px 8px',
                borderRadius: 6,
                background: '#eff6ff',
                color: '#1d4ed8',
                border: '1px solid #bfdbfe',
                fontSize: 12,
                fontWeight: 700
              }}>
                <Icon name="user" size={13} /> Solo Agent Account
              </span>
            ) : (
              <span style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '3px 8px',
                borderRadius: 6,
                background: '#f8fafc',
                color: '#475569',
                border: '1px solid #e2e8f0',
                fontSize: 12,
                fontWeight: 600
              }}>
                <Icon name="users" size={13} /> Team / Agency Account
              </span>
            )}
            <span style={{ fontSize: 13, color: 'var(--muted)' }}>
              Plan: <strong>{selectedOrg.organization?.plan_name || 'Standard'}</strong>
            </span>
          </div>

          {/* Quick Metrics */}
          <div className="admin-modal-stats-grid">
            <div className="stat" style={{ padding: '12px 14px' }}>
              <div className="label">Listings</div>
              <div className="value" style={{ fontSize: 22, marginTop: 4 }}>
                {num(selectedOrg.stats?.properties_count || 0)}
              </div>
            </div>
            <div className="stat" style={{ padding: '12px 14px' }}>
              <div className="label">Leads</div>
              <div className="value" style={{ fontSize: 22, marginTop: 4 }}>
                {num(selectedOrg.stats?.leads_count || 0)}
              </div>
            </div>
            <div className="stat" style={{ padding: '12px 14px' }}>
              <div className="label">Won Deals</div>
              <div className="value" style={{ fontSize: 20, marginTop: 4, color: '#16a34a' }}>
                {money(selectedOrg.stats?.closed_volume || 0, { compact: true })}
              </div>
            </div>
            <div className="stat" style={{ padding: '12px 14px' }}>
              <div className="label">Commission</div>
              <div className="value" style={{ fontSize: 20, marginTop: 4, color: 'var(--purple)' }}>
                {money(selectedOrg.stats?.closed_commission || 0, { compact: true })}
              </div>
            </div>
          </div>

          {/* Users Table */}
          <div style={{ marginBottom: 20 }}>
            <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--ink)', marginBottom: 8, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span>Brokerage Staff & Users ({selectedOrg.users?.length || 0})</span>
              <span style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 600 }}>Role & Permissions</span>
            </div>
            <div className="table-wrap" style={{ border: '1px solid var(--line)', borderRadius: 12, maxHeight: 260, overflowY: 'auto' }}>
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Member</th>
                    <th>Email Address</th>
                    <th>Role</th>
                    <th>State</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedOrg.users?.map((u) => (
                    <tr key={u.id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <Avatar name={u.name} size={28} />
                          <span style={{ fontWeight: 700 }}>{u.name}</span>
                        </div>
                      </td>
                      <td style={{ color: 'var(--muted)' }}>{u.email}</td>
                      <td>
                        <Badge status="info">{u.role}</Badge>
                      </td>
                      <td>
                        <Badge status={u.active ? 'active' : 'suspended'}>
                          {u.active ? 'Active' : 'Inactive'}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="modal-foot">
            <Button variant="outline" onClick={() => setShowDetailModal(false)}>
              Close
            </Button>
            <Button
              variant="primary"
              icon="edit"
              onClick={() => {
                setShowDetailModal(false);
                openEdit(selectedOrg.organization);
              }}
            >
              Edit Configuration
            </Button>
          </div>
        </Modal>
      )}

      {/* ── Modal: Featured Placement Boost ── */}
      {showFeatureModal && featureOrg && (
        <Modal
          title={`Marketplace Featured Placement • ${featureOrg.name}`}
          size="md"
          onClose={() => setShowFeatureModal(false)}
        >
          <form onSubmit={handleSaveFeature}>
            <div
              style={{
                marginBottom: 18,
                padding: '14px 16px',
                background: '#fefce8',
                border: '1px solid #fef08a',
                borderRadius: 10,
                color: '#854d0e',
                fontSize: 13,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                <Icon name="star" size={16} style={{ color: '#eab308' }} />
                <strong style={{ color: '#713f12' }}>Featured Monetization &amp; Directory Boost</strong>
              </div>
              <div style={{ color: '#a16207', lineHeight: 1.5 }}>
                Boosting this agency pins them to the top of the public <code>/agencies</code> directory with a gold verified badge and highlights their listings across the marketing portal.
              </div>
            </div>

            <div className="form-grid mb-16">
              <div className="field full">
                <label>Agency Name</label>
                <input disabled value={featureOrg.name} style={{ background: '#f1f5f9', fontWeight: 600 }} />
              </div>
              <div className="field">
                <label>Boost Duration *</label>
                <select
                  value={featureDuration}
                  onChange={(e) => setFeatureDuration(e.target.value)}
                >
                  <option value={14}>14 Days ($99)</option>
                  <option value={30}>30 Days / 1 Month ($189)</option>
                  <option value={60}>60 Days / 2 Months ($349)</option>
                  <option value={90}>90 Days / Quarterly ($499)</option>
                  <option value={180}>180 Days / 6 Months ($899)</option>
                </select>
              </div>
              <div className="field">
                <label>Fee Charged ($)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={featureAmount}
                  onChange={(e) => setFeatureAmount(e.target.value)}
                  placeholder="0.00"
                />
              </div>
            </div>

            <div className="modal-foot">
              <Button type="button" variant="outline" onClick={() => setShowFeatureModal(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" icon="star" disabled={saving}>
                {saving ? 'Applying…' : 'Activate Featured Placement'}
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
          loading={loading}
          onConfirm={confirmModal.onConfirm}
          onCancel={() => setConfirmModal(null)}
        />
      )}
    </Layout>
  );
}
