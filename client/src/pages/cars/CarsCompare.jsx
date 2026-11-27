import { useEffect, useState, useCallback } from 'react';
import { useSearchParams, Link, useNavigate } from 'react-router-dom';
import '../../styles/cars.css';
import CarsHeader from '../../components/cars/CarsHeader.jsx';
import CarsFooter from '../../components/cars/CarsFooter.jsx';
import Icon from '../../components/Icon.jsx';
import { api, assetUrl } from '../../api.js';
import { money, num, label as fmtLabel } from '../../format.js';
import { SEO, PageLoading } from '../../components/ui.jsx';
import { useToast } from '../../components/Toast.jsx';

export default function CarsCompare() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [vehicles, setVehicles] = useState([]);
  const [allVehicles, setAllVehicles] = useState([]);
  const [addSelectorOpen, setAddSelectorOpen] = useState(false);

  const loadVehicles = useCallback(async () => {
    setLoading(true);
    let ids = params.get('ids')?.split(',').map((id) => parseInt(id.trim(), 10)).filter(Boolean) || [];

    // Fallback to localStorage if URL has no IDs
    if (!ids.length) {
      try {
        const stored = JSON.parse(localStorage.getItem('cars_compare_ids') || '[]');
        if (stored.length) {
          ids = stored;
          setParams({ ids: stored.join(',') }, { replace: true });
        }
      } catch (_) {}
    }

    try {
      const [allRes, ...vehDetails] = await Promise.all([
        api.get('/public/vehicles?limit=50').catch(() => ({ items: [] })),
        ...ids.map((id) => api.get(`/public/vehicles/${id}`).catch(() => null)),
      ]);

      setAllVehicles(allRes.items || []);
      const valid = vehDetails.filter(Boolean);
      setVehicles(valid);
    } catch (err) {
      toast.error('Failed to load comparison');
    } finally {
      setLoading(false);
    }
  }, [params, setParams, toast]);

  useEffect(() => {
    loadVehicles();
  }, [loadVehicles]);

  const removeVehicle = (id) => {
    const updated = vehicles.filter((v) => v.id !== id);
    setVehicles(updated);
    const newIds = updated.map((v) => v.id);
    localStorage.setItem('cars_compare_ids', JSON.stringify(newIds));
    window.dispatchEvent(new Event('storage'));
    if (newIds.length) {
      setParams({ ids: newIds.join(',') });
    } else {
      setParams({});
    }
  };

  const addVehicle = (vehId) => {
    if (vehicles.some((v) => v.id === vehId)) return;
    if (vehicles.length >= 4) {
      toast.error('Maximum 4 vehicles can be compared simultaneously');
      return;
    }
    const newIds = [...vehicles.map((v) => v.id), vehId];
    localStorage.setItem('cars_compare_ids', JSON.stringify(newIds));
    window.dispatchEvent(new Event('storage'));
    setParams({ ids: newIds.join(',') });
    setAddSelectorOpen(false);
  };

  if (loading) return <PageLoading />;

  // Collect all unique feature keys across the compared vehicles
  const allFeatureKeys = Array.from(
    new Set(vehicles.flatMap((v) => (Array.isArray(v.features) ? v.features : [])))
  );

  return (
    <div className="cars-theme">
      <SEO
        title="Compare Vehicles Side-by-Side | propertee cars"
        description="Detailed specification comparison between vehicles. Inspect prices, mileage, horsepower, duty status, and equipped features."
      />

      <CarsHeader compareCount={vehicles.length} />

      <main style={{ maxWidth: 1280, margin: '0 auto', padding: '30px 20px 80px', width: '100%' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, flexWrap: 'wrap', gap: 14 }}>
          <div>
            <h1 style={{ fontSize: 26, fontWeight: 900, margin: 0 }}>
              Vehicle Comparison Matrix
            </h1>
            <div style={{ fontSize: 13, color: 'var(--cars-muted)', marginTop: 4 }}>
              Comparing {vehicles.length} vehicle{vehicles.length === 1 ? '' : 's'} side by side (up to 4)
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10 }}>
            {vehicles.length < 4 && (
              <button
                type="button"
                onClick={() => setAddSelectorOpen(true)}
                style={{
                  padding: '9px 16px',
                  borderRadius: 8,
                  background: 'var(--cars-primary)',
                  color: '#ffffff',
                  border: 'none',
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Icon name="plus" size={16} />
                <span>Add Vehicle to Compare</span>
              </button>
            )}

            {vehicles.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  localStorage.removeItem('cars_compare_ids');
                  window.dispatchEvent(new Event('storage'));
                  setVehicles([]);
                  setParams({});
                }}
                style={{
                  padding: '9px 14px',
                  borderRadius: 8,
                  border: '1px solid var(--cars-border)',
                  background: '#ffffff',
                  color: 'var(--cars-muted)',
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Clear Matrix
              </button>
            )}
          </div>
        </div>

        {vehicles.length === 0 ? (
          <div
            style={{
              padding: '60px 20px',
              textAlign: 'center',
              background: '#ffffff',
              borderRadius: 14,
              border: '1px solid var(--cars-border)',
            }}
          >
            <Icon name="scale" size={48} style={{ color: 'var(--cars-muted)', marginBottom: 12 }} />
            <h3 style={{ margin: '0 0 8px', fontSize: 18, fontWeight: 800 }}>No vehicles in comparison matrix</h3>
            <p style={{ margin: '0 0 20px', fontSize: 14, color: 'var(--cars-muted)' }}>
              Select vehicles from inventory search using the compare button to inspect specs side-by-side.
            </p>
            <Link
              to="/cars/search"
              style={{
                display: 'inline-block',
                padding: '10px 22px',
                borderRadius: 8,
                background: 'var(--cars-primary)',
                color: '#ffffff',
                fontWeight: 700,
                textDecoration: 'none',
              }}
            >
              Browse Inventory
            </Link>
          </div>
        ) : (
          <div style={{ overflowX: 'auto', background: '#ffffff', borderRadius: 14, border: '1px solid var(--cars-border)', boxShadow: 'var(--cars-shadow)' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: 700 }}>
              <thead>
                <tr style={{ borderBottom: '2px solid var(--cars-border)' }}>
                  <th style={{ width: 180, padding: 16, background: '#f8fafc', color: 'var(--cars-muted)', fontSize: 12, textTransform: 'uppercase' }}>
                    Vehicle Overview
                  </th>
                  {vehicles.map((v) => (
                    <th key={v.id} style={{ padding: 16, minWidth: 200, verticalAlign: 'top' }}>
                      <div style={{ position: 'relative' }}>
                        <button
                          type="button"
                          onClick={() => removeVehicle(v.id)}
                          style={{
                            position: 'absolute',
                            top: -6,
                            right: -6,
                            background: '#f1f5f9',
                            border: 'none',
                            borderRadius: '50%',
                            width: 26,
                            height: 26,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                          }}
                          title="Remove from comparison"
                        >
                          <Icon name="x" size={14} />
                        </button>

                        {v.cover_image && (
                          <img
                            src={assetUrl(v.cover_image)}
                            alt={v.title}
                            style={{ width: '100%', height: 120, objectFit: 'cover', borderRadius: 8, marginBottom: 10 }}
                          />
                        )}

                        <Link to={`/cars/${v.slug}`} style={{ fontSize: 15, fontWeight: 900, textDecoration: 'none', color: 'inherit', display: 'block', lineHeight: 1.3 }}>
                          {v.year} {v.make_name} {v.model_name}
                        </Link>
                        <div style={{ fontSize: 18, fontWeight: 900, color: 'var(--cars-primary)', marginTop: 6 }}>
                          {money(v.price, v.currency || 'ETB')}
                        </div>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {/* Basic specs rows */}
                <tr style={{ borderBottom: '1px solid var(--cars-border)' }}>
                  <td style={{ padding: 12, fontWeight: 700, fontSize: 13, background: '#f8fafc' }}>Mileage</td>
                  {vehicles.map((v) => (
                    <td key={v.id} style={{ padding: 12, fontSize: 13, fontWeight: 700 }}>
                      {v.mileage_km != null ? `${num(v.mileage_km)} km` : '0 km'}
                    </td>
                  ))}
                </tr>

                <tr style={{ borderBottom: '1px solid var(--cars-border)' }}>
                  <td style={{ padding: 12, fontWeight: 700, fontSize: 13, background: '#f8fafc' }}>Fuel & Powertrain</td>
                  {vehicles.map((v) => (
                    <td key={v.id} style={{ padding: 12, fontSize: 13 }}>
                      {v.fuel_type === 'electric' ? '100% Electric (EV)' : fmtLabel(v.fuel_type)}
                    </td>
                  ))}
                </tr>

                <tr style={{ borderBottom: '1px solid var(--cars-border)' }}>
                  <td style={{ padding: 12, fontWeight: 700, fontSize: 13, background: '#f8fafc' }}>Transmission</td>
                  {vehicles.map((v) => (
                    <td key={v.id} style={{ padding: 12, fontSize: 13 }}>
                      {fmtLabel(v.transmission)}
                    </td>
                  ))}
                </tr>

                <tr style={{ borderBottom: '1px solid var(--cars-border)' }}>
                  <td style={{ padding: 12, fontWeight: 700, fontSize: 13, background: '#f8fafc' }}>Body Type</td>
                  {vehicles.map((v) => (
                    <td key={v.id} style={{ padding: 12, fontSize: 13 }}>
                      {fmtLabel(v.body_type)}
                    </td>
                  ))}
                </tr>

                <tr style={{ borderBottom: '1px solid var(--cars-border)' }}>
                  <td style={{ padding: 12, fontWeight: 700, fontSize: 13, background: '#f8fafc' }}>Drivetrain</td>
                  {vehicles.map((v) => (
                    <td key={v.id} style={{ padding: 12, fontSize: 13, fontWeight: 700 }}>
                      {(v.drivetrain || '').toUpperCase()}
                    </td>
                  ))}
                </tr>

                <tr style={{ borderBottom: '1px solid var(--cars-border)' }}>
                  <td style={{ padding: 12, fontWeight: 700, fontSize: 13, background: '#f8fafc' }}>Engine / Power</td>
                  {vehicles.map((v) => (
                    <td key={v.id} style={{ padding: 12, fontSize: 13 }}>
                      {v.engine_liters ? `${v.engine_liters}L` : v.engine_cc ? `${v.engine_cc} cc` : '—'}
                      {v.power_hp ? ` (${v.power_hp} HP)` : ''}
                    </td>
                  ))}
                </tr>

                <tr style={{ borderBottom: '1px solid var(--cars-border)' }}>
                  <td style={{ padding: 12, fontWeight: 700, fontSize: 13, background: '#f8fafc' }}>Duty Status</td>
                  {vehicles.map((v) => (
                    <td key={v.id} style={{ padding: 12, fontSize: 13, fontWeight: 700 }}>
                      {fmtLabel(v.duty_status || 'duty_paid')}
                    </td>
                  ))}
                </tr>

                <tr style={{ borderBottom: '1px solid var(--cars-border)' }}>
                  <td style={{ padding: 12, fontWeight: 700, fontSize: 13, background: '#f8fafc' }}>Steering Wheel</td>
                  {vehicles.map((v) => (
                    <td key={v.id} style={{ padding: 12, fontSize: 13 }}>
                      {(v.steering || 'lhd').toUpperCase()}
                    </td>
                  ))}
                </tr>

                {/* Features comparison rows */}
                {allFeatureKeys.length > 0 && (
                  <tr>
                    <td
                      colSpan={vehicles.length + 1}
                      style={{
                        padding: '14px 16px',
                        background: '#f1f5f9',
                        fontWeight: 800,
                        fontSize: 12,
                        textTransform: 'uppercase',
                        color: 'var(--cars-muted)',
                      }}
                    >
                      Features & Equipment Checklist
                    </td>
                  </tr>
                )}

                {allFeatureKeys.map((fKey) => (
                  <tr key={fKey} style={{ borderBottom: '1px solid var(--cars-border)' }}>
                    <td style={{ padding: 12, fontWeight: 600, fontSize: 13, background: '#f8fafc' }}>
                      {fmtLabel(fKey)}
                    </td>
                    {vehicles.map((v) => {
                      const hasFeature = Array.isArray(v.features) && v.features.includes(fKey);
                      return (
                        <td key={v.id} style={{ padding: 12, fontSize: 14 }}>
                          {hasFeature ? (
                            <span style={{ color: '#10b981', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                              <Icon name="check" size={13} /> Included
                            </span>
                          ) : (
                            <span style={{ color: '#cbd5e1' }}>—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}

                {/* Action CTA row */}
                <tr>
                  <td style={{ padding: 16, background: '#f8fafc' }}>Action</td>
                  {vehicles.map((v) => (
                    <td key={v.id} style={{ padding: 16 }}>
                      <Link
                        to={`/cars/${v.slug}`}
                        style={{
                          display: 'block',
                          textAlign: 'center',
                          padding: '10px 0',
                          borderRadius: 8,
                          background: 'var(--cars-primary)',
                          color: '#ffffff',
                          fontWeight: 700,
                          fontSize: 13,
                          textDecoration: 'none',
                        }}
                      >
                        View Vehicle →
                      </Link>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </main>

      {/* Add vehicle popup modal */}
      {addSelectorOpen && (
        <div
          style={{
            position: 'fixed',
            top: 0, left: 0, right: 0, bottom: 0,
            background: 'rgba(0,0,0,0.5)',
            zIndex: 60,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
          onClick={() => setAddSelectorOpen(false)}
        >
          <div
            style={{
              width: '90%',
              maxWidth: 480,
              maxHeight: '75vh',
              overflowY: 'auto',
              background: '#ffffff',
              borderRadius: 14,
              padding: 24,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Select a Car to Compare</h3>
              <button className="icon-btn" onClick={() => setAddSelectorOpen(false)}>
                <Icon name="x" size={18} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {allVehicles
                .filter((v) => !vehicles.some((ex) => ex.id === v.id))
                .map((v) => (
                  <div
                    key={v.id}
                    onClick={() => addVehicle(v.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      padding: 10,
                      borderRadius: 8,
                      border: '1px solid var(--cars-border)',
                      cursor: 'pointer',
                      transition: 'background 0.15s ease',
                    }}
                  >
                    {v.cover_image && (
                      <img
                        src={assetUrl(v.cover_image)}
                        alt={v.title}
                        style={{ width: 50, height: 38, objectFit: 'cover', borderRadius: 4 }}
                      />
                    )}
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 700, fontSize: 13 }}>
                        {v.year} {v.make_name} {v.model_name}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--cars-primary)', fontWeight: 800 }}>
                        {money(v.price, v.currency || 'ETB')}
                      </div>
                    </div>
                    <button
                      type="button"
                      style={{
                        padding: '4px 10px',
                        borderRadius: 6,
                        background: '#eff6ff',
                        color: 'var(--cars-primary)',
                        border: 'none',
                        fontWeight: 700,
                        fontSize: 12,
                      }}
                    >
                      + Add
                    </button>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      <CarsFooter />
    </div>
  );
}
