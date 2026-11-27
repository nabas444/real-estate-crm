import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Icon from '../Icon.jsx';
import { assetUrl } from '../../api.js';
import { money, num, label as fmtLabel } from '../../format.js';

export default function CarCard({ vehicle, onCompareChange, featured = false }) {
  const navigate = useNavigate();
  const [isFav, setIsFav] = useState(false);
  const [isCompared, setIsCompared] = useState(false);
  const [favPopped, setFavPopped] = useState(false);

  useEffect(() => {
    try {
      const favs = JSON.parse(localStorage.getItem('cars_favorite_ids') || '[]');
      setIsFav(favs.includes(vehicle.id));

      const comps = JSON.parse(localStorage.getItem('cars_compare_ids') || '[]');
      setIsCompared(comps.includes(vehicle.id));
    } catch (_) {}
  }, [vehicle.id]);

  const toggleFav = (e) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      const favs = JSON.parse(localStorage.getItem('cars_favorite_ids') || '[]');
      let next;
      if (favs.includes(vehicle.id)) {
        next = favs.filter((id) => id !== vehicle.id);
        setIsFav(false);
      } else {
        next = [...favs, vehicle.id];
        setIsFav(true);
        setFavPopped(true);
        setTimeout(() => setFavPopped(false), 300);
      }
      localStorage.setItem('cars_favorite_ids', JSON.stringify(next));
    } catch (_) {}
  };

  const toggleCompare = (e) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      const comps = JSON.parse(localStorage.getItem('cars_compare_ids') || '[]');
      let next;
      if (comps.includes(vehicle.id)) {
        next = comps.filter((id) => id !== vehicle.id);
        setIsCompared(false);
      } else {
        if (comps.length >= 4) {
          alert('You can compare a maximum of 4 vehicles at a time.');
          return;
        }
        next = [...comps, vehicle.id];
        setIsCompared(true);
      }
      localStorage.setItem('cars_compare_ids', JSON.stringify(next));
      onCompareChange?.(next);
      window.dispatchEvent(new Event('storage'));
    } catch (_) {}
  };

  const isSold = vehicle.status === 'sold';
  const makeName = vehicle.make_name || '';
  const modelName = vehicle.model_name || vehicle.trim || '';

  const carPhotoSrc = (() => {
    if (vehicle.cover || vehicle.cover_image) return assetUrl(vehicle.cover || vehicle.cover_image);
    const mk = makeName.toLowerCase();
    const md = modelName.toLowerCase();
    if (mk.includes('volk')) return '/cars/car-vw-gtr.jpg';
    if (mk.includes('audi') && (md.includes('r8') || md.includes('coupe'))) return '/cars/car-audi-r8.jpg';
    if (mk.includes('audi')) return '/cars/car-audi-s8.jpg';
    if (mk.includes('nissan')) return '/cars/car-nissan-skyline.jpg';
    if (mk.includes('honda')) return '/cars/car-honda-rz.jpg';
    if (mk.includes('mercedes')) return '/cars/car-mercedes-gtr.jpg';
    if (mk.includes('hyundai')) return '/cars/car-hyundai-z5.jpg';
    if (mk.includes('bugatti')) return '/cars/car-bugatti-gtr.jpg';
    if (mk.includes('jaguar')) return '/cars/car-jaguar-gtr.jpg';
    if (mk.includes('toyota')) return '/cars/car-toyota-lc.jpg';
    if (mk.includes('ferrari')) return '/cars/car-ferrari.jpg';
    if (mk.includes('chevrolet')) return '/cars/car-chevrolet.jpg';
    return '/cars/car-vw-gtr.jpg';
  })();

  return (
    <div className={`royal-car-card ${featured ? 'featured-card' : ''}`}>
      {/* Photo cutout wrap */}
      <div className="royal-car-photo-wrap">
        <Link
          to={`/cars/${vehicle.slug || vehicle.id}`}
          style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}
        >
          <img
            src={carPhotoSrc}
            alt={`${makeName} ${modelName}`}
            className="royal-car-img"
            loading="lazy"
            onError={(e) => {
              e.currentTarget.src = '/cars/car-vw-gtr.jpg';
            }}
          />
        </Link>

        {/* Favorite & Compare Action Overlays */}
        <div style={{ position: 'absolute', top: 10, right: 10, display: 'flex', gap: 6, zIndex: 3 }}>
          <button
            type="button"
            onClick={toggleCompare}
            title={isCompared ? 'Remove from compare' : 'Compare this car'}
            style={{
              width: 30,
              height: 30,
              borderRadius: '50%',
              background: isCompared ? 'var(--cars-gold)' : '#faf8f2',
              color: 'var(--cars-dark)',
              border: '1px solid var(--cars-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <Icon name="scale" size={13} />
          </button>

          <button
            type="button"
            onClick={toggleFav}
            className={favPopped ? 'car-heart-pop' : ''}
            title={isFav ? 'Remove from favorites' : 'Add to favorites'}
            style={{
              width: 30,
              height: 30,
              borderRadius: '50%',
              background: isFav ? '#ef4444' : '#faf8f2',
              color: isFav ? '#ffffff' : 'var(--cars-dark)',
              border: isFav ? 'none' : '1px solid var(--cars-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <Icon name="heart" size={13} />
          </button>
        </div>

        {/* Status Ribbon if Sold */}
        {isSold && (
          <span
            style={{
              position: 'absolute',
              top: 10,
              left: 10,
              background: '#ef4444',
              color: '#ffffff',
              fontSize: '0.65rem',
              fontWeight: 800,
              textTransform: 'uppercase',
              padding: '3px 8px',
              borderRadius: 3,
            }}
          >
            SOLD
          </span>
        )}
      </div>

      {/* Card Info Body */}
      <div className="royal-car-body">
        <Link to={`/cars/${vehicle.slug || vehicle.id}`} style={{ textDecoration: 'none' }}>
          <h3 className="royal-car-title">
            {makeName} <span>{modelName}</span>
          </h3>
        </Link>

        <div className="royal-car-price">
          Start at <strong>{money(vehicle.price, vehicle.currency || 'ETB')}</strong>
        </div>
      </div>

      {/* 4-Divider Spec Bar (carModuleUI) */}
      <div className="royal-spec-bar">
        <div className="royal-spec-item">
          <span>{vehicle.year || '2024'}</span>
        </div>
        <div className="royal-spec-item">
          <span>{fmtLabel(vehicle.transmission || 'Auto').slice(0, 6)}</span>
        </div>
        <div className="royal-spec-item">
          <span>{fmtLabel(vehicle.fuel_type || 'Petrol').slice(0, 6)}</span>
        </div>
        <div className="royal-spec-item">
          <span>{vehicle.engine_cc ? `${(vehicle.engine_cc / 1000).toFixed(1)}k cc` : vehicle.mileage_km != null ? `${Math.round(vehicle.mileage_km / 1000)}k km` : 'AWD'}</span>
        </div>
      </div>

      {/* Action Button */}
      <Link
        to={`/cars/${vehicle.slug || vehicle.id}`}
        className={`royal-card-cta ${featured ? 'featured' : ''}`}
      >
        Rent This Car
      </Link>
    </div>
  );
}
