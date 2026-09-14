import { useEffect, useState } from 'react';
import { Modal, Button } from './ui.jsx';
import { api } from '../api.js';
import { useToast } from './Toast.jsx';
import { label as fmtLabel } from '../format.js';

export default function AddToShortlistModal({ property, onClose, onSaved }) {
  const toast = useToast();
  const [clients, setClients] = useState([]);
  const [clientId, setClientId] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get('/clients?limit=200')
      .then((r) => setClients(r.items || []))
      .catch(() => setClients([]));
  }, []);

  const save = async () => {
    if (!clientId) return toast.error('Please select a client');
    setBusy(true);
    try {
      await api.post(`/clients/${clientId}/favorites`, {
        property_id: property.id,
        note: note.trim() || 'Shortlisted by agent',
      });
      toast.success(`Added ${property.title} to client shortlist ❤️`);
      if (onSaved) onSaved();
      onClose();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Add to Client Shortlist"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" icon="heart" onClick={save} disabled={busy}>
            {busy ? 'Adding…' : 'Add to Shortlist'}
          </Button>
        </>
      }
    >
      <div style={{ background: '#f8f7fd', borderRadius: 12, padding: 12, marginBottom: 16 }}>
        <strong>Property:</strong> {property.title} ({property.ref_code})
      </div>
      <div className="form-grid">
        <div className="field full">
          <label>Select Client *</label>
          <select value={clientId} onChange={(e) => setClientId(e.target.value)}>
            <option value="">-- Choose client --</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>{c.name} ({fmtLabel(c.type)})</option>
            ))}
          </select>
        </div>
        <div className="field full">
          <label>Client Interest / Notes</label>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. Client loved the open layout and parking space."
          />
        </div>
      </div>
    </Modal>
  );
}
