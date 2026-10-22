import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { translationService, SUPPORTED_LOCALES } from '../services/translationService.js';
import { authRequired, optionalAuth } from '../middleware/auth.js';
import { verifyTenantOwnership } from '../util/tenantGuard.js';

const router = Router();

const ALLOWED_ENTITY_TYPES = ['property', 'project', 'building', 'phase', 'payment_plan', 'lead', 'client'];

const TYPE_PERMISSION_MAP = {
  property: 'properties:write',
  project: 'projects:write',
  building: 'projects:write',
  phase: 'projects:write',
  payment_plan: 'projects:write',
  lead: 'leads:write',
  client: 'clients:write'
};

// Rate limiter for auto-translation: per-user and per-tenant
const autoTranslateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'production' ? 100 : 1000,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `auto_trans_${req.user?.id || req.ip}_${req.tenantId || req.user?.tenant_id || 'global'}`,
  validate: { keyGeneratorIpFallback: false },
  message: { error: 'Too many translation requests. Please try again after 15 minutes.' }
});

// GET /api/translations/locales — list of supported locales (public, cached)
router.get('/locales', (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
  res.json({
    success: true,
    locales: SUPPORTED_LOCALES,
  });
});

// GET /api/translations/entity/:type/:id — fetch translations for a specific entity
router.get('/entity/:type/:id', optionalAuth, async (req, res) => {
  const { type, id } = req.params;
  if (!ALLOWED_ENTITY_TYPES.includes(type)) {
    return res.status(400).json({ error: `Invalid entity type: ${type}` });
  }

  const tenantId = req.query.tenant_id || req.tenantId || null;

  try {
    const translations = await translationService.getEntityTranslations(type, id, tenantId);
    res.json({
      success: true,
      entityType: type,
      entityId: id,
      translations,
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/translations/entity/:type/:id — save translations (requires authentication, permission & ownership)
router.post('/entity/:type/:id', authRequired, async (req, res) => {
  const { type, id } = req.params;
  const { fieldName, languageCode, translatedText, translations, isAuto } = req.body;

  // 1. Validate entity type allow-list
  if (!ALLOWED_ENTITY_TYPES.includes(type)) {
    return res.status(400).json({ error: `Invalid or disallowed entity type for translation: ${type}` });
  }

  // 2. Permission enforcement
  const requiredPerm = TYPE_PERMISSION_MAP[type];
  const hasPerm = req.isSuperAdmin || 
                  req.user?.role === 'admin' || 
                  req.user?.permissions?.includes('*') || 
                  (requiredPerm && req.user?.permissions?.includes(requiredPerm));

  if (!hasPerm) {
    return res.status(403).json({ error: `Forbidden: missing required permission ${requiredPerm} for ${type} translations` });
  }

  // 3. Resolve tenant ID strictly from authenticated context (never from body)
  const tenantId = req.tenantId || req.user?.tenant_id;
  if (!tenantId && !req.isSuperAdmin) {
    return res.status(403).json({ error: 'Tenant context required' });
  }

  // 4. Verify cross-tenant ownership
  try {
    await verifyTenantOwnership(type, id, tenantId);
  } catch (err) {
    return res.status(err.status || 403).json({ error: err.message });
  }

  try {
    if (translations && typeof translations === 'object') {
      // Batch save: { [fieldName]: { [lang]: text } }
      const results = [];
      for (const [field, langMap] of Object.entries(translations)) {
        if (!langMap || typeof langMap !== 'object') continue;
        for (const [lang, text] of Object.entries(langMap)) {
          if (text && typeof text === 'string') {
            const saved = await translationService.saveTranslation({
              tenantId,
              entityType: type,
              entityId: id,
              fieldName: field,
              languageCode: lang,
              translatedText: text,
              isAuto: !!isAuto,
            });
            results.push(saved);
          }
        }
      }
      return res.json({ success: true, count: results.length });
    }

    if (!fieldName || !languageCode || !translatedText) {
      return res.status(400).json({ error: 'fieldName, languageCode, and translatedText are required' });
    }

    const saved = await translationService.saveTranslation({
      tenantId,
      entityType: type,
      entityId: id,
      fieldName,
      languageCode,
      translatedText,
      isAuto: !!isAuto,
    });

    res.json({ success: true, translation: saved });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/translations/auto-translate — helper to translate text (requires auth & rate limit)
router.post('/auto-translate', authRequired, autoTranslateLimiter, async (req, res) => {
  const { text, toLang, fromLang = 'en' } = req.body;
  if (!text || !toLang) {
    return res.status(400).json({ error: 'text and toLang are required' });
  }

  if (typeof text !== 'string' || text.length > 5000) {
    return res.status(400).json({ error: 'Text must be a string with length <= 5000 characters' });
  }

  try {
    const translatedText = await translationService.autoTranslate(text, toLang, fromLang);
    res.json({ success: true, translatedText, originalText: text, fromLang, toLang });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
