import { useState } from 'react';
import { Modal, Button } from '../ui.jsx';
import Icon from '../Icon.jsx';
import { api } from '../../api.js';
import { money } from '../../format.js';
import { useToast } from '../Toast.jsx';

export default function MakeOfferModal({ vehicle, onClose }) {
  const toast = useToast();
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  // Form State
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [offeredPrice, setOfferedPrice] = useState(vehicle.price || '');
  const [wantsFinancing, setWantsFinancing] = useState(false);
  const [hasTradeIn, setHasTradeIn] = useState(false);
  const [message, setMessage] = useState('');
  const [honeypot, setHoneypot] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) return toast.error('Full name is required');
    if (!phone.trim()) return toast.error('Phone number is required');
    if (!offeredPrice || parseFloat(offeredPrice) <= 0) return toast.error('Please enter a valid offer price');

    setLoading(true);
    try {
      await api.post(`/public/vehicles/${vehicle.id}/offer`, {
        name,
        phone,
        email: email || undefined,
        offered_price: parseFloat(offeredPrice),
        wants_financing: wantsFinancing,
        trade_in: hasTradeIn,
        message,
        website: honeypot,
      });
      setSuccess(true);
    } catch (err) {
      toast.error(err.message || 'Failed to submit offer');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      title={success ? 'Offer Submitted!' : `Make an Offer: ${vehicle.year} ${vehicle.make_name} ${vehicle.model_name}`}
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
            Offer Received!
          </h3>
          <p style={{ margin: '0 0 24px', fontSize: 13, color: 'var(--cars-muted)', lineHeight: 1.5 }}>
            Thank you, {name}. We have received your offer of <strong>{money(offeredPrice, vehicle.currency || 'ETB')}</strong>. Our management team will review and contact you at <strong>{phone}</strong> promptly.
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

          <div style={{ padding: '10px 14px', borderRadius: 8, background: '#f8fafc', border: '1px solid var(--cars-border)' }}>
            <span style={{ fontSize: 11, color: 'var(--cars-muted)', fontWeight: 700 }}>Listing Asking Price:</span>
            <div style={{ fontSize: 16, fontWeight: 900, color: 'var(--cars-text)' }}>
              {money(vehicle.price, vehicle.currency || 'ETB')}
            </div>
          </div>

          <div>
            <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
              Your Offer Amount ({vehicle.currency || 'ETB'}) *
            </label>
            <input
              type="number"
              placeholder="e.g. 2800000"
              value={offeredPrice}
              onChange={(e) => setOfferedPrice(e.target.value)}
              required
              style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid var(--cars-border)', fontSize: 15, fontWeight: 800 }}
            />
          </div>

          <div>
            <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
              Full Name *
            </label>
            <input
              type="text"
              placeholder="Your name"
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

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '4px 0' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
              <input
                type="checkbox"
                checked={wantsFinancing}
                onChange={(e) => setWantsFinancing(e.target.checked)}
              />
              I am interested in bank financing for this purchase
            </label>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
              <input
                type="checkbox"
                checked={hasTradeIn}
                onChange={(e) => setHasTradeIn(e.target.checked)}
              />
              I have an existing car to trade-in / exchange
            </label>
          </div>

          <div>
            <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
              Message / Payment Terms (Optional)
            </label>
            <textarea
              rows={2}
              placeholder="e.g. Ready to pay 50% deposit this week upon inspection..."
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid var(--cars-border)' }}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
            <Button type="button" variant="ghost" onClick={onClose} disabled={loading}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={loading}>
              {loading ? 'Submitting...' : 'Send Offer'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
