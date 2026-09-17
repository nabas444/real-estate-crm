/**
 * SVG Sanitizer
 * Strips script tags, event handlers, dangerous tags, XML entity attacks,
 * and javascript: pseudo-protocols to prevent Stored XSS attacks via uploaded SVGs.
 */

const DANGEROUS_TAGS = [
  'script',
  'foreignobject',
  'animate',
  'set',
  'embed',
  'object',
  'iframe',
  'meta',
  'link',
  'style'
];

/**
 * Sanitizes an SVG string.
 * @param {string|Buffer} content - Raw SVG content
 * @returns {{ isClean: boolean, sanitized: string, error?: string }}
 */
export function sanitizeSvg(content) {
  let svg = typeof content === 'string' ? content : content.toString('utf8');

  // 1. Strip XML entity declarations and DOCTYPE entity attacks (Billion Laughs / XXE)
  svg = svg.replace(/<!DOCTYPE[^>]*(\[[^\]]*\])?>/gi, '');
  svg = svg.replace(/<!ENTITY[^>]*>/gi, '');

  // 2. Remove dangerous tags and their contents
  for (const tag of DANGEROUS_TAGS) {
    const tagRegex = new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}>`, 'gi');
    svg = svg.replace(tagRegex, '');
    const selfClosing = new RegExp(`<${tag}\\b[^>]*\\/?>`, 'gi');
    svg = svg.replace(selfClosing, '');
  }

  // 3. Remove inline event handlers (onload, onerror, onclick, onmouseover, etc.)
  svg = svg.replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  // 4. Remove javascript: and vbscript: URIs from attributes (href, xlink:href, etc.)
  svg = svg.replace(/\b(href|xlink:href)\s*=\s*("[^"]*javascript:[^"]*"|'[^']*javascript:[^']*')/gi, '');
  svg = svg.replace(/\b(href|xlink:href)\s*=\s*("[^"]*data:text\/html[^"]*"|'[^']*data:text\/html[^']*')/gi, '');

  // 5. Remove CDATA markers wrapping potential scripts
  svg = svg.replace(/<!\[CDATA\[[\s\S]*?\]\]>/gi, (match) => {
    if (/script|alert|prompt|eval|window|document/i.test(match)) {
      return '';
    }
    return match;
  });

  // 6. Ensure the result still represents a valid SVG
  const hasSvgTag = /<svg\b[^>]*>[\s\S]*<\/svg>/i.test(svg);
  if (!hasSvgTag) {
    return {
      isClean: false,
      sanitized: '',
      error: 'Invalid or empty SVG structure after sanitization'
    };
  }

  // 7. Final sanity check: ensure no active scripting triggers remain
  const residualScriptPattern = /<script\b|on\w+\s*=|javascript:/i;
  if (residualScriptPattern.test(svg)) {
    return {
      isClean: false,
      sanitized: '',
      error: 'SVG contains unresolvable script triggers'
    };
  }

  return {
    isClean: true,
    sanitized: svg.trim()
  };
}
