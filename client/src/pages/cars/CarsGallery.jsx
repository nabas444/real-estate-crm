import { useState } from 'react';
import '../../styles/cars.css';
import CarsHeader from '../../components/cars/CarsHeader.jsx';
import CarsFooter from '../../components/cars/CarsFooter.jsx';
import CarsSubpageBanner from '../../components/cars/CarsSubpageBanner.jsx';
import CarsContactSection from '../../components/cars/CarsContactSection.jsx';
import { SEO } from '../../components/ui.jsx';
import Icon from '../../components/Icon.jsx';

export default function CarsGallery() {
  const [hoveredIdx, setHoveredIdx] = useState(4); // Default hover middle card matching mockup
  const [selectedImage, setSelectedImage] = useState(null);

  const galleryItems = [
    { title: 'Volvo XC90 Luxury', year: '2024', src: '/cars/gallery-1.jpg' },
    { title: 'Aston Martin DB11', year: '2023', src: '/cars/gallery-2.jpg' },
    { title: 'Audi RS6 Avant', year: '2024', src: '/cars/gallery-3.jpg' },
    { title: 'Porsche Macan GTS', year: '2024', src: '/cars/gallery-4.jpg' },
    { title: 'Volkswagen GTR', year: '2024', src: '/cars/gallery-5.jpg' },
    { title: 'Range Rover Velar', year: '2023', src: '/cars/gallery-6.jpg' },
    { title: 'BMW M4 Competition', year: '2024', src: '/cars/gallery-7.jpg' },
    { title: 'Chevrolet Camaro SS', year: '2022', src: '/cars/gallery-8.jpg' },
    { title: 'Porsche Taycan 4S', year: '2024', src: '/cars/gallery-9.jpg' },
  ];

  return (
    <div className="cars-theme">
      <SEO
        title="Photo Gallery | Royal Cars"
        description="Browse high-resolution photographs of the Royal Cars fleet, luxury supercars, and executive rentals."
      />

      <CarsHeader />

      <CarsSubpageBanner
        title="Royal Cars"
        highlight="Gallery."
        breadcrumb="PHOTO GALLERY"
      />

      {/* 3x3 Gallery Grid (carModuleUI 10.gallery.jpg) */}
      <section style={{ maxWidth: 1140, margin: '60px auto', padding: '0 20px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
          {galleryItems.map((item, idx) => {
            const isHover = hoveredIdx === idx;
            return (
              <div
                key={idx}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                onClick={() => setSelectedImage(item)}
                style={{
                  position: 'relative',
                  height: 280,
                  borderRadius: 4,
                  overflow: 'hidden',
                  cursor: 'pointer',
                  background: '#1f2937',
                }}
              >
                <img
                  src={item.src}
                  alt={item.title}
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    transform: isHover ? 'scale(1.05)' : 'scale(1)',
                    transition: 'transform 0.3s ease',
                  }}
                />

                {/* Yellow Hover Overlay matching carModuleUI */}
                {isHover && (
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      background: 'rgba(245, 179, 1, 0.88)',
                      color: 'var(--cars-dark)',
                      padding: 24,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'flex-end',
                      animation: 'fadeIn 0.2s ease',
                    }}
                  >
                    <div style={{ fontSize: '0.72rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 2 }}>
                      Registered {item.year}
                    </div>
                    <h4 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 900 }}>
                      {item.title}
                    </h4>

                    {/* Magnifying Glass Icon Circle */}
                    <div
                      style={{
                        position: 'absolute',
                        bottom: 24,
                        right: 24,
                        width: 36,
                        height: 36,
                        borderRadius: '50%',
                        background: 'var(--cars-dark)',
                        color: 'var(--cars-gold)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Icon name="search" size={16} />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Reload More Spinner */}
        <div style={{ textAlign: 'center', margin: '48px 0 20px' }}>
          <div
            style={{
              display: 'inline-flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 8,
              cursor: 'pointer',
              color: 'var(--cars-muted)',
              fontSize: '0.8rem',
              fontWeight: 700,
            }}
          >
            <div style={{ width: 28, height: 28, border: '3px solid var(--cars-gold)', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
            <span>Reload More</span>
          </div>
        </div>
      </section>

      {/* Lightbox Modal */}
      {selectedImage && (
        <div
          onClick={() => setSelectedImage(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.85)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <div style={{ maxWidth: 840, width: '100%', background: '#111', borderRadius: 8, overflow: 'hidden' }}>
            <img src={selectedImage.src} alt={selectedImage.title} style={{ width: '100%', maxHeight: '75vh', objectFit: 'contain' }} />
            <div style={{ padding: '16px 20px', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.1rem' }}>{selectedImage.title}</h3>
                <span style={{ fontSize: '0.8rem', color: 'var(--cars-gold)' }}>Year: {selectedImage.year}</span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedImage(null)}
                style={{ padding: '6px 14px', background: 'var(--cars-gold)', color: '#000', border: 'none', borderRadius: 4, fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                Close <Icon name="x" size={13} />
              </button>
            </div>
          </div>
        </div>
      )}

      <CarsContactSection />

      <CarsFooter />
    </div>
  );
}
