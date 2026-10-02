import React from 'react';
import { Helmet } from 'react-helmet-async';

export default function SEO({
  title,
  description,
  keywords,
  image = '/logo.png',
  url,
  type = 'website',
}) {
  const siteTitle = 'NATSTONE HOMES';
  const fullTitle = title ? `${title} | ${siteTitle}` : 'NATSTONE HOMES — Real Estate CRM & Property Portal';
  const metaDescription =
    description ||
    'Discover verified properties, luxury villas, modern apartments, and premium agency developments on NATSTONE HOMES.';
  const currentUrl = url || (typeof window !== 'undefined' ? window.location.href : 'http://localhost:5174/');
  const imageUrl = image?.startsWith('http')
    ? image
    : `http://localhost:5174${image?.startsWith('/') ? image : `/${image}`}`;

  return (
    <Helmet>
      {/* Basic HTML Meta Tags */}
      <title>{fullTitle}</title>
      <meta name="title" content={fullTitle} />
      <meta name="description" content={metaDescription} />
      {keywords && <meta name="keywords" content={keywords} />}
      <link rel="canonical" href={currentUrl} />

      {/* Open Graph */}
      <meta property="og:site_name" content={siteTitle} />
      <meta property="og:type" content={type} />
      <meta property="og:url" content={currentUrl} />
      <meta property="og:title" content={fullTitle} />
      <meta property="og:description" content={metaDescription} />
      <meta property="og:image" content={imageUrl} />

      {/* Twitter Card */}
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:url" content={currentUrl} />
      <meta name="twitter:title" content={fullTitle} />
      <meta name="twitter:description" content={metaDescription} />
      <meta name="twitter:image" content={imageUrl} />
    </Helmet>
  );
}
