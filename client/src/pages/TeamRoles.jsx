import { useEffect, useState } from 'react';
import Layout from '../components/Layout.jsx';
import Icon from '../components/Icon.jsx';
import { Card, Modal, ConfirmModal, Avatar, PageLoading } from '../components/ui.jsx';
import { api } from '../api.js';
import { formatDate } from '../format.js';
import { useAuth } from '../auth.jsx';
import { useToast } from '../components/Toast.jsx';

const ALL_PERMISSIONS = [
  { group: 'Properties', perms: [
    { code: 'properties:read', label: 'View Properties' },
    { code: 'properties:write', label: 'Create & Edit Properties' },
    { code: 'properties:delete', label: 'Delete Properties' }
  ]},
  { group: 'Leads & Inquiries', perms: [
    { code: 'leads:read', label: 'View Leads' },
    { code: 'leads:write', label: 'Create & Update Leads' },
    { code: 'leads:delete', label: 'Delete Leads' }
  ]},
  { group: 'Clients & Contacts', perms: [
    { code: 'clients:read', label: 'View Client Profiles' },
    { code: 'clients:write', label: 'Create & Edit Clients' },
    { code: 'clients:delete', label: 'Delete Clients' }
  ]},
  { group: 'Deals & Transactions', perms: [
    { code: 'deals:read', label: 'View Deal Pipeline' },
    { code: 'deals:write', label: 'Create & Advance Deals' },
    { code: 'commissions:read', label: 'View Commission Payouts' }
  ]},
  { group: 'Finance & Accounting', perms: [
    { code: 'finance:read', label: 'View Financial Ledger' },
    { code: 'finance:write', label: 'Record Payments & Transactions' }
  ]},
  { group: 'Team & Staff', perms: [
    { code: 'team:read', label: 'View Team Members' },
    { code: 'team:write', label: 'Add & Manage Team Members' },
    { code: 'team:delete', label: 'Deactivate Team Accounts' }
  ]},
  { group: 'Roles & RBAC', perms: [
    { code: 'roles:read', label: 'View Custom Roles' },
    { code: 'roles:write', label: 'Configure Custom Roles' }
  ]},
  { group: 'Agency Billing', perms: [
    { code: 'billing:read', label: 'Access Billing & Invoices' }
  ]},
  { group: 'Reports & Analytics', perms: [
    { code: 'reports:read', label: 'Access Executive Reports' }
  ]}
];

