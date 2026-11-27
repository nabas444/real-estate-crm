import { useEffect, useState, useCallback, useMemo } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import '../../styles/cars.css';
import CarsHeader from '../../components/cars/CarsHeader.jsx';
import CarsFooter from '../../components/cars/CarsFooter.jsx';
import CarsSubpageBanner from '../../components/cars/CarsSubpageBanner.jsx';
import CarsContactSection from '../../components/cars/CarsContactSection.jsx';
import CarCard from '../../components/cars/CarCard.jsx';
import SkeletonCard from '../../components/cars/SkeletonCard.jsx';
import LeafletMap from '../../components/LeafletMap.jsx';
import Icon from '../../components/Icon.jsx';
import { api, assetUrl } from '../../api.js';
import { money, label as fmtLabel } from '../../format.js';
import { SEO } from '../../components/ui.jsx';

// Default Addis Ababa locations for vehicles without specific coordinates
const ADDIS_LOCATIONS = [
  { lat: 9.0012, lng: 38.7841, label: 'Bole Medhanealem' },
  { lat: 9.0204, lng: 38.7652, label: 'Kazanchis' },
  { lat: 9.0342, lng: 38.7514, label: 'Piassa' },
  { lat: 8.9956, lng: 38.7401, label: 'Sarbet' },
  { lat: 8.9852, lng: 38.7304, label: 'Old Airport' },
  { lat: 9.0258, lng: 38.8351, label: 'CMC' },
  { lat: 9.0125, lng: 38.7712, label: 'Bole Atlas' },
  { lat: 9.0410, lng: 38.7620, label: 'Arat Kilo' },
];

