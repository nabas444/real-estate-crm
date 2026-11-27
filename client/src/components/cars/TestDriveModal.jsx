import { useState } from 'react';
import { Modal, Button } from '../ui.jsx';
import Icon from '../Icon.jsx';
import { api } from '../../api.js';
import { useToast } from '../Toast.jsx';

export default function TestDriveModal({ vehicle, onClose }) {
  const toast = useToast();
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  // Form State
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [preferredDate, setPreferredDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
  });
  const [preferredTime, setPreferredTime] = useState('10:00');
  const [notes, setNotes] = useState('');
  const [honeypot, setHoneypot] = useState(''); // Anti-bot

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) return toast.error('Please enter your full name');
    if (!phone.trim()) return toast.error('Please enter your phone number');

    setLoading(true);
    try {
      await api.post(`/public/vehicles/${vehicle.id}/test-drive`, {
        name,
        phone,
        email: email || undefined,
        preferred_date: preferredDate,
        preferred_time: preferredTime,
        notes,
        website: honeypot, // Bot trap
      });
      setSuccess(true);
    } catch (err) {
      toast.error(err.message || 'Failed to submit test drive request');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      title={success ? 'Booking Confirmed!' : `Book Test Drive: ${vehicle.year} ${vehicle.make_name} ${vehicle.model_name}`}
      onClose={onClose}
      size="sm"
    >
      {success ? (
        <div style={{ textAlign: 'center', padding: '20px 0' }}>
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: '50%',
              background: '#ecfdf5',
              color: '#10b981',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 16px',
            }}
          >
            <Icon name="checkCircle" size={32} />
          </div>
          <h3 style={{ margin: '0 0 8px', fontSize: 18, fontWeight: 800 }}>
            Test Drive Booked!
          </h3>
          <p style={{ margin: '0 0 24px', fontSize: 13, color: 'var(--cars-muted)', lineHeight: 1.5 }}>
            Thank you, {name}. Our showroom sales team will contact you at <strong>{phone}</strong> to confirm your slot for {preferredDate} at {preferredTime}.
          </p>
          <Button variant="primary" onClick={onClose} style={{ width: '100%' }}>
            Done
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Honeypot hidden input */}
          <input
            type="text"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
            style={{ display: 'none' }}
            tabIndex={-1}
            autoComplete="off"
          />

          <div>
            <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
              Full Name *
            </label>
            <input
              type="text"
              placeholder="e.g. Abebe Bikila"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid var(--cars-border)' }}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                Phone Number *
              </label>
              <input
                type="tel"
                placeholder="+251 9..."
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
                style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid var(--cars-border)' }}
              />
            </div>

            <div>
              <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                Email (Optional)
              </label>
              <input
                type="email"
                placeholder="name@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid var(--cars-border)' }}
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                Preferred Date *
              </label>
              <input
                type="date"
                value={preferredDate}
                min={new Date().toISOString().slice(0, 10)}
                onChange={(e) => setPreferredDate(e.target.value)}
                required
                style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid var(--cars-border)' }}
              />
            </div>

            <div>
              <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                Preferred Time
              </label>
              <select
                value={preferredTime}
                onChange={(e) => setPreferredTime(e.target.value)}
                style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid var(--cars-border)' }}
              >
                <option value="09:00">09:00 AM</option>
                <option value="10:00">10:00 AM</option>
                <option value="11:30">11:30 AM</option>
                <option value="14:00">02:00 PM</option>
                <option value="15:30">03:30 PM</option>
                <option value="17:00">05:00 PM</option>
              </select>
            </div>
          </div>

          <div>
            <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
              Notes or Questions (Optional)
            </label>
            <textarea
              rows={2}
              placeholder="e.g. Bringing a driver / mechanic for inspection"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid var(--cars-border)' }}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 10 }}>
            <Button type="button" variant="ghost" onClick={onClose} disabled={loading}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={loading}>
              {loading ? 'Submitting...' : 'Confirm Test Drive'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