export default function TeamRoles() {
  const { user } = useAuth();
  const toast = useToast();
  const [activeTab, setActiveTab] = useState('members');
  const [members, setMembers] = useState([]);
  const [rolesData, setRolesData] = useState({ systemRoles: [], customRoles: [] });
  const [teams, setTeams] = useState([]);
  const [billingInfo, setBillingInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Modals
  const [confirmModal, setConfirmModal] = useState(null);
  const [showMemberModal, setShowMemberModal] = useState(false);
  const [editingMember, setEditingMember] = useState(null);
  const [showRoleModal, setShowRoleModal] = useState(false);
  const [editingRole, setEditingRole] = useState(null);
  const [showTeamModal, setShowTeamModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState(null);

  // Member form
  const [memberForm, setMemberForm] = useState({
    name: '',
    email: '',
    password: '',
    phone: '',
    title: '',
    role: 'agent',
    custom_role_id: '',
    team_id: '',
    commission_rate: 2.5,
    active: true
  });

  // Role form
  const [roleForm, setRoleForm] = useState({
    name: '',
    code: '',
    description: '',
    permissions: []
  });

  // Team form
  const [teamForm, setTeamForm] = useState({
    name: '',
    description: '',
    leader_id: ''
  });

  const loadAll = async () => {
    try {
      setLoading(true);
      const [membersRes, rolesRes, teamsRes, billRes] = await Promise.all([
        api.get('/tenant/team'),
        api.get('/tenant/roles'),
        api.get('/tenant/teams'),
        api.get('/tenant/billing').catch(() => null)
      ]);
      setMembers(membersRes || []);
      setRolesData(rolesRes || { systemRoles: [], customRoles: [] });
      setTeams(teamsRes || []);
      setBillingInfo(billRes || null);
      setError(null);
    } catch (err) {
      setError(err.message || 'Failed to load team data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user?.organization_account_type !== 'individual') {
      loadAll();
    } else {
      setLoading(false);
    }
  }, [user?.organization_account_type]);

  if (loading) return <PageLoading />;

  if (user?.organization_account_type === 'individual') {
    return (
      <Layout
        title="Team & Roles Management"
      >
        <Card style={{ padding: '48px 24px', textAlign: 'center', maxWidth: 640, margin: '40px auto' }}>
          <div
            style={{
              width: 68,
              height: 68,
              borderRadius: '50%',
              background: '#e0f2fe',
              color: '#0284c7',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 18px'
            }}
          >
            <Icon name="users" size={32} />
          </div>

          <h2 style={{ fontSize: 22, fontWeight: 800, margin: '0 0 10px', color: '#0f172a' }}>
            Team Management Not Available on Solo Plan
          </h2>

          <p style={{ color: '#64748b', fontSize: 14.5, lineHeight: 1.6, margin: '0 0 24px' }}>
            Team management isn't available on your Individual plan — upgrade to a Team plan to invite staff, collaborate with fellow agents, and configure custom RBAC roles.
          </p>

          <div style={{ display: 'flex', justifyContent: 'center', gap: 12 }}>
            <a
              href="/billing"
              className="btn btn-primary"
              style={{ padding: '10px 20px', fontSize: 14, fontWeight: 700, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 8 }}
            >
              <Icon name="award" size={16} /> Upgrade to a Team / Agency Plan &rarr;
            </a>
            <a
              href="/dashboard"
              className="btn btn-outline"
              style={{ padding: '10px 18px', fontSize: 14, textDecoration: 'none' }}
            >
              Dashboard
            </a>
          </div>
        </Card>
      </Layout>
    );
  }

  // Handle Member Submit (Create or Update)
  const handleMemberSubmit = async (e) => {
    e.preventDefault();
    setActionError(null);
    try {
      setSubmitting(true);
      const payload = {
        ...memberForm,
        custom_role_id: memberForm.custom_role_id ? Number(memberForm.custom_role_id) : null,
        team_id: memberForm.team_id ? Number(memberForm.team_id) : null,
        commission_rate: parseFloat(memberForm.commission_rate) || 0
      };

      if (editingMember) {
        await api.put(`/tenant/team/${editingMember.id}`, payload);
      } else {
        await api.post('/tenant/team', payload);
      }
      setShowMemberModal(false);
      setEditingMember(null);
      await loadAll();
    } catch (err) {
      setActionError(err.message || 'Operation failed');
    } finally {
      setSubmitting(false);
    }
  };

  // Handle Role Submit
  const handleRoleSubmit = async (e) => {
    e.preventDefault();
    setActionError(null);
    try {
      setSubmitting(true);
      if (editingRole) {
        await api.put(`/tenant/roles/${editingRole.id}`, roleForm);
      } else {
        await api.post('/tenant/roles', roleForm);
      }
      setShowRoleModal(false);
      setEditingRole(null);
      await loadAll();
    } catch (err) {
      setActionError(err.message || 'Failed to save role');
    } finally {
      setSubmitting(false);
    }
  };

  // Handle Team Submit
  const handleTeamSubmit = async (e) => {
    e.preventDefault();
    setActionError(null);
    try {
      setSubmitting(true);
      await api.post('/tenant/teams', {
        name: teamForm.name,
        description: teamForm.description,
        leader_id: teamForm.leader_id ? Number(teamForm.leader_id) : null
      });
      setShowTeamModal(false);
      setTeamForm({ name: '', description: '', leader_id: '' });
      await loadAll();
    } catch (err) {
      setActionError(err.message || 'Failed to create team');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeactivateMember = (member) => {
    setConfirmModal({
      title: 'Deactivate Team Member',
      message: `Are you sure you want to deactivate ${member.name}? They will lose access to the system immediately.`,
      confirmText: 'Deactivate',
      tone: 'danger',
      onConfirm: async () => {
        try {
          await api.delete(`/tenant/team/${member.id}`);
          toast.success(`Member ${member.name} has been deactivated.`);
          setConfirmModal(null);
          await loadAll();
        } catch (err) {
          toast.error(err.message || 'Failed to deactivate member');
        }
      }
    });
  };

  const handleDeleteRole = (role) => {
    setConfirmModal({
      title: 'Delete Custom Role',
      message: `Are you sure you want to delete custom role "${role.name}"? This action cannot be undone.`,
      confirmText: 'Delete Role',
      tone: 'danger',
      onConfirm: async () => {
        try {
          await api.delete(`/tenant/roles/${role.id}`);
          toast.success(`Custom role "${role.name}" deleted.`);
          setConfirmModal(null);
          await loadAll();
        } catch (err) {
          toast.error(err.message || 'Failed to delete role');
        }
      }
    });
  };

  const togglePermission = (code) => {
    setRoleForm((prev) => {
      const exists = prev.permissions.includes(code);
      return {
        ...prev,
        permissions: exists
          ? prev.permissions.filter((p) => p !== code)
          : [...prev.permissions, code]
      };
    });
  };

  const currentSeats = members.filter((m) => m.active).length;
  const maxSeats = billingInfo?.usage?.max_users || 10;
  const seatsFull = currentSeats >= maxSeats;

  if (loading) return <PageLoading />;

  return (
    <Layout
      title="Team & Roles Management"
      actions={
        <div style={{ display: 'flex', gap: 10 }}>
          {activeTab === 'members' && (
            <button
              className="btn btn-primary"
              disabled={seatsFull}
              title={seatsFull ? 'User seat limit reached. Please upgrade plan.' : undefined}
              onClick={() => {
                setEditingMember(null);
                setMemberForm({
                  name: '',
                  email: '',
                  password: '',
                  phone: '',
                  title: '',
                  role: 'agent',
                  custom_role_id: '',
                  team_id: '',
                  commission_rate: 2.5,
                  active: true
                });
                setActionError(null);
                setShowMemberModal(true);
              }}
            >
              <Icon name="plus" size={16} /> Add Team Member
            </button>
          )}

          {activeTab === 'roles' && (
            <button
              className="btn btn-primary"
              onClick={() => {
                setEditingRole(null);
                setRoleForm({ name: '', code: '', description: '', permissions: [] });
                setActionError(null);
                setShowRoleModal(true);
              }}
            >
              <Icon name="shield" size={16} /> Create Custom Role
            </button>
          )}

          {activeTab === 'teams' && (
            <button
              className="btn btn-primary"
              onClick={() => {
                setTeamForm({ name: '', description: '', leader_id: '' });
                setActionError(null);
                setShowTeamModal(true);
              }}
            >
              <Icon name="users" size={16} /> New Department / Team
            </button>
          )}
        </div>
      }
    >
      {error && (
        <div className="alert alert-danger" style={{ marginBottom: 20 }}>
          <Icon name="shield" size={18} /> {error}
        </div>
      )}

      {/* Seat Allocation Bar */}
      <Card style={{ marginBottom: 20, padding: '14px 20px', background: seatsFull ? '#fff1f2' : 'var(--surface)', border: seatsFull ? '1px solid #fecdd3' : '1px solid var(--border)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <span style={{ fontSize: 13, fontWeight: 700, color: seatsFull ? '#9f1239' : 'inherit' }}>
              Team Seat Usage: {currentSeats} / {maxSeats} Seats Occupied
            </span>
            <span style={{ fontSize: 12, color: 'var(--muted)', marginLeft: 10 }}>
              ({maxSeats - currentSeats} available on current plan)
            </span>
          </div>
          {seatsFull && (
            <span style={{ fontSize: 12, color: '#e11d48', fontWeight: 700 }}>
              Seat limit reached. Upgrade subscription to invite more users.
            </span>
          )}
        </div>
      </Card>

      {/* Tab Switcher */}
      <div style={{ display: 'flex', gap: 10, marginBottom: 20, borderBottom: '1px solid var(--border)', paddingBottom: 10 }}>
        <button
          className={`btn ${activeTab === 'members' ? 'btn-primary' : 'btn-ghost'}`}
          onClick={() => setActiveTab('members')}
        >
          <Icon name="users" size={16} /> Team Members ({members.length})
        </button>
        <button
          className={`btn ${activeTab === 'roles' ? 'btn-primary' : 'btn-ghost'}`}
          onClick={() => setActiveTab('roles')}
        >
          <Icon name="shield" size={16} /> Roles & Permissions ({rolesData.customRoles.length + rolesData.systemRoles.length})
        </button>
        <button
          className={`btn ${activeTab === 'teams' ? 'btn-primary' : 'btn-ghost'}`}
          onClick={() => setActiveTab('teams')}
        >
          <Icon name="briefcase" size={16} /> Departments & Teams ({teams.length})
        </button>
      </div>

      {/* TAB 1: MEMBERS */}
      {activeTab === 'members' && (
        <Card style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead>
                <tr style={{ background: 'var(--bg)', borderBottom: '1px solid var(--border)', color: 'var(--muted)', fontSize: 12 }}>
                  <th style={{ padding: '12px 18px' }}>Staff Member</th>
                  <th style={{ padding: '12px 18px' }}>Role / Custom Role</th>
                  <th style={{ padding: '12px 18px' }}>Department</th>
                  <th style={{ padding: '12px 18px' }}>Commission</th>
                  <th style={{ padding: '12px 18px', textAlign: 'center' }}>Portfolio Activity</th>
                  <th style={{ padding: '12px 18px', textAlign: 'center' }}>Status</th>
                  <th style={{ padding: '12px 18px', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {members.map((m) => (
                  <tr key={m.id} style={{ borderBottom: '1px solid var(--border)', opacity: m.active ? 1 : 0.6 }}>
                    <td style={{ padding: '12px 18px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <Avatar src={m.avatar_url} name={m.name} size={38} />
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 14 }}>{m.name}</div>
                          <div style={{ fontSize: 12, color: 'var(--muted)' }}>{m.email}</div>
                          {m.title && <div style={{ fontSize: 11, color: 'var(--muted-2)' }}>{m.title}</div>}
                        </div>
                      </div>
                    </td>

                    <td style={{ padding: '12px 18px' }}>
                      <div style={{ fontWeight: 600, textTransform: 'capitalize' }}>
                        {m.custom_role_name || m.role}
                      </div>
                      {m.custom_role_name && (
                        <span style={{ fontSize: 10, background: '#eff6ff', color: '#1d4ed8', padding: '1px 6px', borderRadius: 4, fontWeight: 700 }}>
                          CUSTOM RBAC
                        </span>
                      )}
                    </td>

                    <td style={{ padding: '12px 18px', fontSize: 13 }}>
                      {m.team_name ? (
                        <span style={{ fontWeight: 600 }}>{m.team_name}</span>
                      ) : (
                        <span style={{ color: 'var(--muted)' }}>General Agency</span>
                      )}
                    </td>

                    <td style={{ padding: '12px 18px', fontSize: 13, fontWeight: 600 }}>
                      {m.commission_rate != null ? `${m.commission_rate}%` : '—'}
                    </td>

                    <td style={{ padding: '12px 18px', textAlign: 'center' }}>
                      <div style={{ display: 'inline-flex', gap: 12, fontSize: 12, color: 'var(--muted)' }}>
                        <span title="Listed Properties">🏢 <strong>{m.property_count || 0}</strong></span>
                        <span title="Assigned Leads">🎯 <strong>{m.lead_count || 0}</strong></span>
                        <span title="Deals Closed">💼 <strong>{m.deals_closed || 0}</strong></span>
                      </div>
                    </td>

                    <td style={{ padding: '12px 18px', textAlign: 'center' }}>
                      <span
                        className="badge"
                        style={{
                          background: m.active ? '#dcfce7' : '#fee2e2',
                          color: m.active ? '#166534' : '#991b1b',
                          padding: '3px 8px',
                          borderRadius: 12,
                          fontSize: 11,
                          fontWeight: 700
                        }}
                      >
                        {m.active ? 'Active' : 'Inactive'}
                      </span>
                    </td>

                    <td style={{ padding: '12px 18px', textAlign: 'right' }}>
                      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                        <button
                          className="btn btn-sm btn-outline"
                          title="Edit Member"
                          onClick={() => {
                            setEditingMember(m);
                            setMemberForm({
                              name: m.name || '',
                              email: m.email || '',
                              password: '',
                              phone: m.phone || '',
                              title: m.title || '',
                              role: m.role || 'agent',
                              custom_role_id: m.custom_role_id ? String(m.custom_role_id) : '',
                              team_id: m.team_id ? String(m.team_id) : '',
                              commission_rate: m.commission_rate || 2.5,
                              active: m.active
                            });
                            setActionError(null);
                            setShowMemberModal(true);
                          }}
                        >
                          <Icon name="edit" size={14} />
                        </button>
                        {m.active && m.id !== user.id && (
                          <button
                            className="btn btn-sm btn-ghost"
                            style={{ color: '#dc2626' }}
                            title="Deactivate Account"
                            onClick={() => handleDeactivateMember(m)}
                          >
                            <Icon name="trash" size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* TAB 2: ROLES & RBAC */}
      {activeTab === 'roles' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 20 }}>
          {/* Custom Roles Section */}
          <Card style={{ padding: 24 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div>
                <h3 style={{ fontSize: 16, fontWeight: 800, margin: 0 }}>Custom Organization Roles</h3>
                <p style={{ fontSize: 12, color: 'var(--muted)', margin: '4px 0 0 0' }}>
                  Granular permission profiles tailored to your agency's internal operations
                </p>
              </div>
            </div>

            {rolesData.customRoles.length === 0 ? (
              <div style={{ padding: 30, textAlign: 'center', color: 'var(--muted)', background: 'var(--bg)', borderRadius: 8 }}>
                <Icon name="shield" size={32} />
                <div style={{ marginTop: 8, fontWeight: 600 }}>No custom roles defined yet</div>
                <div style={{ fontSize: 12 }}>Create custom roles to grant specific feature access to different teams</div>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: 16 }}>
                {rolesData.customRoles.map((cr) => {
                  let perms = [];
                  try {
                    perms = typeof cr.permissions === 'string' ? JSON.parse(cr.permissions) : (cr.permissions || []);
                  } catch {
                    perms = [];
                  }

                  return (
                    <div key={cr.id} style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 18, background: 'var(--surface)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <div>
                          <div style={{ fontSize: 16, fontWeight: 800 }}>{cr.name}</div>
                          <div style={{ fontSize: 11, color: 'var(--muted)', fontFamily: 'monospace' }}>code: {cr.code}</div>
                          {cr.description && <div style={{ fontSize: 12, color: 'var(--text)', marginTop: 4 }}>{cr.description}</div>}
                        </div>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            className="btn btn-sm btn-ghost"
                            onClick={() => {
                              setEditingRole(cr);
                              setRoleForm({
                                name: cr.name,
                                code: cr.code,
                                description: cr.description || '',
                                permissions: perms
                              });
                              setActionError(null);
                              setShowRoleModal(true);
                            }}
                          >
                            <Icon name="edit" size={14} />
                          </button>
                          <button
                            className="btn btn-sm btn-ghost"
                            style={{ color: '#dc2626' }}
                            onClick={() => handleDeleteRole(cr)}
                          >
                            <Icon name="trash" size={14} />
                          </button>
                        </div>
                      </div>

                      <div style={{ marginTop: 14, fontSize: 12 }}>
                        <div style={{ color: 'var(--muted)', fontWeight: 600, marginBottom: 6 }}>
                          Granted Permissions ({perms.length})
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                          {perms.map((p, idx) => (
                            <span
                              key={idx}
                              style={{
                                background: 'var(--bg)',
                                border: '1px solid var(--border)',
                                padding: '2px 6px',
                                borderRadius: 4,
                                fontSize: 11,
                                fontFamily: 'monospace'
                              }}
                            >
                              {p}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div style={{ marginTop: 14, paddingTop: 10, borderTop: '1px solid var(--border)', fontSize: 12, color: 'var(--muted)' }}>
                        Assigned Users: <strong>{cr.assigned_users_count || 0}</strong>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {/* Standard System Roles Reference */}
          <Card style={{ padding: 24 }}>
            <h3 style={{ fontSize: 16, fontWeight: 800, margin: '0 0 12px 0' }}>Default System Roles Reference</h3>
            <p style={{ fontSize: 12, color: 'var(--muted)', margin: '0 0 16px 0' }}>
              Pre-packaged default roles provided out of the box by NATSTONE HOMES
            </p>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 14 }}>
              {rolesData.systemRoles.map((sr) => (
                <div key={sr.code} style={{ background: 'var(--bg)', padding: 14, borderRadius: 8, border: '1px solid var(--border)' }}>
                  <div style={{ fontWeight: 800, fontSize: 14 }}>{sr.name}</div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', fontFamily: 'monospace', marginBottom: 8 }}>{sr.code}</div>
                  <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                    Permissions: {sr.permissions.includes('*') ? 'All Permissions (Wildcard *)' : `${sr.permissions.length} capabilities`}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* TAB 3: DEPARTMENTS & TEAMS */}
      {activeTab === 'teams' && (
        <Card style={{ padding: 24 }}>
          <h3 style={{ fontSize: 16, fontWeight: 800, margin: '0 0 16px 0' }}>Agency Departments & Groups</h3>

          {teams.length === 0 ? (
            <div style={{ padding: 36, textAlign: 'center', color: 'var(--muted)', background: 'var(--bg)', borderRadius: 8 }}>
              <Icon name="briefcase" size={32} />
              <div style={{ marginTop: 8, fontWeight: 600 }}>No departments configured yet</div>
              <div style={{ fontSize: 12, marginTop: 4 }}>
                Organize your agency into departments (e.g. Residential Sales, Commercial Leasing)
              </div>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: 16 }}>
              {teams.map((t) => (
                <div key={t.id} style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 18, background: 'var(--surface)' }}>
                  <h4 style={{ fontSize: 16, fontWeight: 800, margin: 0 }}>{t.name}</h4>
                  {t.description && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>{t.description}</div>}

                  <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)', fontSize: 13, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 120px), 1fr))', gap: 10 }}>
                    <div>
                      <div style={{ fontSize: 11, color: 'var(--muted)', textTransform: 'uppercase', fontWeight: 600 }}>Team Leader</div>
                      <div style={{ fontWeight: 600, marginTop: 2 }}>{t.leader_name || 'Unassigned'}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: 11, color: 'var(--muted)', textTransform: 'uppercase', fontWeight: 600 }}>Members</div>
                      <div style={{ fontWeight: 600, marginTop: 2 }}>{t.members_count || 0} Staff</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* Member Modal */}
      {showMemberModal && (
        <Modal
          title={editingMember ? `Edit ${editingMember.name}` : 'Add New Team Member'}
          onClose={() => setShowMemberModal(false)}
        >
          <form onSubmit={handleMemberSubmit}>
            {actionError && (
              <div className="alert alert-danger" style={{ marginBottom: 14 }}>
                <Icon name="shield" size={16} /> {actionError}
              </div>
            )}

            <div className="form-grid mb-16">
              <div className="form-group" style={{ margin: 0 }}>
                <label className="lbl">Full Name *</label>
                <input
                  type="text"
                  required
                  placeholder="Jane Smith"
                  value={memberForm.name}
                  onChange={(e) => setMemberForm({ ...memberForm, name: e.target.value })}
                />
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="lbl">Email Address *</label>
                <input
                  type="email"
                  required
                  disabled={!!editingMember}
                  placeholder="jane@agency.com"
                  value={memberForm.email}
                  onChange={(e) => setMemberForm({ ...memberForm, email: e.target.value })}
                />
              </div>
            </div>

            <div className="form-grid mb-16">
              <div className="form-group" style={{ margin: 0 }}>
                <label className="lbl">
                  {editingMember ? 'Password (Leave blank to keep current)' : 'Initial Password *'}
                </label>
                <input
                  type="password"
                  required={!editingMember}
                  placeholder={editingMember ? '••••••••' : 'welcome123'}
                  value={memberForm.password}
                  onChange={(e) => setMemberForm({ ...memberForm, password: e.target.value })}
                />
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="lbl">Job Title</label>
                <input
                  type="text"
                  placeholder="Senior Sales Executive"
                  value={memberForm.title}
                  onChange={(e) => setMemberForm({ ...memberForm, title: e.target.value })}
                />
              </div>
            </div>

            <div className="form-grid mb-16">
              <div className="form-group" style={{ margin: 0 }}>
                <label className="lbl">System Role</label>
                <select
                  value={memberForm.role}
                  onChange={(e) => setMemberForm({ ...memberForm, role: e.target.value })}
                >
                  <option value="agent">Agent</option>
                  <option value="manager">Manager</option>
                  <option value="admin">Agency Admin</option>
                  <option value="accountant">Accountant</option>
                </select>
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="lbl">Custom RBAC Role</label>
                <select
                  value={memberForm.custom_role_id}
                  onChange={(e) => setMemberForm({ ...memberForm, custom_role_id: e.target.value })}
                >
                  <option value="">None (Use System Role)</option>
                  {rolesData.customRoles.map((cr) => (
                    <option key={cr.id} value={cr.id}>
                      {cr.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-grid mb-16">
              <div className="form-group" style={{ margin: 0 }}>
                <label className="lbl">Department / Team</label>
                <select
                  value={memberForm.team_id}
                  onChange={(e) => setMemberForm({ ...memberForm, team_id: e.target.value })}
                >
                  <option value="">No Department Assigned</option>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="lbl">Commission Rate (%)</label>
                <input
                  type="number"
                  step="0.1"
                  value={memberForm.commission_rate}
                  onChange={(e) => setMemberForm({ ...memberForm, commission_rate: e.target.value })}
                />
              </div>
            </div>

            {editingMember && (
              <div style={{ marginBottom: 16 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={memberForm.active}
                    onChange={(e) => setMemberForm({ ...memberForm, active: e.target.checked })}
                  />
                  <span>Account Active (Allowed to sign in)</span>
                </label>
              </div>
            )}

            <div className="modal-foot">
              <button type="button" className="btn btn-outline" onClick={() => setShowMemberModal(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'Saving...' : editingMember ? 'Update Member' : 'Invite Member'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Role Modal */}
      {showRoleModal && (
        <Modal
          title={editingRole ? `Edit Role: ${editingRole.name}` : 'Create Custom Role'}
          onClose={() => setShowRoleModal(false)}
        >
          <form onSubmit={handleRoleSubmit}>
            {actionError && (
              <div className="alert alert-danger" style={{ marginBottom: 14 }}>
                <Icon name="shield" size={16} /> {actionError}
              </div>
            )}

            <div className="form-grid mb-16">
              <div className="form-group" style={{ margin: 0 }}>
                <label className="lbl">Role Name *</label>
                <input
                  type="text"
                  required
                  placeholder="Listing Specialist"
                  value={roleForm.name}
                  onChange={(e) => setRoleForm({ ...roleForm, name: e.target.value })}
                />
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="lbl">Role Code</label>
                <input
                  type="text"
                  placeholder="listing_specialist"
                  disabled={!!editingRole}
                  value={roleForm.code}
                  onChange={(e) => setRoleForm({ ...roleForm, code: e.target.value })}
                />
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: 16 }}>
              <label className="lbl">Description</label>
              <input
                type="text"
                placeholder="Can create properties and manage client leads"
                value={roleForm.description}
                onChange={(e) => setRoleForm({ ...roleForm, description: e.target.value })}
              />
            </div>

            {/* Permission Checkboxes */}
            <div style={{ marginBottom: 20 }}>
              <label className="lbl" style={{ marginBottom: 8, display: 'block' }}>
                Granular Permissions Matrix ({roleForm.permissions.length} selected)
              </label>

              <div style={{ maxHeight: 280, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 8, padding: 12 }}>
                {ALL_PERMISSIONS.map((group, gIdx) => (
                  <div key={gIdx} style={{ marginBottom: 14 }}>
                    <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--brand)', textTransform: 'uppercase', marginBottom: 6 }}>
                      {group.group}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 8 }}>
                      {group.perms.map((p) => {
                        const checked = roleForm.permissions.includes(p.code);
                        return (
                          <label
                            key={p.code}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 8,
                              fontSize: 12,
                              background: checked ? '#eff6ff' : 'var(--bg)',
                              border: `1px solid ${checked ? '#bfdbfe' : 'var(--border)'}`,
                              padding: '6px 10px',
                              borderRadius: 6,
                              cursor: 'pointer'
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => togglePermission(p.code)}
                            />
                            <span>{p.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="modal-foot">
              <button type="button" className="btn btn-outline" onClick={() => setShowRoleModal(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'Saving...' : editingRole ? 'Update Role' : 'Save Role'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Team Modal */}
      {showTeamModal && (
        <Modal title="Create Department / Team" onClose={() => setShowTeamModal(false)}>
          <form onSubmit={handleTeamSubmit}>
            {actionError && (
              <div className="alert alert-danger" style={{ marginBottom: 14 }}>
                <Icon name="shield" size={16} /> {actionError}
              </div>
            )}

            <div className="form-group" style={{ marginBottom: 14 }}>
              <label className="lbl">Department / Team Name *</label>
              <input
                type="text"
                required
                placeholder="Luxury Residential Sales"
                value={teamForm.name}
                onChange={(e) => setTeamForm({ ...teamForm, name: e.target.value })}
              />
            </div>

            <div className="form-group" style={{ marginBottom: 14 }}>
              <label className="lbl">Description</label>
              <input
                type="text"
                placeholder="High-value residential acquisition and buyer management"
                value={teamForm.description}
                onChange={(e) => setTeamForm({ ...teamForm, description: e.target.value })}
              />
            </div>

            <div className="form-group" style={{ marginBottom: 18 }}>
              <label className="lbl">Department Leader</label>
              <select
                value={teamForm.leader_id}
                onChange={(e) => setTeamForm({ ...teamForm, leader_id: e.target.value })}
              >
                <option value="">Select a team leader...</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.title || m.role})
                  </option>
                ))}
              </select>
            </div>

            <div className="modal-foot">
              <button type="button" className="btn btn-outline" onClick={() => setShowTeamModal(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'Saving...' : 'Create Department'}
              </button>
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
