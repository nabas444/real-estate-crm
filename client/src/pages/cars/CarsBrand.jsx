import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import '../../styles/cars.css';
import CarsHeader from '../../components/cars/CarsHeader.jsx';
import CarsFooter from '../../components/cars/CarsFooter.jsx';
import CarCard from '../../components/cars/CarCard.jsx';
import SkeletonCard from '../../components/cars/SkeletonCard.jsx';
import { api, assetUrl } from '../../api.js';
import { SEO } from '../../components/ui.jsx';

export default function CarsBrand() {
  const { slug } = useParams();
  const [loading, setLoading] = useState(true);
  const [make, setMake] = useState(null);
  const [vehicles, setVehicles] = useState([]);

  useEffect(() => {
    setLoading(true);
    api.get('/public/vehicles/makes').then(async (makesList) => {
      const found = (makesList || []).find(
        (m) => (m.slug || m.name.toLowerCase().replace(/\s+/g, '-')) === slug.toLowerCase()
      );
      if (found) {
        setMake(found);
        const res = await api.get(`/public/vehicles?make_id=${found.id}&limit=24`);
        setVehicles(res.items || []);
      }
      setLoading(false);
    }).catch(() => {
      setLoading(false);
    });
  }, [slug]);

  const brandName = make?.name || slug.charAt(0).toUpperCase() + slug.slice(1);

  return (
    <div className="cars-theme">
      <SEO
        title={`${brandName} Cars For Sale in Ethiopia | propertee cars`}
        description={`Explore certified new and pre-owned ${brandName} vehicles for sale in Addis Ababa with full inspection reports and bank financing.`}
      />

      <CarsHeader />

      <div style={{ maxWidth: 1280, margin: '0 auto', padding: '30px 20px 80px', width: '100%' }}>
        {/* Brand Header */}
        <div
          style={{
            padding: 30,
            borderRadius: 'var(--cars-radius-lg)',
            background: '#ffffff',
            border: '1px solid var(--cars-border)',
            boxShadow: 'var(--cars-shadow)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 20,
            marginBottom: 32,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
            {make?.logo_url ? (
              <img src={assetUrl(make.logo_url)} alt={brandName} style={{ width: 64, height: 64, objectFit: 'contain' }} />
            ) : (
              <div
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: 14,
                  background: '#f1f5f9',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 22,
                  fontWeight: 900,
                  color: 'var(--cars-primary)',
                }}
              >
                {brandName.slice(0, 2).toUpperCase()}
              </div>
            )}

            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--cars-primary)', textTransform: 'uppercase' }}>
                Automotive Brand • {make?.country || 'Global'}
              </div>
              <h1 style={{ margin: '4px 0', fontSize: 28, fontWeight: 900 }}>
                {brandName} Cars in Ethiopia
              </h1>
              <div style={{ fontSize: 13, color: 'var(--cars-muted)' }}>
                {vehicles.length} verified {brandName} vehicle{vehicles.length === 1 ? '' : 's'} in stock
              </div>
            </div>
          </div>

          <Link
            to={`/cars/search?make_id=${make?.id || ''}`}
            style={{
              padding: '10px 20px',
              borderRadius: 8,
              background: 'var(--cars-primary)',
              color: '#ffffff',
              fontWeight: 800,
              textDecoration: 'none',
              fontSize: 13,
            }}
          >
            Custom Filters →
          </Link>
        </div>

        {/* Vehicles Grid */}
        {loading ? (
          <div className="cars-card-grid">
            <SkeletonCard count={4} />
          </div>
        ) : vehicles.length === 0 ? (
          <div
            style={{
              padding: 50,
              textAlign: 'center',
              background: '#ffffff',
              borderRadius: 12,
              border: '1px solid var(--cars-border)',
            }}
          >
            <h3>No {brandName} vehicles currently in stock</h3>
            <p style={{ color: 'var(--cars-muted)', fontSize: 14 }}>
              Check back soon or browse all available inventory.
            </p>
            <Link to="/cars/search" style={{ color: 'var(--cars-primary)', fontWeight: 700 }}>
              Browse all cars →
            </Link>
          </div>
        ) : (
          <div className="cars-card-grid">
            {vehicles.map((veh) => (
              <CarCard key={veh.id} vehicle={veh} />
            ))}
          </div>
        )}
      </div>

      <CarsFooter />
    </div>
  );
}
