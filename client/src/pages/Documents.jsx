import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import { Card, StatCard, Button, Badge, Modal, PageLoading, EmptyState } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import { api, assetUrl } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { dateShort, fromNow, label as fmtLabel } from '../format.js';
import DocGeneratorModal from '../components/DocGeneratorModal.jsx';

const DOC_TYPES = ['contract', 'agreement', 'ownership_deed', 'receipt', 'invoice', 'id_passport', 'property_certificate', 'inspection_report', 'other'];
const ENTITY_TYPES = ['property', 'client', 'deal', 'lead'];

export default function Documents() {
  const navigate = useNavigate();
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [stats, setStats] = useState(null);
  const [filters, setFilters] = useState({ q: '', doc_type: '', entity_type: '', expiring: false });
  const [uploadModal, setUploadModal] = useState(false);
  const [genModal, setGenModal] = useState(false);
  const [previewDoc, setPreviewDoc] = useState(null);

  const load = useCallback(async () => {
    const qs = new URLSearchParams();
    qs.set('category', 'document');
    if (filters.q) qs.set('q', filters.q);
    if (filters.doc_type) qs.set('doc_type', filters.doc_type);
    if (filters.entity_type) qs.set('entity_type', filters.entity_type);
    if (filters.expiring) qs.set('expiring', 'true');

    try {
      const res = await api.get(`/files?${qs.toString()}`);
      setItems(res || []);
    } catch {
      setItems([]);
    }
  }, [filters]);

  const loadStats = useCallback(async () => {
    try {
      const res = await api.get('/files/stats');
      setStats(res);
    } catch {
      setStats({});
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadStats(); }, [loadStats]);

  const del = async (docId, e) => {
    e.stopPropagation();
    if (!window.confirm('Delete this document?')) return;
    try {
      await api.del(`/files/${docId}`);
      toast.success('Document removed');
      load();
      loadStats();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const isExpiringSoon = (d) => {
    if (!d.expiry_date) return false;
    const diff = new Date(d.expiry_date) - new Date();
    return diff > 0 && diff < 30 * 864e5;
  };

  const isExpired = (d) => {
    if (!d.expiry_date) return false;
    return new Date(d.expiry_date) < new Date();
  };

  return (
    <Layout
      title="Document Management"
      subtitle={items ? `${items.length} central documents across properties, deals & clients` : 'Loading…'}
      actions={
        <div style={{ display: 'flex', gap: 10 }}>
          <Button variant="ghost" icon="printer" onClick={() => setGenModal(true)}>Auto Document Generator</Button>
          <Button variant="primary" icon="upload" onClick={() => setUploadModal(true)}>Upload Document</Button>
        </div>
      }
    >
      <div className="stat-grid mb-20">
        <StatCard icon="file" tone="purple" label="Total Documents" value={stats?.total_documents ?? (items?.length || 0)} />
        <StatCard icon="award" tone="teal" label="Contracts & Agreements" value={stats?.contracts_agreements ?? 0} />
        <StatCard icon="dollar" tone="orange" label="Receipts & Financial" value={stats?.financial_docs ?? 0} />
        <StatCard icon="clock" tone="pink" label="Expiring Soon (30d)" value={stats?.expiring_soon ?? 0} deltaDir={stats?.expiring_soon > 0 ? 'down' : 'up'} />
      </div>

      <div className="filters">
        <div className="search">
          <Icon name="search" size={15} />
          <input
            placeholder="Search documents by name or notes…"
            value={filters.q}
            onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))}
          />
        </div>
        <select value={filters.doc_type} onChange={(e) => setFilters((f) => ({ ...f, doc_type: e.target.value }))}>
          <option value="">All Document Types</option>
          {DOC_TYPES.map((t) => <option key={t} value={t}>{fmtLabel(t)}</option>)}
        </select>
        <select value={filters.entity_type} onChange={(e) => setFilters((f) => ({ ...f, entity_type: e.target.value }))}>
          <option value="">All Entities</option>
          {ENTITY_TYPES.map((e) => <option key={e} value={e}>{fmtLabel(e)}s</option>)}
        </select>
        <div className="seg">
          <button className={filters.expiring ? 'active' : ''} onClick={() => setFilters((f) => ({ ...f, expiring: !f.expiring }))}>
            {filters.expiring ? '● Expiring Soon' : 'Expiring Soon'}
          </button>
        </div>
      </div>

      {!items ? (
        <PageLoading />
      ) : items.length === 0 ? (
        <Card>
          <EmptyState
            icon="file"
            title="No documents found"
            sub="Upload agreements, deeds, receipts, or generate automated legal contracts."
            action={
              <div style={{ display: 'flex', gap: 10 }}>
                <Button variant="primary" icon="upload" onClick={() => setUploadModal(true)}>Upload Document</Button>
                <Button variant="ghost" icon="printer" onClick={() => setGenModal(true)}>Generate Template</Button>
              </div>
            }
          />
        </Card>
      ) : (
        <Card>
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Document Name</th>
                  <th>Related To</th>
                  <th>Type</th>
                  <th>Expiration Date</th>
                  <th>Uploaded By</th>
                  <th>Date Added</th>
                  <th className="right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((d) => (
                  <tr key={d.id} onClick={() => setPreviewDoc(d)} style={{ cursor: 'pointer' }}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div className="ico purple" style={{ width: 38, height: 38, flexShrink: 0 }}>
                          <Icon name="file" size={18} />
                        </div>
                        <div>
                          <div className="cell-title">{d.original_name}</div>
                          {d.notes && <div className="cell-sub">{d.notes}</div>}
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="cell-title">{d.entity_title || d.entity_type}</div>
                      <div className="cell-sub">{fmtLabel(d.entity_type)}</div>
                    </td>
                    <td>
                      <span className="tag">{fmtLabel(d.doc_type || 'Document')}</span>
                    </td>
                    <td>
                      {d.expiry_date ? (
                        isExpired(d) ? (
                          <span className="badge lost">Expired ({dateShort(d.expiry_date)})</span>
                        ) : isExpiringSoon(d) ? (
                          <span className="badge negotiation">Expiring ({dateShort(d.expiry_date)})</span>
                        ) : (
                          <span className="cell-sub">{dateShort(d.expiry_date)}</span>
                        )
                      ) : (
                        <span className="muted" style={{ fontSize: 12 }}>No Expiry</span>
                      )}
                    </td>
                    <td className="cell-sub">{d.uploader_name || 'System'}</td>
                    <td className="cell-sub">{dateShort(d.created_at)}</td>
                    <td className="right" onClick={(e) => e.stopPropagation()}>
                      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                        <a href={assetUrl(d.url)} target="_blank" rel="noreferrer" className="icon-btn sm" title="Download">
                          <Icon name="download" size={15} />
                        </a>
                        <button className="icon-btn sm" onClick={(e) => del(d.id, e)} title="Delete" style={{ color: 'var(--red)' }}>
                          <Icon name="trash" size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {uploadModal && (
        <UploadDocModal
          onClose={() => setUploadModal(false)}
          onSaved={() => { setUploadModal(false); load(); loadStats(); }}
        />
      )}

      {genModal && (
        <DocGeneratorModal
          onClose={() => setGenModal(false)}
          onSaved={() => { setGenModal(false); load(); loadStats(); }}
        />
      )}

      {previewDoc && (
        <Modal
          title={previewDoc.original_name}
          onClose={() => setPreviewDoc(null)}
          size="lg"
          footer={
            <>
              <a href={assetUrl(previewDoc.url)} target="_blank" rel="noreferrer" className="btn primary">
                <Icon name="download" size={16} /> Download File
              </a>
              <Button variant="ghost" onClick={() => setPreviewDoc(null)}>Close</Button>
            </>
          }
        >
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 18 }}>
            <div className="kv"><span className="k">Entity</span><span className="v">{previewDoc.entity_title} ({fmtLabel(previewDoc.entity_type)})</span></div>
            <div className="kv"><span className="k">Document Type</span><span className="v">{fmtLabel(previewDoc.doc_type || 'Document')}</span></div>
            <div className="kv"><span className="k">Uploaded By</span><span className="v">{previewDoc.uploader_name || 'System'}</span></div>
            <div className="kv"><span className="k">Date Uploaded</span><span className="v">{dateShort(previewDoc.created_at)}</span></div>
            <div className="kv"><span className="k">Expiration</span><span className="v">{previewDoc.expiry_date ? dateShort(previewDoc.expiry_date) : 'None'}</span></div>
            <div className="kv"><span className="k">File Type</span><span className="v">{previewDoc.mime_type || 'Unknown'}</span></div>
          </div>
          {previewDoc.notes && (
            <div style={{ background: '#f8f7fd', padding: 12, borderRadius: 10, fontSize: 13, marginBottom: 16 }}>
              <strong>Notes:</strong> {previewDoc.notes}
            </div>
          )}
          <div style={{ textAlign: 'center', padding: '24px 0', borderTop: '1px solid var(--line)' }}>
            {previewDoc.mime_type?.startsWith('image/') ? (
              <img src={assetUrl(previewDoc.url)} alt="" style={{ maxWidth: '100%', maxHeight: 400, borderRadius: 12, boxShadow: 'var(--shadow)' }} />
            ) : (
              <div>
                <Icon name="file" size={48} style={{ color: 'var(--purple)', margin: '0 auto 12px' }} />
                <div style={{ fontWeight: 800, fontSize: 15 }}>{previewDoc.original_name}</div>
                <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>Click download to view this document in your viewer</div>
              </div>
            )}
          </div>
        </Modal>
      )}
    </Layout>
  );
}

