import React from 'react';

/**
 * Format asset URLs, routing backend uploads and relative paths
 */
export function assetUrl(url) {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) {
    return url;
  }
  // If Vite proxies /uploads or /api, relative /uploads/... or /api/... works as same-origin
  return url.startsWith('/') ? url : `/${url}`;
}

/**
 * Get the most optimal image URL for a given context (thumbnail vs full)
 */
export function getOptimizedImageUrl(imgOrUrl, size = 'auto') {
  if (!imgOrUrl) return '';
  if (typeof imgOrUrl === 'string') return assetUrl(imgOrUrl);

  const variants = imgOrUrl.variants || imgOrUrl.cover_variants || null;
  if (size === 'thumbnail' || size === 'thumb') {
    return assetUrl(
      imgOrUrl.thumbnail_url ||
      imgOrUrl.cover_thumbnail ||
      variants?.thumbnail?.url ||
      variants?.thumbnailAvif?.url ||
      variants?.optimized?.url ||
      imgOrUrl.url ||
      imgOrUrl.cover ||
      ''
    );
  }

  if (size === 'optimized') {
    return assetUrl(
      imgOrUrl.optimized_url ||
      variants?.optimized?.url ||
      variants?.avif?.url ||
      imgOrUrl.url ||
      imgOrUrl.cover ||
      ''
    );
  }

  return assetUrl(imgOrUrl.url || imgOrUrl.cover || '');
}

/**
 * Build a responsive srcSet string from variants
 */
export function buildSrcSet(variants, defaultUrl) {
  if (!variants || typeof variants !== 'object') return undefined;

  const sources = [];
  if (variants.thumbnail?.url) {
    sources.push(`${assetUrl(variants.thumbnail.url)} ${variants.thumbnail.width || 400}w`);
  }
  if (variants.optimized?.url) {
    sources.push(`${assetUrl(variants.optimized.url)} ${variants.optimized.width || 1920}w`);
  } else if (defaultUrl) {
    sources.push(`${assetUrl(defaultUrl)} 1920w`);
  }

  return sources.length > 0 ? sources.join(', ') : undefined;
}

/**
 * High-performance responsive image component with:
 * - Next-gen WebP/AVIF support via <picture>
 * - Responsive srcset & sizes
 * - Native lazy loading (loading="lazy", decoding="async") for non-above-the-fold images
 * - High priority (fetchpriority="high") for hero/above-the-fold images
 * - Explicit aspect-ratio/dimensions to eliminate Cumulative Layout Shift (CLS)
 */
export default function ResponsiveImage({
  src,
  variants,
  alt = '',
  className = '',
  style = {},
  width,
  height,
  aspectRatio = '16/10',
  priority = false, // true for above-the-fold hero images
  sizes = '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw',
  objectFit = 'cover',
  fallbackSrc = '/hero-building-bg.webp',
  ...rest
}) {
  const primarySrc = assetUrl(src) || fallbackSrc;
  const srcSet = buildSrcSet(variants, primarySrc);

  const containerStyle = {
    position: 'relative',
    overflow: 'hidden',
    aspectRatio: style.aspectRatio || aspectRatio,
    width: style.width || (width ? `${width}px` : '100%'),
    height: style.height || (height ? `${height}px` : 'auto'),
    ...style,
  };

  const imgStyle = {
    width: '100%',
    height: '100%',
    objectFit,
    display: 'block',
    aspectRatio: style.aspectRatio || aspectRatio,
  };

  // Modern modern format sources if available in variants
  const avifSrc = variants?.avif?.url ? assetUrl(variants.avif.url) : null;
  const webpSrc = variants?.optimized?.url ? assetUrl(variants.optimized.url) : null;

  return (
    <picture style={{ display: 'block', width: '100%', height: '100%' }}>
      {avifSrc && <source type="image/avif" srcSet={avifSrc} />}
      {webpSrc && <source type="image/webp" srcSet={srcSet || webpSrc} sizes={sizes} />}
      <img
        src={primarySrc}
        srcSet={srcSet}
        sizes={sizes}
        alt={alt}
        className={className}
        width={width}
        height={height}
        loading={priority ? 'eager' : 'lazy'}
        decoding={priority ? 'sync' : 'async'}
        fetchPriority={priority ? 'high' : 'auto'}
        style={imgStyle}
        onError={(e) => {
          if (fallbackSrc && e.currentTarget.src !== fallbackSrc) {
            e.currentTarget.src = fallbackSrc;
          }
        }}
        {...rest}
      />
    </picture>
  );
}
