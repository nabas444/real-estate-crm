import { useState, useEffect } from 'react';
import Icon from '../Icon.jsx';
import { label as fmtLabel, money } from '../../format.js';

const BODY_TYPES = ['suv', 'sedan', 'hatchback', 'pickup', 'coupe', 'wagon', 'van', 'crossover'];
const FUEL_TYPES = ['petrol', 'diesel', 'hybrid', 'electric', 'plug_in_hybrid'];
const CONDITIONS = [
  { value: 'new', label: 'Brand New' },
  { value: 'used', label: 'Pre-Owned' },
  { value: 'certified_pre_owned', label: 'Certified Pre-Owned' },
];

export default function CarFilters({
  filters,
  onChange,
  onReset,
  makes = [],
  models = [],
  totalCount,
  isMobileOpen,
  onCloseMobile,
}) {
  useEffect(() => {
    if (!isMobileOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onCloseMobile?.();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMobileOpen, onCloseMobile]);

  const setF = (key, value) => {
    onChange({ ...filters, [key]: value, page: 1 });
  };

  const removeFilter = (key) => {
    setF(key, '');
  };

  // Identify active filters for chips
  const activeChips = [];
  if (filters.q) activeChips.push({ key: 'q', label: `Search: "${filters.q}"` });
  if (filters.make_id) {
    const make = makes.find((m) => String(m.id) === String(filters.make_id));
    if (make) activeChips.push({ key: 'make_id', label: `Make: ${make.name}` });
  }
  if (filters.model_id) {
    const model = models.find((m) => String(m.id) === String(filters.model_id));
    if (model) activeChips.push({ key: 'model_id', label: `Model: ${model.name}` });
  }
  if (filters.body_type) activeChips.push({ key: 'body_type', label: fmtLabel(filters.body_type) });
  if (filters.fuel_type) activeChips.push({ key: 'fuel_type', label: fmtLabel(filters.fuel_type) });
  if (filters.transmission) activeChips.push({ key: 'transmission', label: fmtLabel(filters.transmission) });
  if (filters.condition) activeChips.push({ key: 'condition', label: fmtLabel(filters.condition) });
  if (filters.duty_status) activeChips.push({ key: 'duty_status', label: fmtLabel(filters.duty_status) });
  if (filters.min_price) activeChips.push({ key: 'min_price', label: `Min ${money(filters.min_price, 'ETB')}` });
  if (filters.max_price) activeChips.push({ key: 'max_price', label: `Max ${money(filters.max_price, 'ETB')}` });
  if (filters.year_min) activeChips.push({ key: 'year_min', label: `From ${filters.year_min}` });

  const filterContent = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Search Input */}
      <div>
        <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 6 }}>
          Keyword Search
        </label>
        <div style={{ position: 'relative' }}>
          <input
            type="text"
            placeholder="Model, trim, stock #..."
            value={filters.q || ''}
            onChange={(e) => setF('q', e.target.value)}
            style={{
              width: '100%',
              padding: '9px 12px 9px 34px',
              borderRadius: 8,
              border: '1px solid var(--cars-border)',
              fontSize: 13,
            }}
          />
          <div style={{ position: 'absolute', left: 10, top: 11, color: 'var(--cars-muted)' }}>
            <Icon name="search" size={15} />
          </div>
        </div>
      </div>

      {/* Make / Brand */}
      <div>
        <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 6 }}>
          Make / Brand
        </label>
        <select
          value={filters.make_id || ''}
          onChange={(e) => {
            onChange({ ...filters, make_id: e.target.value, model_id: '', page: 1 });
          }}
          style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid var(--cars-border)' }}
        >
          <option value="">All Makes</option>
          {makes.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </div>

      {/* Model (dependent on make) */}
      {filters.make_id && models.length > 0 && (
        <div>
          <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 6 }}>
            Model
          </label>
          <select
            value={filters.model_id || ''}
            onChange={(e) => setF('model_id', e.target.value)}
            style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid var(--cars-border)' }}
          >
            <option value="">All Models</option>
            {models.map((mod) => (
              <option key={mod.id} value={mod.id}>
                {mod.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Body Type */}
      <div>
        <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 6 }}>
          Body Type
        </label>
        <select
          value={filters.body_type || ''}
          onChange={(e) => setF('body_type', e.target.value)}
          style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid var(--cars-border)' }}
        >
          <option value="">All Body Types</option>
          {BODY_TYPES.map((b) => (
            <option key={b} value={b}>
              {fmtLabel(b)}
            </option>
          ))}
        </select>
      </div>

      {/* Fuel Type */}
      <div>
        <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 6 }}>
          Fuel & Powertrain
        </label>
        <select
          value={filters.fuel_type || ''}
          onChange={(e) => setF('fuel_type', e.target.value)}
          style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid var(--cars-border)' }}
        >
          <option value="">All Powertrains</option>
          {FUEL_TYPES.map((f) => (
            <option key={f} value={f}>
              {f === 'electric' ? 'Electric (EV)' : fmtLabel(f)}
            </option>
          ))}
        </select>
      </div>

      {/* Duty Status */}
      <div>
        <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 6 }}>
          Duty Status
        </label>
        <select
          value={filters.duty_status || ''}
          onChange={(e) => setF('duty_status', e.target.value)}
          style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid var(--cars-border)' }}
        >
          <option value="">All Duty Statuses</option>
          <option value="duty_paid">Duty Paid (Commercial)</option>
          <option value="duty_free">Duty Free (NGO / Diplomatic)</option>
          <option value="duty_unpaid">Duty Unpaid (Customs)</option>
        </select>
      </div>

      {/* Condition */}
      <div>
        <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 6 }}>
          Vehicle Condition
        </label>
        <select
          value={filters.condition || ''}
          onChange={(e) => setF('condition', e.target.value)}
          style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid var(--cars-border)' }}
        >
          <option value="">All Conditions</option>
          {CONDITIONS.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      </div>

      {/* Price Range (ETB) */}
      <div>
        <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 6 }}>
          Price Range (ETB)
        </label>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <input
            type="number"
            placeholder="Min ETB"
            value={filters.min_price || ''}
            onChange={(e) => setF('min_price', e.target.value)}
            style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid var(--cars-border)', fontSize: 12 }}
          />
          <input
            type="number"
            placeholder="Max ETB"
            value={filters.max_price || ''}
            onChange={(e) => setF('max_price', e.target.value)}
            style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid var(--cars-border)', fontSize: 12 }}
          />
        </div>
      </div>

      {/* Year Range */}
      <div>
        <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 6 }}>
          Min Year
        </label>
        <select
          value={filters.year_min || ''}
          onChange={(e) => setF('year_min', e.target.value)}
          style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid var(--cars-border)' }}
        >
          <option value="">Any Year</option>
          {[2025, 2024, 2023, 2022, 2021, 2020, 2018, 2015, 2010].map((yr) => (
            <option key={yr} value={yr}>
              {yr} or newer
            </option>
          ))}
        </select>
      </div>

      {/* Reset Button */}
      {activeChips.length > 0 && (
        <button
          type="button"
          onClick={onReset}
          style={{
            padding: '8px 14px',
            borderRadius: 8,
            border: '1px solid var(--cars-border)',
            background: 'transparent',
            color: 'var(--cars-muted)',
            fontSize: 13,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          Reset All Filters
        </button>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop Filter Panel */}
      <aside
        style={{
          background: 'var(--cars-surface)',
          borderRadius: 'var(--cars-radius)',
          border: '1px solid var(--cars-border)',
          padding: 20,
          boxShadow: 'var(--cars-shadow)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Filters</h3>
          {activeChips.length > 0 && (
            <button
              type="button"
              onClick={onReset}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--cars-primary)',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Clear All
            </button>
          )}
        </div>

        {filterContent}
      </aside>

      {/* Active Filter Chips (can be rendered above results) */}
      {activeChips.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: '14px 0' }}>
          {activeChips.map((chip) => (
            <span
              key={chip.key}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '4px 10px',
                borderRadius: 20,
                background: '#eff6ff',
                color: 'var(--cars-primary)',
                fontSize: 12,
                fontWeight: 700,
                border: '1px solid #bfdbfe',
              }}
            >
              {chip.label}
              <button
                type="button"
                onClick={() => removeFilter(chip.key)}
                style={{
                  border: 'none',
                  background: 'none',
                  color: 'inherit',
                  cursor: 'pointer',
                  padding: 0,
                  display: 'flex',
                }}
              >
                <Icon name="x" size={13} />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Mobile Drawer */}
      {isMobileOpen && (
        <div
          role="presentation"
          style={{
            position: 'fixed',
            top: 0, left: 0, right: 0, bottom: 0,
            background: 'rgba(0, 0, 0, 0.5)',
            zIndex: 60,
            display: 'flex',
            alignItems: 'flex-end',
          }}
          onClick={onCloseMobile}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Vehicle search filters"
            style={{
              width: '100%',
              maxHeight: '85vh',
              overflowY: 'auto',
              background: '#ffffff',
              borderTopLeftRadius: 20,
              borderTopRightRadius: 20,
              padding: 24,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>Filters</h3>
              <button type="button" className="icon-btn" onClick={onCloseMobile} aria-label="Close filters">
                <Icon name="x" size={18} />
              </button>
            </div>

            {filterContent}

            <div style={{ marginTop: 24 }}>
              <button
                type="button"
                onClick={onCloseMobile}
                style={{
                  width: '100%',
                  padding: '12px 0',
                  borderRadius: 10,
                  background: 'var(--cars-primary)',
                  color: '#ffffff',
                  border: 'none',
                  fontSize: 14,
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                View {totalCount != null ? `${totalCount} Results` : 'Results'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
