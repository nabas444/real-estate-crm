import Icon from '../Icon.jsx';
import { num, label as fmtLabel } from '../../format.js';

export default function SpecGrid({ vehicle }) {
  const specs = [
    { label: 'Year', value: vehicle.year, icon: 'calendar' },
    { label: 'Mileage', value: vehicle.mileage_km != null ? `${num(vehicle.mileage_km)} km` : '0 km', icon: 'gauge' },
    { label: 'Fuel / Powertrain', value: vehicle.fuel_type === 'electric' ? '100% Electric (EV)' : fmtLabel(vehicle.fuel_type), icon: 'fuel' },
    { label: 'Transmission', value: fmtLabel(vehicle.transmission), icon: 'sliders' },
    { label: 'Body Type', value: fmtLabel(vehicle.body_type), icon: 'car' },
    { label: 'Drivetrain', value: (vehicle.drivetrain || '').toUpperCase(), icon: 'activity' },
    { label: 'Engine Capacity', value: vehicle.engine_liters ? `${vehicle.engine_liters}L (${vehicle.engine_cc || ''} cc)` : vehicle.engine_cc ? `${vehicle.engine_cc} cc` : '—', icon: 'wrench' },
    { label: 'Power Output', value: vehicle.power_hp ? `${vehicle.power_hp} HP` : '—', icon: 'trendUp' },
    { label: 'Steering Wheel', value: (vehicle.steering || 'lhd').toUpperCase() === 'LHD' ? 'Left Hand Drive (Ethiopian Spec)' : 'Right Hand Drive', icon: 'checkCircle' },
    { label: 'Duty Status', value: fmtLabel(vehicle.duty_status || 'duty_paid'), icon: 'shield' },
    { label: 'Exterior Color', value: vehicle.exterior_color || '—', icon: 'sparkles' },
    { label: 'Interior Color', value: vehicle.interior_color || '—', icon: 'sparkles' },
    { label: 'Seating & Doors', value: `${vehicle.seats || 5} Seats / ${vehicle.doors || 4} Doors`, icon: 'users' },
    { label: 'Condition', value: vehicle.condition === 'certified_pre_owned' ? 'Certified Pre-Owned' : fmtLabel(vehicle.condition), icon: 'award' },
  ];

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
        gap: 14,
      }}
    >
      {specs.map((s, i) => (
        <div
          key={i}
          style={{
            padding: 14,
            borderRadius: 10,
            background: 'var(--cars-surface)',
            border: '1px solid var(--cars-border)',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 8,
              background: '#eff6ff',
              color: 'var(--cars-primary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Icon name={s.icon} size={18} />
          </div>
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--cars-muted)', textTransform: 'uppercase' }}>
              {s.label}
            </div>
            <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--cars-text)', marginTop: 2 }}>
              {s.value}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
