import { useState } from 'react';
import '../../styles/cars.css';
import CarsHeader from '../../components/cars/CarsHeader.jsx';
import CarsFooter from '../../components/cars/CarsFooter.jsx';
import CarsSubpageBanner from '../../components/cars/CarsSubpageBanner.jsx';
import CarsContactSection from '../../components/cars/CarsContactSection.jsx';
import { SEO } from '../../components/ui.jsx';

export default function CarsFAQ() {
  const [openItems, setOpenItems] = useState({ 'm-0': true, 'm-3': true });

  const toggleItem = (key) => {
    setOpenItems((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const memberFaqs = [
    {
      q: 'How to reserved a car here?',
      a: 'Select your preferred vehicle from our online catalog, click "Rent This Car" or "Book Instantly", select your pickup/dropoff date & location, and choose your preferred payment option (Telebirr, bank transfer, or card). Confirmation is instant.',
    },
    {
      q: 'How can i select a car rent?',
      a: 'Use our filter bar on the Vehicles page to filter by brand, vehicle type (Sedan, SUV, Pickup), price range, or transmission mode to match your exact trip itinerary.',
    },
    {
      q: 'Do you have VIP access to airport?',
      a: 'Yes, Royal Cars maintains dedicated airport staging permits at Addis Ababa Bole International Airport. Our chauffeur will greet you inside the terminal with a personalized name card.',
    },
    {
      q: 'How can i drop the rental car?',
      a: 'You can return the vehicle to our Bole showroom or request our team to collect it directly from your hotel or residence anywhere in Addis Ababa.',
    },
    {
      q: 'What happen if i crash the car?',
      a: 'All our rentals include comprehensive third-party and collision damage coverage. In case of any incident, contact our 24/7 hotline immediately and our roadside team will attend the scene.',
    },
    {
      q: 'What documents are required to rent?',
      a: 'A valid driver license (Ethiopian or International), proof of identity (passport or Kebele ID), and standard security deposit.',
    },
  ];

  const otherFaqs = [
    {
      q: 'Can I rent a car with a driver (chauffeur)?',
      a: 'Yes! All vehicles are available for self-drive or with professional English/Amharic speaking certified chauffeurs.',
    },
    {
      q: 'Are cross-country and regional trips allowed?',
      a: 'Yes, trips outside Addis Ababa (such as Bishoftu, Hawassa, or Bahir Dar) are supported with prior notification and vehicle preparation.',
    },
    {
      q: 'What payment methods do you accept?',
      a: 'We accept Telebirr, CBE Birr, Awash Bank, local bank transfers, Visa, Mastercard, and cash payments at our showroom.',
    },
    {
      q: 'What is the fuel policy?',
      a: 'Vehicles are provided with a full tank of fuel and should be returned with a full tank, or prepaid fuel options are available.',
    },
  ];

  return (
    <div className="cars-theme">
      <SEO
        title="Frequently Asked Questions (FAQ) | Royal Cars"
        description="Find clear answers on booking procedures, chauffeur services, insurance coverage, and vehicle returns."
      />

      <CarsHeader />

      <CarsSubpageBanner
        title="Royal Cars"
        highlight="FAQ."
        breadcrumb="FAQ"
      />

      <div style={{ maxWidth: 1140, margin: '60px auto 80px', padding: '0 20px' }}>
        {/* Top Header Row with Button */}
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 40, flexWrap: 'wrap', gap: 16 }}>
          <div>
            <div style={{ fontSize: '0.8rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.15em', color: 'var(--cars-gold)', marginBottom: 6 }}>
              FIND YOUR ANSWER HERE
            </div>
            <h2 style={{ fontSize: '2.2rem', fontWeight: 900, margin: 0 }}>
              Frequently <span style={{ color: 'var(--cars-gold)' }}>Ask &amp; Questions.</span>
            </h2>
          </div>

          <a
            href="#contact-form"
            className="cars-btn-gold"
            style={{ textDecoration: 'none', padding: '12px 28px', display: 'inline-flex', alignItems: 'center', gap: 8 }}
          >
            <span>?</span> Make A Questions
          </a>
        </div>

        {/* Group 1: About Account & Members */}
        <div style={{ marginBottom: 48 }}>
          <h3 style={{ fontSize: '1rem', fontWeight: 900, color: 'var(--cars-dark)', marginBottom: 20 }}>
            About Account &amp; Members:
          </h3>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 16 }}>
            {memberFaqs.map((f, i) => {
              const key = `m-${i}`;
              const isOpen = !!openItems[key];
              return (
                <div
                  key={key}
                  style={{
                    background: '#ffffff',
                    border: '1px solid var(--cars-border)',
                    borderRadius: 4,
                    overflow: 'hidden',
                  }}
                >
                  <div
                    onClick={() => toggleItem(key)}
                    style={{
                      padding: '16px 20px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      cursor: 'pointer',
                      background: isOpen ? '#fffcee' : '#ffffff',
                      fontWeight: 700,
                      fontSize: '0.9rem',
                    }}
                  >
                    <span>{f.q}</span>
                    <span
                      style={{
                        width: 24,
                        height: 24,
                        background: isOpen ? 'var(--cars-gold)' : '#faf8f2',
                        border: '1px solid var(--cars-border)',
                        borderRadius: 3,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 14,
                        fontWeight: 900,
                      }}
                    >
                      {isOpen ? '−' : '+'}
                    </span>
                  </div>

                  {isOpen && (
                    <div style={{ padding: '16px 20px', fontSize: '0.82rem', color: 'var(--cars-muted)', lineHeight: 1.6, borderTop: '1px solid var(--cars-border)', background: '#ffffff' }}>
                      <div style={{ fontSize: '0.7rem', fontWeight: 900, color: 'var(--cars-gold-dark)', textTransform: 'uppercase', marginBottom: 6 }}>
                        ANSWER
                      </div>
                      {f.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Group 2: Other Questions */}
        <div style={{ marginBottom: 60 }}>
          <h3 style={{ fontSize: '1rem', fontWeight: 900, color: 'var(--cars-dark)', marginBottom: 20 }}>
            Other Questions:
          </h3>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 16 }}>
            {otherFaqs.map((f, i) => {
              const key = `o-${i}`;
              const isOpen = !!openItems[key];
              return (
                <div
                  key={key}
                  style={{
                    background: '#ffffff',
                    border: '1px solid var(--cars-border)',
                    borderRadius: 4,
                    overflow: 'hidden',
                  }}
                >
                  <div
                    onClick={() => toggleItem(key)}
                    style={{
                      padding: '16px 20px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      cursor: 'pointer',
                      background: isOpen ? '#fffcee' : '#ffffff',
                      fontWeight: 700,
                      fontSize: '0.9rem',
                    }}
                  >
                    <span>{f.q}</span>
                    <span
                      style={{
                        width: 24,
                        height: 24,
                        background: isOpen ? 'var(--cars-gold)' : '#faf8f2',
                        border: '1px solid var(--cars-border)',
                        borderRadius: 3,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 14,
                        fontWeight: 900,
                      }}
                    >
                      {isOpen ? '−' : '+'}
                    </span>
                  </div>

                  {isOpen && (
                    <div style={{ padding: '16px 20px', fontSize: '0.82rem', color: 'var(--cars-muted)', lineHeight: 1.6, borderTop: '1px solid var(--cars-border)', background: '#ffffff' }}>
                      <div style={{ fontSize: '0.7rem', fontWeight: 900, color: 'var(--cars-gold-dark)', textTransform: 'uppercase', marginBottom: 6 }}>
                        ANSWER
                      </div>
                      {f.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom CTA Bar */}
        <div style={{ textAlign: 'center', padding: '40px 20px', background: '#faf8f2', borderRadius: 4, border: '1px solid var(--cars-border)' }}>
          <p style={{ margin: '0 0 16px', fontSize: '0.95rem', fontWeight: 800 }}>
            No answer for your questions? Make a question now!
          </p>
          <a
            href="#contact-form"
            className="cars-btn-gold"
            style={{ textDecoration: 'none', padding: '12px 32px', display: 'inline-block' }}
          >
            ? Make A Questions
          </a>
        </div>
      </div>

      <div id="contact-form">
        <CarsContactSection />
      </div>

      <CarsFooter />
    </div>
  );
}
