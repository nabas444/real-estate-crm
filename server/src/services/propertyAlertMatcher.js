import crypto from 'crypto';
import { query, many, one } from '../db.js';
import notificationService from './notificationService.js';
import config from '../config.js';

/**
 * Match a newly published property against active saved searches and dispatch alert emails.
 */
export async function matchAndNotifyPropertyAlerts(property) {
  if (!property || !property.tenant_id) return { matchedCount: 0, notifiedCount: 0 };

  try {
    // 1. Fetch active saved searches for this tenant ONLY (Strict Tenant Isolation - ISO-14)
    const activeSearches = await many(`
      SELECT ss.id, ss.client_id, ss.email, ss.name, ss.criteria, ss.tenant_id,
             ss.notify_frequency, ss.last_notified_at, ss.notified_property_ids, ss.unsubscribe_token,
             o.name AS organization_name, o.logo_url AS organization_logo
      FROM saved_searches ss
      LEFT JOIN organizations o ON o.id = ss.tenant_id
      WHERE ss.active = true AND ss.tenant_id = $1
    `, [property.tenant_id]);

    if (!activeSearches || activeSearches.length === 0) {
      return { matchedCount: 0, notifiedCount: 0 };
    }

    const matchedAlerts = [];

    // 2. Evaluate criteria for each saved search
    for (const search of activeSearches) {
      // Check if property has ALREADY been notified to this saved search (H5 deduplication)
      const notifiedIds = Array.isArray(search.notified_property_ids) ? search.notified_property_ids : [];
      if (notifiedIds.includes(Number(property.id))) {
        continue;
      }

      // Honour notify_frequency (H5)
      if (search.notify_frequency === 'daily' && search.last_notified_at) {
        const msSinceLast = Date.now() - new Date(search.last_notified_at).getTime();
        if (msSinceLast < 24 * 60 * 60 * 1000) {
          continue;
        }
      }
      if (search.notify_frequency === 'weekly' && search.last_notified_at) {
        const msSinceLast = Date.now() - new Date(search.last_notified_at).getTime();
        if (msSinceLast < 7 * 24 * 60 * 60 * 1000) {
          continue;
        }
      }

      const c = search.criteria || {};

      // Listing type match (sale, rent, lease)
      if (c.listing_type && property.listing_type && c.listing_type !== 'all') {
        if (c.listing_type.toLowerCase() !== property.listing_type.toLowerCase()) {
          continue;
        }
      }

      // Property type match (house, apartment, commercial, land)
      if (c.property_type && property.type && c.property_type !== 'all') {
        if (c.property_type.toLowerCase() !== property.type.toLowerCase()) {
          continue;
        }
      }

      // Price range
      if (c.min_price && Number(property.price) < Number(c.min_price)) {
        continue;
      }
      if (c.max_price && Number(property.price) > Number(c.max_price)) {
        continue;
      }

      // Bedrooms
      if (c.bedrooms && Number(property.bedrooms) < Number(c.bedrooms)) {
        continue;
      }

      // Location / Neighborhood keyword match
      if (c.location && typeof c.location === 'string' && c.location.trim().length > 0) {
        const loc = c.location.toLowerCase().trim();
        const propLoc = (property.location || '').toLowerCase();
        const propNeigh = (property.neighborhood || '').toLowerCase();
        const propCity = (property.city || '').toLowerCase();
        if (!propLoc.includes(loc) && !propNeigh.includes(loc) && !propCity.includes(loc)) {
          continue;
        }
      }

      matchedAlerts.push(search);
    }

    if (matchedAlerts.length === 0) {
      return { matchedCount: 0, notifiedCount: 0 };
    }

    // 3. Dispatch alert emails
    let notifiedCount = 0;
    const propertyUrl = `${config.clientUrl}/properties/${property.id}`;

    for (const alert of matchedAlerts) {
      try {
        let unsubToken = alert.unsubscribe_token;
        if (!unsubToken) {
          unsubToken = crypto.randomBytes(20).toString('hex');
          await query('UPDATE saved_searches SET unsubscribe_token = $1 WHERE id = $2', [unsubToken, alert.id]);
        }
        const unsubscribeUrl = `${config.clientUrl}/api/public/alerts/unsubscribe?token=${unsubToken}`;

        await notificationService.sendPropertyAlertEmail({
          to: alert.email,
          searchName: alert.name || 'Saved Property Alert',
          propertyTitle: property.title,
          propertyPrice: property.price,
          currency: property.currency || 'ETB',
          propertyLocation: property.location || 'Prime Location',
          propertyUrl,
          orgName: alert.organization_name || 'NATSTONE HOMES',
          unsubscribeUrl
        });

        await query(`
          UPDATE saved_searches 
          SET last_notified_at = NOW(), 
              notified_property_ids = array_append(COALESCE(notified_property_ids, '{}'::int[]), $1) 
          WHERE id = $2
        `, [Number(property.id), alert.id]);

        notifiedCount++;
      } catch (err) {
        console.error(`Failed to dispatch property alert to ${alert.email}:`, err.message);
      }
    }

    return {
      matchedCount: matchedAlerts.length,
      notifiedCount
    };
  } catch (err) {
    console.error('Error during property alert matching:', err);
    return { matchedCount: 0, notifiedCount: 0, error: err.message };
  }
}

export default {
  matchAndNotifyPropertyAlerts
};
