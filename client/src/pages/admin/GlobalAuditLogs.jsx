import { useEffect, useState } from 'react';
import Layout from '../../components/Layout.jsx';
import Icon from '../../components/Icon.jsx';
import { Card, CardHead, StatCard, Badge, Button, Modal, Avatar, PageLoading } from '../../components/ui.jsx';
import { api } from '../../api.js';
import { dateShort, dateTime, fromNow, num } from '../../format.js';

export default function GlobalAuditLogs() {
  const [logs, setLogs] = useState([]);
  const [organizations, setOrganizations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Filters
  const [tenantFilter, setTenantFilter] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [entityFilter, setEntityFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [limit, setLimit] = useState(100);

  // Detail modal
  const [selectedLog, setSelectedLog] = useState(null);

  const loadData = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (tenantFilter) params.set('tenant_id', tenantFilter);
      if (actionFilter) params.set('action', actionFilter);
      params.set('limit', String(limit));

      const [logsRes, orgsRes] = await Promise.all([
        api.get(`/platform/audit-logs?${params.toString()}`),
        api.get('/platform/organizations')
      ]);

      setLogs(logsRes || []);
      setOrganizations(orgsRes || []);
      setError(null);
    } catch (err) {
      setError(err.message || 'Failed to load audit logs');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [tenantFilter, actionFilter, limit]);

  // Client-side text and entity search
  const filteredLogs = logs.filter((log) => {
    if (entityFilter && log.entity_type?.toLowerCase() !== entityFilter.toLowerCase()) {
      return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const descMatch = log.description?.toLowerCase().includes(q);
      const userMatch = log.user_name?.toLowerCase().includes(q) || log.user_email?.toLowerCase().includes(q);
      const tenantMatch = log.tenant_name?.toLowerCase().includes(q);
      const entityMatch = log.entity_type?.toLowerCase().includes(q) || String(log.entity_id).includes(q);
      if (!descMatch && !userMatch && !tenantMatch && !entityMatch) return false;
    }
    return true;
  });

  // Calculate quick metrics
  const uniqueTenants = new Set(logs.map((l) => l.tenant_id).filter(Boolean)).size;
  const uniqueActors = new Set(logs.map((l) => l.user_email || l.user_name).filter(Boolean)).size;
  const latestLogTime = logs[0]?.created_at ? fromNow(logs[0].created_at) : 'N/A';

  const getActionBadgeStatus = (action) => {
    switch (action?.toLowerCase()) {
      case 'create':
        return 'available';
      case 'update':
        return 'professional';
      case 'delete':
        return 'sold';
      case 'deactivate':
      case 'suspend':
        return 'rented';
      case 'login':
        return 'enterprise';
      default:
        return 'starter';
    }
  };

  if (loading && !logs.length) return <PageLoading />;

  return (
    <Layout
      title="Global Audit Logs"
      subtitle="Security telemetry, cross-tenant operational trail, and regulatory activity stream"
      actions={
        <Button variant="ghost" icon="refreshCw" onClick={loadData}>
          Refresh Stream
        </Button>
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
          icon="shield"
          tone="purple"
          label="Events Recorded"
          value={num(filteredLogs.length)}
          delta={`Top ${limit} items loaded`}
          deltaDir="up"
        />
        <StatCard
          icon="building"
          tone="teal"
          label="Active Tenants"
          value={num(uniqueTenants)}
          delta="Cross-tenant coverage"
          deltaDir="up"
        />
        <StatCard
          icon="users"
          tone="blue"
          label="Distinct Actors"
          value={num(uniqueActors)}
          delta="Admins & agents recorded"
        />
        <StatCard
          icon="activity"
          tone="green"
          label="Latest Event"
          value={latestLogTime}
          delta="Real-time telemetry"
        />
      </div>

      {/* ── Filters & Search Controls ── */}
      <div className="filters">
        <div className="search" style={{ minWidth: 260, flex: 1 }}>
          <Icon name="search" />
          <input
            placeholder="Search descriptions, actors, or metadata…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <select
          value={tenantFilter}
          onChange={(e) => setTenantFilter(e.target.value)}
          style={{ minWidth: 180 }}
        >
          <option value="">All Tenant Agencies</option>
          {organizations.map((org) => (
            <option key={org.id} value={org.id}>
              {org.name} (#{org.id})
            </option>
          ))}
        </select>

        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
        >
          <option value="">All Actions</option>
          <option value="create">Create</option>
          <option value="update">Update</option>
          <option value="delete">Delete</option>
          <option value="login">Login</option>
          <option value="deactivate">Deactivate</option>
        </select>

        <select
          value={entityFilter}
          onChange={(e) => setEntityFilter(e.target.value)}
        >
          <option value="">All Entities</option>
          <option value="organization">Organization</option>
          <option value="user">User / Team</option>
          <option value="property">Property</option>
          <option value="deal">Deal</option>
          <option value="lead">Lead</option>
          <option value="plan">Plan</option>
          <option value="subscription">Subscription</option>
          <option value="invoice">Invoice</option>
          <option value="role">Role</option>
        </select>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 700 }}>Rows:</span>
          <select
            value={limit}
            onChange={(e) => setLimit(Number(e.target.value))}
            style={{ width: 90 }}
          >
            <option value={50}>50</option>
            <option value={100}>100</option>
            <option value={200}>200</option>
            <option value={500}>500</option>
          </select>
        </div>
      </div>

      {/* ── Global Audit Stream Table ── */}
      <Card>
        <CardHead
          title={`Audit Stream (${filteredLogs.length})`}
          sub="Chronological security telemetry and administrative access logging across the platform"
        />
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Tenant Agency</th>
                <th>Actor</th>
                <th style={{ textAlign: 'center' }}>Action</th>
                <th>Target Entity</th>
                <th>Event Description</th>
                <th style={{ textAlign: 'right' }}>Details</th>
              </tr>
            </thead>
            <tbody>
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '36px 12px', color: 'var(--muted)' }}>
                    No audit records match your query.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <tr key={log.id}>
                    {/* Timestamp */}
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <div style={{ fontWeight: 700, fontSize: 12.5 }}>{dateShort(log.created_at)}</div>
                      <div className="cell-sub">{fromNow(log.created_at)}</div>
                    </td>

                    {/* Tenant */}
                    <td>
                      {log.tenant_name ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <Avatar name={log.tenant_name} size={28} square />
                          <div>
                            <div className="cell-title" style={{ fontSize: 12.5 }}>{log.tenant_name}</div>
                            <div className="cell-sub">ID #{log.tenant_id}</div>
                          </div>
                        </div>
                      ) : (
                        <Badge status="starter">Global Platform</Badge>
                      )}
                    </td>

                    {/* Actor */}
                    <td>
                      <div style={{ fontWeight: 700, color: 'var(--ink)' }}>
                        {log.user_name || 'System Automated'}
                      </div>
                      <div className="cell-sub">
                        {log.user_email || 'internal@natstonehomes.com'}
                      </div>
                      {log.user_role && (
                        <span style={{ fontSize: 10, color: 'var(--purple)', fontWeight: 700, textTransform: 'uppercase' }}>
                          {log.user_role}
                        </span>
                      )}
                    </td>

                    {/* Action */}
                    <td style={{ textAlign: 'center' }}>
                      <Badge status={getActionBadgeStatus(log.action)}>
                        {log.action}
                      </Badge>
                    </td>

                    {/* Target Entity */}
                    <td>
                      <div style={{ fontWeight: 700, textTransform: 'capitalize', color: 'var(--ink)' }}>
                        {log.entity_type || 'system'}
                      </div>
                      {log.entity_id && (
                        <div className="cell-sub" style={{ fontFamily: 'monospace' }}>
                          ref: #{log.entity_id}
                        </div>
                      )}
                    </td>

                    {/* Description */}
                    <td style={{ maxWidth: 340 }}>
                      <div style={{ fontSize: 12.5, color: 'var(--ink)', wordBreak: 'break-word', lineHeight: 1.4 }}>
                        {log.description}
                      </div>
                    </td>

                    {/* Inspection Action */}
                    <td style={{ textAlign: 'right' }}>
                      <Button
                        variant="ghost"
                        size="sm"
                        icon="eye"
                        onClick={() => setSelectedLog(log)}
                        title="Inspect Event Metadata"
                      >
                        Inspect
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* ── Modal: Log Inspection ── */}
      {selectedLog && (
        <Modal
          title={`Audit Record #${selectedLog.id}`}
          size="lg"
          onClose={() => setSelectedLog(null)}
        >
          <div style={{ padding: '8px 0' }}>
            {/* Quick Context Summary */}
            <div className="stat-grid mb-16" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
              <div className="stat" style={{ padding: '12px 14px' }}>
                <div className="label">Event Timestamp</div>
                <div className="value" style={{ fontSize: 15, marginTop: 4 }}>
                  {dateTime(selectedLog.created_at)}
                </div>
                <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>
                  {fromNow(selectedLog.created_at)}
                </div>
              </div>
              <div className="stat" style={{ padding: '12px 14px' }}>
                <div className="label">Tenant Scope</div>
                <div className="value" style={{ fontSize: 15, marginTop: 4, color: 'var(--purple)' }}>
                  {selectedLog.tenant_name || 'Global Platform'}
                </div>
                <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>
                  ID: {selectedLog.tenant_id ? `#${selectedLog.tenant_id}` : 'Platform Root'}
                </div>
              </div>
            </div>

            {/* Description */}
            <div style={{ marginBottom: 16 }}>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--muted)', marginBottom: 6 }}>
                Event Description
              </label>
              <div style={{ padding: '12px 14px', background: '#faf9fd', border: '1px solid var(--line)', borderRadius: 10, fontSize: 13.5, fontWeight: 600, color: 'var(--ink)' }}>
                {selectedLog.description}
              </div>
            </div>

            {/* Actor & Entity Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 18 }}>
              <div style={{ padding: 14, background: '#faf9fd', border: '1px solid var(--line)', borderRadius: 10 }}>
                <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--muted)', marginBottom: 6 }}>
                  Initiating Actor
                </div>
                <div style={{ fontWeight: 800, color: 'var(--ink)', fontSize: 14 }}>
                  {selectedLog.user_name || 'System / Automated'}
                </div>
                <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                  {selectedLog.user_email || 'internal@natstonehomes.com'}
                </div>
                <div style={{ marginTop: 6 }}>
                  <Badge status="info">{selectedLog.user_role || 'System'}</Badge>
                </div>
              </div>

              <div style={{ padding: 14, background: '#faf9fd', border: '1px solid var(--line)', borderRadius: 10 }}>
                <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--muted)', marginBottom: 6 }}>
                  Target Entity
                </div>
                <div style={{ fontWeight: 800, color: 'var(--ink)', fontSize: 14, textTransform: 'capitalize' }}>
                  {selectedLog.entity_type || 'Platform'}
                </div>
                <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                  Entity ID #{selectedLog.entity_id || 'N/A'}
                </div>
                <div style={{ marginTop: 6 }}>
                  <Badge status={getActionBadgeStatus(selectedLog.action)}>
                    {selectedLog.action}
                  </Badge>
                </div>
              </div>
            </div>

            {/* Metadata Payload JSON */}
            {selectedLog.meta && (
              <div style={{ marginBottom: 18 }}>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--muted)', marginBottom: 6 }}>
                  Event Payload & Meta Parameters
                </label>
                <pre
                  style={{
                    background: '#0f172a',
                    color: '#f8fafc',
                    padding: 14,
                    borderRadius: 10,
                    fontSize: 12,
                    lineHeight: 1.5,
                    overflowX: 'auto',
                    maxHeight: 220,
                    fontFamily: 'Consolas, Monaco, monospace'
                  }}
                >
                  {typeof selectedLog.meta === 'string'
                    ? selectedLog.meta
                    : JSON.stringify(selectedLog.meta, null, 2)}
                </pre>
              </div>
            )}

            <div className="modal-foot">
              <Button variant="outline" onClick={() => setSelectedLog(null)}>
                Close
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </Layout>
  );
}
