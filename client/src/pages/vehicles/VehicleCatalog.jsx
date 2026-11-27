import { useEffect, useState, useCallback } from 'react';
import Layout from '../../components/Layout.jsx';
import { Button, Card, CardHead, Tabs, Badge, PageLoading, Modal, ConfirmModal } from '../../components/ui.jsx';
import Icon from '../../components/Icon.jsx';
import { api, assetUrl } from '../../api.js';
import { useAuth, can } from '../../auth.jsx';
import { useToast } from '../../components/Toast.jsx';
import { label as fmtLabel } from '../../format.js';

const CATALOG_TABS = [
  { value: 'makes', label: 'Car Makes & Brands' },
  { value: 'models', label: 'Models Catalog' },
  { value: 'features', label: 'Master Feature Tags' },
];

const BODY_TYPES = [
  'suv', 'sedan', 'hatchback', 'pickup', 'coupe', 'wagon',
  'van', 'minivan', 'truck', 'crossover', 'convertible'
];

const FEATURE_CATEGORIES = ['Safety', 'Comfort', 'Technology', 'Exterior', 'Interior', 'Performance'];

export default function VehicleCatalog() {
  const { user } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState('makes');
  const [loading, setLoading] = useState(true);

  const [makes, setMakes] = useState([]);
  const [models, setModels] = useState([]);
  const [features, setFeatures] = useState([]);

  const [selectedMakeFilter, setSelectedMakeFilter] = useState('');

  // Make Modal
  const [makeModal, setMakeModal] = useState(false);
  const [editingMake, setEditingMake] = useState(null);
  const [makeForm, setMakeForm] = useState({ name: '', country: '', popular: false, sort_order: 0, logo_url: '' });

  // Model Modal
  const [modelModal, setModelModal] = useState(false);
  const [editingModel, setEditingModel] = useState(null);
  const [modelForm, setModelForm] = useState({ make_id: '', name: '', body_type: 'suv', year_start: 2010, year_end: '', popular: false });

  // Feature Modal
  const [featureModal, setFeatureModal] = useState(false);
  const [editingFeature, setEditingFeature] = useState(null);
  const [featureForm, setFeatureForm] = useState({ key: '', name: '', category: 'Safety', icon: '', description: '' });

  // Delete
  const [deleteTarget, setDeleteTarget] = useState(null); // { type, id, name }

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [makesRes, modelsRes, featuresRes] = await Promise.all([
        api.get('/vehicle-catalog/makes'),
        api.get('/vehicle-catalog/models'),
        api.get('/vehicle-catalog/features'),
      ]);
      setMakes(Array.isArray(makesRes) ? makesRes : makesRes.items || []);
      setModels(Array.isArray(modelsRes) ? modelsRes : modelsRes.items || []);
      setFeatures(Array.isArray(featuresRes) ? featuresRes : featuresRes.items || []);
    } catch (err) {
      toast.error(err.message || 'Failed to load catalog');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Make operations
  const openAddMake = () => {
    setEditingMake(null);
    setMakeForm({ name: '', country: '', popular: false, sort_order: makes.length + 1, logo_url: '' });
    setMakeModal(true);
  };

  const openEditMake = (m) => {
    setEditingMake(m);
    setMakeForm({ name: m.name, country: m.country || '', popular: Boolean(m.popular), sort_order: m.sort_order || 0, logo_url: m.logo_url || '' });
    setMakeModal(true);
  };

  const saveMake = async (e) => {
    e.preventDefault();
    if (!makeForm.name) return toast.error('Make name is required');
    try {
      if (editingMake) {
        await api.put(`/vehicle-catalog/makes/${editingMake.id}`, makeForm);
        toast.success('Make updated');
      } else {
        await api.post('/vehicle-catalog/makes', makeForm);
        toast.success('Make added');
      }
      setMakeModal(false);
      loadData();
    } catch (err) {
      toast.error(err.message || 'Failed to save make');
    }
  };

  // Model operations
  const openAddModel = () => {
    setEditingModel(null);
    setModelForm({
      make_id: selectedMakeFilter || (makes[0]?.id || ''),
      name: '',
      body_type: 'suv',
      year_start: 2015,
      year_end: '',
      popular: false,
    });
    setModelModal(true);
  };

  const openEditModel = (m) => {
    setEditingModel(m);
    setModelForm({
      make_id: m.make_id,
      name: m.name,
      body_type: m.body_type || 'suv',
      year_start: m.year_start || 2015,
      year_end: m.year_end || '',
      popular: Boolean(m.popular),
    });
    setModelModal(true);
  };

  const saveModel = async (e) => {
    e.preventDefault();
    if (!modelForm.make_id) return toast.error('Make is required');
    if (!modelForm.name) return toast.error('Model name is required');
    try {
      const payload = {
        ...modelForm,
        make_id: parseInt(modelForm.make_id, 10),
        year_start: modelForm.year_start ? parseInt(modelForm.year_start, 10) : null,
        year_end: modelForm.year_end ? parseInt(modelForm.year_end, 10) : null,
      };
      if (editingModel) {
        await api.put(`/vehicle-catalog/models/${editingModel.id}`, payload);
        toast.success('Model updated');
      } else {
        await api.post('/vehicle-catalog/models', payload);
        toast.success('Model added');
      }
      setModelModal(false);
      loadData();
    } catch (err) {
      toast.error(err.message || 'Failed to save model');
    }
  };

  // Feature operations
  const openAddFeature = () => {
    setEditingFeature(null);
    setFeatureForm({ key: '', name: '', category: 'Safety', icon: '', description: '' });
    setFeatureModal(true);
  };

  const openEditFeature = (f) => {
    setEditingFeature(f);
    setFeatureForm({ key: f.key, name: f.name, category: f.category || 'Safety', icon: f.icon || '', description: f.description || '' });
    setFeatureModal(true);
  };

  const saveFeature = async (e) => {
    e.preventDefault();
    if (!featureForm.key) return toast.error('Feature key identifier is required');
    if (!featureForm.name) return toast.error('Feature display name is required');
    try {
      if (editingFeature) {
        await api.put(`/vehicle-catalog/features/${editingFeature.id}`, featureForm);
        toast.success('Feature updated');
      } else {
        await api.post('/vehicle-catalog/features', featureForm);
        toast.success('Feature added');
      }
      setFeatureModal(false);
      loadData();
    } catch (err) {
      toast.error(err.message || 'Failed to save feature');
    }
  };

  // Delete execution
  const executeDelete = async () => {
    if (!deleteTarget) return;
    try {
      const { type, id } = deleteTarget;
      await api.delete(`/vehicle-catalog/${type}/${id}`);
      toast.success(`${fmtLabel(type)} removed`);
      setDeleteTarget(null);
      loadData();
    } catch (err) {
      toast.error(err.message || 'Delete failed');
    }
  };

  if (loading) return <PageLoading />;

  const filteredModels = selectedMakeFilter
    ? models.filter((m) => String(m.make_id) === String(selectedMakeFilter))
    : models;

  return (
    <Layout
      title="Vehicle Catalog Management"
      actions={
        can(user, 'vehicle_catalog:write', 'admin', 'manager') && (
          <div style={{ display: 'flex', gap: 10 }}>
            {tab === 'makes' && (
              <Button variant="primary" icon="plus" onClick={openAddMake}>
                Add Make / Brand
              </Button>
            )}
            {tab === 'models' && (
              <Button variant="primary" icon="plus" onClick={openAddModel}>
                Add Model
              </Button>
            )}
            {tab === 'features' && (
              <Button variant="primary" icon="plus" onClick={openAddFeature}>
                Add Feature Tag
              </Button>
            )}
          </div>
        )
      }
    >
      <div style={{ marginBottom: 16 }}>
        <Tabs tabs={CATALOG_TABS} active={tab} onChange={setTab} />
      </div>

      {/* MAKES TAB */}
      {tab === 'makes' && (
        <Card>
          <CardHead title="Automotive Makes & Brands" sub="Manage brands visible on public marketplace and filters" />
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th style={{ width: 60 }}>Logo</th>
                  <th>Brand Name</th>
                  <th>Country</th>
                  <th>Marketplace Status</th>
                  <th style={{ width: 80 }}>Sort</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {makes.map((m) => (
                  <tr key={m.id}>
                    <td>
                      {m.logo_url ? (
                        <img src={assetUrl(m.logo_url)} alt={m.name} style={{ width: 36, height: 36, objectFit: 'contain' }} />
                      ) : (
                        <div
                          style={{
                            width: 36,
                            height: 36,
                            borderRadius: 6,
                            background: 'var(--line)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 12,
                            fontWeight: 800,
                          }}
                        >
                          {m.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                    </td>
                    <td style={{ fontWeight: 700, fontSize: 14 }}>{m.name}</td>
                    <td>{m.country || 'Global'}</td>
                    <td>
                      {m.popular ? (
                        <Badge status="success">Featured Brand</Badge>
                      ) : (
                        <span className="muted" style={{ fontSize: 12 }}>Standard</span>
                      )}
                    </td>
                    <td>{m.sort_order || 0}</td>
                    <td style={{ textAlign: 'right' }}>
                      {can(user, 'vehicle_catalog:write', 'admin', 'manager') && (
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button type="button" className="icon-btn" onClick={() => openEditMake(m)} title="Edit Make">
                            <Icon name="edit" size={15} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ color: '#ef4444' }}
                            onClick={() => setDeleteTarget({ type: 'makes', id: m.id, name: m.name })}
                            title="Delete Make"
                          >
                            <Icon name="trash" size={15} />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* MODELS TAB */}
      {tab === 'models' && (
        <Card>
          <CardHead title="Car Models Catalog">
            <select
              value={selectedMakeFilter}
              onChange={(e) => setSelectedMakeFilter(e.target.value)}
              style={{ minWidth: 180 }}
            >
              <option value="">All Makes ({models.length} models)</option>
              {makes.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </CardHead>

          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Make</th>
                  <th>Model Name</th>
                  <th>Default Body Type</th>
                  <th>Production Years</th>
                  <th>Popular</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredModels.map((mod) => (
                  <tr key={mod.id}>
                    <td style={{ fontWeight: 700 }}>{mod.make_name}</td>
                    <td style={{ fontWeight: 800, fontSize: 14 }}>{mod.name}</td>
                    <td>
                      <Badge status="info">{fmtLabel(mod.body_type)}</Badge>
                    </td>
                    <td style={{ fontSize: 13, color: 'var(--muted)' }}>
                      {mod.year_start || '—'} {mod.year_end ? `– ${mod.year_end}` : '– Present'}
                    </td>
                    <td>
                      {mod.popular ? (
                        <span style={{ color: '#10b981', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <Icon name="star" size={12} style={{ fill: 'currentColor' }} />
                          <span>Popular</span>
                        </span>
                      ) : '—'}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      {can(user, 'vehicle_catalog:write', 'admin', 'manager') && (
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button type="button" className="icon-btn" onClick={() => openEditModel(mod)} title="Edit Model">
                            <Icon name="edit" size={15} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ color: '#ef4444' }}
                            onClick={() => setDeleteTarget({ type: 'models', id: mod.id, name: `${mod.make_name} ${mod.name}` })}
                            title="Delete Model"
                          >
                            <Icon name="trash" size={15} />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* FEATURES TAB */}
      {tab === 'features' && (
        <Card>
          <CardHead title="Master Feature Equipment Tags" sub="Tags available for dealers to tick on vehicle listings" />
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Category</th>
                  <th>Display Name</th>
                  <th>System Key</th>
                  <th>Description</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {features.map((f) => (
                  <tr key={f.id}>
                    <td>
                      <Badge status="purple">{f.category || 'General'}</Badge>
                    </td>
                    <td style={{ fontWeight: 700 }}>{f.name}</td>
                    <td style={{ fontFamily: 'monospace', fontSize: 12, color: 'var(--muted)' }}>{f.key}</td>
                    <td style={{ fontSize: 13, color: 'var(--muted)' }}>{f.description || '—'}</td>
                    <td style={{ textAlign: 'right' }}>
                      {can(user, 'vehicle_catalog:write', 'admin', 'manager') && (
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button type="button" className="icon-btn" onClick={() => openEditFeature(f)} title="Edit Feature">
                            <Icon name="edit" size={15} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ color: '#ef4444' }}
                            onClick={() => setDeleteTarget({ type: 'features', id: f.id, name: f.name })}
                            title="Delete Feature"
                          >
                            <Icon name="trash" size={15} />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Make Modal */}
      {makeModal && (
        <Modal
          title={editingMake ? 'Edit Brand / Make' : 'Add Brand / Make'}
          onClose={() => setMakeModal(false)}
          size="sm"
          footer={
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, width: '100%' }}>
              <Button variant="ghost" onClick={() => setMakeModal(false)}>Cancel</Button>
              <Button variant="primary" onClick={saveMake}>Save Make</Button>
            </div>
          }
        >
          <form onSubmit={saveMake} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label className="required">Brand Name</label>
              <input
                type="text"
                placeholder="e.g. Toyota, BYD, Mercedes-Benz"
                value={makeForm.name}
                onChange={(e) => setMakeForm({ ...makeForm, name: e.target.value })}
                required
                style={{ width: '100%' }}
              />
            </div>
            <div>
              <label>Country of Origin</label>
              <input
                type="text"
                placeholder="e.g. Japan, Germany, China, USA"
                value={makeForm.country}
                onChange={(e) => setMakeForm({ ...makeForm, country: e.target.value })}
                style={{ width: '100%' }}
              />
            </div>
            <div>
              <label>Sort Priority Order</label>
              <input
                type="number"
                value={makeForm.sort_order}
                onChange={(e) => setMakeForm({ ...makeForm, sort_order: parseInt(e.target.value, 10) || 0 })}
                style={{ width: '100%' }}
              />
            </div>
            <div style={{ padding: '6px 0' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={makeForm.popular}
                  onChange={(e) => setMakeForm({ ...makeForm, popular: e.target.checked })}
                />
                Mark as Popular (Show in Brand Grid on Marketplace)
              </label>
            </div>
          </form>
        </Modal>
      )}

      {/* Model Modal */}
      {modelModal && (
        <Modal
          title={editingModel ? 'Edit Model' : 'Add Model'}
          onClose={() => setModelModal(false)}
          size="sm"
          footer={
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, width: '100%' }}>
              <Button variant="ghost" onClick={() => setModelModal(false)}>Cancel</Button>
              <Button variant="primary" onClick={saveModel}>Save Model</Button>
            </div>
          }
        >
          <form onSubmit={saveModel} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label className="required">Make</label>
              <select
                value={modelForm.make_id}
                onChange={(e) => setModelForm({ ...modelForm, make_id: e.target.value })}
                required
                style={{ width: '100%' }}
              >
                <option value="">Select Make</option>
                {makes.map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="required">Model Name</label>
              <input
                type="text"
                placeholder="e.g. RAV4, Atto 3, Land Cruiser, Elantra"
                value={modelForm.name}
                onChange={(e) => setModelForm({ ...modelForm, name: e.target.value })}
                required
                style={{ width: '100%' }}
              />
            </div>
            <div>
              <label>Default Body Type</label>
              <select
                value={modelForm.body_type}
                onChange={(e) => setModelForm({ ...modelForm, body_type: e.target.value })}
                style={{ width: '100%' }}
              >
                {BODY_TYPES.map((b) => (
                  <option key={b} value={b}>{fmtLabel(b)}</option>
                ))}
              </select>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div>
                <label>Year Start</label>
                <input
                  type="number"
                  value={modelForm.year_start}
                  onChange={(e) => setModelForm({ ...modelForm, year_start: e.target.value })}
                  style={{ width: '100%' }}
                />
              </div>
              <div>
                <label>Year End (Leave blank if active)</label>
                <input
                  type="number"
                  value={modelForm.year_end}
                  onChange={(e) => setModelForm({ ...modelForm, year_end: e.target.value })}
                  style={{ width: '100%' }}
                />
              </div>
            </div>
            <div style={{ padding: '6px 0' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={modelForm.popular}
                  onChange={(e) => setModelForm({ ...modelForm, popular: e.target.checked })}
                />
                Mark as Popular Model
              </label>
            </div>
          </form>
        </Modal>
      )}

      {/* Feature Modal */}
      {featureModal && (
        <Modal
          title={editingFeature ? 'Edit Feature Tag' : 'Add Feature Tag'}
          onClose={() => setFeatureModal(false)}
          size="sm"
          footer={
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, width: '100%' }}>
              <Button variant="ghost" onClick={() => setFeatureModal(false)}>Cancel</Button>
              <Button variant="primary" onClick={saveFeature}>Save Feature</Button>
            </div>
          }
        >
          <form onSubmit={saveFeature} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label className="required">System Key Identifier (snake_case)</label>
              <input
                type="text"
                placeholder="e.g. panoramic_sunroof, lane_assist"
                value={featureForm.key}
                onChange={(e) => setFeatureForm({ ...featureForm, key: e.target.value.toLowerCase().replace(/\s+/g, '_') })}
                disabled={Boolean(editingFeature)}
                required
                style={{ width: '100%' }}
              />
            </div>
            <div>
              <label className="required">Display Name</label>
              <input
                type="text"
                placeholder="e.g. Panoramic Sunroof"
                value={featureForm.name}
                onChange={(e) => setFeatureForm({ ...featureForm, name: e.target.value })}
                required
                style={{ width: '100%' }}
              />
            </div>
            <div>
              <label>Category</label>
              <select
                value={featureForm.category}
                onChange={(e) => setFeatureForm({ ...featureForm, category: e.target.value })}
                style={{ width: '100%' }}
              >
                {FEATURE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label>Description</label>
              <textarea
                rows={2}
                placeholder="Short explanation of what this equipment provides..."
                value={featureForm.description}
                onChange={(e) => setFeatureForm({ ...featureForm, description: e.target.value })}
                style={{ width: '100%' }}
              />
            </div>
          </form>
        </Modal>
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Remove Catalog Entry"
        message={`Are you sure you want to remove "${deleteTarget?.name}"?`}
        tone="danger"
        confirmText="Remove"
        onConfirm={executeDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </Layout>
  );
}
