import { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import { Card, Badge, PageLoading, EmptyState } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import LeafletMap from '../components/LeafletMap.jsx';
import { api } from '../api.js';
import { money, num, label as fmtLabel } from '../format.js';

export default function MapView() {
  const navigate = useNavigate();
  const [rows, setRows] = useState(null);
  const [listing, setListing] = useState('');
  const [type, setType] = useState('');

  useEffect(() => { api.get('/properties/map').then(setRows); }, []);

  const filtered = useMemo(() => (rows || []).filter((p) =>
    (!listing || p.listing_type === listing) && (!type || p.type === type)
  ), [rows, listing, type]);

  const markers = useMemo(() => filtered.map((p) => ({
    id: p.id,
    lat: Number(p.latitude),
    lng: Number(p.longitude),
    title: p.title,
    price: money(p.price, { compact: true }),
  })), [filtered]);

  const types = useMemo(() => [...new Set((rows || []).map((p) => p.type))], [rows]);

  const right = (
    <Card className="scroll-panel">
      <div className="card-head"><h2>Properties</h2><span className="muted" style={{ fontSize: 12, fontWeight: 700 }}>{num(filtered.length)}</span></div>
      {filtered.length === 0 && <div className="muted" style={{ fontSize: 13 }}>No mapped properties match.</div>}
      {filtered.map((p) => (
        <div className="lrow" key={p.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/properties/${p.id}`)}>
          <div className="ico purple" style={{ width: 38, height: 38 }}><Icon name="pin" size={16} /></div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="lead-name" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.title}</div>
            <div className="lead-sub">{p.location || fmtLabel(p.type)}</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className="cell-title">{money(p.price, { compact: true })}</div>
            <Badge status={p.status} />
          </div>
        </div>
      ))}
    </Card>
  );

  return (
    <Layout title="Property Map" subtitle={rows ? `${num((rows || []).length)} geolocated listings` : 'Loading…'} right={right}>
      <div className="filters">
        <div className="seg">
          <button className={listing === '' ? 'active' : ''} onClick={() => setListing('')}>All</button>
          <button className={listing === 'sale' ? 'active' : ''} onClick={() => setListing('sale')}>For Sale</button>
          <button className={listing === 'rent' ? 'active' : ''} onClick={() => setListing('rent')}>For Rent</button>
        </div>
        <select value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">All types</option>
          {types.map((t) => <option key={t} value={t}>{fmtLabel(t)}</option>)}
        </select>
      </div>

      {!rows ? <PageLoading /> : rows.length === 0 ? (
        <Card><EmptyState icon="map" title="No geolocated properties" sub="Add latitude & longitude to properties to see them here." /></Card>
      ) : (
        <Card style={{ padding: 8 }}>
          <LeafletMap markers={markers} height={620} onMarkerClick={(m) => navigate(`/properties/${m.id}`)} />
        </Card>
      )}
    </Layout>
  );
}
