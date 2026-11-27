import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import { Card, CardHead, Button, Badge, Avatar, PageLoading, EmptyState, Printable, printSection } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import { api, assetUrl } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { money, num, label as fmtLabel } from '../format.js';

export default function Compare() {
  const navigate = useNavigate();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [properties, setProperties] = useState([]);
  const [allProperties, setAllProperties] = useState([]);
  const [loading, setLoading] = useState(true);
  const [addModal, setAddModal] = useState(false);

  // Read IDs from query string or local storage
  const ids = params.get('ids') ? params.get('ids').split(',').filter(Boolean) : [];

  useEffect(() => {
    api.get('/properties?limit=200')
      .then((res) => {
        const all = res.items || [];
        setAllProperties(all);
        if (ids.length > 0) {
          const selected = all.filter((p) => ids.includes(String(p.id)));
          setProperties(selected);
        } else if (all.length >= 2) {
          // Default compare first two
          setProperties(all.slice(0, 3));
          setParams({ ids: all.slice(0, 3).map((p) => p.id).join(',') });
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const removeProperty = (id) => {
    const next = properties.filter((p) => p.id !== id);
    setProperties(next);
    setParams({ ids: next.map((p) => p.id).join(',') });
  };

  const addProperty = (p) => {
    if (properties.some((x) => x.id === p.id)) return toast.error('Already in comparison');
    if (properties.length >= 4) return toast.error('You can compare up to 4 properties');
    const next = [...properties, p];
    setProperties(next);
    setParams({ ids: next.map((x) => x.id).join(',') });
    setAddModal(false);
  };

  if (loading) return <Layout title="Property Comparison"><PageLoading /></Layout>;

  return (
    <Layout
      title="Property Comparison"
      actions={
        <div style={{ display: 'flex', gap: 10 }}>
          <Button variant="ghost" icon="printer" onClick={() => printSection('compare-matrix')}>Print Comparison</Button>
          {properties.length < 4 && (
            <Button variant="primary" icon="plus" onClick={() => setAddModal(true)}>Add Property</Button>
          )}
        </div>
      }
    >
      {properties.length === 0 ? (
        <Card>
          <EmptyState
            icon="scale"
            title="No properties selected for comparison"
            sub="Pick properties to see a comprehensive side-by-side comparison matrix."
            action={<Button variant="primary" icon="plus" onClick={() => setAddModal(true)}>Choose Properties</Button>}
          />
        </Card>
      ) : (
        <Printable id="compare-matrix">
          <Card style={{ overflowX: 'auto', padding: 0 }}>
            <table className="tbl" style={{ minWidth: 700, borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: '#f8f7fd' }}>
                <th style={{ width: 180, padding: '16px 20px', fontSize: 13, textTransform: 'uppercase', color: 'var(--muted)' }}>
                  SPECIFICATION
                </th>
                {properties.map((p) => (
                  <th key={p.id} style={{ minWidth: 220, padding: '16px 20px', textAlign: 'left', verticalAlign: 'top' }}>
                    <div style={{ position: 'relative' }}>
                      <div
                        style={{
                          height: 140,
                          borderRadius: 14,
                          background: `#efeafc url(${assetUrl(p.cover) || ''}) center/cover`,
                          marginBottom: 10,
                          cursor: 'pointer',
                        }}
                        onClick={() => navigate(`/properties/${p.id}`)}
                      />
                      <button
                        onClick={() => removeProperty(p.id)}
                        className="icon-btn sm"
                        title="Remove from comparison"
                        style={{ position: 'absolute', top: 6, right: 6, background: '#fff', boxShadow: 'var(--shadow)' }}
                      >
                        <Icon name="x" size={14} />
                      </button>
                      <div className="cell-title" style={{ fontSize: 15, cursor: 'pointer' }} onClick={() => navigate(`/properties/${p.id}`)}>
                        {p.title}
                      </div>
                      <div className="cell-sub">{p.location || p.address} · <span style={{ fontWeight: 800 }}>{p.ref_code}</span></div>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {/* Price */}
              <tr>
                <td style={{ fontWeight: 800, color: 'var(--ink)' }}>Price</td>
                {properties.map((p) => (
                  <td key={p.id}>
                    <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--purple)' }}>
                      {money(p.price)}{p.listing_type === 'rent' ? '/mo' : ''}
                    </div>
                  </td>
                ))}
              </tr>

              {/* Status & Listing */}
              <tr>
                <td style={{ fontWeight: 800, color: 'var(--ink)' }}>Status & Type</td>
                {properties.map((p) => (
                  <td key={p.id}>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <Badge status={p.status} />
                      <Badge status={p.listing_type === 'rent' ? 'rented' : 'available'}>
                        {p.listing_type === 'rent' ? 'Rent' : 'Sale'}
                      </Badge>
                    </div>
                  </td>
                ))}
              </tr>

              {/* Property Type */}
              <tr>
                <td style={{ fontWeight: 800, color: 'var(--ink)' }}>Property Type</td>
                {properties.map((p) => (
                  <td key={p.id} className="cell-title">{fmtLabel(p.type)}</td>
                ))}
              </tr>

              {/* Bedrooms */}
              <tr>
                <td style={{ fontWeight: 800, color: 'var(--ink)' }}>Bedrooms</td>
                {properties.map((p) => (
                  <td key={p.id}>
                    <span style={{ fontWeight: 700, fontSize: 14 }}>
                      <Icon name="bed" size={14} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 4 }} />
                      {num(p.bedrooms)}
                    </span>
                  </td>
                ))}
              </tr>

              {/* Bathrooms */}
              <tr>
                <td style={{ fontWeight: 800, color: 'var(--ink)' }}>Bathrooms</td>
                {properties.map((p) => (
                  <td key={p.id}>
                    <span style={{ fontWeight: 700, fontSize: 14 }}>
                      <Icon name="bath" size={14} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 4 }} />
                      {num(p.bathrooms)}
                    </span>
                  </td>
                ))}
              </tr>

              {/* Size sqft */}
              <tr>
                <td style={{ fontWeight: 800, color: 'var(--ink)' }}>Size (sq ft)</td>
                {properties.map((p) => (
                  <td key={p.id} style={{ fontWeight: 700 }}>
                    {p.size_sqft ? `${num(p.size_sqft)} sqft` : '—'}
                  </td>
                ))}
              </tr>

              {/* Price / sqft */}
              <tr>
                <td style={{ fontWeight: 800, color: 'var(--ink)' }}>Price per sq ft</td>
                {properties.map((p) => {
                  const ppsq = p.size_sqft && p.price ? Math.round(p.price / p.size_sqft) : null;
                  return (
                    <td key={p.id} className="cell-sub">
                      {ppsq ? `${money(ppsq)} / sqft` : '—'}
                    </td>
                  );
                })}
              </tr>

              {/* Location & Neighborhood */}
              <tr>
                <td style={{ fontWeight: 800, color: 'var(--ink)' }}>Location</td>
                {properties.map((p) => (
                  <td key={p.id}>
                    <div>{p.location || '—'}</div>
                    {p.neighborhood && <div className="cell-sub">{p.neighborhood}</div>}
                  </td>
                ))}
              </tr>

              {/* Parking */}
              <tr>
                <td style={{ fontWeight: 800, color: 'var(--ink)' }}>Parking Spaces</td>
                {properties.map((p) => (
                  <td key={p.id}>{num(p.parking || 0)} cars</td>
                ))}
              </tr>

              {/* Floor */}
              <tr>
                <td style={{ fontWeight: 800, color: 'var(--ink)' }}>Floor Level</td>
                {properties.map((p) => (
                  <td key={p.id}>{p.floor ?? '—'}</td>
                ))}
              </tr>

              {/* Year Built */}
              <tr>
                <td style={{ fontWeight: 800, color: 'var(--ink)' }}>Year Built</td>
                {properties.map((p) => (
                  <td key={p.id}>{p.year_built || '—'}</td>
                ))}
              </tr>

              {/* Furnished */}
              <tr>
                <td style={{ fontWeight: 800, color: 'var(--ink)' }}>Furnished</td>
                {properties.map((p) => (
                  <td key={p.id}>
                    {p.furnished ? (
                      <span style={{ color: '#059669', display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 700 }}>
                        <Icon name="check" size={14} /> Yes
                      </span>
                    ) : (
                      <span style={{ color: '#94a3b8', display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 700 }}>
                        <Icon name="x" size={14} /> No
                      </span>
                    )}
                  </td>
                ))}
              </tr>

              {/* Amenities / Features */}
              <tr>
                <td style={{ fontWeight: 800, color: 'var(--ink)' }}>Amenities & Features</td>
                {properties.map((p) => (
                  <td key={p.id} style={{ verticalAlign: 'top' }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {(p.features || []).length > 0 ? (
                        p.features.map((f) => <span key={f} className="tag" style={{ fontSize: 11 }}>{f}</span>)
                      ) : (
                        <span className="muted" style={{ fontSize: 12 }}>None specified</span>
                      )}
                    </div>
                  </td>
                ))}
              </tr>

              {/* Assigned Agent */}
              <tr>
                <td style={{ fontWeight: 800, color: 'var(--ink)' }}>Listing Agent</td>
                {properties.map((p) => (
                  <td key={p.id}>
                    {p.agent_name ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Avatar name={p.agent_name} size={28} />
                        <span style={{ fontSize: 12.5, fontWeight: 700 }}>{p.agent_name}</span>
                      </div>
                    ) : '—'}
                  </td>
                ))}
              </tr>

              {/* Action row */}
              <tr style={{ background: '#fdfcfe' }}>
                <td></td>
                {properties.map((p) => (
                  <td key={p.id} style={{ padding: '16px 20px' }}>
                    <Button variant="primary" icon="eye" onClick={() => navigate(`/properties/${p.id}`)} className="block">
                      View Details
                    </Button>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </Card>
      </Printable>
      )}

      {addModal && (
        <Modal
          title="Add Property to Comparison"
          onClose={() => setAddModal(false)}
          footer={<Button variant="ghost" onClick={() => setAddModal(false)}>Close</Button>}
        >
          <div style={{ maxHeight: 400, overflowY: 'auto' }}>
            {allProperties
              .filter((p) => !properties.some((x) => x.id === p.id))
              .map((p) => (
                <div
                  key={p.id}
                  className="lrow"
                  style={{ cursor: 'pointer', padding: '10px 12px' }}
                  onClick={() => addProperty(p)}
                >
                  <div style={{ width: 44, height: 44, borderRadius: 10, background: `#efeafc url(${assetUrl(p.cover) || ''}) center/cover` }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="lead-name">{p.title}</div>
                    <div className="lead-sub">{p.location} · {fmtLabel(p.type)} · {p.bedrooms} bed</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="cell-title">{money(p.price)}{p.listing_type === 'rent' ? '/mo' : ''}</div>
                    <Badge status={p.status} />
                  </div>
                </div>
              ))}
          </div>
        </Modal>
      )}
    </Layout>
  );
}
