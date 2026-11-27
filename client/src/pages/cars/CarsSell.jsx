import { useState, useEffect } from 'react';
import '../../styles/cars.css';
import CarsHeader from '../../components/cars/CarsHeader.jsx';
import CarsFooter from '../../components/cars/CarsFooter.jsx';
import Icon from '../../components/Icon.jsx';
import { api } from '../../api.js';
import { SEO, Button } from '../../components/ui.jsx';
import { useToast } from '../../components/Toast.jsx';

export default function CarsSell() {
  const toast = useToast();
  const [makes, setMakes] = useState([]);
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);

  // Form
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [make, setMake] = useState('');
  const [model, setModel] = useState('');
  const [year, setYear] = useState('2020');
  const [mileageKm, setMileageKm] = useState('');
  const [condition, setCondition] = useState('used');
  const [expectedPrice, setExpectedPrice] = useState('');
  const [notes, setNotes] = useState('');
  const [honeypot, setHoneypot] = useState('');

  useEffect(() => {
    api.get('/public/vehicles/makes').then((mks) => {
      setMakes(Array.isArray(mks) ? mks : []);
    }).catch(() => {});
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) return toast.error('Full name is required');
    if (!phone.trim()) return toast.error('Phone number is required');
    if (!make.trim()) return toast.error('Vehicle make is required');
    if (!model.trim()) return toast.error('Vehicle model is required');

    setLoading(true);
    try {
      await api.post('/public/vehicle-trade-in', {
        name,
        phone,
        email: email || undefined,
        make,
        model,
        year: parseInt(year, 10),
        mileage_km: mileageKm ? parseInt(mileageKm, 10) : 0,
        condition,
        expected_price: expectedPrice ? parseFloat(expectedPrice) : null,
        notes,
        website: honeypot,
      });
      setSubmitted(true);
    } catch (err) {
      toast.error(err.message || 'Submission failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="cars-theme">
      <SEO
        title="Sell or Trade-In Your Car in Ethiopia | propertee cars"
        description="Get a guaranteed market valuation for your car in Addis Ababa within 24 hours. Instant purchase or seamless trade-in."
      />

      <CarsHeader />

      <main style={{ maxWidth: 840, margin: '0 auto', padding: '40px 20px 80px', width: '100%' }}>
        <div style={{ textAlign: 'center', marginBottom: 36 }}>
          <span style={{ fontSize: 12, fontWeight: 800, textTransform: 'uppercase', color: 'var(--cars-primary)', letterSpacing: '0.06em' }}>
            Instant Valuation & Trade-In
          </span>
          <h1 style={{ fontSize: 32, fontWeight: 900, margin: '8px 0 12px' }}>
            Sell Your Car in Addis Ababa Without the Stress
          </h1>
          <p style={{ fontSize: 15, color: 'var(--cars-muted)', lineHeight: 1.6, margin: 0 }}>
            Enter your vehicle details below. Our certified appraisers will inspect the current market value and present an instant purchase or trade-in offer within 24 hours.
          </p>
        </div>

        <div
          style={{
            padding: 32,
            borderRadius: 'var(--cars-radius-lg)',
            background: '#ffffff',
            border: '1px solid var(--cars-border)',
            boxShadow: 'var(--cars-shadow)',
          }}
        >
          {submitted ? (
            <div style={{ textAlign: 'center', padding: '30px 10px' }}>
              <div
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: '50%',
                  background: '#ecfdf5',
                  color: '#10b981',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 16px',
                }}
              >
                <Icon name="checkCircle" size={36} />
              </div>
              <h2 style={{ fontSize: 22, fontWeight: 900, margin: '0 0 10px' }}>
                Valuation Request Received!
              </h2>
              <p style={{ fontSize: 14, color: 'var(--cars-muted)', maxWidth: 480, margin: '0 auto 24px', lineHeight: 1.6 }}>
                Thank you, <strong>{name}</strong>. Our automotive valuation team will analyze your <strong>{year} {make} {model}</strong> and reach out to you at <strong>{phone}</strong> within 24 hours.
              </p>
              <Button variant="primary" onClick={() => setSubmitted(false)}>
                Submit Another Vehicle
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              {/* Anti-bot honeypot */}
              <input
                type="text"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
                style={{ display: 'none' }}
                tabIndex={-1}
                autoComplete="off"
              />

              <div>
                <h3 style={{ fontSize: 16, fontWeight: 800, margin: '0 0 14px' }}>
                  1. Your Contact Information
                </h3>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                      Full Name *
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Almaz Ayana"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                      style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid var(--cars-border)' }}
                    />
                  </div>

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
                      style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid var(--cars-border)' }}
                    />
                  </div>

                  <div style={{ gridColumn: 'span 2' }}>
                    <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                      Email Address (Optional)
                    </label>
                    <input
                      type="email"
                      placeholder="name@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid var(--cars-border)' }}
                    />
                  </div>
                </div>
              </div>

              <hr style={{ border: 'none', borderTop: '1px solid var(--cars-border)', margin: '4px 0' }} />

              <div>
                <h3 style={{ fontSize: 16, fontWeight: 800, margin: '0 0 14px' }}>
                  2. Vehicle Information
                </h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                      Make / Brand *
                    </label>
                    <input
                      type="text"
                      list="makes-list"
                      placeholder="e.g. Toyota, BYD, Hyundai"
                      value={make}
                      onChange={(e) => setMake(e.target.value)}
                      required
                      style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid var(--cars-border)' }}
                    />
                    <datalist id="makes-list">
                      {makes.map((m) => (
                        <option key={m.id} value={m.name} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                      Model Name *
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. RAV4, Corolla, Atto 3, Tucson"
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                      required
                      style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid var(--cars-border)' }}
                    />
                  </div>

                  <div>
                    <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                      Year of Manufacture *
                    </label>
                    <input
                      type="number"
                      min="1980"
                      max={new Date().getFullYear() + 1}
                      value={year}
                      onChange={(e) => setYear(e.target.value)}
                      required
                      style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid var(--cars-border)' }}
                    />
                  </div>

                  <div>
                    <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                      Odometer Mileage (km)
                    </label>
                    <input
                      type="number"
                      placeholder="e.g. 52000"
                      value={mileageKm}
                      onChange={(e) => setMileageKm(e.target.value)}
                      style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid var(--cars-border)' }}
                    />
                  </div>

                  <div>
                    <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                      Condition
                    </label>
                    <select
                      value={condition}
                      onChange={(e) => setCondition(e.target.value)}
                      style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid var(--cars-border)' }}
                    >
                      <option value="used">Pre-Owned (Standard)</option>
                      <option value="new">Like Brand New (&lt; 5,000 km)</option>
                      <option value="certified_pre_owned">Dealer Maintained / Excellent</option>
                    </select>
                  </div>

                  <div>
                    <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                      Expected Selling Price (ETB)
                    </label>
                    <input
                      type="number"
                      placeholder="e.g. 3,500,000"
                      value={expectedPrice}
                      onChange={(e) => setExpectedPrice(e.target.value)}
                      style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid var(--cars-border)' }}
                    />
                  </div>

                  <div style={{ gridColumn: '1 / -1' }}>
                    <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                      Additional Details (Libre status, accidents, features)
                    </label>
                    <textarea
                      rows={3}
                      placeholder="Mention any service records, recent replacements, or trade-in preferences..."
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid var(--cars-border)' }}
                    />
                  </div>
                </div>
              </div>

              <div style={{ marginTop: 10 }}>
                <button
                  type="submit"
                  disabled={loading}
                  style={{
                    width: '100%',
                    padding: '13px 0',
                    borderRadius: 10,
                    background: 'var(--cars-primary)',
                    color: '#ffffff',
                    border: 'none',
                    fontWeight: 800,
                    fontSize: 15,
                    cursor: 'pointer',
                  }}
                >
                  {loading ? 'Submitting Request...' : 'Get Free Car Valuation Offer →'}
                </button>
              </div>
            </form>
          )}
        </div>
      </main>

      <CarsFooter />
    </div>
  );
}
