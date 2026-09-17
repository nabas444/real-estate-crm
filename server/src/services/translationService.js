import { query } from '../db.js';

export const SUPPORTED_LOCALES = [
  { code: 'en', name: 'English', nativeName: 'English', dir: 'ltr', flag: '🇬🇧' },
  { code: 'am', name: 'Amharic', nativeName: 'አማርኛ', dir: 'ltr', flag: '🇪🇹' },
  { code: 'om', name: 'Afaan Oromoo', nativeName: 'Afaan Oromoo', dir: 'ltr', flag: '🇪🇹' },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية', dir: 'rtl', flag: '🇸🇦' },
  { code: 'fr', name: 'French', nativeName: 'Français', dir: 'ltr', flag: '🇫🇷' },
];

// Offline translation dictionary for common real estate vocabulary and dynamic strings
const GLOSSARY = {
  // Common property types & status
  'apartment': { am: 'አፓርትመንት', om: 'Appaartaamaa', ar: 'شقة', fr: 'Appartement' },
  'villa': { am: 'ቪላ', om: 'Viillaa', ar: 'فيلا', fr: 'Villa' },
  'house': { am: 'ቤት', om: 'Mana', ar: 'منزل', fr: 'Maison' },
  'condo': { am: 'ኮንዶሚኒየም', om: 'Kondominiyeemii', ar: 'شقة تمليك', fr: 'Copropriété' },
  'land': { am: 'መሬት', om: 'Lafa', ar: 'أرض', fr: 'Terrain' },
  'commercial': { am: 'ንግድ ቦታ', om: 'Iddoo Daldalaa', ar: 'تجاري', fr: 'Commercial' },
  'office': { am: 'ቢሮ', om: 'Biiroo', ar: 'مكتب', fr: 'Bureau' },
  'for sale': { am: 'የሚሸጥ', om: 'Gurguraaf', ar: 'للبيع', fr: 'À vendre' },
  'for rent': { am: 'የሚከራይ', om: 'Kireeffamuuf', ar: 'للإيجار', fr: 'À louer' },
  'available': { am: 'ዝግጁ', om: 'Qophii', ar: 'متاح', fr: 'Disponible' },
  'sold': { am: 'የተሸጠ', om: 'Gurgurameera', ar: 'تم البيع', fr: 'Vendu' },
  'rented': { am: 'የተከራየ', om: 'Kireeffameera', ar: 'تم التأجير', fr: 'Loué' },
  'pending': { am: 'በሂደት ላይ', om: 'Adeemsarra', ar: 'قيد الانتظار', fr: 'En attente' },
  'featured': { am: 'ተመራጭ', om: 'Filatamaa', ar: 'مميز', fr: 'En vedette' },
  'luxury': { am: 'ቅንጦት', om: 'Qananii', ar: 'فاخر', fr: 'De luxe' },
  'modern': { am: 'ዘመናዊ', om: 'Ammayyaa', ar: 'عصري', fr: 'Moderne' },
  'spacious': { am: 'ሰፊ', om: 'Bal\'aa', ar: 'واسع', fr: 'Spacieux' },
  'bedroom': { am: 'መኝታ ቤት', om: 'Kutaa Ciisichaa', ar: 'غرفة نوم', fr: 'Chambre' },
  'bedrooms': { am: 'መኝታ ቤቶች', om: 'Kutaalee Ciisichaa', ar: 'غرف نوم', fr: 'Chambres' },
  'bathroom': { am: 'መታጠቢያ ቤት', om: 'Kutaa Dhiqannaa', ar: 'حمام', fr: 'Salle de bain' },
  'bathrooms': { am: 'መታጠቢያ ቤቶች', om: 'Kutaalee Dhiqannaa', ar: 'حمامات', fr: 'Salles de bain' },
  'parking': { am: 'መኪና ማቆሚያ', om: 'Dhaabbata Konkolaataa', ar: 'موقف سيارات', fr: 'Parking' },
  'balcony': { am: 'በረንዳ', om: 'Balqonii', ar: 'شرفة', fr: 'Balcon' },
  'garden': { am: 'አትክልት ስፍራ', om: 'Bakka Mukaaf Magariisaa', ar: 'حديقة', fr: 'Jardin' },
  'swimming pool': { am: 'የዋና ገንዳ', om: 'Bishaan Dhaabbii Daakinsaa', ar: 'حمام سباحة', fr: 'Piscine' },
  'security': { am: 'ጥበቃ', om: 'Eegumsa', ar: 'أمان وحراسة', fr: 'Sécurité' },
  'generator': { am: 'ጄኔሬተር', om: 'Jeneereetara', ar: 'مولد كهربائي', fr: 'Générateur' },
  'elevator': { am: 'ሊፍት', om: 'Wiinchii (Liiftii)', ar: 'مصعد', fr: 'Ascenseur' },
  'gym': { am: 'ጂም', om: 'Jimm', ar: 'صالة رياضية', fr: 'Salle de sport' },
};

