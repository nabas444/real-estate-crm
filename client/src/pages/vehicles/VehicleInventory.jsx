import { useEffect, useState, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Layout from '../../components/Layout.jsx';
import { Button, Badge, Tabs, EmptyState, TableSkeleton, Modal, StatCard } from '../../components/ui.jsx';
import Icon from '../../components/Icon.jsx';
import { api, assetUrl } from '../../api.js';
import { money, num, label as fmtLabel, dateTime } from '../../format.js';
import { useAuth, can } from '../../auth.jsx';
import { useToast } from '../../components/Toast.jsx';
import Kanban from '../../components/Kanban.jsx';

const STATUS_TABS = [
  { value: '', label: 'All Inventory' },
  { value: 'available', label: 'Available' },
  { value: 'reserved', label: 'Reserved' },
  { value: 'sold', label: 'Sold' },
  { value: 'in_transit', label: 'In Transit' },
  { value: 'draft', label: 'Drafts' },
  { value: 'archived', label: 'Archived' },
];

const KANBAN_COLS = [
  { key: 'draft', title: 'Draft', accent: '#94a3b8' },
  { key: 'available', title: 'Available', accent: '#10b981' },
  { key: 'reserved', title: 'Reserved', accent: '#f59e0b' },
  { key: 'in_transit', title: 'In Transit', accent: '#3b82f6' },
  { key: 'sold', title: 'Sold', accent: '#6366f1' },
  { key: 'on_hold', title: 'On Hold', accent: '#ef4444' },
];

const BODY_TYPES = ['suv', 'sedan', 'hatchback', 'pickup', 'coupe', 'wagon', 'van', 'truck', 'crossover'];
const FUEL_TYPES = ['petrol', 'diesel', 'hybrid', 'electric', 'plug_in_hybrid'];
const CONDITIONS = ['new', 'used', 'certified_pre_owned'];

export default function VehicleInventory() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { user } = useAuth();
  const toast = useToast();

  const [data, setData] = useState(null);
  const [makes, setMakes] = useState([]);
  const [view, setView] = useState('table'); // 'table' | 'kanban'
  const [showFilters, setShowFilters] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [soldModalVehicle, setSoldModalVehicle] = useState(null);
  const [soldPrice, setSoldPrice] = useState('');
  const [soldSubmitting, setSoldSubmitting] = useState(false);
  const [carsEnabled, setCarsEnabled] = useState(true);

  const [filters, setFilters] = useState({
    q: params.get('q') || '',
    status: params.get('status') || '',
    make_id: '',
    body_type: '',
    fuel_type: '',
    condition: '',
    duty_status: '',
    min_price: '',
    max_price: '',
  });

  const loadMakes = useCallback(async () => {
    try {
      const res = await api.get('/vehicle-catalog/makes');
      setMakes(Array.isArray(res) ? res : res.items || []);
    } catch (_) {}
  }, []);

  const load = useCallback(async () => {
    const qs = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => v && qs.set(k, v));
    qs.set('limit', '100');
    setData(null);
    try {
      const res = await api.get(`/vehicles?${qs.toString()}`);
      setData(res);
    } catch (err) {
      setData({ items: [], total: 0 });
      toast.error(err.message || 'Failed to load vehicles');
    }
  }, [filters, toast]);

  useEffect(() => {
    loadMakes();
  }, [loadMakes]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    api.get('/settings').then((s) => {
      setCarsEnabled(s?.['modules.cars_enabled'] === true || s?.['modules.cars_enabled'] === 'true');
    }).catch(() => {});
  }, []);

  const setF = (k, v) => setFilters((f) => ({ ...f, [k]: v }));

  const handleSelectAll = (e) => {
    if (e.target.checked && data?.items) {
      setSelectedIds(data.items.map((i) => i.id));
    } else {
      setSelectedIds([]);
    }
  };

  const toggleSelect = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const handleBulkAction = async (action, value) => {
    if (!selectedIds.length) return;
    try {
      await api.post('/vehicles/bulk', { ids: selectedIds, action, value });
      toast.success(`Updated ${selectedIds.length} vehicles`);
      setSelectedIds([]);
      load();
    } catch (err) {
      toast.error(err.message || 'Bulk action failed');
    }
  };

  const handleDuplicate = async (id, e) => {
    e.stopPropagation();
    try {
      const copy = await api.post(`/vehicles/${id}/duplicate`);
      toast.success(`Duplicated as ${copy.stock_no}`);
      load();
    } catch (err) {
      toast.error(err.message || 'Duplicate failed');
    }
  };

  const handlePublishToggle = async (vehicle, e) => {
    e.stopPropagation();
    try {
      const nextPublished = !vehicle.published;
      await api.patch(`/vehicles/${vehicle.id}/publish`, { published: nextPublished });
      toast.success(nextPublished ? 'Listing published to marketplace' : 'Listing unpublished');
      load();
    } catch (err) {
      toast.error(err.message || 'Publish update failed');
    }
  };

  const handleStatusMove = async (vehicleId, toStatus) => {
    try {
      await api.patch(`/vehicles/${vehicleId}/status`, { status: toStatus });
      toast.success(`Status updated to ${toStatus}`);
      load();
    } catch (err) {
      toast.error(err.message || 'Status change failed');
    }
  };

  const submitMarkSold = async () => {
    if (!soldModalVehicle) return;
    setSoldSubmitting(true);
    try {
      const payload = soldPrice ? { sold_price: parseFloat(soldPrice) } : {};
      await api.patch(`/vehicles/${soldModalVehicle.id}/sold`, payload);
      toast.success(`${soldModalVehicle.title || soldModalVehicle.stock_no} marked as sold`);
      setSoldModalVehicle(null);
      setSoldPrice('');
      load();
    } catch (err) {
      toast.error(err.message || 'Failed to mark as sold');
    } finally {
      setSoldSubmitting(false);
    }
  };

  const exportCsv = () => {
    const qs = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => v && qs.set(k, v));
    qs.set('format', 'csv');
    window.open(`/api/vehicles?${qs.toString()}`, '_blank');
  };

  // Group items by status for Kanban
  const kanbanItems = {};
  KANBAN_COLS.forEach((col) => {
    kanbanItems[col.key] = (data?.items || []).filter((v) => v.status === col.key);
  });

  const availableCount = (data?.items || []).filter((v) => v.status === 'available').length;
  const totalValue = (data?.items || []).reduce((acc, v) => acc + (parseFloat(v.price) || 0), 0);

  return (
    <Layout
      title="Vehicles Inventory"
      actions={
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <div className="btn-group" style={{ display: 'flex', background: 'var(--card)', borderRadius: 8, border: '1px solid var(--line)' }}>
            <button
              type="button"
              className={`icon-btn ${view === 'table' ? 'active' : ''}`}
              onClick={() => setView('table')}
              title="Table View"
              style={{ padding: '6px 10px', background: view === 'table' ? 'var(--line)' : 'transparent', border: 'none', borderRadius: 6 }}
            >
              <Icon name="list" size={16} />
            </button>
            <button
              type="button"
              className={`icon-btn ${view === 'kanban' ? 'active' : ''}`}
              onClick={() => setView('kanban')}
              title="Kanban View"
              style={{ padding: '6px 10px', background: view === 'kanban' ? 'var(--line)' : 'transparent', border: 'none', borderRadius: 6 }}
            >
              <Icon name="grid" size={16} />
            </button>
          </div>

          <Button variant="ghost" icon="download" onClick={exportCsv}>
            Export CSV
          </Button>

          {can(user, 'vehicles:write') && (
            <Button variant="primary" icon="plus" onClick={() => navigate('/vehicles/new')}>
              Add Vehicle
            </Button>
          )}
        </div>
      }
    >
      {!carsEnabled && (
        <div style={{ background: '#fef3c7', border: '1px solid #fde68a', borderRadius: 8, padding: '12px 18px', marginBottom: 18, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#92400e', fontSize: 13.5, fontWeight: 600 }}>
            <Icon name="alertTriangle" size={18} />
            <span>The Cars marketplace is currently <strong>disabled</strong> in Agency Settings. The public <code>/cars</code> catalog is hidden from visitors.</span>
          </div>
          {can(user, 'admin', 'manager') && (
            <Button variant="outline" size="sm" onClick={() => navigate('/vehicles/settings')}>
              Open Cars Settings
            </Button>
          )}
        </div>
      )}

      {/* Quick KPIs */}
      <div className="stat-grid" style={{ marginBottom: 18 }}>
        <StatCard icon="car" tone="purple" label="Total In Stock" value={data ? num(data.total) : '—'} />
        <StatCard icon="checkCircle" tone="teal" label="Available For Sale" value={data ? num(availableCount) : '—'} />
        <StatCard icon="dollar" tone="purple" label="Active Inventory Value" value={data ? money(totalValue, 'ETB') : '—'} />
        <StatCard icon="clock" tone="teal" label="Pending Deals / Reserved" value={data ? num((data.items || []).filter((i) => i.status === 'reserved').length) : '—'} />
      </div>

      {/* Status tabs */}
      <div style={{ marginBottom: 16 }}>
        <Tabs tabs={STATUS_TABS} active={filters.status} onChange={(s) => setF('status', s)} />
      </div>

      {/* Main Filter Bar */}
      <div className="filters" role="search">
        <div className="search">
          <Icon name="search" size={15} />
          <input
            placeholder="Search stock #, make, model, trim, VIN, plate..."
            value={filters.q}
            onChange={(e) => {
              setF('q', e.target.value);
              setParams(e.target.value ? { q: e.target.value } : {});
            }}
          />
        </div>

        <select value={filters.make_id} onChange={(e) => setF('make_id', e.target.value)}>
          <option value="">All Makes</option>
          {makes.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>

        <select value={filters.body_type} onChange={(e) => setF('body_type', e.target.value)}>
          <option value="">All Body Types</option>
          {BODY_TYPES.map((b) => (
            <option key={b} value={b}>
              {fmtLabel(b)}
            </option>
          ))}
        </select>

        <select value={filters.fuel_type} onChange={(e) => setF('fuel_type', e.target.value)}>
          <option value="">All Fuel Types</option>
          {FUEL_TYPES.map((f) => (
            <option key={f} value={f}>
              {fmtLabel(f)}
            </option>
          ))}
        </select>

        <Button
          variant={showFilters ? 'primary' : 'ghost'}
          icon="sliders"
          size="sm"
          onClick={() => setShowFilters(!showFilters)}
        >
          More Filters
        </Button>
      </div>

      {/* Advanced Filter Drawer / Row */}
      {showFilters && (
        <div className="card" style={{ padding: 14, marginBottom: 18, background: 'var(--card-subtle, #f8fafc)' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
            <div>
              <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)' }}>Condition</label>
              <select value={filters.condition} onChange={(e) => setF('condition', e.target.value)} style={{ width: '100%', marginTop: 4 }}>
                <option value="">All Conditions</option>
                {CONDITIONS.map((c) => (
                  <option key={c} value={c}>
                    {fmtLabel(c)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)' }}>Duty Status</label>
              <select value={filters.duty_status} onChange={(e) => setF('duty_status', e.target.value)} style={{ width: '100%', marginTop: 4 }}>
                <option value="">All Duty Statuses</option>
                <option value="duty_paid">Duty Paid</option>
                <option value="duty_free">Duty Free</option>
                <option value="duty_unpaid">Duty Unpaid</option>
              </select>
            </div>

            <div>
              <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)' }}>Min Price (ETB)</label>
              <input
                type="number"
                placeholder="Min"
                value={filters.min_price}
                onChange={(e) => setF('min_price', e.target.value)}
                style={{ width: '100%', marginTop: 4 }}
              />
            </div>

            <div>
              <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)' }}>Max Price (ETB)</label>
              <input
                type="number"
                placeholder="Max"
                value={filters.max_price}
                onChange={(e) => setF('max_price', e.target.value)}
                style={{ width: '100%', marginTop: 4 }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Bulk Action Controls */}
      {selectedIds.length > 0 && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '10px 16px',
            background: 'var(--purple-subtle, #ede9fe)',
            borderRadius: 8,
            marginBottom: 16,
            border: '1px solid #c4b5fd',
          }}
        >
          <span style={{ fontSize: 13, fontWeight: 600 }}>
            {selectedIds.length} vehicle{selectedIds.length > 1 ? 's' : ''} selected
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <Button size="sm" variant="ghost" onClick={() => handleBulkAction('publish', true)}>
              Publish
            </Button>
            <Button size="sm" variant="ghost" onClick={() => handleBulkAction('publish', false)}>
              Unpublish
            </Button>
            <Button size="sm" variant="ghost" onClick={() => handleBulkAction('status', 'available')}>
              Mark Available
            </Button>
            {can(user, 'vehicles:delete') && (
              <Button size="sm" variant="danger" onClick={() => handleBulkAction('delete')}>
                Delete
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => setSelectedIds([])}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {/* Content Rendering */}
      {!data ? (
        <TableSkeleton rows={6} cols={6} />
      ) : data.items?.length === 0 ? (
        <EmptyState
          icon="car"
          title="No vehicles found"
          sub="Try adjusting your filters or add a new vehicle listing to your inventory."
          action={
            can(user, 'vehicles:write')
              ? { label: 'Add First Vehicle', onClick: () => navigate('/vehicles/new') }
              : null
          }
        />
      ) : view === 'kanban' ? (
        <Kanban
          columns={KANBAN_COLS}
          items={kanbanItems}
          getId={(item) => item.id}
          onMove={handleStatusMove}
          onCardClick={(item) => navigate(`/vehicles/${item.id}`)}
          renderCard={(item) => (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {item.cover_image && (
                <img
                  src={assetUrl(item.cover_image)}
                  alt={item.title}
                  style={{ width: '100%', height: 110, objectFit: 'cover', borderRadius: 6 }}
                  loading="lazy"
                />
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)' }}>{item.stock_no}</span>
                <span style={{ fontSize: 11, fontWeight: 700, color: item.published ? '#10b981' : '#94a3b8' }}>
                  {item.published ? '● Live' : '○ Offline'}
                </span>
              </div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>
                {item.year} {item.make_name} {item.model_name}
              </div>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                {item.mileage_km ? `${num(item.mileage_km)} km` : '0 km'} • {fmtLabel(item.fuel_type)}
              </div>
              <div style={{ fontWeight: 800, fontSize: 15, color: 'var(--ink)' }}>
                {money(item.price, item.currency || 'ETB')}
              </div>
            </div>
          )}
        />
      ) : (
        <div className="table-wrap card" style={{ padding: 0 }}>
          <table className="tbl">
            <thead>
              <tr>
                <th style={{ width: 40, textAlign: 'center' }}>
                  <input
                    type="checkbox"
                    checked={selectedIds.length === data.items.length && data.items.length > 0}
                    onChange={handleSelectAll}
                  />
                </th>
                <th style={{ width: 70 }}>Photo</th>
                <th>Stock / Vehicle</th>
                <th>Price & Duty</th>
                <th>Mileage & Specs</th>
                <th>Status</th>
                <th>Marketplace</th>
                <th style={{ width: 60, textAlign: 'center' }}>Stats</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((v) => (
                <tr
                  key={v.id}
                  onClick={() => navigate(`/vehicles/${v.id}`)}
                  style={{ cursor: 'pointer' }}
                >
                  <td onClick={(e) => e.stopPropagation()} style={{ textAlign: 'center' }}>
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(v.id)}
                      onChange={() => toggleSelect(v.id)}
                    />
                  </td>
                  <td>
                    {v.cover_image ? (
                      <img
                        src={assetUrl(v.cover_image)}
                        alt={v.title}
                        style={{ width: 56, height: 42, objectFit: 'cover', borderRadius: 6 }}
                        loading="lazy"
                      />
                    ) : (
                      <div
                        style={{
                          width: 56,
                          height: 42,
                          borderRadius: 6,
                          background: 'var(--line)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: 'var(--muted)',
                        }}
                      >
                        <Icon name="car" size={20} />
                      </div>
                    )}
                  </td>
                  <td>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>
                      {v.year} {v.make_name} {v.model_name} {v.trim || ''}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                      <span style={{ fontWeight: 600 }}>{v.stock_no}</span>
                      {v.vin ? ` • VIN: ...${v.vin.slice(-6)}` : ''}
                      {v.plate_number ? ` • Plate: ${v.plate_number}` : ''}
                    </div>
                  </td>
                  <td>
                    <div style={{ fontWeight: 800, fontSize: 14 }}>
                      {money(v.price, v.currency || 'ETB')}
                    </div>
                    <div style={{ marginTop: 2 }}>
                      <Badge status={v.duty_status || 'duty_paid'}>
                        {fmtLabel(v.duty_status || 'duty_paid')}
                      </Badge>
                    </div>
                  </td>
                  <td>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>
                      {v.mileage_km != null ? `${num(v.mileage_km)} km` : '—'}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>
                      {fmtLabel(v.transmission)} • {fmtLabel(v.fuel_type)} • {fmtLabel(v.body_type)}
                    </div>
                  </td>
                  <td>
                    <Badge status={v.status}>{fmtLabel(v.status)}</Badge>
                  </td>
                  <td>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        fontSize: 12,
                        fontWeight: 700,
                        color: v.published ? '#10b981' : 'var(--muted)',
                      }}
                    >
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: v.published ? '#10b981' : '#94a3b8' }} />
                      {v.published ? 'Published' : 'Hidden'}
                    </span>
                  </td>
                  <td style={{ textAlign: 'center', fontSize: 12, color: 'var(--muted)' }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Icon name="eye" size={13} /> <span>{v.views || 0}</span>
                    </div>
                    <br />
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Icon name="message" size={13} /> <span>{v.inquiries || 0}</span>
                    </div>
                  </td>
                  <td style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                    <div style={{ display: 'inline-flex', gap: 6 }}>
                      {can(user, 'vehicles:write') && (
                        <button
                          type="button"
                          className="icon-btn"
                          title={v.published ? 'Unpublish' : 'Publish'}
                          onClick={(e) => handlePublishToggle(v, e)}
                        >
                          <Icon name={v.published ? 'eye' : 'eye'} size={15} style={{ opacity: v.published ? 1 : 0.4 }} />
                        </button>
                      )}
                      {can(user, 'vehicles:write') && (
                        <button
                          type="button"
                          className="icon-btn"
                          title="Duplicate listing"
                          onClick={(e) => handleDuplicate(v.id, e)}
                        >
                          <Icon name="layers" size={15} />
                        </button>
                      )}
                      {v.status !== 'sold' && can(user, 'vehicles:write') && (
                        <button
                          type="button"
                          className="icon-btn"
                          title="Mark as Sold"
                          style={{ color: '#10b981' }}
                          onClick={() => {
                            setSoldModalVehicle(v);
                            setSoldPrice(v.price || '');
                          }}
                        >
                          <Icon name="checkCircle" size={15} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="icon-btn"
                        title="Edit Vehicle"
                        onClick={() => navigate(`/vehicles/${v.id}/edit`)}
                      >
                        <Icon name="edit" size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Mark As Sold Modal */}
      {soldModalVehicle && (
        <Modal
          title={`Mark ${soldModalVehicle.title || soldModalVehicle.stock_no} as Sold`}
          onClose={() => setSoldModalVehicle(null)}
          size="sm"
          footer={
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, width: '100%' }}>
              <Button variant="ghost" onClick={() => setSoldModalVehicle(null)} disabled={soldSubmitting}>
                Cancel
              </Button>
              <Button variant="primary" onClick={submitMarkSold} disabled={soldSubmitting}>
                {soldSubmitting ? 'Recording Sale...' : 'Confirm Sale'}
              </Button>
            </div>
          }
        >
          <div style={{ padding: '8px 0', display: 'flex', flexDirection: 'column', gap: 14 }}>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)', lineHeight: 1.5 }}>
              This will mark the vehicle as <strong>SOLD</strong>, record the sold date, close linked deals, and compute your final gross margin.
            </p>
            <div>
              <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                Final Sold Price ({soldModalVehicle.currency || 'ETB'})
              </label>
              <input
                type="number"
                value={soldPrice}
                onChange={(e) => setSoldPrice(e.target.value)}
                placeholder="Sold price"
                style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid var(--line)' }}
              />
            </div>
          </div>
        </Modal>
      )}
    </Layout>
  );
}
