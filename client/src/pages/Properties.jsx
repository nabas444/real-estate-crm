import { useEffect, useState, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import { Button, Badge, Tabs, PageLoading, EmptyState, CardSkeleton, TableSkeleton } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import { api, assetUrl } from '../api.js';
import { money, num, label as fmtLabel } from '../format.js';
import AddToShortlistModal from '../components/AddToShortlistModal.jsx';

const TYPES = ['house', 'apartment', 'villa', 'land', 'office', 'shop', 'warehouse', 'building'];
const STATUS_TABS = [
  { value: '', label: 'All Properties' },
  { value: 'available', label: 'Available' },
  { value: 'sold', label: 'Sold' },
  { value: 'rented', label: 'Rented' },
  { value: 'reserved', label: 'Reserved' },
];

export default function Properties() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [view, setView] = useState('grid');
  const [showAdvFilters, setShowAdvFilters] = useState(false);
  const [selectedForCompare, setSelectedForCompare] = useState([]);
  const [shortlistProp, setShortlistProp] = useState(null);

  const [filters, setFilters] = useState({
    q: params.get('q') || '',
    type: '',
    status: params.get('status') || '',
    listing_type: '',
    bedrooms: '',
    min_price: '',
    max_price: '',
  });

  const load = useCallback(async () => {
    const qs = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => v && qs.set(k, v));
    setData(null);
    try {
      const res = await api.get(`/properties?${qs.toString()}`);
      setData(res);
    } catch {
      setData({ items: [], total: 0 });
    }
  }, [filters]);

  useEffect(() => { load(); }, [load]);

  const setF = (k, v) => setFilters((f) => ({ ...f, [k]: v }));

  const toggleCompare = (pId, e) => {
    e.stopPropagation();
    setSelectedForCompare((prev) =>
      prev.includes(pId) ? prev.filter((id) => id !== pId) : prev.length < 4 ? [...prev, pId] : prev
    );
  };

  const openCompare = () => {
    if (selectedForCompare.length < 2) return;
    navigate(`/compare?ids=${selectedForCompare.join(',')}`);
  };

  return (
    <Layout
      title="Properties"
      actions={
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          {selectedForCompare.length >= 2 && (
            <Button variant="primary" icon="scale" onClick={openCompare}>
              Compare ({selectedForCompare.length})
            </Button>
          )}
          <Button variant="ghost" icon="scale" onClick={() => navigate('/compare')}>Comparison Matrix</Button>
          <Button variant="primary" icon="plus" onClick={() => navigate('/properties/new')}>Add Listing</Button>
        </div>
      }
    >
      {/* Sub-views tabs */}
      <div style={{ marginBottom: 16 }}>
        <Tabs
          tabs={STATUS_TABS}
          active={filters.status}
          onChange={(s) => setF('status', s)}
        />
      </div>

      {/* Main Filter Bar */}
      <div className="filters" role="search">
        <div className="search">
          <Icon name="search" size={15} />
          <input
            placeholder="Search title, address, ref code…"
            aria-label="Search title, address, ref code"
            value={filters.q}
            onChange={(e) => {
              setF('q', e.target.value);
              setParams(e.target.value ? { q: e.target.value } : {});
            }}
          />
        </div>
        <select value={filters.type} onChange={(e) => setF('type', e.target.value)} aria-label="Filter by property type">
          <option value="">All Property Types</option>
          {TYPES.map((t) => <option key={t} value={t}>{fmtLabel(t)}</option>)}
        </select>
        <select value={filters.listing_type} onChange={(e) => setF('listing_type', e.target.value)} aria-label="Filter by listing type">
          <option value="">Sale &amp; Rent</option>
          <option value="sale">For Sale</option>
          <option value="rent">For Rent</option>
        </select>
        <button
          className={`btn ghost sm ${showAdvFilters ? 'active' : ''}`}
          onClick={() => setShowAdvFilters(!showAdvFilters)}
          aria-expanded={showAdvFilters}
          style={{ height: 42, background: showAdvFilters ? '#efebfc' : undefined, color: showAdvFilters ? 'var(--purple)' : undefined }}
        >
          <Icon name="filter" size={14} /> More Filters
        </button>
        <div className="spacer" />
        <button className="icon-btn" onClick={() => setView('grid')} title="Grid" aria-label="Grid view" style={{ color: view === 'grid' ? 'var(--purple)' : 'var(--muted-2)' }}>
          <Icon name="grid" size={18} />
        </button>
        <button className="icon-btn" onClick={() => setView('list')} title="List" aria-label="List view" style={{ color: view === 'list' ? 'var(--purple)' : 'var(--muted-2)' }}>
          <Icon name="list" size={18} />
        </button>
      </div>

      {/* Advanced Filter Row */}
      {showAdvFilters && (
        <div style={{ display: 'flex', gap: 12, background: '#ffffff', padding: '14px 18px', borderRadius: 16, marginBottom: 20, boxShadow: 'var(--shadow)', flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span className="muted" style={{ fontSize: 12, fontWeight: 700 }}>BEDROOMS:</span>
            <select value={filters.bedrooms} onChange={(e) => setF('bedrooms', e.target.value)} style={{ height: 36, padding: '0 8px' }}>
              <option value="">Any</option>
              {[1, 2, 3, 4, 5].map((b) => <option key={b} value={b}>{b}+ beds</option>)}
            </select>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span className="muted" style={{ fontSize: 12, fontWeight: 700 }}>MIN PRICE:</span>
            <input
              type="number"
              placeholder="0"
              value={filters.min_price}
              onChange={(e) => setF('min_price', e.target.value)}
              style={{ width: 110, height: 36, padding: '0 8px', borderRadius: 8, border: '1px solid var(--line)' }}
            />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span className="muted" style={{ fontSize: 12, fontWeight: 700 }}>MAX PRICE:</span>
            <input
              type="number"
              placeholder="Any"
              value={filters.max_price}
              onChange={(e) => setF('max_price', e.target.value)}
              style={{ width: 110, height: 36, padding: '0 8px', borderRadius: 8, border: '1px solid var(--line)' }}
            />
          </div>
          {(filters.bedrooms || filters.min_price || filters.max_price) && (
            <Button
              variant="ghost"
              onClick={() => setFilters((f) => ({ ...f, bedrooms: '', min_price: '', max_price: '' }))}
              style={{ fontSize: 12 }}
            >
              Reset
            </Button>
          )}
        </div>
      )}

      {!data ? (
        view === 'grid' ? (
          <div className="prop-grid" aria-busy="true">
            <CardSkeleton height={240} count={6} />
          </div>
        ) : (
          <div className="card" aria-busy="true">
            <TableSkeleton rows={6} cols={6} />
          </div>
        )
      ) : data.items.length === 0 ? (
        <div className="card">
          <EmptyState
            icon="building"
            title="No properties found"
            sub="Try adjusting your filters or add a new listing."
            action={<Button variant="primary" icon="plus" onClick={() => navigate('/properties/new')}>Add Listing</Button>}
          />
        </div>
      ) : view === 'grid' ? (
        <div className="prop-grid">
          {data.items.map((p) => {
            const isCompared = selectedForCompare.includes(p.id);
            return (
              <div
                className="prop-card"
                key={p.id}
                role="button"
                tabIndex={0}
                aria-label={`View listing: ${p.title}`}
                onClick={() => navigate(`/properties/${p.id}`)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigate(`/properties/${p.id}`); } }}
              >
                <div className="photo" style={{ backgroundImage: `url(${assetUrl(p.cover_thumbnail || p.cover) || ''})` }}>
                  <div className="badges">
                    <Badge status={p.status} />
                    {p.featured && (
                      <span className="badge new" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <Icon name="star" size={11} style={{ fill: 'currentColor' }} />
                        <span>Featured</span>
                      </span>
                    )}
                    {p.published === false && <span className="badge lost">Unpublished</span>}
                  </div>

                  {/* Top-right quick action buttons */}
                  <div style={{ position: 'absolute', top: 12, right: 12, display: 'flex', gap: 6 }}>
                    <button
                      className="icon-btn sm"
                      onClick={(e) => { e.stopPropagation(); setShortlistProp(p); }}
                      title="Add to client shortlist"
                      aria-label={`Add ${p.title} to client shortlist`}
                      style={{ background: '#fff', boxShadow: 'var(--shadow)', color: '#ff6f91' }}
                    >
                      <Icon name="heart" size={14} />
                    </button>
                    <button
                      className="icon-btn sm"
                      onClick={(e) => toggleCompare(p.id, e)}
                      title={isCompared ? 'Remove from compare' : 'Select to compare'}
                      aria-label={isCompared ? `Remove ${p.title} from compare` : `Select ${p.title} to compare`}
                      style={{ background: isCompared ? 'var(--purple)' : '#fff', color: isCompared ? '#fff' : 'var(--ink)', boxShadow: 'var(--shadow)' }}
                    >
                      <Icon name="scale" size={14} />
                    </button>
                  </div>

                  <div className="price">
                    {money(p.price, { fromCurrency: p.currency, showOriginal: true })}{p.listing_type === 'rent' ? '/mo' : ''}
                  </div>
                </div>
                <div className="body">
                  <div className="title">{p.title}</div>
                  <div className="loc">
                    <Icon name="pin" size={13} /> {p.location || p.address || '—'} · <span style={{ fontWeight: 800 }}>{p.ref_code}</span>
                  </div>
                  <div className="specs">
                    <span><Icon name="bed" size={15} /> {num(p.bedrooms)} bed</span>
                    <span><Icon name="bath" size={15} /> {num(p.bathrooms)} bath</span>
                    <span><Icon name="ruler" size={15} /> {num(p.size_sqft)} sqft</span>
                    <span style={{ marginLeft: 'auto' }}><Icon name="eye" size={15} /> {num(p.views)}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="card">
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th style={{ width: 36 }}></th>
                  <th>Property</th>
                  <th>Ref</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th>Agent</th>
                  <th>Owner</th>
                  <th className="right">Views</th>
                  <th className="right">Price</th>
                  <th className="right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((p) => {
                  const isCompared = selectedForCompare.includes(p.id);
                  return (
                    <tr
                      key={p.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`View listing: ${p.title}`}
                      onClick={() => navigate(`/properties/${p.id}`)}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigate(`/properties/${p.id}`); } }}
                      style={{ cursor: 'pointer' }}
                    >
                      <td onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={isCompared}
                          onChange={(e) => toggleCompare(p.id, e)}
                          title="Select to compare"
                          aria-label={`Select ${p.title} for comparison`}
                        />
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <div style={{ width: 44, height: 44, borderRadius: 10, background: `#efeafc url(${assetUrl(p.cover) || ''}) center/cover` }} />
                          <div>
                            <div className="cell-title">{p.title}</div>
                            <div className="cell-sub">{p.location}</div>
                          </div>
                        </div>
                      </td>
                      <td className="cell-sub" style={{ fontWeight: 700 }}>{p.ref_code}</td>
                      <td>{fmtLabel(p.type)}</td>
                      <td><Badge status={p.status} /></td>
                      <td className="cell-sub">{p.agent_name || '—'}</td>
                      <td className="cell-sub">{p.owner_name || '—'}</td>
                      <td className="right">{num(p.views)}</td>
                      <td className="right cell-title">{money(p.price, { fromCurrency: p.currency, showOriginal: true })}</td>
                      <td className="right" onClick={(e) => e.stopPropagation()}>
                        <button
                          className="icon-btn sm"
                          onClick={() => setShortlistProp(p)}
                          title="Add to client shortlist"
                          aria-label={`Add ${p.title} to client shortlist`}
                          style={{ color: '#ff6f91' }}
                        >
                          <Icon name="heart" size={15} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add to Shortlist Modal */}
      {shortlistProp && (
        <AddToShortlistModal
          property={shortlistProp}
          onClose={() => setShortlistProp(null)}
        />
      )}
    </Layout>
  );
}
