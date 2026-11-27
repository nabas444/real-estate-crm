import { useEffect, useState, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Layout from '../../components/Layout.jsx';
import { Button, Card, CardHead, Badge, Tabs, PageLoading, Modal, ConfirmModal, StatCard } from '../../components/ui.jsx';
import Icon from '../../components/Icon.jsx';
import { api, assetUrl } from '../../api.js';
import { money, num, label as fmtLabel, dateTime } from '../../format.js';
import { useAuth, can } from '../../auth.jsx';
import { useToast } from '../../components/Toast.jsx';
import FileUploader from '../../components/FileUploader.jsx';

const DETAIL_TABS = [
  { value: 'overview', label: 'Overview & Specs' },
  { value: 'expenses', label: 'Expenses & Margin' },
  { value: 'inspections', label: 'Inspections' },
  { value: 'price_history', label: 'Price History' },
  { value: 'documents', label: 'Documents' },
];

const EXPENSE_CATEGORIES = [
  'inspection', 'repair', 'detailing', 'transport', 'customs', 'parts', 'legal', 'other'
];

export default function VehicleDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();

  const [vehicle, setVehicle] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('overview');

  // Sub-resources
  const [expenses, setExpenses] = useState([]);
  const [inspections, setInspections] = useState([]);
  const [priceHistory, setPriceHistory] = useState([]);

  // Modals
  const [soldModal, setSoldModal] = useState(false);
  const [soldPrice, setSoldPrice] = useState('');
  const [soldLoading, setSoldLoading] = useState(false);

  const [deleteModal, setDeleteModal] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // Expense Modal
  const [expenseModal, setExpenseModal] = useState(false);
  const [expenseForm, setExpenseForm] = useState({
    category: 'detailing',
    amount: '',
    vendor: '',
    paid_at: new Date().toISOString().slice(0, 10),
    notes: '',
  });

  // Inspection Modal
  const [inspectionModal, setInspectionModal] = useState(false);
  const [inspectionForm, setInspectionForm] = useState({
    overall_score: 90,
    notes: '',
    show_publicly: false,
    checklist: {
      engine: 'pass',
      transmission: 'pass',
      brakes: 'pass',
      suspension: 'pass',
      electrical: 'pass',
      air_conditioning: 'pass',
      body_and_paint: 'pass',
      tires: 'pass',
      interior: 'pass',
    },
  });

  const loadVehicle = useCallback(async () => {
    try {
      const v = await api.get(`/vehicles/${id}`);
      setVehicle(v);
      setSoldPrice(v.price || '');
    } catch (err) {
      toast.error(err.message || 'Failed to load vehicle details');
      navigate('/vehicles');
    } finally {
      setLoading(false);
    }
  }, [id, navigate, toast]);

  const loadExpenses = useCallback(async () => {
    if (!can(user, 'vehicle_expenses:read')) return;
    try {
      const list = await api.get(`/vehicles/${id}/expenses`);
      setExpenses(Array.isArray(list) ? list : []);
    } catch (_) {}
  }, [id, user]);

  const loadInspections = useCallback(async () => {
    try {
      const list = await api.get(`/vehicles/${id}/inspections`);
      setInspections(Array.isArray(list) ? list : []);
    } catch (_) {}
  }, [id]);

  const loadPriceHistory = useCallback(async () => {
    try {
      const list = await api.get(`/vehicles/${id}/price-history`);
      setPriceHistory(Array.isArray(list) ? list : []);
    } catch (_) {}
  }, [id]);

  useEffect(() => {
    loadVehicle();
    loadExpenses();
    loadInspections();
    loadPriceHistory();
  }, [loadVehicle, loadExpenses, loadInspections, loadPriceHistory]);

  const handleDuplicate = async () => {
    try {
      const copy = await api.post(`/vehicles/${id}/duplicate`);
      toast.success(`Duplicated as ${copy.stock_no}`);
      navigate(`/vehicles/${copy.id}`);
    } catch (err) {
      toast.error(err.message || 'Duplicate failed');
    }
  };

  const handlePublishToggle = async () => {
    try {
      const nextPublished = !vehicle.published;
      await api.patch(`/vehicles/${id}/publish`, { published: nextPublished });
      setVehicle((prev) => ({ ...prev, published: nextPublished }));
      toast.success(nextPublished ? 'Listing published to public marketplace' : 'Listing unpublished');
    } catch (err) {
      toast.error(err.message || 'Failed to update publication status');
    }
  };

  const handleMarkSold = async () => {
    setSoldLoading(true);
    try {
      const payload = soldPrice ? { sold_price: parseFloat(soldPrice) } : {};
      const updated = await api.patch(`/vehicles/${id}/sold`, payload);
      setVehicle(updated);
      toast.success('Vehicle marked as SOLD! Financials updated.');
      setSoldModal(false);
      loadExpenses();
    } catch (err) {
      toast.error(err.message || 'Failed to mark as sold');
    } finally {
      setSoldLoading(false);
    }
  };

  const handleDelete = async () => {
    setDeleteLoading(true);
    try {
      await api.delete(`/vehicles/${id}`);
      toast.success('Vehicle deleted');
      navigate('/vehicles');
    } catch (err) {
      toast.error(err.message || 'Delete failed');
    } finally {
      setDeleteLoading(false);
    }
  };

  const handleAddExpense = async (e) => {
    e.preventDefault();
    if (!expenseForm.amount) return toast.error('Amount is required');
    try {
      await api.post(`/vehicles/${id}/expenses`, {
        ...expenseForm,
        amount: parseFloat(expenseForm.amount),
      });
      toast.success('Expense recorded');
      setExpenseModal(false);
      setExpenseForm({ category: 'detailing', amount: '', vendor: '', paid_at: new Date().toISOString().slice(0, 10), notes: '' });
      loadExpenses();
      loadVehicle();
    } catch (err) {
      toast.error(err.message || 'Failed to add expense');
    }
  };

  const handleDeleteExpense = async (expenseId) => {
    if (!window.confirm('Delete this expense record?')) return;
    try {
      await api.delete(`/vehicles/${id}/expenses/${expenseId}`);
      toast.success('Expense deleted');
      loadExpenses();
      loadVehicle();
    } catch (err) {
      toast.error(err.message || 'Failed to delete expense');
    }
  };

  const handleAddInspection = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/vehicles/${id}/inspections`, {
        overall_score: parseInt(inspectionForm.overall_score, 10),
        notes: inspectionForm.notes,
        show_publicly: inspectionForm.show_publicly,
        checklist: inspectionForm.checklist,
      });
      toast.success('Inspection recorded');
      setInspectionModal(false);
      loadInspections();
    } catch (err) {
      toast.error(err.message || 'Failed to add inspection');
    }
  };

  const handleSetCoverPhoto = async (photoUrl) => {
    try {
      await api.patch(`/vehicles/${id}/files/reorder`, { cover_image: photoUrl });
      setVehicle((prev) => ({ ...prev, cover_image: photoUrl }));
      toast.success('Cover photo updated');
    } catch (err) {
      toast.error(err.message || 'Failed to update cover');
    }
  };

  if (loading || !vehicle) return <PageLoading />;

  // Financial calculations
  const totalExpenses = expenses.reduce((acc, x) => acc + (parseFloat(x.amount) || 0), 0);
  const purchasePrice = parseFloat(vehicle.purchase_price) || 0;
  const currentPrice = parseFloat(vehicle.price) || 0;
  const finalSoldPrice = parseFloat(vehicle.sold_price) || currentPrice;
  const totalCostBasis = purchasePrice + totalExpenses;
  const grossMargin = vehicle.status === 'sold'
    ? (parseFloat(vehicle.gross_margin) || (finalSoldPrice - totalCostBasis))
    : (currentPrice - totalCostBasis);
  const marginPct = totalCostBasis > 0 ? ((grossMargin / totalCostBasis) * 100).toFixed(1) : 0;

  return (
    <Layout
      title={`${vehicle.year} ${vehicle.make_name} ${vehicle.model_name} ${vehicle.trim || ''}`}
      actions={
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          {vehicle.published && (
            <a
              href={`/cars/${vehicle.slug}`}
              target="_blank"
              rel="noreferrer"
              className="btn btn-ghost"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <Icon name="externalLink" size={16} /> View on Marketplace
            </a>
          )}

          {can(user, 'vehicles:write') && (
            <>
              <Button
                variant={vehicle.published ? 'ghost' : 'primary'}
                icon="eye"
                onClick={handlePublishToggle}
              >
                {vehicle.published ? 'Unpublish' : 'Publish to Marketplace'}
              </Button>

              <Button variant="ghost" icon="layers" onClick={handleDuplicate}>
                Duplicate
              </Button>

              {vehicle.status !== 'sold' && (
                <Button variant="primary" icon="checkCircle" onClick={() => setSoldModal(true)}>
                  Mark Sold
                </Button>
              )}

              <Button variant="ghost" icon="edit" onClick={() => navigate(`/vehicles/${id}/edit`)}>
                Edit
              </Button>
            </>
          )}

          {can(user, 'vehicles:delete') && (
            <Button variant="danger" icon="trash" onClick={() => setDeleteModal(true)}>
              Delete
            </Button>
          )}
        </div>
      }
    >
      {/* Top Banner / Identity */}
      <div
        className="card"
        style={{
          padding: 20,
          marginBottom: 18,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 16,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          {vehicle.cover_image ? (
            <img
              src={assetUrl(vehicle.cover_image)}
              alt={vehicle.title}
              style={{ width: 100, height: 75, objectFit: 'cover', borderRadius: 8 }}
            />
          ) : (
            <div
              style={{
                width: 100,
                height: 75,
                borderRadius: 8,
                background: 'var(--line)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--muted)',
              }}
            >
              <Icon name="car" size={32} />
            </div>
          )}

          <div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 4 }}>
              <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--purple)' }}>{vehicle.stock_no}</span>
              <Badge status={vehicle.status}>{fmtLabel(vehicle.status)}</Badge>
              <Badge status={vehicle.duty_status || 'duty_paid'}>{fmtLabel(vehicle.duty_status || 'duty_paid')}</Badge>
              {vehicle.condition && <Badge status="info">{fmtLabel(vehicle.condition)}</Badge>}
            </div>
            <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>
              {vehicle.year} {vehicle.make_name} {vehicle.model_name} {vehicle.trim || ''}
            </h2>
            <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 4 }}>
              {vehicle.location || 'Showroom'} • Listed on {dateTime(vehicle.created_at)}
              {vehicle.views ? ` • ${vehicle.views} views` : ''}
              {vehicle.inquiries ? ` • ${vehicle.inquiries} inquiries` : ''}
            </div>
          </div>
        </div>

        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 700 }}>
            {vehicle.status === 'sold' ? 'Sold Price' : 'Listing Price'}
          </div>
          <div style={{ fontSize: 26, fontWeight: 900, color: 'var(--ink)' }}>
            {money(vehicle.status === 'sold' ? vehicle.sold_price : vehicle.price, vehicle.currency || 'ETB')}
          </div>
          {vehicle.price_negotiable && vehicle.status !== 'sold' && (
            <div style={{ fontSize: 12, color: '#10b981', fontWeight: 700 }}>Price Negotiable</div>
          )}
        </div>
      </div>

      {/* Financial Margin Widget (Internal Staff / Permission Gated) */}
      {can(user, 'vehicle_expenses:read') && (
        <div className="stat-grid" style={{ marginBottom: 18 }}>
          <StatCard
            icon="dollar"
            tone="purple"
            label="Acquisition Cost"
            value={purchasePrice > 0 ? money(purchasePrice, vehicle.currency || 'ETB') : 'Consignment'}
          />
          <StatCard
            icon="wrench"
            tone="teal"
            label="Reconditioning Expenses"
            value={money(totalExpenses, vehicle.currency || 'ETB')}
          />
          <StatCard
            icon="barChart"
            tone="purple"
            label="Total Cost Basis"
            value={money(totalCostBasis, vehicle.currency || 'ETB')}
          />
          <StatCard
            icon="trendUp"
            tone="teal"
            label={vehicle.status === 'sold' ? 'Realized Gross Margin' : 'Projected Gross Margin'}
            value={money(grossMargin, vehicle.currency || 'ETB')}
            delta={`${marginPct}% ROI`}
            deltaDir={grossMargin >= 0 ? 'up' : 'down'}
          />
        </div>
      )}

      {/* Tabs */}
      <div style={{ marginBottom: 16 }}>
        <Tabs tabs={DETAIL_TABS} active={tab} onChange={setTab} />
      </div>

      {/* TAB 1: OVERVIEW & SPECS */}
      {tab === 'overview' && (
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 18 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {/* Highlights */}
            {Array.isArray(vehicle.highlights) && vehicle.highlights.length > 0 && (
              <Card>
                <CardHead title="Key Highlights" />
                <ul style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {vehicle.highlights.map((h, i) => (
                    <li key={i} style={{ fontSize: 14, fontWeight: 600 }}>
                      {h}
                    </li>
                  ))}
                </ul>
              </Card>
            )}

            {/* Description */}
            <Card>
              <CardHead title="Vehicle Description" />
              <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
                {vehicle.description || 'No detailed description provided.'}
              </p>
            </Card>

            {/* Photo Gallery with Set as Cover */}
            <Card>
              <CardHead title="Vehicle Photos">
                <Button size="sm" variant="ghost" onClick={() => navigate(`/vehicles/${id}/edit`)}>
                  Manage Photos
                </Button>
              </CardHead>
              {Array.isArray(vehicle.photos) && vehicle.photos.length > 0 ? (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 10 }}>
                  {vehicle.photos.map((p, idx) => {
                    const isCover = p.url === vehicle.cover_image || idx === 0;
                    return (
                      <div
                        key={idx}
                        style={{
                          position: 'relative',
                          borderRadius: 8,
                          overflow: 'hidden',
                          border: isCover ? '2px solid var(--purple)' : '1px solid var(--line)',
                        }}
                      >
                        <img
                          src={assetUrl(p.url)}
                          alt={p.original_name || `Photo ${idx}`}
                          style={{ width: '100%', height: 100, objectFit: 'cover', display: 'block' }}
                        />
                        {isCover ? (
                          <span
                            style={{
                              position: 'absolute',
                              top: 6,
                              left: 6,
                              background: 'var(--purple)',
                              color: '#fff',
                              fontSize: 10,
                              fontWeight: 700,
                              padding: '2px 6px',
                              borderRadius: 4,
                            }}
                          >
                            Cover Photo
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleSetCoverPhoto(p.url)}
                            style={{
                              position: 'absolute',
                              bottom: 6,
                              right: 6,
                              background: 'rgba(0,0,0,0.7)',
                              color: '#fff',
                              border: 'none',
                              fontSize: 10,
                              fontWeight: 600,
                              padding: '3px 6px',
                              borderRadius: 4,
                              cursor: 'pointer',
                            }}
                          >
                            Set Cover
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="muted" style={{ fontSize: 13 }}>
                  No photos uploaded yet.{' '}
                  <a href={`/vehicles/${id}/edit`} style={{ color: 'var(--purple)', fontWeight: 600 }}>
                    Click here to upload photos
                  </a>
                </div>
              )}
            </Card>

            {/* Features Tags */}
            <Card>
              <CardHead title="Equipped Features & Tech" />
              {Array.isArray(vehicle.features) && vehicle.features.length > 0 ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {vehicle.features.map((fKey) => (
                    <span
                      key={fKey}
                      style={{
                        padding: '6px 12px',
                        borderRadius: 20,
                        background: 'var(--line)',
                        fontSize: 12,
                        fontWeight: 600,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                      }}
                    >
                      <Icon name="check" size={12} style={{ color: '#10b981' }} /> {fmtLabel(fKey)}
                    </span>
                  ))}
                </div>
              ) : (
                <div className="muted" style={{ fontSize: 13 }}>No features selected.</div>
              )}
            </Card>
          </div>

          {/* Right Specs Column */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <Card>
              <CardHead title="Technical Specifications" />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--line)', paddingBottom: 6 }}>
                  <span className="muted">Body Type</span>
                  <span style={{ fontWeight: 700 }}>{fmtLabel(vehicle.body_type)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--line)', paddingBottom: 6 }}>
                  <span className="muted">Fuel Type</span>
                  <span style={{ fontWeight: 700 }}>{fmtLabel(vehicle.fuel_type)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--line)', paddingBottom: 6 }}>
                  <span className="muted">Transmission</span>
                  <span style={{ fontWeight: 700 }}>{fmtLabel(vehicle.transmission)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--line)', paddingBottom: 6 }}>
                  <span className="muted">Drivetrain</span>
                  <span style={{ fontWeight: 700 }}>{(vehicle.drivetrain || '').toUpperCase()}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--line)', paddingBottom: 6 }}>
                  <span className="muted">Mileage</span>
                  <span style={{ fontWeight: 700 }}>{vehicle.mileage_km != null ? `${num(vehicle.mileage_km)} km` : '—'}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--line)', paddingBottom: 6 }}>
                  <span className="muted">Engine</span>
                  <span style={{ fontWeight: 700 }}>{vehicle.engine_liters ? `${vehicle.engine_liters}L` : vehicle.engine_cc ? `${vehicle.engine_cc} cc` : '—'}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--line)', paddingBottom: 6 }}>
                  <span className="muted">Horsepower</span>
                  <span style={{ fontWeight: 700 }}>{vehicle.power_hp ? `${vehicle.power_hp} HP` : '—'}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--line)', paddingBottom: 6 }}>
                  <span className="muted">Steering</span>
                  <span style={{ fontWeight: 700 }}>{(vehicle.steering || 'lhd').toUpperCase()}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--line)', paddingBottom: 6 }}>
                  <span className="muted">Exterior Color</span>
                  <span style={{ fontWeight: 700 }}>{vehicle.exterior_color || '—'}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--line)', paddingBottom: 6 }}>
                  <span className="muted">Interior Color</span>
                  <span style={{ fontWeight: 700 }}>{vehicle.interior_color || '—'}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--line)', paddingBottom: 6 }}>
                  <span className="muted">Doors / Seats</span>
                  <span style={{ fontWeight: 700 }}>{vehicle.doors || 4} doors / {vehicle.seats || 5} seats</span>
                </div>
              </div>
            </Card>

            <Card>
              <CardHead title="Internal Record" />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--line)', paddingBottom: 6 }}>
                  <span className="muted">VIN Number</span>
                  <span style={{ fontWeight: 700, fontFamily: 'monospace' }}>{vehicle.vin || '—'}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--line)', paddingBottom: 6 }}>
                  <span className="muted">Plate Number</span>
                  <span style={{ fontWeight: 700 }}>{vehicle.plate_number || '—'}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--line)', paddingBottom: 6 }}>
                  <span className="muted">Acquisition</span>
                  <span style={{ fontWeight: 700 }}>{fmtLabel(vehicle.acquisition_type)}</span>
                </div>
                {vehicle.min_price && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--line)', paddingBottom: 6 }}>
                    <span className="muted">Floor / Min Price</span>
                    <span style={{ fontWeight: 700, color: '#ef4444' }}>{money(vehicle.min_price, vehicle.currency || 'ETB')}</span>
                  </div>
                )}
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* TAB 2: EXPENSES */}
      {tab === 'expenses' && (
        <Card>
          <CardHead title="Vehicle Expenses & Reconditioning Ledger" sub="Track repairs, detailing, transport and customs costs">
            {can(user, 'vehicle_expenses:write') && (
              <Button size="sm" variant="primary" icon="plus" onClick={() => setExpenseModal(true)}>
                Add Expense
              </Button>
            )}
          </CardHead>

          {expenses.length === 0 ? (
            <div style={{ padding: '30px 0', textAlign: 'center', color: 'var(--muted)' }}>
              <Icon name="wrench" size={32} style={{ marginBottom: 8 }} />
              <div>No expenses recorded yet.</div>
            </div>
          ) : (
            <div className="table-wrap" style={{ marginTop: 12 }}>
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Category</th>
                    <th>Vendor / Service</th>
                    <th>Notes</th>
                    <th style={{ textAlign: 'right' }}>Amount</th>
                    <th style={{ textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {expenses.map((x) => (
                    <tr key={x.id}>
                      <td>{dateTime(x.paid_at || x.created_at)}</td>
                      <td>
                        <Badge status="info">{fmtLabel(x.category)}</Badge>
                      </td>
                      <td style={{ fontWeight: 600 }}>{x.vendor || '—'}</td>
                      <td style={{ fontSize: 13, color: 'var(--muted)' }}>{x.notes || '—'}</td>
                      <td style={{ textAlign: 'right', fontWeight: 800 }}>
                        {money(x.amount, x.currency || 'ETB')}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        {can(user, 'vehicle_expenses:write') && (
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ color: '#ef4444' }}
                            onClick={() => handleDeleteExpense(x.id)}
                            title="Delete expense"
                          >
                            <Icon name="trash" size={14} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  <tr style={{ fontWeight: 800, background: 'var(--card-subtle, #f8fafc)' }}>
                    <td colSpan={4}>TOTAL RECONDITIONING & EXPENSES</td>
                    <td style={{ textAlign: 'right', fontSize: 15 }}>
                      {money(totalExpenses, vehicle.currency || 'ETB')}
                    </td>
                    <td></td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* TAB 3: INSPECTIONS */}
      {tab === 'inspections' && (
        <Card>
          <CardHead title="Vehicle Inspections & Condition Reports">
            {can(user, 'vehicles:write') && (
              <Button size="sm" variant="primary" icon="plus" onClick={() => setInspectionModal(true)}>
                New Inspection
              </Button>
            )}
          </CardHead>

          {inspections.length === 0 ? (
            <div style={{ padding: '30px 0', textAlign: 'center', color: 'var(--muted)' }}>
              <Icon name="shield" size={32} style={{ marginBottom: 8 }} />
              <div>No inspection reports recorded yet.</div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 12 }}>
              {inspections.map((insp) => (
                <div
                  key={insp.id}
                  style={{
                    padding: 16,
                    borderRadius: 8,
                    border: '1px solid var(--line)',
                    background: 'var(--card-subtle, #f8fafc)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <div>
                      <span style={{ fontSize: 18, fontWeight: 800, color: 'var(--purple)' }}>
                        Score: {insp.overall_score} / 100
                      </span>
                      <span style={{ fontSize: 12, color: 'var(--muted)', marginLeft: 12 }}>
                        Inspected on {dateTime(insp.inspected_at || insp.created_at)} by {insp.inspector_name || 'Staff'}
                      </span>
                    </div>
                    <Badge status={insp.show_publicly ? 'success' : 'draft'}>
                      {insp.show_publicly ? 'Public on Marketplace' : 'Private'}
                    </Badge>
                  </div>

                  {insp.notes && (
                    <p style={{ margin: '0 0 12px 0', fontSize: 13, color: 'var(--ink)' }}>
                      <strong>Inspector Notes:</strong> {insp.notes}
                    </p>
                  )}

                  {insp.checklist && typeof insp.checklist === 'object' && (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 8 }}>
                      {Object.entries(insp.checklist).map(([item, result]) => (
                        <div
                          key={item}
                          style={{
                            padding: '6px 10px',
                            borderRadius: 6,
                            background: '#fff',
                            border: '1px solid var(--line)',
                            fontSize: 12,
                            display: 'flex',
                            justifyContent: 'space-between',
                          }}
                        >
                          <span style={{ fontWeight: 600 }}>{fmtLabel(item)}</span>
                          <span
                            style={{
                              fontWeight: 800,
                              color: result === 'pass' ? '#10b981' : result === 'attention' ? '#f59e0b' : '#ef4444',
                            }}
                          >
                            {(result || '').toUpperCase()}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* TAB 4: PRICE HISTORY */}
      {tab === 'price_history' && (
        <Card>
          <CardHead title="Price Adjustment History" sub="Audit trail of price changes" />
          {priceHistory.length === 0 ? (
            <div style={{ padding: '30px 0', textAlign: 'center', color: 'var(--muted)' }}>
              <Icon name="clock" size={32} style={{ marginBottom: 8 }} />
              <div>No price adjustments recorded.</div>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Previous Price</th>
                    <th>New Price</th>
                    <th>Change</th>
                    <th>Changed By</th>
                  </tr>
                </thead>
                <tbody>
                  {priceHistory.map((ph) => {
                    const diff = parseFloat(ph.new_price) - parseFloat(ph.old_price);
                    return (
                      <tr key={ph.id}>
                        <td>{dateTime(ph.changed_at)}</td>
                        <td>{money(ph.old_price, vehicle.currency || 'ETB')}</td>
                        <td style={{ fontWeight: 700 }}>{money(ph.new_price, vehicle.currency || 'ETB')}</td>
                        <td style={{ fontWeight: 700, color: diff < 0 ? '#10b981' : '#ef4444' }}>
                          {diff < 0 ? '▼ ' : '▲ '} {money(Math.abs(diff), vehicle.currency || 'ETB')}
                        </td>
                        <td>{ph.changed_by_name || 'Admin'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* TAB 5: DOCUMENTS */}
      {tab === 'documents' && (
        <Card>
          <CardHead title="Private Vehicle Documents" sub="Libre title books, Bolo receipts, customs papers and inspection files" />
          <FileUploader
            entityType="vehicle"
            entityId={id}
            category="document"
            label="Upload vehicle paperwork"
            hint="Files uploaded here are strictly private to staff and never published."
          />
        </Card>
      )}

      {/* Mark Sold Modal */}
      {soldModal && (
        <Modal
          title={`Mark ${vehicle.year} ${vehicle.make_name} ${vehicle.model_name} as Sold`}
          onClose={() => setSoldModal(false)}
          size="sm"
          footer={
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, width: '100%' }}>
              <Button variant="ghost" onClick={() => setSoldModal(false)} disabled={soldLoading}>
                Cancel
              </Button>
              <Button variant="primary" onClick={handleMarkSold} disabled={soldLoading}>
                {soldLoading ? 'Finalizing Sale...' : 'Confirm Sale'}
              </Button>
            </div>
          }
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)', lineHeight: 1.5 }}>
              Enter the agreed final sale price. This marks the car as <strong>SOLD</strong>, automatically records a sales transaction in Finance, and computes your realized net margin.
            </p>
            <div>
              <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                Final Sold Price ({vehicle.currency || 'ETB'})
              </label>
              <input
                type="number"
                value={soldPrice}
                onChange={(e) => setSoldPrice(e.target.value)}
                style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid var(--line)' }}
              />
            </div>
          </div>
        </Modal>
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        isOpen={deleteModal}
        title="Delete Vehicle Listing"
        message="Are you sure you want to permanently delete this vehicle? This action cannot be undone and will delete associated photos and expenses."
        tone="danger"
        confirmText="Delete Vehicle"
        loading={deleteLoading}
        onConfirm={handleDelete}
        onCancel={() => setDeleteModal(false)}
      />

      {/* Add Expense Modal */}
      {expenseModal && (
        <Modal
          title="Record Vehicle Expense"
          onClose={() => setExpenseModal(false)}
          size="sm"
          footer={
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, width: '100%' }}>
              <Button variant="ghost" onClick={() => setExpenseModal(false)}>
                Cancel
              </Button>
              <Button variant="primary" onClick={handleAddExpense}>
                Save Expense
              </Button>
            </div>
          }
        >
          <form onSubmit={handleAddExpense} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>Category</label>
              <select
                value={expenseForm.category}
                onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value })}
                style={{ width: '100%' }}
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {fmtLabel(c)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                Amount ({vehicle.currency || 'ETB'})
              </label>
              <input
                type="number"
                step="0.01"
                placeholder="Amount"
                value={expenseForm.amount}
                onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })}
                required
                style={{ width: '100%' }}
              />
            </div>

            <div>
              <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>Vendor / Shop</label>
              <input
                type="text"
                placeholder="e.g. Total Garage, Customs Authority"
                value={expenseForm.vendor}
                onChange={(e) => setExpenseForm({ ...expenseForm, vendor: e.target.value })}
                style={{ width: '100%' }}
              />
            </div>

            <div>
              <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>Paid Date</label>
              <input
                type="date"
                value={expenseForm.paid_at}
                onChange={(e) => setExpenseForm({ ...expenseForm, paid_at: e.target.value })}
                style={{ width: '100%' }}
              />
            </div>

            <div>
              <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>Notes</label>
              <textarea
                rows={2}
                placeholder="Details of the work done..."
                value={expenseForm.notes}
                onChange={(e) => setExpenseForm({ ...expenseForm, notes: e.target.value })}
                style={{ width: '100%' }}
              />
            </div>
          </form>
        </Modal>
      )}

      {/* Add Inspection Modal */}
      {inspectionModal && (
        <Modal
          title="New Inspection Report"
          onClose={() => setInspectionModal(false)}
          size="md"
          footer={
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, width: '100%' }}>
              <Button variant="ghost" onClick={() => setInspectionModal(false)}>
                Cancel
              </Button>
              <Button variant="primary" onClick={handleAddInspection}>
                Save Inspection
              </Button>
            </div>
          }
        >
          <form onSubmit={handleAddInspection} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                  Overall Score (0 - 100)
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={inspectionForm.overall_score}
                  onChange={(e) => setInspectionForm({ ...inspectionForm, overall_score: e.target.value })}
                  style={{ width: '100%' }}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'flex-end', paddingBottom: 6 }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={inspectionForm.show_publicly}
                    onChange={(e) => setInspectionForm({ ...inspectionForm, show_publicly: e.target.checked })}
                  />
                  Show score & summary publicly
                </label>
              </div>
            </div>

            <div>
              <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 6 }}>
                Component Checklist
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 8 }}>
                {Object.keys(inspectionForm.checklist).map((key) => (
                  <div
                    key={key}
                    style={{
                      padding: 8,
                      borderRadius: 6,
                      background: 'var(--card-subtle, #f8fafc)',
                      border: '1px solid var(--line)',
                    }}
                  >
                    <label style={{ fontSize: 11, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                      {fmtLabel(key)}
                    </label>
                    <select
                      value={inspectionForm.checklist[key]}
                      onChange={(e) =>
                        setInspectionForm({
                          ...inspectionForm,
                          checklist: { ...inspectionForm.checklist, [key]: e.target.value },
                        })
                      }
                      style={{ width: '100%', fontSize: 12 }}
                    >
                      <option value="pass">Pass (Clean)</option>
                      <option value="attention">Attention Needed</option>
                      <option value="fail">Fail (Needs Repair)</option>
                    </select>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                Inspector Summary Notes
              </label>
              <textarea
                rows={3}
                placeholder="Overall mechanical & cosmetic observations..."
                value={inspectionForm.notes}
                onChange={(e) => setInspectionForm({ ...inspectionForm, notes: e.target.value })}
                style={{ width: '100%' }}
              />
            </div>
          </form>
        </Modal>
      )}
    </Layout>
  );
}
