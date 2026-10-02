import { useEffect, useState } from 'react';
import Layout from '../../components/Layout.jsx';
import Icon from '../../components/Icon.jsx';
import { Card, CardHead, StatCard, Badge, Button, Modal, Avatar, PageLoading } from '../../components/ui.jsx';
import { api } from '../../api.js';
import { money, num, dateShort } from '../../format.js';
import { useToast } from '../../components/Toast.jsx';

export default function SubscriptionsPlans() {
  const toast = useToast();
  const [plans, setPlans] = useState([]);
  const [subscriptions, setSubscriptions] = useState([]);
  const [upgradeRequests, setUpgradeRequests] = useState([]);
  const [processingReview, setProcessingReview] = useState(false);
  const [reviewModal, setReviewModal] = useState(null); // { id, action, orgName, planName, notes }
  const [loading, setLoading] = useState(true);

  // Edit/Create Plan modal
  const [showPlanModal, setShowPlanModal] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState(null);
  const [planForm, setPlanForm] = useState({
    name: '',
    code: '',
    description: '',
    price_monthly: 0,
    price_annual: 0,
    max_users: 5,
    max_properties: 50,
    features: '',
    is_active: true
  });
  const [savingPlan, setSavingPlan] = useState(false);

  const loadData = async () => {
    try {
      setLoading(true);
      const [plansRes, subsRes, upgRes] = await Promise.all([
        api.get('/platform/plans'),
        api.get('/platform/subscriptions'),
        api.get('/platform/upgrade-requests').catch(() => ({ requests: [] }))
      ]);
      setPlans(plansRes || []);
      setSubscriptions(subsRes || []);
      setUpgradeRequests(upgRes?.requests || []);
    } catch (err) {
      console.error('Failed to load subscriptions & plans:', err);
    } finally {
      setLoading(false);
    }
  };

  const openReviewModal = (req, action) => {
    setReviewModal({
      id: req.id,
      action,
      orgName: req.organization_name || 'Agency',
      planName: req.requested_plan_name || 'Selected Plan',
      notes: action === 'approved'
        ? 'Approved by platform superadmin'
        : 'Current account criteria do not qualify for requested plan tier.'
    });
  };

  const handleReviewSubmit = async () => {
    if (!reviewModal) return;
    try {
      setProcessingReview(true);
      await api.post(`/platform/upgrade-requests/${reviewModal.id}/review`, {
        action: reviewModal.action,
        admin_notes: reviewModal.notes
      });
      toast.success(`Upgrade request has been ${reviewModal.action}. Agency admin has been notified.`);
      setReviewModal(null);
      await loadData();
    } catch (err) {
      toast.error(`Failed to ${reviewModal.action} upgrade request: ` + (err.message || 'Error'));
    } finally {
      setProcessingReview(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openEditPlan = (p) => {
    setSelectedPlan(p);
    const feats = Array.isArray(p.features)
      ? p.features.join('\n')
      : (typeof p.features === 'string' ? p.features : '');
    setPlanForm({
      name: p.name,
      code: p.code,
      description: p.description || '',
      price_monthly: p.price_monthly || p.base_price || 0,
      price_annual: p.price_annual || (p.price_monthly * 10) || 0,
      max_users: p.max_users || p.user_limit || 5,
      max_properties: p.max_properties || p.property_limit || 50,
      features: feats,
      is_active: p.is_active !== undefined ? p.is_active : p.active
    });
    setShowPlanModal(true);
  };

  const openNewPlan = () => {
    setSelectedPlan(null);
    setPlanForm({
      name: '',
      code: '',
      description: '',
      price_monthly: 99,
      price_annual: 990,
      max_users: 10,
      max_properties: 200,
      features: 'Full CRM Suite\nMulti-agent management\nFinancial reporting\nPriority support',
      is_active: true
    });
    setShowPlanModal(true);
  };

  const handleSavePlan = async (e) => {
    e.preventDefault();
    try {
      setSavingPlan(true);
      const featureList = planForm.features.split('\n').map((s) => s.trim()).filter(Boolean);
      const payload = {
        ...planForm,
        price_monthly: parseFloat(planForm.price_monthly),
        price_annual: parseFloat(planForm.price_annual),
        max_users: parseInt(planForm.max_users, 10),
        max_properties: parseInt(planForm.max_properties, 10),
        features: featureList
      };

      if (selectedPlan) {
        await api.put(`/platform/plans/${selectedPlan.id}`, payload);
      } else {
        await api.post('/platform/plans', payload);
      }

      setShowPlanModal(false);
      toast.success(selectedPlan ? 'Plan tier updated successfully!' : 'New plan tier created successfully!');
      loadData();
    } catch (err) {
      toast.error('Failed to save plan: ' + err.message);
    } finally {
      setSavingPlan(false);
    }
  };

  const totalMRR = subscriptions.reduce((sum, s) => {
    if (s.status === 'active' || s.status === 'trial') {
      return sum + Number(s.custom_price || s.price_monthly || 0);
    }
    return sum;
  }, 0);

  const activeSubsCount = subscriptions.filter((s) => s.status === 'active').length;
  const avgARPU = activeSubsCount > 0 ? totalMRR / activeSubsCount : 0;

  if (loading) return <PageLoading />;

  return (
    <Layout
      title="Plans & Subscription Tiers"
      actions={
        <Button variant="primary" icon="plus" onClick={openNewPlan}>
          Create Plan Tier
        </Button>
      }
    >
      {/* ── Metric Highlights ── */}
      <div className="stat-grid mb-16">
        <StatCard
          icon="layers"
          tone="purple"
          label="Configured Plans"
          value={num(plans.length)}
          delta={`${plans.filter((p) => p.is_active !== false).length} active`}
          deltaDir="up"
        />
        <StatCard
          icon="creditCard"
          tone="teal"
          label="Active Subscriptions"
          value={num(activeSubsCount)}
          delta="Tenants enrolled"
          deltaDir="up"
        />
        <StatCard
          icon="dollar"
          tone="blue"
          label="Subscription MRR"
          value={money(totalMRR)}
          delta={`ARR: ${money(totalMRR * 12, { compact: true })}`}
          deltaDir="up"
        />
        <StatCard
          icon="pieChart"
          tone="orange"
          label="Average Rev / Tenant"
          value={money(avgARPU)}
          delta="Monthly average"
        />
      </div>

      {/* ── Plan Pricing Tiers Grid ── */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: 20, marginBottom: 28 }}>
        {plans.map((plan) => {
          let featList = [];
          if (Array.isArray(plan.features)) featList = plan.features;
          else if (typeof plan.features === 'string') {
            try {
              featList = JSON.parse(plan.features);
            } catch {
              featList = plan.features.split('\n').map((s) => s.trim()).filter(Boolean);
            }
          }

          const isPro = plan.code === 'professional';

          return (
            <div
              key={plan.id}
              className="card"
              style={{
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                padding: '24px 26px',
                position: 'relative',
                borderRadius: 'var(--radius-lg, 16px)',
                border: isPro ? '2px solid var(--purple-2)' : '1px solid var(--line)',
                boxShadow: isPro ? '0 12px 28px -8px rgba(109, 40, 217, 0.18)' : 'var(--shadow)'
              }}
            >
              {isPro && (
                <div
                  style={{
                    position: 'absolute',
                    top: -12,
                    right: 24,
                    background: 'var(--purple)',
                    color: '#fff',
                    fontSize: 11,
                    fontWeight: 800,
                    padding: '3px 12px',
                    borderRadius: 20,
                    letterSpacing: '0.04em',
                    boxShadow: '0 4px 10px rgba(109, 40, 217, 0.3)'
                  }}
                >
                  RECOMMENDED
                </div>
              )}

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: 19, fontWeight: 800, color: 'var(--ink)' }}>
                      {plan.name}
                    </h3>
                    <div style={{ fontSize: 11, color: 'var(--muted)', fontFamily: 'monospace', marginTop: 2 }}>
                      code: {plan.code}
                    </div>
                  </div>
                  <Badge status={plan.is_active ? 'active' : 'subtle'}>
                    {plan.is_active ? 'Active Tier' : 'Archived'}
                  </Badge>
                </div>

                <div style={{ fontSize: 13, color: 'var(--muted)', minHeight: 40, marginTop: 8, lineHeight: 1.4 }}>
                  {plan.description || 'Comprehensive real estate brokerage management tier.'}
                </div>

                {/* Price Display */}
                <div style={{ margin: '18px 0 20px', paddingBottom: 16, borderBottom: '1px solid var(--line)' }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
                    <span style={{ fontSize: 34, fontWeight: 900, color: 'var(--ink)', letterSpacing: '-0.02em' }}>
                      {money(plan.price_monthly || plan.base_price || 0)}
                    </span>
                    <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--muted)' }}>/ month</span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--muted-2)', fontWeight: 600, marginTop: 3 }}>
                    Annual billing: {money(plan.price_annual || (plan.price_monthly * 10))}/yr (Save ~16%)
                  </div>
                </div>

                {/* Resource Allowances */}
                <div style={{ marginBottom: 18 }}>
                  <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--muted)', marginBottom: 10 }}>
                    Resource Quotas
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <div style={{ padding: '10px 12px', background: '#faf9fd', border: '1px solid var(--line)', borderRadius: 10 }}>
                      <div style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}>
                        <Icon name="users" size={12} /> Staff Seats
                      </div>
                      <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--ink)', marginTop: 3 }}>
                        {plan.max_users || plan.user_limit || 5} seats
                      </div>
                    </div>
                    <div style={{ padding: '10px 12px', background: '#faf9fd', border: '1px solid var(--line)', borderRadius: 10 }}>
                      <div style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}>
                        <Icon name="home" size={12} /> Max Listings
                      </div>
                      <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--ink)', marginTop: 3 }}>
                        {plan.max_properties || plan.property_limit || 50} units
                      </div>
                    </div>
                  </div>
                </div>

                {/* Features Checklist */}
                <div>
                  <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--muted)', marginBottom: 10 }}>
                    Features & Capabilities
                  </div>
                  <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                    {featList.map((f, i) => (
                      <li
                        key={i}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 9,
                          fontSize: 12.5,
                          fontWeight: 600,
                          marginBottom: 8,
                          color: 'var(--ink)'
                        }}
                      >
                        <span style={{ color: '#16a34a', display: 'flex', alignItems: 'center' }}>
                          <Icon name="checkCircle" size={14} />
                        </span>
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Card Footer */}
              <div
                style={{
                  borderTop: '1px solid var(--line)',
                  paddingTop: 16,
                  marginTop: 20,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center'
                }}
              >
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                  <strong style={{ color: 'var(--ink)' }}>{plan.active_subscriptions || 0}</strong> agencies on tier
                </div>
                <Button variant="outline" size="sm" icon="edit" onClick={() => openEditPlan(plan)}>
                  Edit Tier
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      {/* ── Plan Upgrade Requests ── */}
      <Card style={{ marginBottom: 28 }}>
        <CardHead
          title={
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span>Plan Upgrade Requests</span>
              {upgradeRequests.filter((r) => r.status === 'pending').length > 0 && (
                <span
                  style={{
                    background: '#ef4444',
                    color: '#fff',
                    fontSize: 11,
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: 999
                  }}
                >
                  {upgradeRequests.filter((r) => r.status === 'pending').length} Pending
                </span>
              )}
            </div>
          }
          sub="Requests from agency administrators seeking subscription tier upgrades and seat expansion"
        />
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Agency Workspace</th>
                <th>Requested By</th>
                <th>Current Plan</th>
                <th>Requested Plan</th>
                <th>Agency Notes</th>
                <th>Submitted</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {upgradeRequests.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '32px 12px', color: 'var(--muted)' }}>
                    No upgrade requests recorded.
                  </td>
                </tr>
              ) : (
                upgradeRequests.map((req) => (
                  <tr key={req.id}>
                    <td>
                      <div>
                        <strong>{req.tenant_name || `Tenant #${req.tenant_id}`}</strong>
                        <div style={{ fontSize: 11, color: 'var(--muted)' }}>ID: {req.tenant_id}</div>
                      </div>
                    </td>
                    <td>
                      <div>
                        <div>{req.requester_name || 'Admin'}</div>
                        <div style={{ fontSize: 11, color: 'var(--muted)' }}>{req.requester_email}</div>
                      </div>
                    </td>
                    <td>
                      <span style={{ fontWeight: 600 }}>{req.current_plan_name || 'None'}</span>
                    </td>
                    <td>
                      <span style={{ fontWeight: 700, color: 'var(--brand)' }}>{req.requested_plan_name}</span>
                      <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                        {money(req.requested_plan_price)}/mo
                      </div>
                    </td>
                    <td style={{ maxWidth: 220, fontSize: 12, color: req.notes ? 'var(--text)' : 'var(--muted)' }}>
                      {req.notes || '—'}
                      {req.admin_notes && (
                        <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
                          <em>Admin: {req.admin_notes}</em>
                        </div>
                      )}
                    </td>
                    <td style={{ fontSize: 12 }}>
                      {dateShort(req.created_at)}
                    </td>
                    <td>
                      <Badge
                        status={
                          req.status === 'approved' ? 'active' :
                          req.status === 'rejected' ? 'danger' :
                          req.status === 'superseded' ? 'muted' :
                          'warning'
                        }
                      >
                        {req.status.toUpperCase()}
                      </Badge>
                    </td>
                    <td>
                      {req.status === 'pending' ? (
                        <div style={{ display: 'flex', gap: 6 }}>
                          <Button
                            size="sm"
                            variant="primary"
                            disabled={processingReview}
                            onClick={() => openReviewModal(req, 'approved')}
                          >
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={processingReview}
                            onClick={() => openReviewModal(req, 'rejected')}
                          >
                            Reject
                          </Button>
                        </div>
                      ) : (
                        <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                          Reviewed {req.reviewed_at ? dateShort(req.reviewed_at) : ''}
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* ── Active Tenant Subscriptions Master Table ── */}
      <Card>
        <CardHead
          title={`All Tenant Subscriptions (${subscriptions.length})`}
          sub="Live recurring billing engagements, period expirations, and custom contracted rates"
        />
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Subscriber Agency</th>
                <th>Enrolled Tier</th>
                <th>Billing Cadence</th>
                <th>Price Agreement</th>
                <th>Effective Monthly</th>
                <th>Current Period End</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {subscriptions.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '36px 12px', color: 'var(--muted)' }}>
                    No active subscriptions on platform.
                  </td>
                </tr>
              ) : (
                subscriptions.map((sub) => {
                  const effective = sub.custom_price || sub.price_monthly || 0;
                  return (
                    <tr key={sub.id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <Avatar name={sub.organization_name} size={34} square />
                          <div>
                            <div className="cell-title">{sub.organization_name}</div>
                            <div className="cell-sub" style={{ fontFamily: 'monospace' }}>
                              /{sub.organization_slug}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <Badge status={sub.plan_code || 'professional'}>
                          {sub.plan_name}
                        </Badge>
                      </td>
                      <td>
                        <span style={{ textTransform: 'capitalize', fontWeight: 600 }}>
                          {sub.billing_cycle || 'Monthly'}
                        </span>
                      </td>
                      <td>
                        {sub.custom_price ? (
                          <div style={{ color: 'var(--purple)', fontWeight: 700 }}>
                            {money(sub.custom_price)}
                            <span style={{ fontSize: 11, fontWeight: 500, color: 'var(--muted)' }}> (Custom rate)</span>
                          </div>
                        ) : (
                          <span style={{ color: 'var(--muted)', fontWeight: 600 }}>Standard Tier Price</span>
                        )}
                      </td>
                      <td>
                        <div style={{ fontWeight: 800, color: 'var(--ink)' }}>
                          {money(effective)}
                          <span style={{ fontSize: 11, fontWeight: 500, color: 'var(--muted)' }}>/mo</span>
                        </div>
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                          <Icon name="calendar" size={13} style={{ color: 'var(--muted-2)' }} />
                          <span>{sub.current_period_end ? dateShort(sub.current_period_end) : 'Continuous auto-renew'}</span>
                        </div>
                      </td>
                      <td>
                        <Badge status={sub.status} />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* ── Modal: Create/Edit Plan Tier ── */}
      {showPlanModal && (
        <Modal
          title={selectedPlan ? `Configure Plan Tier: ${selectedPlan.name}` : 'Provision New SaaS Plan Tier'}
          size="lg"
          onClose={() => setShowPlanModal(false)}
        >
          <form onSubmit={handleSavePlan}>
            <div className="form-grid mb-16">
              <div className="field">
                <label>Plan Name *</label>
                <input
                  required
                  placeholder="e.g. Enterprise Brokerage"
                  value={planForm.name}
                  onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Identifier Code *</label>
                <input
                  required
                  disabled={Boolean(selectedPlan)}
                  placeholder="e.g. enterprise"
                  value={planForm.code}
                  onChange={(e) => setPlanForm({ ...planForm, code: e.target.value })}
                />
              </div>
              <div className="field full">
                <label>Marketing Description</label>
                <input
                  placeholder="Brief summary of suitable agency sizes and core advantages"
                  value={planForm.description}
                  onChange={(e) => setPlanForm({ ...planForm, description: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Monthly Price ($) *</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={planForm.price_monthly}
                  onChange={(e) => setPlanForm({ ...planForm, price_monthly: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Annual Price ($) *</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={planForm.price_annual}
                  onChange={(e) => setPlanForm({ ...planForm, price_annual: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Max User Seats</label>
                <input
                  type="number"
                  required
                  value={planForm.max_users}
                  onChange={(e) => setPlanForm({ ...planForm, max_users: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Max Property Listings</label>
                <input
                  type="number"
                  required
                  value={planForm.max_properties}
                  onChange={(e) => setPlanForm({ ...planForm, max_properties: e.target.value })}
                />
              </div>
              <div className="field full">
                <label>Included Features (one per line)</label>
                <textarea
                  rows={4}
                  placeholder="Full CRM Access&#10;Unlimited Leads Pipeline&#10;Multi-agent Collaboration&#10;Dedicated Account Manager"
                  value={planForm.features}
                  onChange={(e) => setPlanForm({ ...planForm, features: e.target.value })}
                />
              </div>
            </div>

            <div className="modal-foot">
              <Button type="button" variant="outline" onClick={() => setShowPlanModal(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={savingPlan}>
                {savingPlan ? 'Saving…' : 'Save Plan Tier'}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Plan Upgrade Review Modal */}
      {reviewModal && (
        <Modal
          title={reviewModal.action === 'approved' ? 'Approve Plan Upgrade' : 'Reject Plan Upgrade'}
          onClose={() => !processingReview && setReviewModal(null)}
          size="sm"
          footer={
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, width: '100%' }}>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setReviewModal(null)}
                disabled={processingReview}
              >
                Cancel
              </button>
              <button
                type="button"
                className={`btn ${reviewModal.action === 'approved' ? 'btn-primary primary' : 'danger'}`}
                onClick={handleReviewSubmit}
                disabled={processingReview}
              >
                {processingReview
                  ? 'Processing...'
                  : reviewModal.action === 'approved'
                  ? 'Confirm & Activate Plan'
                  : 'Confirm Rejection'}
              </button>
            </div>
          }
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--muted, #64748b)', lineHeight: 1.5 }}>
              {reviewModal.action === 'approved'
                ? `You are approving the upgrade request for "${reviewModal.orgName}" to the "${reviewModal.planName}" plan. Their subscription and workspace limits will be updated immediately.`
                : `You are rejecting the upgrade request for "${reviewModal.orgName}". Please provide feedback for the agency admin.`}
            </p>
            <div className="field" style={{ margin: 0 }}>
              <label style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 6, display: 'block' }}>
                {reviewModal.action === 'approved' ? 'Admin Notes (Optional)' : 'Rejection Reason (Required)'}
              </label>
              <textarea
                rows={3}
                value={reviewModal.notes}
                onChange={(e) => setReviewModal((prev) => ({ ...prev, notes: e.target.value }))}
                placeholder={reviewModal.action === 'approved' ? 'e.g. Approved per agreement' : 'e.g. Current account criteria do not qualify'}
                style={{ width: '100%', borderRadius: 8, padding: '10px 12px', fontSize: 13, boxSizing: 'border-box' }}
              />
            </div>
          </div>
        </Modal>
      )}
    </Layout>
  );
}
