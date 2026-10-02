import { useState, useEffect } from 'react';
import { Card, CardHead, Button, Modal, ConfirmModal, PageLoading, EmptyState } from './ui.jsx';
import Icon from './Icon.jsx';
import { api } from '../api.js';
import { useToast } from './Toast.jsx';

export default function PartnersTab() {
  const toast = useToast();
  const [partners, setPartners] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingPartner, setEditingPartner] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    name: '',
    category: 'Architecture & Design',
    website_url: '',
    logo_url: '',
    display_order: 0,
    visible: true,
  });

  const loadPartners = async () => {
    setLoading(true);
    try {
      const res = await api.get('/partners');
      setPartners(res.items || []);
    } catch (err) {
      toast.error(err.message || 'Failed to load partners');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPartners();
  }, []);

  const openCreateModal = () => {
    setEditingPartner(null);
    setForm({
      name: '',
      category: 'Architecture & Design',
      website_url: '',
      logo_url: '',
      display_order: partners.length + 1,
      visible: true,
    });
    setModalOpen(true);
  };

  const openEditModal = (p) => {
    setEditingPartner(p);
    setForm({
      name: p.name,
      category: p.category || 'Architecture & Design',
      website_url: p.website_url || '',
      logo_url: p.logo_url || '',
      display_order: p.display_order ?? 0,
      visible: p.visible !== false,
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.error('Partner name is required');
      return;
    }

    try {
      if (editingPartner) {
        await api.put(`/partners/${editingPartner.id}`, form);
        toast.success(`Partner "${form.name}" updated`);
      } else {
        await api.post('/partners', form);
        toast.success(`Partner "${form.name}" added`);
      }
      setModalOpen(false);
      loadPartners();
    } catch (err) {
      toast.error(err.message || 'Failed to save partner');
    }
  };

  const toggleVisibility = async (p) => {
    try {
      await api.put(`/partners/${p.id}`, { ...p, visible: !p.visible });
      toast.success(!p.visible ? `${p.name} is now visible` : `${p.name} hidden`);
      loadPartners();
    } catch (err) {
      toast.error(err.message || 'Failed to update visibility');
    }
  };

  const deletePartner = (p) => {
    setDeleteTarget(p);
  };

  const confirmDeletePartner = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/partners/${deleteTarget.id}`);
      toast.success('Partner deleted');
      setDeleteTarget(null);
      loadPartners();
    } catch (err) {
      toast.error(err.message || 'Failed to delete partner');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, maxWidth: 960 }}>
      <Card>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <CardHead
            title="Trusted Real Estate Partners & Agencies"
            sub="Manage partner organizations displayed on the infinite auto-scrolling marquee"
          />
          <Button variant="primary" icon="plus" onClick={openCreateModal}>
            Add Partner
          </Button>
        </div>

        {loading ? (
          <PageLoading />
        ) : partners.length === 0 ? (
          <EmptyState
            icon="briefcase"
            title="No partners added yet"
            sub="Add partner agencies, lenders, inspection firms, or architectural collaborators."
            action={
              <Button variant="primary" icon="plus" onClick={openCreateModal}>
                Add First Partner
              </Button>
            }
          />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {partners.map((p) => (
              <div
                key={p.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '16px 20px',
                  borderRadius: 14,
                  background: p.visible ? '#ffffff' : '#f8fafc',
                  border: '1px solid #e2e8f0',
                  opacity: p.visible ? 1 : 0.6,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 10,
                      background: '#eff6ff',
                      color: '#2563eb',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Icon name="briefcase" size={18} />
                  </div>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 14, color: '#0f172a' }}>
                      {p.name}
                    </div>
                    <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
                      {p.category} {p.website_url && `• ${p.website_url}`} • Order: #{p.display_order}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => toggleVisibility(p)}
                    style={{
                      padding: '6px 12px',
                      borderRadius: 8,
                      border: 'none',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                      background: p.visible ? '#ecfdf5' : '#f1f5f9',
                      color: p.visible ? '#059669' : '#64748b',
                    }}
                  >
                    {p.visible ? 'Visible' : 'Hidden'}
                  </button>
                  <Button variant="ghost" sm icon="edit" onClick={() => openEditModal(p)}>
                    Edit
                  </Button>
                  <Button variant="danger" sm icon="trash" onClick={() => deletePartner(p)}>
                    Delete
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Add/Edit Modal */}
      {modalOpen && (
        <Modal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          title={editingPartner ? 'Edit Partner' : 'Add Partner'}
          subtitle="Configure partner organization details for public carousel"
          maxWidth={500}
        >
          <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>
                Partner / Agency Name *
              </label>
              <input
                required
                placeholder="e.g. Apex Property Title & Escrow"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid #cbd5e1' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>
                Industry / Category
              </label>
              <input
                placeholder="e.g. Architecture & Design, Escrow, Legal"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid #cbd5e1' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>
                Website URL
              </label>
              <input
                placeholder="https://example.com"
                value={form.website_url}
                onChange={(e) => setForm({ ...form, website_url: e.target.value })}
                style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid #cbd5e1' }}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>
                  Display Order
                </label>
                <input
                  type="number"
                  value={form.display_order}
                  onChange={(e) => setForm({ ...form, display_order: parseInt(e.target.value) || 0 })}
                  style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid #cbd5e1' }}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 26 }}>
                <input
                  type="checkbox"
                  id="p_visible"
                  checked={form.visible}
                  onChange={(e) => setForm({ ...form, visible: e.target.checked })}
                  style={{ width: 16, height: 16 }}
                />
                <label htmlFor="p_visible" style={{ fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
                  Visible on Portal
                </label>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, marginTop: 10 }}>
              <Button type="button" variant="ghost" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary">
                {editingPartner ? 'Save Changes' : 'Create Partner'}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {deleteTarget && (
        <ConfirmModal
          isOpen={Boolean(deleteTarget)}
          title="Delete Partner"
          message={`Are you sure you want to permanently delete "${deleteTarget.name}"?`}
          confirmText="Delete Partner"
          tone="danger"
          onConfirm={confirmDeletePartner}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}
