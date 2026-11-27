import '../../styles/cars.css';
import CarsHeader from '../../components/cars/CarsHeader.jsx';
import CarsFooter from '../../components/cars/CarsFooter.jsx';
import CarsSubpageBanner from '../../components/cars/CarsSubpageBanner.jsx';
import CarsContactSection from '../../components/cars/CarsContactSection.jsx';
import LeafletMap from '../../components/LeafletMap.jsx';
import { SEO } from '../../components/ui.jsx';
import Icon from '../../components/Icon.jsx';

export default function CarsContact() {
  const offices = [
    {
      type: 'Main Office',
      img: '/cars/office-main.jpg',
      address: 'Bole Road, Atlas Tower Ground Floor, Addis Ababa, Ethiopia',
      phone: '+251 11 618 2000 / +251 91 121 2000',
      email: 'info@royalcars.et',
    },
    {
      type: 'Other Office',
      img: '/cars/office-other.jpg',
      address: 'Kazanchis, UNECA / Inter Luxury Hotel Hub, Addis Ababa, Ethiopia',
      phone: '+251 11 551 2424 / +251 91 242 4000',
      email: 'kazanchis@royalcars.et',
    },
  ];

  const officeMarkers = [
    {
      id: 1,
      lat: 9.0015,
      lng: 38.7838,
      title: 'Main Office - Bole Atlas',
      sub: 'Atlas Tower, Bole Road',
      color: '#f5b301',
    },
    {
      id: 2,
      lat: 9.0195,
      lng: 38.7668,
      title: 'Kazanchis Executive Branch',
      sub: 'Near UNECA & Inter Luxury',
      color: '#f5b301',
    },
    {
      id: 3,
      lat: 8.9950,
      lng: 38.7420,
      title: 'Sarbet Dispatch Center',
      sub: 'Old Airport / Sarbet Road',
      color: '#f5b301',
    },
    {
      id: 4,
      lat: 9.0280,
      lng: 38.8320,
      title: 'CMC Service Hub',
      sub: 'CMC Roundabout Station',
      color: '#f5b301',
    },
  ];

  return (
    <div className="cars-theme">
      <SEO
        title="Contact Us | Royal Cars"
        description="Visit Royal Cars showrooms in Bole and Kazanchis or contact our 24/7 VIP concierge team."
      />

      <CarsHeader />

      <CarsSubpageBanner
        title="Contact"
        highlight="Us."
        breadcrumb="CONTACT US"
      />

      {/* Office Locations (carModuleUI 14.contact us.jpg) */}
      <section style={{ maxWidth: 1140, margin: '60px auto 40px', padding: '0 20px' }}>
        <div style={{ fontSize: '0.8rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.15em', color: 'var(--cars-gold)', marginBottom: 8 }}>
          OUR OFFICE
        </div>
        <h2 style={{ fontSize: '2.2rem', fontWeight: 900, margin: '0 0 40px' }}>
          Contact <span style={{ color: 'var(--cars-gold)' }}>Royal Cars</span> for More Information.
        </h2>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 32, marginBottom: 50 }}>
          {offices.map((off, i) => (
            <div key={i} style={{ background: '#ffffff', border: '1px solid var(--cars-border)', borderRadius: 4, overflow: 'hidden' }}>
              <div style={{ height: 220, overflow: 'hidden' }}>
                <img src={off.img} alt={off.type} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              </div>
              <div style={{ padding: 24 }}>
                <h3 style={{ fontSize: '1.2rem', fontWeight: 900, margin: '0 0 16px' }}>{off.type}</h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: '0.85rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Icon name="pin" size={15} style={{ color: 'var(--cars-gold)', flexShrink: 0 }} />
                    <span>{off.address}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Icon name="phone" size={15} style={{ color: 'var(--cars-gold)', flexShrink: 0 }} />
                    <strong>{off.phone}</strong>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Icon name="mail" size={15} style={{ color: 'var(--cars-gold)', flexShrink: 0 }} />
                    <span style={{ color: 'var(--cars-muted)' }}>{off.email}</span>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Full Width Interactive Map (carModuleUI 14.contact us.jpg) */}
      <section style={{ height: 480, width: '100%', position: 'relative' }}>
        <LeafletMap
          markers={officeMarkers}
          center={[9.010, 38.761]}
          zoom={13}
          height="100%"
          className="royal-contact-map"
        />
      </section>

      {/* Keep In Touch Section */}
      <CarsContactSection />

      <CarsFooter />
    </div>
  );
}
