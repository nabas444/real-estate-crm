/**
 * Pagination utility for safe parameter bounds and consistent response envelopes (P1-08)
 */

/**
 * Safely parse, bound and validate pagination query parameters.
 * Guarantees integer types and strictly prevents unbounded queries (caps at maxLimit).
 *
 * @param {Object} query - req.query object
 * @param {Object} [options]
 * @param {number} [options.defaultLimit=50] - Default limit if missing or invalid
 * @param {number} [options.maxLimit=200] - Hard upper ceiling (sane maximum)
 * @returns {{ limit: number, offset: number, page: number }}
 */
export function parsePagination(query = {}, options = {}) {
  const defaultLimit = Math.max(1, options.defaultLimit || 50);
  const maxLimit = Math.max(defaultLimit, options.maxLimit || 200);

  let limit = parseInt(query.limit, 10);
  if (isNaN(limit) || limit < 1) {
    limit = defaultLimit;
  } else if (limit > maxLimit) {
    limit = maxLimit;
  }

  let offset = parseInt(query.offset, 10);
  if (isNaN(offset) || offset < 0) {
    offset = 0;
  }

  const page = Math.floor(offset / limit) + 1;

  return { limit, offset, page };
}

/**
 * Standardize pagination response envelope across the platform.
 *
 * @param {Array} items - Sliced database records for the current page
 * @param {number} total - Total matching records count across all pages
 * @param {number} limit - Sanitized limit applied
 * @param {number} offset - Sanitized offset applied
 * @returns {Object}
 */
export function paginatedResponse(items, total, limit, offset) {
  const count = Number(total) || 0;
  const safeItems = Array.isArray(items) ? items : [];
  return {
    items: safeItems,
    total: count,
    limit,
    offset,
    hasMore: (offset + safeItems.length) < count,
    page: Math.floor(offset / limit) + 1,
    totalPages: Math.ceil(count / limit) || 1
  };
}
