import { useEffect, useState } from 'react';
import Layout from '../components/Layout.jsx';
import Icon from '../components/Icon.jsx';
import { Card, Modal, PageLoading, Badge, StatCard } from '../components/ui.jsx';
import { api } from '../api.js';
import { formatCurrency, formatDate, fromNow } from '../format.js';
import { useAuth } from '../auth.jsx';
import { useToast } from '../components/Toast.jsx';
import { useCurrency } from '../context/CurrencyContext.jsx';
import { formatFeature } from '../planFeatures.jsx';

export default function AgencyBilling() {
  const { user, refreshUser } = useAuth();
  const { activeCurrency, rates } = useCurrency();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [upgrading, setUpgrading] = useState(false);
  const [error, setError] = useState(null);
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [selectedTierForUpgrade, setSelectedTierForUpgrade] = useState(null);
  const [pendingUpgradeRequest, setPendingUpgradeRequest] = useState(null);
  const [upgradeNotes, setUpgradeNotes] = useState('');
  const [manualSelectedPlanId, setManualSelectedPlanId] = useState('');
  const [customSeatsNeeded, setCustomSeatsNeeded] = useState('');
  const [customListingsNeeded, setCustomListingsNeeded] = useState('');

  const loadBilling = async () => {
    try {
      setLoading(true);
      const [res, upgRes] = await Promise.all([
        api.get('/tenant/billing'),
        api.get('/tenant/upgrade-request').catch(() => null)
      ]);
      setData(res);
      setPendingUpgradeRequest(upgRes?.request || null);
      setError(null);
    } catch (err) {
      setError(err.message || 'Failed to load agency billing details');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBilling();

    const handleSubUpdated = () => {
      loadBilling();
      refreshUser?.();
    };

    window.addEventListener('subscription_updated', handleSubUpdated);
    window.addEventListener('focus', loadBilling);

    return () => {
      window.removeEventListener('subscription_updated', handleSubUpdated);
      window.removeEventListener('focus', loadBilling);
    };
  }, []);

  if (loading) return <PageLoading />;

  const org = data?.organization || {};
  const sub = data?.subscription || {};
  const usage = data?.usage || {};
  const plans = data?.availablePlans || [];
  const invoices = data?.invoices || [];

  const isIndividual = org.account_type === 'individual' || user?.organization_account_type === 'individual';
  const isNearUserLimit = (usage.users_percentage || 0) >= 80;
  const isNearPropLimit = (usage.properties_percentage || 0) >= 80;

  // Calculate urgency for subscription renewal
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const periodEndDate = sub.current_period_end ? new Date(sub.current_period_end) : null;
  if (periodEndDate) periodEndDate.setHours(0, 0, 0, 0);
  const daysUntilEnd = periodEndDate ? Math.round((periodEndDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)) : null;

  const isExpiredOrPastDue = sub.status === 'past_due' || org.status === 'past_due' || (daysUntilEnd !== null && daysUntilEnd < 0);
  const isUrgentRenewal = !isExpiredOrPastDue && daysUntilEnd !== null && daysUntilEnd <= 7;

  return (
    <Layout
      title="Agency Subscription & Billing"
      actions={
        <button className="btn btn-outline" onClick={loadBilling}>
          <Icon name="activity" size={16} /> Refresh
        </button>
      }
    >
      {error && (
        <div className="alert alert-danger" style={{ marginBottom: 20 }}>
          <Icon name="shield" size={18} /> {error}
        </div>
      )}

      {/* Pending Upgrade Request Banner - only display if request is pending and agency is NOT already on requested plan */}
      {pendingUpgradeRequest &&
       pendingUpgradeRequest.status === 'pending' &&
       pendingUpgradeRequest.requested_plan_id !== sub.plan_id && (
        <div
          style={{
            background: '#eff6ff',
            border: '1px solid #bfdbfe',
            padding: '14px 18px',
            borderRadius: 8,
            marginBottom: 20,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Icon name="clock" size={20} style={{ color: '#2563eb' }} />
            <div>
              <strong style={{ color: '#1e40af', fontSize: 14 }}>
                Pending Upgrade Request
              </strong>
              <div style={{ color: '#1e3a8a', fontSize: 13, marginTop: 2 }}>
                You have requested an upgrade to <strong>{pendingUpgradeRequest.requested_plan_name}</strong> on {formatDate(pendingUpgradeRequest.created_at)}. Platform Super Admin has been notified and is reviewing your request.
              </div>
            </div>
          </div>
          <Badge status="pending">Under Review</Badge>
        </div>
      )}

      {/* Quota Warnings if high */}
      {(isNearUserLimit || isNearPropLimit) && (
        <div
          style={{
            background: '#fffbeb',
            border: '1px solid #fde68a',
            padding: '14px 18px',
            borderRadius: 8,
            marginBottom: 20,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Icon name="shield" size={20} style={{ color: '#b45309' }} />
            <div>
              <strong style={{ color: '#92400e', fontSize: 14 }}>Subscription Quota Alert</strong>
              <div style={{ color: '#78350f', fontSize: 13, marginTop: 2 }}>
                {isNearUserLimit && `You are using ${usage.current_users} of ${usage.max_users} user seats (${usage.users_percentage}%). `}
                {isNearPropLimit && `You have listed ${usage.current_properties} of ${usage.max_properties} properties (${usage.properties_percentage}%). `}
                Consider upgrading your plan tier to unlock additional capacity.
              </div>
            </div>
          </div>
          <button
            className="btn btn-sm btn-primary"
            onClick={() => {
              setSelectedTierForUpgrade(null);
              setShowUpgradeModal(true);
            }}
          >
            Upgrade Plan
          </button>
        </div>
      )}

      {/* Subscription Expiry / Overdue Banner */}
      {isExpiredOrPastDue && (
        <div
          style={{
            background: '#fef2f2',
            border: '1px solid #fecaca',
            padding: '16px 20px',
            borderRadius: 8,
            marginBottom: 20,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 14
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Icon name="shield" size={24} style={{ color: '#dc2626', flexShrink: 0 }} />
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                <strong style={{ color: '#991b1b', fontSize: 15 }}>Payment Overdue — Renew Now</strong>
                <Badge status="overdue">Overdue</Badge>
              </div>
              <div style={{ color: '#7f1d1d', fontSize: 13 }}>
                Your {sub.plan_name || 'CRM'} subscription expired on {formatDate(sub.current_period_end)}. Workspace is currently in read-only / grace period. Settle your payment now to avoid service interruption or account suspension.
              </div>
            </div>
          </div>
          <button
            className="btn btn-sm btn-danger"
            onClick={() => {
              setSelectedTierForUpgrade(null);
              setShowUpgradeModal(true);
            }}
          >
            Settle Payment
          </button>
        </div>
      )}

      {/* Subscription Upcoming Renewal Banner (within 7 days) */}
      {isUrgentRenewal && (
        <div
          style={{
            background: '#fffbeb',
            border: '1px solid #fde68a',
            padding: '16px 20px',
            borderRadius: 8,
            marginBottom: 20,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 14
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Icon name="clock" size={24} style={{ color: '#d97706', flexShrink: 0 }} />
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                <strong style={{ color: '#92400e', fontSize: 15 }}>
                  {daysUntilEnd === 0
                    ? 'Subscription Renews Today'
                    : daysUntilEnd === 1
                    ? 'Subscription Renews Tomorrow'
                    : `Subscription Renews in ${daysUntilEnd} Days`}
                </strong>
                <Badge status="warning">
                  {daysUntilEnd === 0 ? 'Today' : `${daysUntilEnd} days left`}
                </Badge>
              </div>
              <div style={{ color: '#78350f', fontSize: 13 }}>
                Your {sub.plan_name || 'Standard'} plan is scheduled to renew on {formatDate(sub.current_period_end)}. Please ensure your payment method has sufficient funds.
              </div>
            </div>
          </div>
          <button
            className="btn btn-sm btn-primary"
            onClick={() => {
              setSelectedTierForUpgrade(null);
              setShowUpgradeModal(true);
            }}
          >
            Manage Payment
          </button>
        </div>
      )}

      {/* Status Indicators via StatCard when renewal is upcoming or past due */}
      {(isExpiredOrPastDue || isUrgentRenewal) && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: 16, marginBottom: 24 }}>
          <StatCard
            icon="calendar"
            tone={isExpiredOrPastDue ? 'red' : 'amber'}
            label={isExpiredOrPastDue ? 'Subscription Status' : 'Days Until Renewal'}
            value={isExpiredOrPastDue ? 'OVERDUE' : `${daysUntilEnd} Day${daysUntilEnd === 1 ? '' : 's'}`}
            delta={isExpiredOrPastDue ? 'Action Required' : formatDate(sub.current_period_end)}
            deltaDir={isExpiredOrPastDue ? 'down' : 'up'}
          />
          <StatCard
            icon="credit-card"
            tone="purple"
            label="Renewal Amount"
            value={
              sub.plan_code === 'custom' && !sub.custom_price
                ? 'Custom Quote'
                : formatCurrency(sub.custom_price || sub.price_monthly || 0, { fromCurrency: 'USD' })
            }
            delta={sub.billing_cycle || 'monthly'}
          />
          <StatCard
            icon="shield"
            tone={isExpiredOrPastDue ? 'red' : 'green'}
            label="Workspace Standing"
            value={isExpiredOrPastDue ? 'Grace Period Active' : 'Good Standing'}
            delta={isExpiredOrPastDue ? 'Suspension Risk' : 'Full Access'}
            deltaDir={isExpiredOrPastDue ? 'down' : 'up'}
          />
        </div>
      )}

      {/* Current Plan Overview & Usage Grid */}
      <div className="responsive-two-col" style={{ marginBottom: 24 }}>
        {/* Current Plan Card */}
        <Card style={{ padding: 24, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 800,
                    textTransform: 'uppercase',
                    letterSpacing: 1,
                    color: 'var(--brand)',
                    display: 'inline-block',
                    marginBottom: 6
                  }}
                >
                  CURRENT ACTIVE PLAN
                </span>
                <h2 style={{ fontSize: 24, margin: 0, fontWeight: 800 }}>
                  {sub.plan_name || 'Standard Tier'}
                </h2>
                <div style={{ color: 'var(--muted)', fontSize: 13, marginTop: 4 }}>
                  {sub.plan_description || 'Real estate management and CRM suite'}
                </div>
              </div>

              {isExpiredOrPastDue ? (
                <Badge status="overdue">Past Due</Badge>
              ) : isUrgentRenewal ? (
                <Badge status="warning">Expiring Soon</Badge>
              ) : (
                <Badge status={sub.status || 'active'}>{sub.status || 'Active'}</Badge>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 20 }}>
              <span style={{ fontSize: 30, fontWeight: 800, color: 'var(--text)' }}>
                {sub.plan_code === 'custom' && !sub.custom_price
                  ? 'Custom Negotiated Rate'
                  : formatCurrency(sub.custom_price || sub.price_monthly || 0, { fromCurrency: 'USD' })}
              </span>
              {sub.plan_code !== 'custom' && (
                <span style={{ color: 'var(--muted)', fontSize: 14 }}>
                  / {sub.billing_cycle || 'month'}
                </span>
              )}
            </div>

            <div style={{ marginTop: 16, paddingTop: 16, borderTop: '1px solid var(--border)', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 140px), 1fr))', gap: 14, fontSize: 13 }}>
              <div>
                <div style={{ color: 'var(--muted)', fontSize: 11, textTransform: 'uppercase', fontWeight: 600 }}>Billing Model</div>
                <div style={{ fontWeight: 600, marginTop: 2, textTransform: 'capitalize' }}>
                  {org.billing_model || 'Subscription'}
                  {org.billing_model === 'commission' && ` (${org.custom_commission_rate || 1}% rate)`}
                  {org.billing_model === 'hybrid' && ` ($${org.custom_price}/mo + ${org.custom_commission_rate || 0.5}%)`}
                </div>
              </div>

              <div>
                <div style={{ color: 'var(--muted)', fontSize: 11, textTransform: 'uppercase', fontWeight: 600 }}>Next Billing Date</div>
                <div style={{ fontWeight: 600, marginTop: 4, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span>{sub.current_period_end ? formatDate(sub.current_period_end) : 'Auto-renewing'}</span>
                  {isExpiredOrPastDue && <Badge status="overdue">Payment Overdue</Badge>}
                  {isUrgentRenewal && (
                    <Badge status="warning">
                      {daysUntilEnd === 0 ? 'Due Today' : daysUntilEnd === 1 ? 'Due Tomorrow' : `Renews in ${daysUntilEnd}d`}
                    </Badge>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div style={{ marginTop: 24, display: 'flex', gap: 10 }}>
            <button
              className="btn btn-primary"
              onClick={() => {
                setSelectedTierForUpgrade(null);
                setShowUpgradeModal(true);
              }}
            >
              <Icon name="sparkles" size={16} /> Upgrade / Change Tier
            </button>
          </div>
        </Card>

        {/* Quota & Usage Meter Card */}
        <Card style={{ padding: 24 }}>
          <h3 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 18px 0' }}>Plan Usage & Limits</h3>

          {/* User Seats Meter */}
          <div style={{ marginBottom: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
              <span style={{ fontWeight: 600 }}>Staff & Agent Seats</span>
              <span>
                <strong>{usage.current_users || 0}</strong> / {usage.max_users} seats ({usage.users_percentage}%)
              </span>
            </div>
            <div style={{ width: '100%', height: 10, background: 'var(--bg)', borderRadius: 6, overflow: 'hidden' }}>
              <div
                style={{
                  height: '100%',
                  width: `${Math.min(100, usage.users_percentage || 0)}%`,
                  background: isNearUserLimit ? '#dc2626' : 'var(--brand)',
                  borderRadius: 6,
                  transition: 'width 0.4s ease'
                }}
              />
            </div>
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
              {usage.max_users - (usage.current_users || 0)} seat(s) remaining on current plan
            </div>
          </div>

          {/* Property Listings Meter */}
          <div style={{ marginBottom: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
              <span style={{ fontWeight: 600 }}>Property Listings</span>
              <span>
                <strong>{usage.current_properties || 0}</strong> / {usage.max_properties} listings ({usage.properties_percentage}%)
              </span>
            </div>
            <div style={{ width: '100%', height: 10, background: 'var(--bg)', borderRadius: 6, overflow: 'hidden' }}>
              <div
                style={{
                  height: '100%',
                  width: `${Math.min(100, usage.properties_percentage || 0)}%`,
                  background: isNearPropLimit ? '#dc2626' : '#10b981',
                  borderRadius: 6,
                  transition: 'width 0.4s ease'
                }}
              />
            </div>
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
              {usage.max_properties - (usage.current_properties || 0)} listing slots remaining
            </div>
          </div>

          {/* Deals & Volume stats */}
          <div style={{ background: 'var(--bg)', padding: '12px 16px', borderRadius: 8, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 140px), 1fr))', gap: 12 }}>
            <div>
              <div style={{ fontSize: 11, color: 'var(--muted)', textTransform: 'uppercase', fontWeight: 600 }}>Total Closed Deals</div>
              <div style={{ fontSize: 18, fontWeight: 800, marginTop: 2 }}>{usage.total_deals || 0}</div>
            </div>
            <div>
              <div style={{ fontSize: 11, color: 'var(--muted)', textTransform: 'uppercase', fontWeight: 600 }}>Closed Deal Volume</div>
              <div style={{ fontSize: 18, fontWeight: 800, marginTop: 2, color: 'var(--brand)' }}>
                {formatCurrency(usage.total_deal_volume || 0)}
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Available Plans Comparison */}
      <Card style={{ marginBottom: 24, padding: 24 }}>
        <div style={{ marginBottom: 16 }}>
          <h3 style={{ fontSize: 18, fontWeight: 800, margin: 0 }}>
            {isIndividual ? 'Your Solo Plan & Active Subscription' : 'Available Platform Tiers'}
          </h3>
          <p style={{ fontSize: 13, color: 'var(--muted)', margin: '4px 0 0 0' }}>
            {isIndividual
              ? 'Independent agent single-seat workspace with dedicated CRM and marketing portal'
              : 'Scale your real estate operations with expanded team capacity and property quotas'}
          </p>
        </div>

        {/* Live Real-Time FX Rate Engine Banner */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
            background: 'linear-gradient(90deg, #f0fdf4 0%, #eff6ff 100%)',
            border: '1px solid #bbf7d0',
            padding: '12px 18px',
            borderRadius: 12,
            marginBottom: 22,
            fontSize: 13,
            color: '#166534',
            fontWeight: 600
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 24, height: 24, borderRadius: '50%', background: '#dcfce7', color: '#16a34a' }}>
              <Icon name="coins" size={15} />
            </span>
            <span>
              <strong>Real-Time Dynamic Exchange Rate:</strong> All ETB prices are calculated automatically using live market rates (<strong>1 USD = {rates?.ETB || 125.50} ETB</strong>).
            </span>
          </div>
          <span style={{ fontSize: 11.5, fontWeight: 700, background: '#ffffff', color: '#15803d', border: '1px solid #86efac', padding: '2px 10px', borderRadius: 20 }}>
            Live Currency FX Active
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: 20 }}>
          {(isIndividual ? plans.filter(p => p.audience === 'individual' || p.code === 'solo' || p.id === sub.plan_id) : plans).map((p) => {
            const isCurrent = p.id === sub.plan_id;
            const isCustom = p.code === 'custom';
            let featureList = [];
            try {
              featureList = typeof p.features === 'string' ? JSON.parse(p.features) : (p.features || []);
            } catch {
              featureList = [];
            }

            return (
              <div
                key={p.id}
                style={{
                  border: isCurrent
                    ? '2px solid var(--brand)'
                    : isCustom
                    ? '2px solid #0284c7'
                    : '1px solid var(--border)',
                  borderRadius: 12,
                  padding: 22,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  background: isCurrent ? 'var(--bg)' : isCustom ? 'linear-gradient(180deg, #f0f9ff 0%, #ffffff 20%)' : 'var(--surface)',
                  position: 'relative'
                }}
              >
                {isCurrent && (
                  <span
                    style={{
                      position: 'absolute',
                      top: -12,
                      right: 18,
                      background: 'var(--brand)',
                      color: '#fff',
                      fontSize: 10,
                      fontWeight: 800,
                      padding: '3px 10px',
                      borderRadius: 10,
                      textTransform: 'uppercase',
                      letterSpacing: 0.5
                    }}
                  >
                    Your Plan
                  </span>
                )}

                {isCustom && !isCurrent && (
                  <span
                    style={{
                      position: 'absolute',
                      top: -12,
                      right: 18,
                      background: '#0284c7',
                      color: '#fff',
                      fontSize: 10,
                      fontWeight: 800,
                      padding: '3px 10px',
                      borderRadius: 10,
                      textTransform: 'uppercase',
                      letterSpacing: 0.5
                    }}
                  >
                    Negotiable / Enterprise
                  </span>
                )}

                <div>
                  <h4 style={{ fontSize: 18, fontWeight: 800, margin: 0, color: isCustom ? '#0369a1' : 'inherit' }}>{p.name}</h4>
                  <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4, minHeight: 34 }}>
                    {p.description || (isCustom ? 'Tailored enterprise infrastructure based on company requirements & scale.' : 'Complete real estate workspace')}
                  </div>

                  {isCustom ? (
                    <div style={{ margin: '16px 0', minHeight: 46 }}>
                      <div style={{ fontSize: 24, fontWeight: 900, color: '#0369a1' }}>
                        Custom / Negotiable
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2, fontWeight: 500 }}>
                        Tailored pricing &amp; direct consultation
                      </div>
                    </div>
                  ) : (
                    <div style={{ margin: '16px 0', minHeight: 46 }}>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
                        <span style={{ fontSize: 28, fontWeight: 800 }}>
                          {formatCurrency(p.price_monthly, { fromCurrency: 'USD' })}
                        </span>
                        <span style={{ fontSize: 12, color: 'var(--muted)' }}>/mo</span>
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>
                        Annual: {formatCurrency(p.price_annual || (p.price_monthly * 10), { fromCurrency: 'USD' })}/yr • Base ${parseFloat(p.price_monthly).toFixed(0)} USD
                      </div>
                    </div>
                  )}

                  <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14, marginBottom: 16, fontSize: 13 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                      <Icon name="users" size={16} style={{ color: isCustom ? '#0284c7' : 'var(--brand)' }} />
                      <span>
                        <strong>{isCustom ? 'Custom / Tailored' : p.max_users}</strong> {isCustom ? 'Team User Seats' : (p.max_users === 1 ? 'Solo Seat' : 'Team User Seats')}
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                      <Icon name="building" size={16} style={{ color: isCustom ? '#0284c7' : 'var(--brand)' }} />
                      <span>
                        <strong>{isCustom ? 'Custom / Unlimited' : p.max_properties}</strong> Property Listings
                      </span>
                    </div>

                    <div style={{ borderTop: '1px dashed var(--border)', paddingTop: 10, marginTop: 4 }}>
                      <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--muted)', marginBottom: 8 }}>
                        Capabilities Included
                      </div>
                      {featureList.map((feat, idx) => {
                        const meta = formatFeature(feat);
                        return (
                          <div key={idx} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, marginBottom: 8, fontSize: 12.5, lineHeight: 1.4 }}>
                            <span style={{ color: '#16a34a', display: 'flex', alignItems: 'center', marginTop: 2, flexShrink: 0 }}>
                              <Icon name="check" size={13} strokeWidth={2.5} />
                            </span>
                            <div>
                              <div style={{ fontWeight: 700, color: 'var(--text)' }}>{meta.label}</div>
                              {meta.description && (
                                <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 1 }}>{meta.description}</div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div style={{ marginTop: 'auto', paddingTop: 14 }}>
                  {isCurrent ? (
                    <button className="btn btn-outline" style={{ width: '100%' }} disabled>
                      Current Tier
                    </button>
                  ) : isCustom ? (
                    <button
                      className="btn btn-primary"
                      style={{ width: '100%', background: '#0284c7', borderColor: '#0284c7' }}
                      onClick={() => {
                        setSelectedTierForUpgrade(p);
                        setShowUpgradeModal(true);
                      }}
                    >
                      <Icon name="mail" size={15} /> Inquire for Custom Plan
                    </button>
                  ) : (
                    <button
                      className="btn btn-primary"
                      style={{ width: '100%' }}
                      onClick={() => {
                        setSelectedTierForUpgrade(p);
                        setShowUpgradeModal(true);
                      }}
                    >
                      Select {p.name}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Switch to a Team Plan Section for Individual Accounts (Step 5.3 & Step 6) */}
      {isIndividual && (
        <Card style={{ marginBottom: 24, padding: 24, border: '1.5px solid #c7d2fe', background: '#faf5ff' }}>
          <div style={{ marginBottom: 20 }}>
            <div style={{ display: 'inline-block', background: '#ede9fe', color: '#6d28d9', padding: '4px 12px', borderRadius: 999, fontSize: 11, fontWeight: 800, textTransform: 'uppercase', marginBottom: 8 }}>
              Team &amp; Agency Upgrade
            </div>
            <h3 style={{ fontSize: 20, fontWeight: 800, margin: 0, color: '#1e1b4b' }}>
              Switch to a Team / Agency Plan
            </h3>
            <p style={{ fontSize: 13.5, color: '#4b5563', margin: '4px 0 0 0', maxWidth: 650 }}>
              Ready to hire agents, assign team leaders, and build an agency? Upgrading will instantly unlock Team &amp; Roles management while preserving all your existing properties, leads, and deals.
            </p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 250px), 1fr))', gap: 20 }}>
            {plans.filter((p) => p.audience === 'agency' || p.audience === 'both').map((p) => {
              const isCustomTeam = p.code === 'custom';
              return (
                <div
                  key={p.id}
                  style={{
                    border: '1.5px solid #e9d5ff',
                    borderRadius: 12,
                    padding: 22,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    background: '#ffffff',
                  }}
                >
                  <div>
                    <h4 style={{ fontSize: 18, fontWeight: 800, margin: 0, color: isCustomTeam ? '#0284c7' : '#4338ca' }}>{p.name}</h4>
                    <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4, minHeight: 34 }}>
                      {p.description || 'Full team agency plan with multi-seat collaboration'}
                    </div>

                    {isCustomTeam ? (
                      <div style={{ margin: '16px 0', minHeight: 46 }}>
                        <div style={{ fontSize: 22, fontWeight: 900, color: '#0369a1' }}>
                          Custom / Negotiable
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>
                          Tailored team quotas &amp; custom contract
                        </div>
                      </div>
                    ) : (
                      <div style={{ margin: '16px 0', minHeight: 46 }}>
                        <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
                          <span style={{ fontSize: 28, fontWeight: 800, color: '#1e1b4b' }}>
                            {formatCurrency(p.price_monthly, { fromCurrency: 'USD' })}
                          </span>
                          <span style={{ fontSize: 12, color: 'var(--muted)' }}>/mo</span>
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>
                          Annual: {formatCurrency(p.price_annual || (p.price_monthly * 10), { fromCurrency: 'USD' })}/yr • Base ${parseFloat(p.price_monthly).toFixed(0)} USD
                        </div>
                      </div>
                    )}

                    <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14, marginBottom: 16, fontSize: 13 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                        <Icon name="users" size={16} style={{ color: '#7c3aed' }} />
                        <span><strong>{isCustomTeam ? 'Custom / Tailored' : p.max_users}</strong> Team User Seats</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                        <Icon name="building" size={16} style={{ color: '#7c3aed' }} />
                        <span><strong>{isCustomTeam ? 'Custom / Unlimited' : p.max_properties}</strong> Property Listings</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                        <Icon name="shield" size={16} style={{ color: '#16a34a' }} />
                        <span>Custom RBAC &amp; Staff Roles</span>
                      </div>
                    </div>
                  </div>

                  <div style={{ marginTop: 'auto', paddingTop: 14 }}>
                    <button
                      className="btn btn-primary"
                      style={{ width: '100%', background: isCustomTeam ? '#0284c7' : '#7c3aed', borderColor: isCustomTeam ? '#0284c7' : '#7c3aed' }}
                      onClick={() => {
                        setSelectedTierForUpgrade(p);
                        setShowUpgradeModal(true);
                      }}
                    >
                      <Icon name={isCustomTeam ? 'mail' : 'arrowUp'} size={15} /> {isCustomTeam ? 'Inquire for Custom Team' : `Upgrade to ${p.name}`}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Invoice Ledger for this tenant */}
      <Card style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontWeight: 700, fontSize: 15 }}>Agency Billing Invoices ({invoices.length})</div>
        </div>

        {invoices.length === 0 ? (
          <div style={{ padding: 36, textAlign: 'center', color: 'var(--muted)' }}>
            <Icon name="file" size={32} />
            <div style={{ marginTop: 8, fontWeight: 600 }}>No billing invoices issued yet</div>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead>
                <tr style={{ background: 'var(--bg)', borderBottom: '1px solid var(--border)', color: 'var(--muted)', fontSize: 12 }}>
                  <th style={{ padding: '12px 18px' }}>Invoice #</th>
                  <th style={{ padding: '12px 18px' }}>Service Period</th>
                  <th style={{ padding: '12px 18px' }}>Due Date</th>
                  <th style={{ padding: '12px 18px', textAlign: 'right' }}>Amount</th>
                  <th style={{ padding: '12px 18px', textAlign: 'center' }}>Status</th>
                  <th style={{ padding: '12px 18px', textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => (
                  <tr key={inv.id} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ padding: '14px 18px', fontWeight: 700, fontFamily: 'monospace' }}>
                      {inv.invoice_number}
                    </td>
                    <td style={{ padding: '14px 18px', fontSize: 12, color: 'var(--muted)' }}>
                      {inv.period_start ? formatDate(inv.period_start) : '—'} &rarr;{' '}
                      {inv.period_end ? formatDate(inv.period_end) : '—'}
                    </td>
                    <td style={{ padding: '14px 18px', fontSize: 12 }}>
                      {inv.due_date ? formatDate(inv.due_date) : '—'}
                    </td>
                    <td style={{ padding: '14px 18px', textAlign: 'right', fontWeight: 800, fontSize: 14 }}>
                      {formatCurrency(inv.amount)}
                    </td>
                    <td style={{ padding: '14px 18px', textAlign: 'center' }}>
                      <span
                        className="badge"
                        style={{
                          padding: '4px 10px',
                          borderRadius: 12,
                          fontSize: 11,
                          fontWeight: 700,
                          textTransform: 'uppercase',
                          background: inv.status === 'paid' ? '#dcfce7' : '#fef3c7',
                          color: inv.status === 'paid' ? '#166534' : '#92400e'
                        }}
                      >
                        {inv.status}
                      </span>
                    </td>
                    <td style={{ padding: '14px 18px', textAlign: 'right' }}>
                      <button
                        className="btn btn-sm btn-outline"
                        onClick={() => setSelectedInvoice(inv)}
                      >
                        <Icon name="eye" size={14} /> View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Invoice Modal */}
      {selectedInvoice && (
        <Modal title={`Invoice ${selectedInvoice.invoice_number}`} onClose={() => setSelectedInvoice(null)}>
          <div style={{ padding: '10px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: 14, marginBottom: 14 }}>
              <div>
                <div style={{ fontWeight: 800, fontSize: 16, color: 'var(--brand)' }}>NATSTONE HOMES</div>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>Cloud SaaS Platform</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 14, fontWeight: 700 }}>{selectedInvoice.invoice_number}</div>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>Due: {selectedInvoice.due_date ? formatDate(selectedInvoice.due_date) : 'Upon Receipt'}</div>
              </div>
            </div>

            <div style={{ background: 'var(--bg)', padding: 12, borderRadius: 8, marginBottom: 16, fontSize: 13 }}>
              <div style={{ fontWeight: 700 }}>{org.name}</div>
              <div style={{ color: 'var(--muted)', fontSize: 12 }}>
                Service Period: {selectedInvoice.period_start ? formatDate(selectedInvoice.period_start) : '—'} to {selectedInvoice.period_end ? formatDate(selectedInvoice.period_end) : '—'}
              </div>
            </div>

            <div style={{ marginBottom: 16 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border)', color: 'var(--muted)' }}>
                    <th style={{ textAlign: 'left', paddingBottom: 8 }}>Description</th>
                    <th style={{ textAlign: 'right', paddingBottom: 8 }}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {(() => {
                    let items = [];
                    try {
                      items = typeof selectedInvoice.line_items === 'string'
                        ? JSON.parse(selectedInvoice.line_items)
                        : (selectedInvoice.line_items || []);
                    } catch {
                      items = [{ description: 'SaaS Platform Service Fee', amount: selectedInvoice.amount }];
                    }
                    if (!items.length) {
                      items = [{ description: 'SaaS Platform Service Fee', amount: selectedInvoice.amount }];
                    }
                    return items.map((it, idx) => (
                      <tr key={idx} style={{ borderBottom: '1px solid var(--border)' }}>
                        <td style={{ padding: '8px 0' }}>{it.description}</td>
                        <td style={{ padding: '8px 0', textAlign: 'right', fontWeight: 600 }}>{formatCurrency(it.amount || selectedInvoice.amount)}</td>
                      </tr>
                    ));
                  })()}
                </tbody>
                <tfoot>
                  <tr>
                    <td style={{ paddingTop: 12, fontWeight: 800 }}>Total</td>
                    <td style={{ paddingTop: 12, textAlign: 'right', fontWeight: 800, fontSize: 16, color: 'var(--brand)' }}>
                      {formatCurrency(selectedInvoice.amount)} {selectedInvoice.currency || 'USD'}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <div
              style={{
                padding: 12,
                borderRadius: 8,
                background: selectedInvoice.status === 'paid' ? '#f0fdf4' : '#fffbeb',
                border: `1px solid ${selectedInvoice.status === 'paid' ? '#bbf7d0' : '#fde68a'}`,
                fontSize: 13,
                fontWeight: 600,
                color: selectedInvoice.status === 'paid' ? '#166534' : '#92400e'
              }}
            >
              Status: {selectedInvoice.status.toUpperCase()}
              {selectedInvoice.paid_at && ` (Settled ${formatDate(selectedInvoice.paid_at)})`}
            </div>

            <div className="modal-foot" style={{ margin: '18px -24px -24px -24px', padding: '14px 24px' }}>
              <button className="btn btn-outline" onClick={() => setSelectedInvoice(null)} style={{ marginLeft: 'auto' }}>
                Close
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Upgrade Modal */}
      {showUpgradeModal && (() => {
        const targetPlan = selectedTierForUpgrade || plans.find((p) => String(p.id) === String(manualSelectedPlanId));
        const isCustomTarget = targetPlan?.code === 'custom';

        return (
          <Modal
            title={
              isCustomTarget
                ? 'Request Custom Enterprise Quote & Consultation'
                : isIndividual
                ? `Upgrade to Team Account (${targetPlan?.name || 'Higher Tier'})`
                : `Request Upgrade to ${targetPlan?.name || 'Higher Tier'}`
            }
            onClose={() => !upgrading && setShowUpgradeModal(false)}
          >
            <div style={{ padding: '6px 0 0' }}>
              {isCustomTarget ? (
                <p style={{ fontSize: 13.5, lineHeight: 1.6, color: '#334155', margin: '0 0 16px' }}>
                  The <strong>Custom Enterprise Plan</strong> provides bespoke infrastructure for developers, multi-branch brokerages, and institutional portfolios. Our executive team will contact you directly to structure a tailored contract, custom user quotas, and dedicated SLA terms.
                </p>
              ) : isIndividual ? (
                <p style={{ fontSize: 14, lineHeight: 1.6, color: '#334155', margin: '0 0 16px' }}>
                  You are currently operating on an <strong>Individual Agent Plan</strong>. Upgrading to the <strong>{targetPlan?.name}</strong> will instantly convert your workspace into a Team/Agency account, allowing you to invite agents, manage staff seats, and structure departments.
                </p>
              ) : (
                <p style={{ fontSize: 14, lineHeight: 1.6, margin: '0 0 16px' }}>
                  To adjust subscription tiers, expand user seats, or configure customized commission rates, please submit an upgrade request for Platform Super Admin review.
                </p>
              )}

              <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', padding: 14, borderRadius: 10, margin: '16px 0', fontSize: 13, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div><strong>Workspace:</strong> {org.name} (#{org.id})</div>
                <div><strong>Current Tier:</strong> {sub.plan_name || 'Standard'} ({org.account_type || 'individual'})</div>
                {targetPlan ? (
                  <div style={{ color: isCustomTarget ? '#0369a1' : 'var(--brand)', fontWeight: 600 }}>
                    <strong>Target Plan:</strong> {targetPlan.name} (
                    {isCustomTarget
                      ? 'Custom / Negotiable • Bespoke Quotas'
                      : `${formatCurrency(targetPlan.price_monthly, { fromCurrency: 'USD' })}/mo • ${targetPlan.max_users} Team Seats`
                    })
                  </div>
                ) : !isIndividual && (
                  <div style={{ marginTop: 6 }}>
                    <label style={{ display: 'block', fontWeight: 600, marginBottom: 4 }}>Select Desired Plan Tier *</label>
                    <select
                      className="form-control"
                      style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid var(--border)' }}
                      value={manualSelectedPlanId}
                      onChange={(e) => setManualSelectedPlanId(e.target.value)}
                    >
                      <option value="">-- Choose Plan Tier --</option>
                      {plans.filter((p) => p.id !== sub.plan_id).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.code === 'custom'
                            ? `${p.name} (Custom / Negotiable — Bespoke Quotas)`
                            : `${p.name} (${formatCurrency(p.price_monthly, { fromCurrency: 'USD' })}/mo, ${p.max_users} seats, ${p.max_properties} listings)`
                          }
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Custom Quota Requirements inputs if Custom Enterprise */}
              {isCustomTarget && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 140px), 1fr))', gap: 12, marginBottom: 16 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>
                      Estimated Staff Seats Needed
                    </label>
                    <input
                      placeholder="e.g. 50, 150, 500..."
                      value={customSeatsNeeded}
                      onChange={(e) => setCustomSeatsNeeded(e.target.value)}
                      style={{ width: '100%', borderRadius: 8, border: '1px solid var(--border)', padding: '8px 12px', fontSize: 13 }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>
                      Estimated Property Listings
                    </label>
                    <input
                      placeholder="e.g. 5,000, 25,000..."
                      value={customListingsNeeded}
                      onChange={(e) => setCustomListingsNeeded(e.target.value)}
                      style={{ width: '100%', borderRadius: 8, border: '1px solid var(--border)', padding: '8px 12px', fontSize: 13 }}
                    />
                  </div>
                </div>
              )}

              <div style={{ marginBottom: 16 }}>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 4 }}>
                  {isCustomTarget
                    ? 'Specific Requirements & Features (Branding, API, SLA, Custom Invoicing)'
                    : 'Notes / Business Justification (Optional)'}
                </label>
                <textarea
                  rows={3}
                  style={{ width: '100%', borderRadius: 8, border: '1px solid var(--border)', padding: '8px 12px', fontSize: 13, resize: 'vertical' }}
                  placeholder={
                    isCustomTarget
                      ? 'e.g. Need custom white-label domain, dedicated webhook endpoints, and annual invoice billing with negotiable terms...'
                      : 'e.g. Scaling team with 15 new agents this quarter...'
                  }
                  value={upgradeNotes}
                  onChange={(e) => setUpgradeNotes(e.target.value)}
                />
              </div>

              {!isIndividual && pendingUpgradeRequest && pendingUpgradeRequest.status === 'pending' && (
                <div style={{ background: '#fffbeb', border: '1px solid #fde68a', padding: '10px 14px', borderRadius: 8, fontSize: 12, color: '#92400e', marginBottom: 14 }}>
                  <strong>Notice:</strong> You already have a pending upgrade request for <strong>{pendingUpgradeRequest.requested_plan_name}</strong> submitted on {formatDate(pendingUpgradeRequest.created_at)}. Please wait for superadmin review before submitting another.
                </div>
              )}

              <div className="modal-foot" style={{ margin: '20px -24px -24px -24px', padding: '16px 24px' }}>
                <button className="btn btn-outline" onClick={() => setShowUpgradeModal(false)} disabled={upgrading}>
                  Cancel
                </button>
                <button
                  className="btn btn-primary"
                  style={isCustomTarget ? { background: '#0284c7', borderColor: '#0284c7' } : {}}
                  disabled={upgrading || (!isIndividual && pendingUpgradeRequest?.status === 'pending')}
                  onClick={async () => {
                    if (isIndividual && selectedTierForUpgrade && selectedTierForUpgrade.code !== 'custom') {
                      try {
                        setUpgrading(true);
                        const res = await api.post('/tenant/upgrade-to-agency', { plan_id: selectedTierForUpgrade.id });
                        await refreshUser();
                        await loadBilling();
                        setShowUpgradeModal(false);
                        toast.success(res.message || 'Successfully upgraded to Team/Agency account! You can now invite staff.');
                      } catch (err) {
                        toast.error(err.message || 'Upgrade failed');
                      } finally {
                        setUpgrading(false);
                      }
                    } else {
                      const finalTarget = targetPlan;
                      if (!finalTarget) {
                        toast.error('Please select a target plan to request an upgrade.');
                        return;
                      }
                      if (finalTarget.id === sub.plan_id) {
                        toast.error('You are already subscribed to this plan.');
                        return;
                      }

                      let compiledNotes = upgradeNotes;
                      if (isCustomTarget) {
                        compiledNotes = `[Custom Enterprise Inquiry] Seats: ${customSeatsNeeded || 'Tailored'}, Listings: ${customListingsNeeded || 'Bespoke'}, Requirements: ${upgradeNotes || 'Standard consultation requested'}`;
                      }

                      try {
                        setUpgrading(true);
                        const res = await api.post('/tenant/upgrade-request', {
                          requested_plan_id: finalTarget.id,
                          notes: compiledNotes
                        });
                        setShowUpgradeModal(false);
                        setUpgradeNotes('');
                        setCustomSeatsNeeded('');
                        setCustomListingsNeeded('');
                        setManualSelectedPlanId('');
                        await loadBilling();
                        toast.success(
                          isCustomTarget
                            ? 'Your Custom Enterprise consultation request has been submitted! Platform Super Admin has been notified.'
                            : (res.message || 'Upgrade request registered. Platform Super Admin has been notified.')
                        );
                      } catch (err) {
                        toast.error(err.message || 'Failed to submit upgrade request');
                      } finally {
                        setUpgrading(false);
                      }
                    }
                  }}
                >
                  {upgrading
                    ? 'Submitting Request...'
                    : isCustomTarget
                    ? 'Submit Enterprise Consultation Request'
                    : isIndividual
                    ? 'Confirm & Upgrade to Team Account'
                    : 'Submit Upgrade Request'
                  }
                </button>
              </div>
            </div>
          </Modal>
        );
      })()}
    </Layout>
  );
}