export default function CarsSearch() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState({ items: [], total: 0 });
  const [makes, setMakes] = useState([]);
  const [compareIds, setCompareIds] = useState([]);
  const [selectedMapCar, setSelectedMapCar] = useState(null);

  // View mode: 'grid' (6.1.car list.jpg) vs 'map' (6.2.car list map.jpg)
  const viewMode = params.get('view') || 'grid';

  // Filter state
  const filters = {
    q: params.get('q') || '',
    make_id: params.get('make_id') || '',
    category: params.get('category') || '',
    body_type: params.get('body_type') || '',
    fuel_type: params.get('fuel_type') || '',
    transmission: params.get('transmission') || '',
    condition: params.get('condition') || '',
    sort: params.get('sort') || 'newest',
    page: parseInt(params.get('page') || '1', 10),
    per_page: parseInt(params.get('per_page') || '6', 10),
  };

  const loadCatalogs = useCallback(async () => {
    try {
      const mks = await api.get('/public/vehicles/makes');
      setMakes(Array.isArray(mks) ? mks : []);
    } catch (_) {}
  }, []);

  const loadVehicles = useCallback(async () => {
    setLoading(true);
    const qs = new URLSearchParams();
    if (filters.q) qs.set('q', filters.q);
    if (filters.make_id) qs.set('make_id', filters.make_id);
    if (filters.body_type) qs.set('body_type', filters.body_type);
    if (filters.fuel_type) qs.set('fuel_type', filters.fuel_type);
    if (filters.transmission) qs.set('transmission', filters.transmission);
    if (filters.condition) qs.set('condition', filters.condition);
    if (filters.sort) qs.set('sort', filters.sort);
    qs.set('page', filters.page.toString());
    qs.set('limit', filters.per_page.toString());

    try {
      const res = await api.get(`/public/vehicles?${qs.toString()}`);
      setData(res || { items: [], total: 0 });
      if (res.items?.length > 0 && !selectedMapCar) {
        setSelectedMapCar(res.items[0]);
      }
    } catch (_) {
      setData({ items: [], total: 0 });
    } finally {
      setLoading(false);
    }
  }, [params]);

  useEffect(() => {
    loadCatalogs();
  }, [loadCatalogs]);

  useEffect(() => {
    loadVehicles();
  }, [loadVehicles]);

  // Sync compare IDs
  useEffect(() => {
    const updateCompare = () => {
      try {
        const raw = localStorage.getItem('cars_compare_ids');
        setCompareIds(raw ? JSON.parse(raw) : []);
      } catch (_) {}
    };
    updateCompare();
    window.addEventListener('storage', updateCompare);
    return () => window.removeEventListener('storage', updateCompare);
  }, []);

  const updateParam = (key, val) => {
    const next = new URLSearchParams(params);
    if (val) {
      next.set(key, val);
    } else {
      next.delete(key);
    }
    if (key !== 'page') next.set('page', '1');
    setParams(next);
  };

  const setView = (mode) => {
    const next = new URLSearchParams(params);
    next.set('view', mode);
    setParams(next);
  };

  // Map markers from vehicles
  const mapMarkers = useMemo(() => {
    return (data.items || []).map((veh, i) => {
      const loc = ADDIS_LOCATIONS[i % ADDIS_LOCATIONS.length];
      const lat = veh.latitude != null ? parseFloat(veh.latitude) : loc.lat;
      const lng = veh.longitude != null ? parseFloat(veh.longitude) : loc.lng;
      return {
        id: veh.id,
        lat,
        lng,
        title: `${veh.make_name || ''} ${veh.model_name || ''}`,
        price: money(veh.price, veh.currency || 'ETB'),
        sub: loc.label,
        color: '#f5b301',
        active: selectedMapCar?.id === veh.id,
        vehicle: veh,
      };
    });
  }, [data.items, selectedMapCar]);

  const totalPages = Math.max(1, Math.ceil((data.total || 0) / filters.per_page));

  return (
    <div className="cars-theme">
      <SEO
        title="Vehicles for Rent & Sale | Royal Cars"
        description="Search luxury and commercial vehicles available for rent or purchase with Royal Cars."
      />

      <CarsHeader compareCount={compareIds.length} />

      {/* Hero Subpage Banner (matching carModuleUI 6.1 & 6.2) */}
      <CarsSubpageBanner
        title="Royal Cars"
        highlight="Vehicles."
        breadcrumb="VEHICLES"
      />

      {/* Quick Filter Horizontal Bar (carModuleUI) */}
      {viewMode === 'grid' && (
        <section className="royal-quick-filters">
          <form
            className="royal-quick-inner"
            onSubmit={(e) => {
              e.preventDefault();
            }}
          >
            <div>
              <label className="royal-quick-label">Car Brand</label>
              <select
                className="royal-quick-select"
                value={filters.make_id}
                onChange={(e) => updateParam('make_id', e.target.value)}
              >
                <option value="">Any Brands</option>
                {makes.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="royal-quick-label">Car Type</label>
              <select
                className="royal-quick-select"
                value={filters.body_type}
                onChange={(e) => updateParam('body_type', e.target.value)}
              >
                <option value="">Any Type</option>
                <option value="sedan">Sedan</option>
                <option value="suv">SUV</option>
                <option value="hatchback">Hatchback</option>
                <option value="coupe">Coupe</option>
                <option value="pickup">Pickup</option>
                <option value="van">Van</option>
              </select>
            </div>

            <div>
              <label className="royal-quick-label">Car Price</label>
              <select
                className="royal-quick-select"
                value={filters.sort}
                onChange={(e) => updateParam('sort', e.target.value)}
              >
                <option value="price_asc">Price Low to High</option>
                <option value="price_desc">Price High to Low</option>
                <option value="newest">Newest First</option>
                <option value="year_desc">Latest Model Year</option>
              </select>
            </div>

            <div>
              <button
                type="button"
                onClick={() => loadVehicles()}
                className="cars-btn-gold"
                style={{ padding: '13px 28px', height: 46 }}
              >
                Search Car Now
              </button>
            </div>
          </form>
        </section>
      )}

      {/* =========================================================================
          VIEW MODE 1: GRID VIEW (carModuleUI 6.1.car list.jpg)
         ========================================================================= */}
      {viewMode === 'grid' ? (
        <div style={{ maxWidth: 1140, margin: '40px auto 80px', padding: '0 20px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '270px 1fr', gap: 32, alignItems: 'start' }}>
            {/* Left Sidebar: Car Categories */}
            <aside className="royal-category-sidebar">
              <h3 className="royal-category-title">Car Categories</h3>

              {/* Dark Stack: Specials */}
              <div className="royal-category-special-stack">
                <button
                  type="button"
                  className={`royal-special-btn ${filters.category === 'popular' ? 'active' : ''}`}
                  onClick={() => updateParam('category', filters.category === 'popular' ? '' : 'popular')}
                  style={{ display: 'flex', alignItems: 'center', gap: 6 }}
                >
                  <Icon name="star" size={13} style={{ fill: 'currentColor' }} /> Popular Cars
                </button>
                <button
                  type="button"
                  className={`royal-special-btn ${filters.category === 'special' ? 'active' : ''}`}
                  onClick={() => updateParam('category', filters.category === 'special' ? '' : 'special')}
                  style={{ display: 'flex', alignItems: 'center', gap: 6 }}
                >
                  <Icon name="star" size={13} style={{ fill: 'currentColor' }} /> Special Offers
                </button>
                <button
                  type="button"
                  className={`royal-special-btn ${filters.category === 'limited' ? 'active' : ''}`}
                  onClick={() => updateParam('category', filters.category === 'limited' ? '' : 'limited')}
                  style={{ display: 'flex', alignItems: 'center', gap: 6 }}
                >
                  <Icon name="star" size={13} style={{ fill: 'currentColor' }} /> Limited Editions
                </button>
              </div>

              {/* Yellow Brand Stack */}
              <div className="royal-category-brand-stack">
                <button
                  type="button"
                  className={`royal-brand-btn ${!filters.make_id ? 'active' : ''}`}
                  onClick={() => updateParam('make_id', '')}
                >
                  <span>All Manufacturer</span>
                  <span style={{ fontSize: '0.75rem', opacity: 0.7 }}>›</span>
                </button>
                {makes.slice(0, 10).map((m) => {
                  const isActive = String(filters.make_id) === String(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      className={`royal-brand-btn ${isActive ? 'active' : ''}`}
                      onClick={() => updateParam('make_id', isActive ? '' : m.id)}
                    >
                      <span>{m.name}</span>
                      <span style={{ fontSize: '0.75rem', opacity: 0.7 }}>›</span>
                    </button>
                  );
                })}
              </div>
            </aside>

            {/* Right Inventory Area */}
            <main>
              {/* Meta Top Bar */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 24,
                  paddingBottom: 16,
                  borderBottom: '1px solid var(--cars-border)',
                  flexWrap: 'wrap',
                  gap: 12,
                }}
              >
                <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--cars-muted)' }}>
                  {data.items?.length || 0} of {data.total || 0} Search Results
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                  {/* Show Cars Per Page Dropdown */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.82rem', fontWeight: 700 }}>
                    <span style={{ color: 'var(--cars-muted)' }}>Show Cars :</span>
                    <select
                      value={filters.per_page}
                      onChange={(e) => updateParam('per_page', e.target.value)}
                      style={{
                        padding: '6px 10px',
                        border: '1px solid var(--cars-border)',
                        borderRadius: 4,
                        background: '#ffffff',
                        fontWeight: 700,
                        fontSize: '0.8rem',
                      }}
                    >
                      <option value="6">6 Cars</option>
                      <option value="12">12 Cars</option>
                      <option value="24">24 Cars</option>
                    </select>
                  </div>

                  {/* View Mode Toggle Icons */}
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button
                      type="button"
                      title="Grid View"
                      onClick={() => setView('grid')}
                      style={{
                        width: 32,
                        height: 32,
                        border: '1px solid var(--cars-border)',
                        borderRadius: 4,
                        background: viewMode === 'grid' ? 'var(--cars-gold)' : '#ffffff',
                        color: 'var(--cars-dark)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        fontWeight: 900,
                        fontSize: 14,
                      }}
                    >
                      ::
                    </button>
                    <button
                      type="button"
                      title="Split Map View"
                      onClick={() => setView('map')}
                      style={{
                        width: 32,
                        height: 32,
                        border: '1px solid var(--cars-border)',
                        borderRadius: 4,
                        background: viewMode === 'map' ? 'var(--cars-gold)' : '#ffffff',
                        color: 'var(--cars-dark)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                      }}
                    >
                      <Icon name="map" size={14} />
                    </button>
                  </div>
                </div>
              </div>

              {/* 2-Column Car Cards Grid (matching 6.1.car list.jpg) */}
              {loading ? (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 24 }}>
                  <SkeletonCard count={6} />
                </div>
              ) : data.items?.length === 0 ? (
                <div
                  style={{
                    background: '#ffffff',
                    border: '1px solid var(--cars-border)',
                    borderRadius: 4,
                    padding: '60px 20px',
                    textAlign: 'center',
                  }}
                >
                  <Icon name="search" size={48} style={{ color: 'var(--cars-muted)', marginBottom: 12 }} />
                  <h3 style={{ margin: '0 0 8px', fontWeight: 800 }}>No vehicles found</h3>
                  <p style={{ margin: '0 0 20px', color: 'var(--cars-muted)', fontSize: '0.9rem' }}>
                    Try choosing another brand or clearing filters.
                  </p>
                  <button
                    type="button"
                    onClick={() => setParams({})}
                    className="cars-btn-gold"
                  >
                    Reset All Filters
                  </button>
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 24 }}>
                  {data.items.map((car) => (
                    <CarCard key={car.id} vehicle={car} />
                  ))}
                </div>
              )}

              {/* Pagination Bar (matching 6.1.car list.jpg bottom) */}
              {data.total > filters.per_page && (
                <div
                  style={{
                    marginTop: 48,
                    paddingTop: 24,
                    borderTop: '1px solid var(--cars-border)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 16,
                  }}
                >
                  <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--cars-muted)' }}>
                    Show Cars : {filters.per_page} Cars
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {filters.page > 1 && (
                      <button
                        type="button"
                        onClick={() => updateParam('page', filters.page - 1)}
                        style={{
                          padding: '6px 12px',
                          border: 'none',
                          background: 'transparent',
                          fontSize: '0.78rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                          color: 'var(--cars-dark)',
                        }}
                      >
                        PREV
                      </button>
                    )}

                    {Array.from({ length: totalPages }, (_, i) => i + 1).slice(0, 6).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => updateParam('page', p)}
                        style={{
                          width: 32,
                          height: 32,
                          border: 'none',
                          borderRadius: 4,
                          background: filters.page === p ? 'var(--cars-gold)' : 'transparent',
                          color: 'var(--cars-dark)',
                          fontWeight: 800,
                          fontSize: '0.8rem',
                          cursor: 'pointer',
                        }}
                      >
                        {p < 10 ? `0${p}` : p}
                      </button>
                    ))}

                    {filters.page < totalPages && (
                      <button
                        type="button"
                        onClick={() => updateParam('page', filters.page + 1)}
                        style={{
                          padding: '6px 12px',
                          border: 'none',
                          background: 'transparent',
                          fontSize: '0.78rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                          color: 'var(--cars-dark)',
                        }}
                      >
                        NEXT
                      </button>
                    )}
                  </div>
                </div>
              )}
            </main>
          </div>
        </div>
      ) : (
        /* =========================================================================
            VIEW MODE 2: SPLIT MAP VIEW (carModuleUI 6.2.car list map.jpg)
           ========================================================================= */
        <div className="royal-map-split-wrap">
          {/* Left Column: Dark Search + Inventory */}
          <div className="royal-map-split-left">
            {/* Dark Search Box */}
            <div className="royal-map-dark-search">
              <input
                type="text"
                placeholder="Search car by name or location"
                className="royal-map-dark-input"
                value={filters.q}
                onChange={(e) => updateParam('q', e.target.value)}
              />

              <div className="royal-map-dark-row">
                <div>
                  <label style={{ fontSize: '0.68rem', fontWeight: 800, textTransform: 'uppercase', color: '#9ca3af', display: 'block', marginBottom: 4 }}>
                    PICKING UP LOCATION
                  </label>
                  <input
                    type="text"
                    defaultValue="Addis Ababa, Bole"
                    className="royal-map-dark-input"
                    style={{ marginBottom: 0, padding: '10px 14px' }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '0.68rem', fontWeight: 800, textTransform: 'uppercase', color: '#9ca3af', display: 'block', marginBottom: 4 }}>
                    CAR TYPE OR BRAND
                  </label>
                  <select
                    className="royal-map-dark-select"
                    value={filters.make_id}
                    onChange={(e) => updateParam('make_id', e.target.value)}
                  >
                    <option value="">All Brands</option>
                    {makes.map((m) => (
                      <option key={m.id} value={m.id}>{m.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '0.68rem', fontWeight: 800, textTransform: 'uppercase', color: '#9ca3af', display: 'block', marginBottom: 4 }}>
                    CAR PRICE
                  </label>
                  <select
                    className="royal-map-dark-select"
                    value={filters.sort}
                    onChange={(e) => updateParam('sort', e.target.value)}
                  >
                    <option value="price_asc">Price Low to High</option>
                    <option value="price_desc">Price High to Low</option>
                  </select>
                </div>
              </div>

              <button
                type="button"
                onClick={() => loadVehicles()}
                className="cars-btn-gold"
                style={{ width: '100%', height: 44 }}
              >
                Find Car Now
              </button>
            </div>

            {/* Results Header */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 20,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.82rem', fontWeight: 700 }}>
                <span>Sort by:</span>
                <select
                  value={filters.sort}
                  onChange={(e) => updateParam('sort', e.target.value)}
                  style={{
                    padding: '4px 8px',
                    border: '1px solid var(--cars-border)',
                    borderRadius: 4,
                    background: '#ffffff',
                    fontWeight: 700,
                  }}
                >
                  <option value="newest">Name / Newest</option>
                  <option value="price_asc">Price: Low to High</option>
                </select>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span style={{ fontSize: '0.82rem', color: 'var(--cars-muted)', fontWeight: 700 }}>
                  {data.total || 0} Search results
                </span>
                <button
                  type="button"
                  onClick={() => setView('grid')}
                  style={{
                    border: '1px solid var(--cars-border)',
                    background: '#ffffff',
                    padding: '4px 8px',
                    borderRadius: 4,
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Grid View ⊞
                </button>
              </div>
            </div>

            {/* Car Cards Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 16 }}>
              {data.items.map((car) => (
                <div
                  key={car.id}
                  onClick={() => setSelectedMapCar(car)}
                  style={{
                    cursor: 'pointer',
                    outline: selectedMapCar?.id === car.id ? '2px solid var(--cars-gold)' : 'none',
                    borderRadius: 4,
                  }}
                >
                  <CarCard vehicle={car} />
                </div>
              ))}
            </div>
          </div>

          {/* Right Column: Sticky Interactive Leaflet Map */}
          <div className="royal-map-split-right">
            <LeafletMap
              markers={mapMarkers}
              center={[9.010, 38.761]}
              zoom={13}
              height="100%"
              className="royal-leaflet-split"
              onMarkerClick={(m) => {
                if (m.vehicle) setSelectedMapCar(m.vehicle);
              }}
            />

            {/* Floating Car Popup on Active Pin (matching 6.2.car list map.jpg) */}
            {selectedMapCar && (
              <div
                style={{
                  position: 'absolute',
                  top: 24,
                  right: 24,
                  width: 280,
                  background: '#ffffff',
                  borderRadius: 4,
                  boxShadow: '0 8px 32px rgba(0,0,0,0.22)',
                  border: '1px solid var(--cars-border)',
                  overflow: 'hidden',
                  zIndex: 1000,
                }}
              >
                <div style={{ position: 'relative', height: 140, background: '#f8f9fa', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {selectedMapCar.cover || selectedMapCar.cover_image ? (
                    <img
                      src={assetUrl(selectedMapCar.cover || selectedMapCar.cover_image)}
                      alt={selectedMapCar.model_name}
                      style={{ maxHeight: '85%', maxWidth: '90%', objectFit: 'contain' }}
                    />
                  ) : (
                    <Icon name="car" size={48} style={{ color: 'var(--cars-muted)' }} />
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedMapCar(null)}
                    style={{
                      position: 'absolute',
                      top: 6,
                      right: 6,
                      width: 22,
                      height: 22,
                      borderRadius: '50%',
                      background: 'rgba(0,0,0,0.5)',
                      color: '#ffffff',
                      border: 'none',
                      fontSize: 12,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    ×
                  </button>
                </div>

                <div style={{ padding: '12px 14px', textAlign: 'center' }}>
                  <h4 style={{ margin: '0 0 4px', fontSize: '0.95rem', fontWeight: 900 }}>
                    {selectedMapCar.make_name} <span style={{ color: 'var(--cars-gold)' }}>{selectedMapCar.model_name}</span>
                  </h4>
                  <div style={{ fontSize: '0.78rem', color: 'var(--cars-muted)', marginBottom: 10 }}>
                    Start at <strong>{money(selectedMapCar.price, selectedMapCar.currency || 'ETB')}</strong>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'center', gap: 10, fontSize: '0.68rem', color: '#6b7280', textTransform: 'uppercase', marginBottom: 12 }}>
                    <span>{selectedMapCar.year || '2024'}</span>
                    <span>•</span>
                    <span>{fmtLabel(selectedMapCar.transmission || 'Manual')}</span>
                    <span>•</span>
                    <span>{fmtLabel(selectedMapCar.fuel_type || 'Petrol')}</span>
                  </div>

                  <Link
                    to={`/cars/${selectedMapCar.slug || selectedMapCar.id}`}
                    className="cars-btn-gold"
                    style={{
                      display: 'block',
                      width: '100%',
                      padding: '8px 0',
                      fontSize: '0.75rem',
                      borderRadius: 4,
                      textAlign: 'center',
                      textDecoration: 'none',
                    }}
                  >
                    Rent This Car
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Keep In Touch Sunset Cars Section */}
      <CarsContactSection />

      <CarsFooter />
    </div>
  );
}
