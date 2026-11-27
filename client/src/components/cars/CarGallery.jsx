import { useState, useEffect } from 'react';
import Icon from '../Icon.jsx';
import { assetUrl } from '../../api.js';

export default function CarGallery({ photos = [], videoUrl, title = 'Vehicle Photo' }) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [activeTab, setActiveTab] = useState('photos'); // 'photos' | 'video'
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [touchStartX, setTouchStartX] = useState(null);

  // Keyboard navigation for lightbox
  useEffect(() => {
    if (!lightboxOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setLightboxOpen(false);
      if (e.key === 'ArrowRight') setActiveIdx((prev) => (prev + 1) % photos.length);
      if (e.key === 'ArrowLeft') setActiveIdx((prev) => (prev - 1 + photos.length) % photos.length);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightboxOpen, photos.length]);

  const handleTouchStart = (e) => {
    setTouchStartX(e.touches[0].clientX);
  };

  const handleTouchEnd = (e) => {
    if (touchStartX === null) return;
    const touchEndX = e.changedTouches[0].clientX;
    const diff = touchStartX - touchEndX;
    if (Math.abs(diff) > 40) {
      if (diff > 0) {
        // swipe left -> next
        setActiveIdx((prev) => (prev + 1) % photos.length);
      } else {
        // swipe right -> prev
        setActiveIdx((prev) => (prev - 1 + photos.length) % photos.length);
      }
    }
    setTouchStartX(null);
  };

  const activePhoto = photos[activeIdx] || photos[0];

  // Helper to extract YouTube embed URL
  const getEmbedUrl = (url) => {
    if (!url) return '';
    const match = url.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))([\w-]{11})/);
    return match ? `https://www.youtube.com/embed/${match[1]}?autoplay=1` : url;
  };

  if (!photos.length && !videoUrl) {
    return (
      <div
        style={{
          width: '100%',
          height: 380,
          borderRadius: 'var(--cars-radius-lg)',
          background: '#f1f5f9',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--cars-muted)',
        }}
      >
        <Icon name="car" size={60} style={{ marginBottom: 12 }} />
        <div style={{ fontWeight: 700 }}>No vehicle photos available</div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Mode Switcher if Video exists */}
      {videoUrl && (
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            onClick={() => setActiveTab('photos')}
            style={{
              padding: '6px 14px',
              borderRadius: 20,
              border: 'none',
              background: activeTab === 'photos' ? 'var(--cars-primary)' : '#f1f5f9',
              color: activeTab === 'photos' ? '#ffffff' : 'var(--cars-text)',
              fontSize: 13,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Icon name="camera" size={14} />
            <span>Photos ({photos.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('video')}
            style={{
              padding: '6px 14px',
              borderRadius: 20,
              border: 'none',
              background: activeTab === 'video' ? 'var(--cars-primary)' : '#f1f5f9',
              color: activeTab === 'video' ? '#ffffff' : 'var(--cars-text)',
              fontSize: 13,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Icon name="play" size={14} />
            <span>Video Walkaround</span>
          </button>
        </div>
      )}

      {/* Main Display Area */}
      {activeTab === 'video' && videoUrl ? (
        <div
          style={{
            position: 'relative',
            paddingTop: '56.25%',
            borderRadius: 'var(--cars-radius-lg)',
            overflow: 'hidden',
            background: '#000000',
          }}
        >
          <iframe
            src={getEmbedUrl(videoUrl)}
            title="Vehicle Video Walkaround"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', border: 'none' }}
          />
        </div>
      ) : (
        <div
          style={{
            position: 'relative',
            width: '100%',
            paddingTop: '62.5%',
            borderRadius: 'var(--cars-radius-lg)',
            overflow: 'hidden',
            background: '#0f172a',
            cursor: 'zoom-in',
          }}
          onClick={() => setLightboxOpen(true)}
        >
          {activePhoto && (
            <img
              src={assetUrl(activePhoto.url || activePhoto)}
              alt={title}
              style={{
                position: 'absolute',
                top: 0, left: 0, width: '100%', height: '100%',
                objectFit: 'cover',
              }}
            />
          )}

          {/* Arrows */}
          {photos.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveIdx((prev) => (prev - 1 + photos.length) % photos.length);
                }}
                style={{
                  position: 'absolute',
                  left: 14,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  width: 40,
                  height: 40,
                  borderRadius: '50%',
                  background: 'rgba(0, 0, 0, 0.6)',
                  color: '#ffffff',
                  border: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  zIndex: 2,
                }}
                aria-label="Previous photo"
              >
                <Icon name="chevronLeft" size={20} />
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveIdx((prev) => (prev + 1) % photos.length);
                }}
                style={{
                  position: 'absolute',
                  right: 14,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  width: 40,
                  height: 40,
                  borderRadius: '50%',
                  background: 'rgba(0, 0, 0, 0.6)',
                  color: '#ffffff',
                  border: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  zIndex: 2,
                }}
                aria-label="Next photo"
              >
                <Icon name="chevronRight" size={20} />
              </button>
            </>
          )}

          {/* Photo Counter */}
          <span
            style={{
              position: 'absolute',
              bottom: 14,
              right: 14,
              padding: '4px 10px',
              borderRadius: 20,
              background: 'rgba(0,0,0,0.7)',
              color: '#ffffff',
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            {activeIdx + 1} / {photos.length}
          </span>
        </div>
      )}

      {/* Thumbnails Strip */}
      {photos.length > 1 && activeTab === 'photos' && (
        <div
          style={{
            display: 'flex',
            gap: 10,
            overflowX: 'auto',
            paddingBottom: 6,
          }}
        >
          {photos.map((p, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setActiveIdx(idx)}
              style={{
                width: 76,
                height: 54,
                borderRadius: 8,
                overflow: 'hidden',
                border: activeIdx === idx ? '2.5px solid var(--cars-primary)' : '1px solid var(--cars-border)',
                padding: 0,
                background: 'transparent',
                cursor: 'pointer',
                flexShrink: 0,
                opacity: activeIdx === idx ? 1 : 0.7,
                transition: 'opacity 0.15s ease',
              }}
            >
              <img
                src={assetUrl(p.url || p)}
                alt={`Thumbnail ${idx + 1}`}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                loading="lazy"
              />
            </button>
          ))}
        </div>
      )}

      {/* Fullscreen Lightbox Modal */}
      {lightboxOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Vehicle photo lightbox"
          style={{
            position: 'fixed',
            top: 0, left: 0, right: 0, bottom: 0,
            background: 'rgba(0, 0, 0, 0.95)',
            zIndex: 100,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            touchAction: 'pan-y',
          }}
          onClick={() => setLightboxOpen(false)}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          {/* Close button */}
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
            style={{
              position: 'absolute',
              top: 20,
              right: 20,
              background: 'transparent',
              color: '#ffffff',
              border: 'none',
              cursor: 'pointer',
              zIndex: 101,
            }}
            aria-label="Close fullscreen lightbox"
          >
            <Icon name="x" size={32} />
          </button>

          {/* Fullscreen Image */}
          {activePhoto && (
            <img
              src={assetUrl(activePhoto.url || activePhoto)}
              alt={`${title} - photo ${activeIdx + 1} of ${photos.length}`}
              style={{
                maxWidth: '92vw',
                maxHeight: '88vh',
                objectFit: 'contain',
              }}
              onClick={(e) => e.stopPropagation()}
            />
          )}

          {/* Lightbox Navigation Controls */}
          {photos.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveIdx((prev) => (prev - 1 + photos.length) % photos.length);
                }}
                style={{
                  position: 'absolute',
                  left: 20,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'rgba(255, 255, 255, 0.2)',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '50%',
                  width: 50,
                  height: 50,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
                aria-label="Previous photo"
              >
                <Icon name="chevronLeft" size={28} />
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveIdx((prev) => (prev + 1) % photos.length);
                }}
                style={{
                  position: 'absolute',
                  right: 20,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'rgba(255, 255, 255, 0.2)',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '50%',
                  width: 50,
                  height: 50,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
                aria-label="Next photo"
              >
                <Icon name="chevronRight" size={28} />
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
