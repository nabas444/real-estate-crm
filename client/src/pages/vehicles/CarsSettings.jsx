import { useEffect, useState, useCallback } from 'react';
import Layout from '../../components/Layout.jsx';
import { Button, Card, CardHead, PageLoading } from '../../components/ui.jsx';
import Icon from '../../components/Icon.jsx';
import { api } from '../../api.js';
import { useAuth, can } from '../../auth.jsx';
import { useToast } from '../../components/Toast.jsx';

export default function CarsSettings() {
  const { user } = useAuth();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Settings State
  const [carsEnabled, setCarsEnabled] = useState(false);
  const [currency, setCurrency] = useState('ETB');
  const [mileageUnit, setMileageUnit] = useState('km');
  const [showVin, setShowVin] = useState('none');
  const [showPlate, setShowPlate] = useState(false);
  const [watermark, setWatermark] = useState(false);

  // Contact Channels
  const [phone, setPhone] = useState('+251 911 000 000');
  const [whatsapp, setWhatsapp] = useState('+251 911 000 000');
  const [telegram, setTelegram] = useState('propertee_cars');
  const [showroomAddress, setShowroomAddress] = useState('Bole Road, Near Airport, Addis Ababa, Ethiopia');

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const s = await api.get('/settings');
      setCarsEnabled(s['modules.cars_enabled'] === true || s['modules.cars_enabled'] === 'true');
      setCurrency(s['cars.currency'] || 'ETB');
      setMileageUnit(s['cars.mileage_unit'] || 'km');
      setShowVin(s['cars.show_vin'] || 'none');
      setShowPlate(s['cars.show_plate'] === true || s['cars.show_plate'] === 'true');
      setWatermark(s['cars.photo_watermark'] === true || s['cars.photo_watermark'] === 'true');

      if (s['cars.contact']) {
        const c = typeof s['cars.contact'] === 'string' ? JSON.parse(s['cars.contact']) : s['cars.contact'];
        if (c.phone) setPhone(c.phone);
        if (c.whatsapp) setWhatsapp(c.whatsapp);
        if (c.telegram) setTelegram(c.telegram);
        if (c.address) setShowroomAddress(c.address);
      }
    } catch (err) {
      toast.error(err.message || 'Failed to load settings');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!can(user, 'admin', 'manager')) return toast.error('Admin or Manager role required');

    setSaving(true);
    try {
      await Promise.all([
        api.put('/settings/modules.cars_enabled', { value: carsEnabled }),
        api.put('/settings/cars.currency', { value: currency }),
        api.put('/settings/cars.mileage_unit', { value: mileageUnit }),
        api.put('/settings/cars.show_vin', { value: showVin }),
        api.put('/settings/cars.show_plate', { value: showPlate }),
        api.put('/settings/cars.photo_watermark', { value: watermark }),
        api.put('/settings/cars.contact', {
          value: {
            phone,
            whatsapp,
            telegram,
            address: showroomAddress,
          },
        }),
      ]);

      sessionStorage.setItem('modules.cars_enabled', String(carsEnabled));
      window.dispatchEvent(new CustomEvent('cars_module_toggle', { detail: { enabled: carsEnabled } }));
      window.dispatchEvent(new Event('storage'));
      toast.success('Cars module settings saved');
    } catch (err) {
      toast.error(err.message || 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <PageLoading />;

  return (
    <Layout
      title="Vehicles Module Settings"
      actions={
        can(user, 'admin', 'manager') && (
          <Button variant="primary" icon="check" onClick={handleSave} disabled={saving}>
            {saving ? 'Saving...' : 'Save All Settings'}
          </Button>
        )
      }
    >
      <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 840 }}>
        {/* Master Feature Flag */}
        <Card>
          <CardHead
            title="Module Activation"
            sub="Enable or disable the entire automotive sales marketplace and CRM module"
          />
          <div
            style={{
              padding: 16,
              borderRadius: 8,
              background: carsEnabled ? 'var(--purple-subtle, #ede9fe)' : 'var(--card-subtle, #f8fafc)',
              border: `1.5px solid ${carsEnabled ? '#c4b5fd' : 'var(--line)'}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div>
              <div style={{ fontWeight: 800, fontSize: 16 }}>
                Automotive Sales Module ({carsEnabled ? 'ACTIVE' : 'DISABLED'})
              </div>
              <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 4 }}>
                When enabled, the public /cars marketplace is live and the Cars group appears in your sidebar. When disabled, public /cars returns a 404 and real estate remains isolated.
              </div>
            </div>

            <label style={{ display: 'inline-flex', alignItems: 'center', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={carsEnabled}
                onChange={(e) => setCarsEnabled(e.target.checked)}
                style={{ width: 22, height: 22 }}
              />
            </label>
          </div>
        </Card>

        {/* Units & Currency */}
        <Card>
          <CardHead title="Units & Regional Formats" sub="Defaults for pricing and odometer readings" />
          <div className="form-grid">
            <div>
              <label>Default Currency</label>
              <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
                <option value="ETB">ETB (Ethiopian Birr)</option>
                <option value="USD">USD (US Dollar)</option>
              </select>
            </div>

            <div>
              <label>Default Mileage / Odometer Unit</label>
              <select value={mileageUnit} onChange={(e) => setMileageUnit(e.target.value)}>
                <option value="km">Kilometers (km - Standard)</option>
                <option value="mi">Miles (mi)</option>
              </select>
            </div>
          </div>
        </Card>

        {/* Public Data Privacy & Redaction */}
        <Card>
          <CardHead title="Public Data Privacy & Redaction" sub="Control sensitive vehicle numbers on the public marketplace" />
          <div className="form-grid">
            <div>
              <label>Public VIN / Chassis Display</label>
              <select value={showVin} onChange={(e) => setShowVin(e.target.value)}>
                <option value="none">Never Show VIN (Recommended for privacy)</option>
                <option value="last_6">Show Last 6 Characters Only (e.g. ...123456)</option>
                <option value="full">Show Full 17-Character VIN</option>
              </select>
            </div>

            <div>
              <label>Public License Plate Number</label>
              <div style={{ display: 'flex', alignItems: 'center', height: 42 }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={showPlate}
                    onChange={(e) => setShowPlate(e.target.checked)}
                  />
                  Display vehicle plate number publicly
                </label>
              </div>
            </div>
          </div>
        </Card>

        {/* Showroom Contact Channels */}
        <Card>
          <CardHead title="Direct Showroom Channels" sub="Phone, WhatsApp and Telegram channels shown on vehicle listings" />
          <div className="form-grid">
            <div>
              <label>Direct Phone Number</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+251 ..."
              />
            </div>

            <div>
              <label>WhatsApp Number</label>
              <input
                type="text"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="+251 ..."
              />
            </div>

            <div>
              <label>Telegram Username or Channel</label>
              <input
                type="text"
                value={telegram}
                onChange={(e) => setTelegram(e.target.value)}
                placeholder="propertee_cars"
              />
            </div>

            <div>
              <label>Physical Showroom Address</label>
              <input
                type="text"
                value={showroomAddress}
                onChange={(e) => setShowroomAddress(e.target.value)}
                placeholder="Showroom address"
              />
            </div>
          </div>
        </Card>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <Button type="submit" variant="primary" icon="check" disabled={saving}>
            {saving ? 'Saving...' : 'Save All Settings'}
          </Button>
        </div>
      </form>
    </Layout>
  );
}
