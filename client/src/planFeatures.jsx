import React from 'react';
import Icon from './components/Icon.jsx';

export const FEATURE_CATALOG = [
  {
    key: 'custom.branding',
    label: 'Custom Branding & White-Label',
    description: 'Custom agency domain, custom logos, themes & branded documents',
    category: 'Branding',
    icon: 'sparkles'
  },
  {
    key: 'api.access',
    label: 'REST API & Webhooks Access',
    description: 'Full developer API keys, webhooks & third-party CRM integrations',
    category: 'Developer',
    icon: 'key'
  },
  {
    key: 'dedicated.support',
    label: 'Dedicated 24/7 Priority Support',
    description: 'Dedicated account manager, direct phone line & 1-hour priority SLA',
    category: 'Support',
    icon: 'shield'
  },
  {
    key: 'rbac.custom',
    label: 'Custom Roles & Granular RBAC',
    description: 'Role-based access control with granular permission assignment',
    category: 'Security',
    icon: 'lock'
  },
  {
    key: 'properties.basic',
    label: 'Basic Property Listings',
    description: 'Standard property inventory management up to tier quota',
    category: 'Properties',
    icon: 'home'
  },
  {
    key: 'properties.all',
    label: 'Unlimited Property Portfolio',
    description: 'Manage unlimited properties, developments & luxury showcases',
    category: 'Properties',
    icon: 'building'
  },
  {
    key: 'leads.basic',
    label: 'Essential Lead Capture',
    description: 'Capture marketplace inquiries & direct contact submissions',
    category: 'Leads',
    icon: 'user'
  },
  {
    key: 'leads.all',
    label: 'Advanced Leads & Deal Pipeline',
    description: 'Full Kanban pipeline, deal stages & automatic lead assignment',
    category: 'Leads',
    icon: 'users'
  },
  {
    key: 'crm.core',
    label: 'Core Real Estate CRM',
    description: 'Client contact cards, interaction timelines, and reminders',
    category: 'Core',
    icon: 'layers'
  },
  {
    key: 'portal.public',
    label: 'Public Marketplace Showcase',
    description: 'Verified public agency showcase on platform marketplace',
    category: 'Marketing',
    icon: 'globe'
  },
  {
    key: 'finance.all',
    label: 'Finance & Commission Splits',
    description: 'Commission calculation, payout schedules & financial invoices',
    category: 'Finance',
    icon: 'dollar'
  },
  {
    key: 'team.roles',
    label: 'Team Hierarchy & Roles',
    description: 'Manage agents, team leaders, accountants and office admins',
    category: 'Team',
    icon: 'briefcase'
  },
  {
    key: 'reports.basic',
    label: 'Standard Performance Reports',
    description: 'Listing views, inquiry summaries & activity exports',
    category: 'Analytics',
    icon: 'barChart'
  },
  {
    key: 'reports.advanced',
    label: 'Advanced Analytics & Forecasts',
    description: 'Revenue forecasting, agent leaderboards & multi-branch BI',
    category: 'Analytics',
    icon: 'chart'
  },
  {
    key: 'automation',
    label: 'Workflow Automation & Alerts',
    description: 'Automated deal notifications, client follow-up alerts & webhooks',
    category: 'Automation',
    icon: 'activity'
  },
  {
    key: 'unlimited',
    label: 'Maximum Quotas & Bandwidth',
    description: 'Enterprise storage capacity, high bandwidth & zero throttling',
    category: 'Enterprise',
    icon: 'sparkles'
  },
  {
    key: 'custom.sla',
    label: 'Enterprise 99.99% Uptime SLA',
    description: 'Guaranteed 99.99% uptime with dedicated isolated infrastructure',
    category: 'Enterprise',
    icon: 'shield'
  },
  {
    key: 'custom.negotiable',
    label: 'Negotiable Pricing & Contracts',
    description: 'Flexible terms, negotiated billing cycles & bespoke quotas',
    category: 'Enterprise',
    icon: 'file'
  }
];

export function formatFeature(f) {
  if (!f) return { key: '', label: '', description: '', icon: 'checkCircle', isKnown: false };
  const raw = String(f).trim();
  const found = FEATURE_CATALOG.find(
    (c) => c.key.toLowerCase() === raw.toLowerCase() || c.label.toLowerCase() === raw.toLowerCase()
  );

  if (found) {
    return { ...found, isKnown: true };
  }

  // Fallback for custom or dot-notation features
  let cleanLabel = raw;
  if (raw.includes('.')) {
    cleanLabel = raw
      .split('.')
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
      .join(' ');
  } else if (raw.includes('_')) {
    cleanLabel = raw
      .split('_')
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
      .join(' ');
  }

  return {
    key: raw,
    label: cleanLabel,
    description: '',
    category: 'Custom',
    icon: 'checkCircle',
    isKnown: false
  };
}

export function FeatureBadge({ feature, onRemove = null, style = {} }) {
  const meta = formatFeature(feature);
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        padding: '5px 10px',
        borderRadius: 8,
        fontSize: 12,
        fontWeight: 600,
        background: '#f1f5f9',
        color: '#1e293b',
        border: '1px solid #e2e8f0',
        lineHeight: 1.3,
        ...style
      }}
      title={meta.description || meta.label}
    >
      <Icon name={meta.icon || 'checkCircle'} size={13} style={{ color: '#2563eb', flexShrink: 0 }} />
      <span>{meta.label}</span>
      {onRemove && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove(meta.key);
          }}
          style={{
            background: 'none',
            border: 'none',
            padding: 0,
            marginLeft: 4,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            color: '#94a3b8'
          }}
          title="Remove feature"
        >
          <Icon name="x" size={12} />
        </button>
      )}
    </span>
  );
}

export function FeatureRow({ feature, style = {} }) {
  const meta = formatFeature(feature);
  return (
    <li
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 10,
        fontSize: 13,
        fontWeight: 600,
        marginBottom: 9,
        color: 'var(--ink, #1e293b)',
        lineHeight: 1.4,
        ...style
      }}
    >
      <span
        style={{
          color: '#16a34a',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginTop: 2,
          flexShrink: 0,
          background: '#ecfdf5',
          borderRadius: '50%',
          width: 18,
          height: 18
        }}
      >
        <Icon name="check" size={11} strokeWidth={2.5} />
      </span>
      <div>
        <div style={{ fontWeight: 700, color: 'var(--ink, #0f172a)' }}>{meta.label}</div>
        {meta.description && (
          <div style={{ fontSize: 11.5, color: 'var(--muted, #64748b)', fontWeight: 400, marginTop: 1 }}>
            {meta.description}
          </div>
        )}
      </div>
    </li>
  );
}
