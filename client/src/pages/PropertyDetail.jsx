import { useEffect, useState, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import { Card, CardHead, Button, Badge, Avatar, PageLoading, Tabs, Modal, Printable, printSection } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import LeafletMap from '../components/LeafletMap.jsx';
import { api, assetUrl } from '../api.js';
import { useAuth, can } from '../auth.jsx';
import { useToast } from '../components/Toast.jsx';
import { money, num, label as fmtLabel, dateShort } from '../format.js';

import AddToShortlistModal from '../components/AddToShortlistModal.jsx';
import DocGeneratorModal from '../components/DocGeneratorModal.jsx';
import CurrencyConverterWidget from '../components/CurrencyConverterWidget.jsx';

const STATUSES = ['available', 'reserved', 'pending', 'sold', 'rented', 'off_market'];

export default function PropertyDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();
  const [p, setP] = useState(null);
  const [tab, setTab] = useState('overview');
  const [lightbox, setLightbox] = useState(-1);
  const [confirmDel, setConfirmDel] = useState(false);
  const [shortlistModal, setShortlistModal] = useState(false);
  const [docModal, setDocModal] = useState(false);

  const load = useCallback(() => {
    api.get(`/properties/${id}`).then(setP).catch(() => { toast.error('Property not found'); navigate('/properties'); });
  }, [id]);

  useEffect(() => {
    load();
    api.post(`/properties/${id}/view`).catch(() => {});
  }, [id]);

  if (!p) return <Layout title="Property"><PageLoading /></Layout>;

  const photos = p.photos || [];
  const gallery = photos.length ? photos : [{ url: '', _empty: true }];
  const editable = can(user, 'admin', 'manager') || p.agent_id === user?.id;

  const changeStatus = async (status) => {
    await api.patch(`/properties/${id}/status`, { status });
    toast.success(`Marked as ${fmtLabel(status)}`);
    load();
  };

  const del = async () => {
    await api.del(`/properties/${id}`);
    toast.success('Property deleted');
    navigate('/properties');
  };

  const specs = [
    { icon: 'bed', label: 'Bedrooms', value: num(p.bedrooms) },
    { icon: 'bath', label: 'Bathrooms', value: num(p.bathrooms) },
    { icon: 'ruler', label: 'Size', value: `${num(p.size_sqft)} sqft` },
    { icon: 'building', label: 'Floor', value: p.floor ?? '—' },
    { icon: 'briefcase', label: 'Parking', value: num(p.parking) },
    { icon: 'clock', label: 'Year built', value: p.year_built ?? '—' },
  ];

  const right = (
    <>
      <Card>
        <CardHead title="Listing Agent" />
        {p.agent_id ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Avatar src={p.agent_avatar} name={p.agent_name} size={52} square />
            <div>
              <div style={{ fontWeight: 800 }}>{p.agent_name}</div>
              <div className="muted" style={{ fontSize: 12.5 }}>{p.agent_email}</div>
            </div>
          </div>
        ) : (
          <div className="muted" style={{ fontSize: 13 }}>Unassigned</div>
        )}
      </Card>

      <Card>
        <CardHead title="Quick Facts" />
        <div className="kv"><span className="k">Reference</span><span className="v">{p.ref_code}</span></div>
        <div className="kv"><span className="k">Type</span><span className="v">{fmtLabel(p.type)}</span></div>
        <div className="kv"><span className="k">Listing</span><span className="v">{p.listing_type === 'rent' ? 'For Rent' : 'For Sale'}</span></div>
        <div className="kv"><span className="k">Furnished</span><span className="v">{p.furnished ? 'Yes' : 'No'}</span></div>
        <div className="kv"><span className="k">Views</span><span className="v">{num(p.views)}</span></div>
        <div className="kv"><span className="k">Inquiries</span><span className="v">{num(p.inquiries)}</span></div>
        <div className="kv"><span className="k">Listed</span><span className="v">{dateShort(p.created_at)}</span></div>
      </Card>

      <CurrencyConverterWidget amount={p.price} baseCurrency={p.currency || 'ETB'} />

      {editable && (
        <Card>
          <CardHead title="Manage" />
          <div className="field">
            <label>Change status</label>
            <select value={p.status} onChange={(e) => changeStatus(e.target.value)}>
              {STATUSES.map((s) => <option key={s} value={s}>{fmtLabel(s)}</option>)}
            </select>
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
            <Button variant="primary" icon="edit" onClick={() => navigate(`/properties/${id}/edit`)}>Edit</Button>
            {can(user, 'admin', 'manager') && <Button variant="danger" icon="trash" onClick={() => setConfirmDel(true)}>Delete</Button>}
          </div>
        </Card>
      )}

      {p.owner_name && (
        <Card>
          <CardHead
            title="Property Owner"
            action={p.owner_id ? <Button variant="ghost" size="sm" onClick={() => navigate(`/owners/${p.owner_id}`)}>Profile</Button> : null}
          />
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Avatar name={p.owner_name} size={48} square />
            <div>
              <div style={{ fontWeight: 800 }}>{p.owner_name}</div>
              {p.owner_phone && (
                <div className="muted" style={{ fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 4, marginTop: 2 }}>
                  <Icon name="phone" size={12} /> {p.owner_phone}
                </div>
              )}
              {p.owner_email && (
                <div className="muted" style={{ fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <Icon name="mail" size={12} /> {p.owner_email}
                </div>
              )}
            </div>
          </div>
        </Card>
      )}
    </>
  );

  return (
    <Layout
      title={p.title}
      subtitle={`${p.location || p.address || ''} · ${p.ref_code}`}
      right={right}
      actions={
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Button variant="ghost" icon="chevronLeft" onClick={() => navigate('/properties')}>Back</Button>
          <Button variant="ghost" icon="printer" onClick={() => printSection('property-brief')}>Print Property</Button>
          <Button variant="ghost" icon="scale" onClick={() => navigate(`/compare?ids=${p.id}`)}>Compare</Button>
          <Button variant="ghost" icon="bookmark" onClick={() => setShortlistModal(true)}>Shortlist</Button>
          <Button variant="ghost" icon="file" onClick={() => setDocModal(true)}>Generate Doc</Button>
        </div>
      }
    >
      {/* Clean, dedicated Printable Property Brief Sheet (shown ONLY when printing) */}
      <Printable id="property-brief">
        <div className="print-only">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2px solid #6e4cf0', paddingBottom: 12, marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <img src="/logo.webp" alt="NATSTONE HOMES" width="44" height="44" decoding="async" style={{ height: 44, width: 44, objectFit: 'contain' }} />
            <div>
              <div style={{ fontSize: 18, fontWeight: 800, color: '#111827', letterSpacing: '-0.02em' }}>NATSTONE HOMES</div>
              <div style={{ fontSize: 11, color: '#6b7280', fontWeight: 600 }}>Official Property Brief &amp; Specifications</div>
            </div>
          </div>
          <div style={{ textAlign: 'right', fontSize: 11, color: '#6b7280' }}>
            <div>Printed: {new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</div>
            <div>Ref: <strong>{p.ref_code}</strong></div>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 }}>
          <div>
            <h1 style={{ fontSize: 20, margin: '0 0 4px', color: '#111827' }}>{p.title}</h1>
            <div style={{ fontSize: 12.5, color: '#4b5563' }}>{p.address || p.location || p.neighborhood}</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 22, fontWeight: 800, color: '#6e4cf0' }}>
              {money(p.price)}{p.listing_type === 'rent' ? '/mo' : ''}
            </div>
            <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: '#374151' }}>
              Status: {p.status} · {p.listing_type === 'rent' ? 'For Rent' : 'For Sale'}
            </div>
          </div>
        </div>

        {photos[0]?.url && (
          <div style={{ marginBottom: 14, maxHeight: 240, overflow: 'hidden', borderRadius: 8, border: '1px solid #e5e7eb' }}>
            <img src={assetUrl(photos[0].url)} alt={p.title} width="800" height="240" loading="lazy" decoding="async" style={{ width: '100%', height: 240, objectFit: 'cover' }} />
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 100px), 1fr))', gap: 8, marginBottom: 16, background: '#f9fafb', padding: 12, borderRadius: 8, border: '1px solid #e5e7eb', fontSize: 12 }}>
          <div><span style={{ color: '#6b7280' }}>Type:</span> <div style={{ fontWeight: 700 }}>{fmtLabel(p.type)}</div></div>
          <div><span style={{ color: '#6b7280' }}>Bedrooms:</span> <div style={{ fontWeight: 700 }}>{num(p.bedrooms)}</div></div>
          <div><span style={{ color: '#6b7280' }}>Bathrooms:</span> <div style={{ fontWeight: 700 }}>{num(p.bathrooms)}</div></div>
          <div><span style={{ color: '#6b7280' }}>Size:</span> <div style={{ fontWeight: 700 }}>{p.size_sqft ? `${num(p.size_sqft)} sqft` : '—'}</div></div>
          <div><span style={{ color: '#6b7280' }}>Floor:</span> <div style={{ fontWeight: 700 }}>{p.floor ?? '—'}</div></div>
          <div><span style={{ color: '#6b7280' }}>Year Built:</span> <div style={{ fontWeight: 700 }}>{p.year_built ?? '—'}</div></div>
          <div><span style={{ color: '#6b7280' }}>Parking:</span> <div style={{ fontWeight: 700 }}>{num(p.parking)}</div></div>
          <div><span style={{ color: '#6b7280' }}>Furnished:</span> <div style={{ fontWeight: 700 }}>{p.furnished ? 'Yes' : 'No'}</div></div>
        </div>

        {p.description && (
          <div style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 12, fontWeight: 800, textTransform: 'uppercase', color: '#374151', marginBottom: 4 }}>Description</div>
            <p style={{ fontSize: 11.5, lineHeight: 1.6, color: '#374151', margin: 0 }}>{p.description}</p>
          </div>
        )}

        {p.features?.length > 0 && (
          <div style={{ marginBottom: 16 }}>
            <div style={{ fontSize: 12, fontWeight: 800, textTransform: 'uppercase', color: '#374151', marginBottom: 4 }}>Features &amp; Amenities</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {p.features.map((f) => (
                <span key={f} style={{ background: '#f3f4f6', border: '1px solid #e5e7eb', padding: '2px 7px', borderRadius: 4, fontSize: 10.5, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Icon name="check" size={11} style={{ color: '#10b981' }} />
                  <span>{f}</span>
                </span>
              ))}
            </div>
          </div>
        )}

        <div style={{ borderTop: '1px solid #e5e7eb', paddingTop: 12, marginTop: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ fontSize: 10.5, color: '#6b7280' }}>Listing Representative</div>
            <div style={{ fontWeight: 800, fontSize: 13 }}>{p.agent_name || 'NATSTONE HOMES Realty Team'}</div>
            <div style={{ fontSize: 11, color: '#4b5563' }}>{p.agent_email} {p.agent_phone ? `· ${p.agent_phone}` : ''}</div>
          </div>
          <div style={{ fontSize: 10.5, color: '#9ca3af', textAlign: 'right' }}>
            NATSTONE HOMES · www.natstonehomes.com<br />
            Confidential Client Property Brief
          </div>
        </div>
      </div>
      </Printable>

      {/* Gallery */}
      <div className="gallery mb-20">
        <div
          className="g-img g-main"
          style={{ backgroundImage: `url(${assetUrl(gallery[0].url)})` }}
          onClick={() => !gallery[0]._empty && setLightbox(0)}
        />
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="g-img"
            style={{ backgroundImage: `url(${assetUrl(gallery[i]?.url) || ''})`, background: gallery[i] ? undefined : '#efeafc' }}
            onClick={() => gallery[i] && setLightbox(i)}
          />
        ))}
      </div>

      <div className="grid" style={{ gridTemplateColumns: '1fr' }}>
        <Card>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                <Badge status={p.status} />
                <Badge status={p.listing_type === 'rent' ? 'rented' : 'available'}>{p.listing_type === 'rent' ? 'For Rent' : 'For Sale'}</Badge>
                {p.featured && (
                  <span className="badge new" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Icon name="star" size={11} style={{ fill: 'currentColor' }} />
                    <span>Featured</span>
                  </span>
                )}
              </div>
              <h2 style={{ margin: 0, fontSize: 22 }}>{p.title}</h2>
              <div className="muted" style={{ marginTop: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Icon name="pin" size={15} /> {p.address || p.location}
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--purple)' }}>
                {money(p.price, { fromCurrency: p.currency, showOriginal: true })}{p.listing_type === 'rent' ? '/mo' : ''}
              </div>
            </div>
          </div>

          <div className="divider" />

          <Tabs
            tabs={[
              { value: 'overview', label: 'Overview' },
              { value: 'media', label: 'Media', count: (p.videos?.length || 0) + (p.floorplans?.length || 0) },
              { value: 'documents', label: 'Documents', count: p.documents?.length || 0 },
              { value: 'location', label: 'Location' },
            ]}
            active={tab}
            onChange={setTab}
          />

          {tab === 'overview' && (
            <>
              <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 110px), 1fr))', gap: 12 }}>
                {specs.map((s) => (
                  <div key={s.label} style={{ background: '#f9f8fd', borderRadius: 14, padding: 14, textAlign: 'center' }}>
                    <Icon name={s.icon} size={20} style={{ color: 'var(--purple)' }} />
                    <div style={{ fontWeight: 800, marginTop: 6 }}>{s.value}</div>
                    <div className="muted" style={{ fontSize: 11.5 }}>{s.label}</div>
                  </div>
                ))}
              </div>
              {p.description && (
                <>
                  <div className="section-title">Description</div>
                  <p style={{ lineHeight: 1.7, color: '#514d63', fontSize: 14 }}>{p.description}</p>
                </>
              )}
              {p.features?.length > 0 && (
                <>
                  <div className="section-title">Features &amp; Amenities</div>
                  <div>{p.features.map((f) => <span className="tag" key={f}>{f}</span>)}</div>
                </>
              )}
            </>
          )}

          {tab === 'media' && (
            <div>
              <div className="section-title" style={{ marginTop: 8 }}>Floor Plans</div>
              {p.floorplans?.length ? (
                <div className="prop-grid">
                  {p.floorplans.map((f) => (
                    <a key={f.id} href={assetUrl(f.url)} target="_blank" rel="noreferrer" className="prop-card">
                      <div className="photo" style={{ backgroundImage: `url(${assetUrl(f.url)})`, height: 200 }} />
                    </a>
                  ))}
                </div>
              ) : <div className="muted" style={{ fontSize: 13 }}>No floor plans uploaded</div>}

              <div className="section-title">Videos</div>
              {p.videos?.length ? (
                p.videos.map((v) => (
                  <video key={v.id} controls style={{ width: '100%', maxWidth: 640, borderRadius: 14, marginBottom: 12 }} src={assetUrl(v.url)} />
                ))
              ) : <div className="muted" style={{ fontSize: 13 }}>No videos uploaded</div>}
            </div>
          )}

          {tab === 'documents' && (
            <div>
              {p.documents?.length ? (
                p.documents.map((d) => (
                  <a key={d.id} href={assetUrl(d.url)} target="_blank" rel="noreferrer" className="lrow" style={{ textDecoration: 'none' }}>
                    <div className="ico purple" style={{ width: 38, height: 38 }}><Icon name="file" size={18} /></div>
                    <div style={{ flex: 1 }}>
                      <div className="lead-name">{d.original_name}</div>
                      <div className="lead-sub">{d.mime_type}</div>
                    </div>
                    <Icon name="download" size={18} style={{ color: 'var(--muted)' }} />
                  </a>
                ))
              ) : <div className="muted" style={{ fontSize: 13 }}>No documents uploaded</div>}
            </div>
          )}

          {tab === 'location' && (
            p.latitude != null && p.longitude != null ? (
              <LeafletMap
                markers={[{ id: p.id, lat: Number(p.latitude), lng: Number(p.longitude), title: p.title, price: money(p.price), active: true }]}
                zoom={15}
                height={420}
              />
            ) : <div className="muted" style={{ fontSize: 13 }}>No coordinates set for this property.</div>
          )}
        </Card>
      </div>

      {lightbox >= 0 && photos[lightbox] && (
        <div className="lightbox" onClick={() => setLightbox(-1)} role="dialog" aria-modal="true" aria-label="Photo lightbox">
          <button className="lb-close" onClick={() => setLightbox(-1)} aria-label="Close photo lightbox">×</button>
          <div className="lb-row" onClick={(e) => e.stopPropagation()}>
            <button className="lb-nav" onClick={() => setLightbox((i) => (i - 1 + photos.length) % photos.length)} aria-label="Previous photo">‹</button>
            <img src={assetUrl(photos[lightbox].url)} alt={p?.title ? `${p.title} - photo ${lightbox + 1}` : `Property photo ${lightbox + 1}`} />
            <button className="lb-nav" onClick={() => setLightbox((i) => (i + 1) % photos.length)} aria-label="Next photo">›</button>
          </div>
        </div>
      )}

      {confirmDel && (
        <Modal
          title="Delete property?"
          onClose={() => setConfirmDel(false)}
          footer={<>
            <Button variant="ghost" onClick={() => setConfirmDel(false)}>Cancel</Button>
            <Button variant="danger" icon="trash" onClick={del}>Delete permanently</Button>
          </>}
        >
          <p>This will permanently remove <strong>{p.title}</strong> and its associated files. This cannot be undone.</p>
        </Modal>
      )}

      {shortlistModal && (
        <AddToShortlistModal
          property={p}
          onClose={() => setShortlistModal(false)}
          onSuccess={() => {
            setShortlistModal(false);
            toast.success('Added to client shortlist');
          }}
        />
      )}

      {docModal && (
        <DocGeneratorModal
          initialProperty={p}
          onClose={() => setDocModal(false)}
        />
      )}
    </Layout>
  );
}
