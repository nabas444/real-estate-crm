/**
 * Hardened SVG Sanitizer
 * Uses DOMPurify configured with SVG profiles to safely sanitize SVG uploads,
 * strip script tags, dangerous attributes, foreignObject, event handlers,
 * and entity-encoded XSS payloads, followed by a fail-closed safety check.
 */
import DOMPurify from 'isomorphic-dompurify';

const FORBID_TAGS = [
  'script',
  'foreignobject',
  'style',
  'iframe',
  'object',
  'embed',
  'meta',
  'link',
  'animate',
  'set',
  'base'
];

const FORBID_ATTR = [
  'onload',
  'onerror',
  'onclick',
  'onmouseover',
  'onfocus',
  'onblur',
  'onmouseenter',
  'onmouseleave',
  'onanimationstart',
  'onanimationend',
  'onbegin',
  'onend'
];

/**
 * Sanitizes an SVG string.
 * @param {string|Buffer} content - Raw SVG content
 * @returns {{ isClean: boolean, sanitized: string, error?: string }}
 */
export function sanitizeSvg(content) {
  if (!content) {
    return {
      isClean: false,
      sanitized: '',
      error: 'Empty SVG content'
    };
  }

  let svg = typeof content === 'string' ? content : content.toString('utf8');

  // 1. Check for basic closing structure before sanitizing
  const hasClosingTag = /<\/svg>/i.test(svg);
  if (!hasClosingTag) {
    return {
      isClean: false,
      sanitized: '',
      error: 'Invalid or empty SVG structure after sanitization'
    };
  }

  // 2. Strip XML entity declarations and DOCTYPE entity attacks (Billion Laughs / XXE)
  svg = svg.replace(/<!DOCTYPE[^>]*(\[[^\]]*\])?>/gi, '');
  svg = svg.replace(/<!ENTITY[^>]*>/gi, '');

  // 3. Primary sanitization via DOMPurify with strict SVG profile
  let sanitized = DOMPurify.sanitize(svg, {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS,
    FORBID_ATTR,
    ALLOW_DATA_ATTR: false,
  });

  // 4. Ensure sanitized output still contains a valid SVG wrapper
  const hasSvgTag = /<svg\b[^>]*>[\s\S]*<\/svg>/i.test(sanitized);
  if (!hasSvgTag) {
    return {
      isClean: false,
      sanitized: '',
      error: 'Invalid or empty SVG structure after sanitization'
    };
  }

  // 5. Fail-closed safety net: check for any residual script tags, event handlers, or javascript: pseudo-protocols
  // Also decode numeric, hex, and named HTML entities to prevent obfuscation bypasses
  const decodedSanitized = sanitized
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#([0-9]+);?/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
    .replace(/&colon;/gi, ':')
    .replace(/&tab;/gi, '\t')
    .replace(/&newline;/gi, '\n');

  const residualScriptPattern = /<script\b|(\bon[a-z0-9_-]+\s*=)|javascript:|vbscript:|data:text\/html/i;
  if (residualScriptPattern.test(sanitized) || residualScriptPattern.test(decodedSanitized)) {
    return {
      isClean: false,
      sanitized: '',
      error: 'SVG contains unresolvable script triggers'
    };
  }

  return {
    isClean: true,
    sanitized: sanitized.trim()
  };
}
