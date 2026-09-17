import { Router } from 'express';
import { translationService, SUPPORTED_LOCALES } from '../services/translationService.js';
import { optionalAuth } from '../middleware/auth.js';

const router = Router();
router.use(optionalAuth);

// GET /api/translations/locales — list of supported locales
router.get('/locales', (req, res) => {
  res.json({
    success: true,
    locales: SUPPORTED_LOCALES,
  });
});

// GET /api/translations/entity/:type/:id — fetch translations for a specific entity
router.get('/entity/:type/:id', async (req, res) => {
  const { type, id } = req.params;
  const tenantId = req.query.tenant_id || null;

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

// POST /api/translations/entity/:type/:id — save translations (requires auth or public submission with tenant)
router.post('/entity/:type/:id', async (req, res) => {
  const { type, id } = req.params;
  const { fieldName, languageCode, translatedText, translations, isAuto } = req.body;
  const tenantId = req.user?.tenant_id || req.body.tenantId || null;

  try {
    if (translations && typeof translations === 'object') {
      // Batch save: { [fieldName]: { [lang]: text } }
      const results = [];
      for (const [field, langMap] of Object.entries(translations)) {
        for (const [lang, text] of Object.entries(langMap)) {
          if (text) {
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

// POST /api/translations/auto-translate — helper to translate text
router.post('/auto-translate', async (req, res) => {
  const { text, toLang, fromLang = 'en' } = req.body;
  if (!text || !toLang) {
    return res.status(400).json({ error: 'text and toLang are required' });
  }

  try {
    const translatedText = await translationService.autoTranslate(text, toLang, fromLang);
    res.json({ success: true, translatedText, originalText: text, fromLang, toLang });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
