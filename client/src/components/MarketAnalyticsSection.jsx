import { useEffect, useState, useMemo } from 'react';
import LeafletMap from './LeafletMap.jsx';
import { AreaChart } from './charts.jsx';
import Icon from './Icon.jsx';
import { publicApi } from '../api.js';
import { money, num, label as fmtLabel } from '../format.js';

export default function MarketAnalyticsSection({
  analyticsConfig = {},
  onSelectProperty,
  isHeroLayer = false,
}) {
  if (analyticsConfig.enabled === false) return null;

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState(analyticsConfig.default_range || '30d');
  const [area, setArea] = useState('');
  const [metric, setMetric] = useState(analyticsConfig.default_metric || 'inquiries');
  const [selectedPin, setSelectedPin] = useState(null);

  // Load analytics data
  const loadAnalytics = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (range) params.append('range', range);
      if (area) params.append('area', area);
      if (metric) params.append('metric', metric);

      const res = await publicApi.get(`/market-analytics?${params.toString()}`);
      setData(res);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAnalytics();
  }, [range, area, metric]);

  const markers = useMemo(() => {
    if (!data?.locations) return [];
    return data.locations.map((p) => ({
      id: p.id,
      lat: Number(p.latitude),
      lng: Number(p.longitude),
      title: p.title,
      price: money(p.price, { compact: true }),
      sub: `${fmtLabel(p.type)} • ${p.listing_type === 'rent' ? 'For Rent' : 'For Sale'}`,
      active: selectedPin?.id === p.id,
      raw: p,
    }));
  }, [data?.locations, selectedPin]);

  const mapCenter = useMemo(() => {
    if (!area || !data?.areas) return null;
    const matched = data.areas.find((a) => a.name.toLowerCase() === area.toLowerCase());
    if (matched && matched.sample_lat && matched.sample_lng) {
      return [Number(matched.sample_lat), Number(matched.sample_lng)];
    }
    return null;
  }, [area, data?.areas]);

  const chartData = useMemo(() => {
    if (!data?.timeline?.length) return [];
    return data.timeline.map((item) => ({
      label: item.label,
      value: Number(item[metric]) || 0,
    }));
  }, [data?.timeline, metric]);

  const totalMetricValue = useMemo(() => {
    return chartData.reduce((acc, curr) => acc + curr.value, 0);
  }, [chartData]);

  const metricTitle =
    metric === 'inquiries'
      ? 'Inquiries & Viewing Requests'
      : metric === 'new_listings'
      ? 'New Properties Listed'
      : 'Transactions & Deals';

  return (
    <div
      style={{
        background: analyticsConfig.background_image_url
          ? `linear-gradient(rgba(255, 255, 255, 0.92), rgba(255, 255, 255, 0.92)), url('${analyticsConfig.background_image_url}') center/cover no-repeat`
          : isHeroLayer
          ? 'rgba(25, 17, 60, 0.72)'
          : '#ffffff',
        backdropFilter: isHeroLayer ? 'blur(16px)' : 'none',
        borderRadius: 24,
        border: isHeroLayer
          ? '1px solid rgba(255, 255, 255, 0.14)'
          : '1px solid var(--line)',
        boxShadow: isHeroLayer
          ? '0 24px 60px -15px rgba(0, 0, 0, 0.45)'
          : 'var(--shadow)',
        color: isHeroLayer ? '#ffffff' : 'var(--ink)',
        overflow: 'hidden',
        transition: 'all 0.3s ease',
      }}
    >
      {/* Analytics Control Header */}
      <div
        style={{
          padding: '20px 24px',
          borderBottom: isHeroLayer
            ? '1px solid rgba(255, 255, 255, 0.1)'
            : '1px solid #f0edf8',
          display: 'flex',
          flexWrap: 'wrap',
          gap: 16,
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: 12,
              background: isHeroLayer ? 'rgba(110, 76, 240, 0.4)' : 'var(--purple)',
              color: '#fff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="chart" size={18} />
          </div>
          <div>
            <div style={{ fontWeight: 800, fontSize: 16, letterSpacing: '-0.01em' }}>
              Live Market Intelligence &amp; Geographic Activity
            </div>
            <div
              style={{
                fontSize: 12,
                color: isHeroLayer ? 'rgba(255, 255, 255, 0.65)' : 'var(--muted)',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <span>● Real CRM Portfolio Data</span>
              {data?.summary && (
                <>
                  <span>•</span>
                  <span>{data.summary.total_geolocated} Listings Mapped</span>
                  {analyticsConfig.show_density !== false && (
                    <>
                      <span>•</span>
                      <span
                        style={{
                          background:
                            data.summary.density_level === 'High'
                              ? 'rgba(34, 197, 94, 0.2)'
                              : 'rgba(234, 179, 8, 0.2)',
                          color:
                            data.summary.density_level === 'High'
                              ? '#4ade80'
                              : '#facc15',
                          padding: '1px 8px',
                          borderRadius: 10,
                          fontWeight: 700,
                          fontSize: 11,
                        }}
                      >
                        {data.summary.density_level} Demand
                      </span>
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        {/* Filter Controls */}
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          {/* Metric Selector */}
          <div
            style={{
              display: 'inline-flex',
              background: isHeroLayer ? 'rgba(255, 255, 255, 0.08)' : '#f1eff8',
              borderRadius: 10,
              padding: 3,
            }}
          >
            {[
              { id: 'inquiries', label: 'Inquiries' },
              { id: 'new_listings', label: 'Listings' },
              { id: 'transactions', label: 'Transactions' },
            ].map((m) => (
              <button
                key={m.id}
                onClick={() => setMetric(m.id)}
                style={{
                  border: 'none',
                  background:
                    metric === m.id
                      ? isHeroLayer
                        ? 'var(--purple)'
                        : '#ffffff'
                      : 'transparent',
                  color:
                    metric === m.id
                      ? isHeroLayer
                        ? '#fff'
                        : 'var(--ink)'
                      : isHeroLayer
                      ? 'rgba(255, 255, 255, 0.7)'
                      : 'var(--muted)',
                  fontSize: 12,
                  fontWeight: 700,
                  padding: '6px 12px',
                  borderRadius: 8,
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  boxShadow:
                    metric === m.id && !isHeroLayer
                      ? '0 2px 6px rgba(0, 0, 0, 0.08)'
                      : 'none',
                }}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Time Range Selector */}
          <div
            style={{
              display: 'inline-flex',
              background: isHeroLayer ? 'rgba(255, 255, 255, 0.08)' : '#f1eff8',
              borderRadius: 10,
              padding: 3,
            }}
          >
            {['7d', '30d', '90d', '1y'].map((r) => (
              <button
                key={r}
                onClick={() => setRange(r)}
                style={{
                  border: 'none',
                  background:
                    range === r
                      ? isHeroLayer
                        ? 'var(--purple)'
                        : '#ffffff'
                      : 'transparent',
                  color:
                    range === r
                      ? isHeroLayer
                        ? '#fff'
                        : 'var(--ink)'
                      : isHeroLayer
                      ? 'rgba(255, 255, 255, 0.7)'
                      : 'var(--muted)',
                  fontSize: 12,
                  fontWeight: 700,
                  padding: '6px 10px',
                  borderRadius: 8,
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  boxShadow:
                    range === r && !isHeroLayer
                      ? '0 2px 6px rgba(0, 0, 0, 0.08)'
                      : 'none',
                }}
              >
                {r.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Area Filter Navigation Strip */}
      {data?.areas?.length > 0 && (
        <div
          style={{
            padding: '12px 24px',
            background: isHeroLayer ? 'rgba(0, 0, 0, 0.22)' : '#fcfbfe',
            borderBottom: isHeroLayer
              ? '1px solid rgba(255, 255, 255, 0.08)'
              : '1px solid #f0edf8',
            display: 'flex',
            gap: 8,
            overflowX: 'auto',
            alignItems: 'center',
          }}
        >
          <span
            style={{
              fontSize: 11.5,
              fontWeight: 800,
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
              color: isHeroLayer ? 'rgba(255, 255, 255, 0.5)' : 'var(--muted)',
              flexShrink: 0,
              marginRight: 4,
            }}
          >
            Location:
          </span>
          <button
            onClick={() => setArea('')}
            style={{
              border: 'none',
              padding: '5px 12px',
              borderRadius: 20,
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
              flexShrink: 0,
              background:
                area === ''
                  ? 'var(--purple)'
                  : isHeroLayer
                  ? 'rgba(255, 255, 255, 0.1)'
                  : '#ffffff',
              color:
                area === ''
                  ? '#ffffff'
                  : isHeroLayer
                  ? 'rgba(255, 255, 255, 0.8)'
                  : 'var(--muted)',
              boxShadow: area === '' ? '0 2px 8px rgba(110, 76, 240, 0.3)' : 'none',
              transition: 'all 0.15s ease',
            }}
          >
            All Neighborhoods ({data.summary?.total_geolocated || 0})
          </button>
          {data.areas.map((a) => (
            <button
              key={a.name}
              onClick={() => setArea(a.name)}
              style={{
                border: 'none',
                padding: '5px 12px',
                borderRadius: 20,
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                flexShrink: 0,
                background:
                  area === a.name
                    ? 'var(--purple)'
                    : isHeroLayer
                    ? 'rgba(255, 255, 255, 0.1)'
                    : '#ffffff',
                color:
                  area === a.name
                    ? '#ffffff'
                    : isHeroLayer
                    ? 'rgba(255, 255, 255, 0.8)'
                    : 'var(--muted)',
                boxShadow:
                  area === a.name ? '0 2px 8px rgba(110, 76, 240, 0.3)' : 'none',
                transition: 'all 0.15s ease',
              }}
            >
              {a.name} ({a.count})
            </button>
          ))}
        </div>
      )}

      {/* Main Dual Visualization Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns:
            analyticsConfig.show_map !== false && analyticsConfig.show_chart !== false
              ? 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))'
              : '1fr',
          gap: 0,
        }}
      >
        {/* Left Column: Geographic Property Map */}
        {analyticsConfig.show_map !== false && (
          <div
            style={{
              padding: 20,
              borderRight: isHeroLayer
                ? '1px solid rgba(255, 255, 255, 0.1)'
                : '1px solid #f0edf8',
              display: 'flex',
              flexDirection: 'column',
              minHeight: 380,
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 12,
              }}
            >
              <div style={{ fontWeight: 800, fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Icon name="pin" size={15} style={{ color: 'var(--purple)' }} />
                <span>Geographic Property Distribution</span>
              </div>
              <span
                style={{
                  fontSize: 12,
                  color: isHeroLayer ? 'rgba(255, 255, 255, 0.6)' : 'var(--muted)',
                  fontWeight: 600,
                }}
              >
                {markers.length} pins active
              </span>
            </div>

            <div style={{ flex: 1, minHeight: 320, borderRadius: 16, overflow: 'hidden' }}>
              <LeafletMap
                markers={markers}
                center={mapCenter}
                zoom={area ? 14 : 12}
                height={340}
                onMarkerClick={(m) => {
                  setSelectedPin(m);
                  if (onSelectProperty && m.raw) {
                    onSelectProperty(m.raw);
                  }
                }}
              />
            </div>
          </div>
        )}

        {/* Right Column: Activity Timeline Chart & Market Stats */}
        {analyticsConfig.show_chart !== false && (
          <div
            style={{
              padding: 24,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              background: isHeroLayer ? 'transparent' : '#ffffff',
            }}
          >
            <div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  marginBottom: 16,
                }}
              >
                <div>
                  <div
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      color: isHeroLayer ? 'rgba(255, 255, 255, 0.6)' : 'var(--muted)',
                      textTransform: 'uppercase',
                      letterSpacing: '0.04em',
                    }}
                  >
                    Market Activity Trend ({range.toUpperCase()})
                  </div>
                  <div style={{ fontSize: 24, fontWeight: 800, marginTop: 4 }}>
                    {num(totalMetricValue)}{' '}
                    <span style={{ fontSize: 14, fontWeight: 600, opacity: 0.8 }}>
                      {metricTitle}
                    </span>
                  </div>
                </div>

                <div
                  style={{
                    background: isHeroLayer ? 'rgba(255, 255, 255, 0.08)' : '#f8f7fd',
                    padding: '8px 14px',
                    borderRadius: 12,
                    textAlign: 'right',
                  }}
                >
                  <div style={{ fontSize: 11, color: isHeroLayer ? 'rgba(255, 255, 255, 0.6)' : 'var(--muted)', fontWeight: 700 }}>
                    Selected Area
                  </div>
                  <div style={{ fontWeight: 800, fontSize: 13, color: 'var(--purple-2)' }}>
                    {area || 'All Locations'}
                  </div>
                </div>
              </div>

              {/* Chart SVG */}
              <div style={{ marginTop: 10, marginBottom: 20 }}>
                {loading ? (
                  <div style={{ height: 160, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: 0.6 }}>
                    Loading market telemetry…
                  </div>
                ) : chartData.length > 0 ? (
                  <AreaChart
                    data={chartData}
                    height={160}
                    color={isHeroLayer ? '#a78bfa' : '#6e4cf0'}
                    fillOpacity={isHeroLayer ? 0.35 : 0.25}
                    gradientId={`marketAreaGrad-${isHeroLayer ? 'hero' : 'main'}`}
                  />
                ) : (
                  <div style={{ height: 160, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: 0.6 }}>
                    No activity recorded in this range.
                  </div>
                )}
              </div>
            </div>

            {/* Quick Market Telemetry Indicators */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: 12,
                borderTop: isHeroLayer
                  ? '1px solid rgba(255, 255, 255, 0.1)'
                  : '1px solid #f0edf8',
                paddingTop: 16,
              }}
            >
              <div
                style={{
                  background: isHeroLayer ? 'rgba(255, 255, 255, 0.05)' : '#fbfaff',
                  padding: 12,
                  borderRadius: 12,
                  border: isHeroLayer ? '1px solid rgba(255, 255, 255, 0.08)' : '1px solid #f0edf8',
                }}
              >
                <div style={{ fontSize: 11, color: isHeroLayer ? 'rgba(255, 255, 255, 0.6)' : 'var(--muted)', fontWeight: 700 }}>
                  Active Listings
                </div>
                <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--purple)' }}>
                  {num(markers.length)}
                </div>
              </div>

              <div
                style={{
                  background: isHeroLayer ? 'rgba(255, 255, 255, 0.05)' : '#fbfaff',
                  padding: 12,
                  borderRadius: 12,
                  border: isHeroLayer ? '1px solid rgba(255, 255, 255, 0.08)' : '1px solid #f0edf8',
                }}
              >
                <div style={{ fontSize: 11, color: isHeroLayer ? 'rgba(255, 255, 255, 0.6)' : 'var(--muted)', fontWeight: 700 }}>
                  Market Demand
                </div>
                <div
                  style={{
                    fontSize: 15,
                    fontWeight: 800,
                    color:
                      data?.summary?.density_level === 'High'
                        ? '#22c55e'
                        : '#eab308',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <span>{data?.summary?.density_level || 'Medium'}</span>
                </div>
              </div>

              <div
                style={{
                  background: isHeroLayer ? 'rgba(255, 255, 255, 0.05)' : '#fbfaff',
                  padding: 12,
                  borderRadius: 12,
                  border: isHeroLayer ? '1px solid rgba(255, 255, 255, 0.08)' : '1px solid #f0edf8',
                }}
              >
                <div style={{ fontSize: 11, color: isHeroLayer ? 'rgba(255, 255, 255, 0.6)' : 'var(--muted)', fontWeight: 700 }}>
                  Active Types
                </div>
                <div style={{ fontSize: 18, fontWeight: 800, color: '#0ea5e9' }}>
                  {data?.type_distribution?.length || 0}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