function UploadDocModal({ onClose, onSaved }) {
  const toast = useToast();
  const [file, setFile] = useState(null);
  const [entityType, setEntityType] = useState('property');
  const [entityId, setEntityId] = useState('');
  const [entities, setEntities] = useState([]);
  const [docType, setDocType] = useState('agreement');
  const [expiryDate, setExpiryDate] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (entityType === 'property') {
      api.get('/properties?limit=100').then((r) => setEntities(r.items.map((x) => ({ id: x.id, label: `${x.title} (${x.ref_code})` }))));
    } else if (entityType === 'client') {
      api.get('/clients?limit=100').then((r) => setEntities(r.items.map((x) => ({ id: x.id, label: `${x.name} (${fmtLabel(x.type)})` }))));
    } else if (entityType === 'deal') {
      api.get('/deals?limit=100').then((r) => setEntities(r.items.map((x) => ({ id: x.id, label: x.title }))));
    } else if (entityType === 'lead') {
      api.get('/leads?limit=100').then((r) => setEntities(r.items.map((x) => ({ id: x.id, label: x.name }))));
    }
  }, [entityType]);

  const upload = async () => {
    if (!file) return toast.error('Choose a file to upload');
    if (!entityId) return toast.error('Select an entity to attach to');

    const fd = new FormData();
    fd.append('files', file);
    fd.append('entity_type', entityType);
    fd.append('entity_id', entityId);
    fd.append('category', 'document');
    fd.append('doc_type', docType);
    if (expiryDate) fd.append('expiry_date', expiryDate);
    if (notes) fd.append('notes', notes);

    setBusy(true);
    try {
      await api.upload('/files', fd);
      toast.success('Document uploaded successfully');
      onSaved();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Upload Central Document"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" icon="upload" onClick={upload} disabled={busy}>
            {busy ? 'Uploading…' : 'Upload Document'}
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <div className="field full">
          <label>File *</label>
          <input type="file" onChange={(e) => setFile(e.target.files?.[0])} />
        </div>
        <div className="field">
          <label>Attach to Entity Type</label>
          <select value={entityType} onChange={(e) => { setEntityType(e.target.value); setEntityId(''); }}>
            {ENTITY_TYPES.map((t) => <option key={t} value={t}>{fmtLabel(t)}</option>)}
          </select>
        </div>
        <div className="field">
          <label>Select Specific {fmtLabel(entityType)}</label>
          <select value={entityId} onChange={(e) => setEntityId(e.target.value)}>
            <option value="">-- Choose {fmtLabel(entityType)} --</option>
            {entities.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
          </select>
        </div>
        <div className="field">
          <label>Document Category / Type</label>
          <select value={docType} onChange={(e) => setDocType(e.target.value)}>
            {DOC_TYPES.map((t) => <option key={t} value={t}>{fmtLabel(t)}</option>)}
          </select>
        </div>
        <div className="field">
          <label>Expiration Date (optional)</label>
          <input type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} />
        </div>
        <div className="field full">
          <label>Document Notes</label>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Executed agreement signed by both parties on Sept 10" />
        </div>
      </div>
    </Modal>
  );
}
