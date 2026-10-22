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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, maxWidth: 960, width: '100%' }}>
      <Card>
        <div className="settings-section-head">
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
                className="partner-item-row"
                style={{
                  background: p.visible ? '#ffffff' : '#f8fafc',
                  opacity: p.visible ? 1 : 0.6,
                }}
              >
                <div className="partner-item-info">
                  <div className="partner-item-icon">
                    <Icon name="briefcase" size={18} />
                  </div>
                  <div className="partner-item-details">
                    <div className="partner-item-name">
                      {p.name}
                    </div>
                    <div className="partner-item-meta">
                      <span>{p.category}</span>
                      {p.website_url && (
                        <span className="partner-item-url">
                          • {p.website_url}
                        </span>
                      )}
                      <span>• Order: #{p.display_order}</span>
                    </div>
                  </div>
                </div>

                <div className="partner-item-actions">
                  <button
                    type="button"
                    onClick={() => toggleVisibility(p)}
                    className={`partner-btn-status ${p.visible ? 'visible' : 'hidden'}`}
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

            <div className="partner-modal-grid">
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

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 16 }}>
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

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, marginTop: 10, flexWrap: 'wrap' }}>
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