class TranslationService {
  /**
   * Get all stored translations for an entity
   */
  async getEntityTranslations(entityType, entityId, tenantId = null) {
    try {
      let q = `
        SELECT entity_type, entity_id, field_name, language_code, translated_text, is_auto_translated
        FROM content_translations
        WHERE entity_type = $1 AND entity_id = $2
      `;
      const params = [entityType, String(entityId)];

      if (tenantId) {
        q += ` AND (tenant_id = $3 OR tenant_id IS NULL)`;
        params.push(tenantId);
      }

      const { rows } = await query(q, params);
      
      // Transform into: { [field_name]: { [lang]: translated_text } }
      const translations = {};
      for (const row of rows) {
        if (!translations[row.field_name]) translations[row.field_name] = {};
        translations[row.field_name][row.language_code] = row.translated_text;
      }
      return translations;
    } catch (err) {
      console.warn('[TranslationService] getEntityTranslations error:', err.message);
      return {};
    }
  }

  /**
   * Save a single field translation
   */
  async saveTranslation({ tenantId = null, entityType, entityId, fieldName, languageCode, translatedText, isAuto = false }) {
    if (!translatedText || !languageCode) return null;

    const res = await query(
      `INSERT INTO content_translations (tenant_id, entity_type, entity_id, field_name, language_code, translated_text, is_auto_translated, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
       ON CONFLICT (COALESCE(tenant_id, 0), entity_type, entity_id, field_name, language_code)
       DO UPDATE SET
         translated_text = EXCLUDED.translated_text,
         is_auto_translated = EXCLUDED.is_auto_translated,
         updated_at = NOW()
       RETURNING *`,
      [tenantId, entityType, String(entityId), fieldName, languageCode.toLowerCase(), translatedText.trim(), isAuto]
    );

    return res.rows[0];
  }

  /**
   * Translate text automatically using offline dictionary memory & word substitution.
   * Can be plugged into external Google Cloud Translation API if GOOGLE_TRANSLATE_API_KEY is present.
   */
  async autoTranslate(text, toLang, fromLang = 'en') {
    if (!text || !toLang || toLang === fromLang) return text;

    const cleanText = text.trim();
    const lower = cleanText.toLowerCase();

    // Check exact glossary match
    if (GLOSSARY[lower] && GLOSSARY[lower][toLang]) {
      return GLOSSARY[lower][toLang];
    }

    // Check if phrase contains known keywords
    let translated = cleanText;
    let hasMatch = false;

    for (const [key, map] of Object.entries(GLOSSARY)) {
      if (map[toLang] && new RegExp(`\\b${key}\\b`, 'i').test(translated)) {
        translated = translated.replace(new RegExp(`\\b${key}\\b`, 'gi'), map[toLang]);
        hasMatch = true;
      }
    }

    if (hasMatch) {
      return translated;
    }

    // Optional Google Translate integration if API key is provided
    if (process.env.GOOGLE_TRANSLATE_API_KEY) {
      try {
        const url = `https://translation.googleapis.com/language/translate/v2?key=${process.env.GOOGLE_TRANSLATE_API_KEY}`;
        const resp = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            q: cleanText,
            source: fromLang,
            target: toLang,
            format: 'text',
          }),
        });
        if (resp.ok) {
          const json = await resp.json();
          const autoRes = json?.data?.translations?.[0]?.translatedText;
          if (autoRes) return autoRes;
        }
      } catch (err) {
        console.warn('[TranslationService] External translation API error:', err.message);
      }
    }

    // Graceful fallback: return original text without crashing
    return cleanText;
  }
}

export const translationService = new TranslationService();
export default translationService;
