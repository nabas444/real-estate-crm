import { query, one, many } from '../../db.js';
import { exchangeRateService } from '../../services/exchangeRateService.js';
import { translationService, SUPPORTED_LOCALES } from '../../services/translationService.js';

async function runTests() {
  console.log('🧪 Running Comprehensive i18n & Multi-Currency Verification Test Suite...\n');
  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (condition) {
      console.log(`  ✅ PASS: ${message}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${message}`);
      failed++;
    }
  }

  // TEST 1: Supported Locales & Metadata
  console.log('--- TEST GROUP 1: Supported Locales & Directions ---');
  assert(SUPPORTED_LOCALES.length === 5, 'Exactly 5 official platform locales supported');
  const codes = SUPPORTED_LOCALES.map((l) => l.code);
  assert(codes.includes('en') && codes.includes('am') && codes.includes('om') && codes.includes('ar') && codes.includes('fr'), 'Contains en, am, om, ar, fr');
  const arLocale = SUPPORTED_LOCALES.find((l) => l.code === 'ar');
  assert(arLocale && arLocale.dir === 'rtl', 'Arabic locale has dir="rtl" for right-to-left layout');

  // TEST 2: Exchange Rates & Fallback Resilience
  console.log('\n--- TEST GROUP 2: Exchange Rates & Currencies ---');
  const ratesData = await exchangeRateService.getRates();
  assert(ratesData.base === 'USD', 'Base currency is USD');
  assert(ratesData.rates.ETB > 100, `ETB exchange rate is calibrated (${ratesData.rates.ETB} ETB/USD)`);
  assert(ratesData.rates.EUR > 0.8 && ratesData.rates.EUR < 1.2, `EUR exchange rate is calibrated (${ratesData.rates.EUR} EUR/USD)`);
  assert(ratesData.rates.AED > 3.5, `AED exchange rate is calibrated (${ratesData.rates.AED} AED/USD)`);
  assert(ratesData.rates.SAR > 3.5, `SAR exchange rate is calibrated (${ratesData.rates.SAR} SAR/USD)`);

  // TEST 3: Safe Currency Conversions & Formatting
  console.log('\n--- TEST GROUP 3: Decimal Money Calculations ---');
  // 1,000,000 ETB to USD
  const c1 = exchangeRateService.convert(1000000, 'ETB', 'USD');
  assert(c1.amount > 5000 && c1.amount < 10000, `1,000,000 ETB converts to ~$${c1.amount} USD`);

  // 10,000 USD to ETB
  const c2 = exchangeRateService.convert(10000, 'USD', 'ETB');
  assert(c2.amount >= 1200000, `10,000 USD converts to ~${c2.amount} ETB`);

  // Cross rate: 50,000 AED to EUR
  const c3 = exchangeRateService.convert(50000, 'AED', 'EUR');
  assert(c3.amount > 10000 && c3.amount < 15000, `50,000 AED converts to ~€${c3.amount} EUR`);

  // Zero & Identity test
  const c4 = exchangeRateService.convert(5000, 'USD', 'USD');
  assert(c4.amount === 5000 && c4.rate === 1, 'Identity conversion maintains exact value and 1.0 rate');

  // TEST 4: Offline Translation Memory & Glossary
  console.log('\n--- TEST GROUP 4: Real Estate Glossary & Auto-Translation ---');
  const amVilla = await translationService.autoTranslate('villa', 'am');
  assert(amVilla === 'ቪላ', `English "villa" translated to Amharic "ቪላ" (got: ${amVilla})`);

  const omApartment = await translationService.autoTranslate('apartment', 'om');
  assert(omApartment === 'Appaartaamaa', `English "apartment" translated to Afaan Oromo "Appaartaamaa" (got: ${omApartment})`);

  const arBedrooms = await translationService.autoTranslate('bedrooms', 'ar');
  assert(arBedrooms === 'غرف نوم', `English "bedrooms" translated to Arabic "غرف نوم" (got: ${arBedrooms})`);

  const frSale = await translationService.autoTranslate('for sale', 'fr');
  assert(frSale === 'À vendre', `English "for sale" translated to French "À vendre" (got: ${frSale})`);

  // TEST 5: Database Persistence for Dynamic Content Translations
  console.log('\n--- TEST GROUP 5: Dynamic Entity Translations DB Storage ---');
  // Get an existing tenant or fallback to null
  const org = await one(`SELECT id FROM organizations LIMIT 1`);
  const tenantId = org?.id || null;

  const testEntityId = 'prop-test-suite-101';
  await translationService.saveTranslation({
    tenantId,
    entityType: 'property',
    entityId: testEntityId,
    fieldName: 'title',
    languageCode: 'am',
    translatedText: 'ዘመናዊ አፓርትመንት ቦሌ',
    isAuto: false,
  });

  await translationService.saveTranslation({
    tenantId,
    entityType: 'property',
    entityId: testEntityId,
    fieldName: 'title',
    languageCode: 'ar',
    translatedText: 'شقة عصرية في بولي',
    isAuto: false,
  });

  const storedTrans = await translationService.getEntityTranslations('property', testEntityId, tenantId);
  assert(storedTrans.title?.am === 'ዘመናዊ አፓርትመንት ቦሌ', 'Saved Amharic translation persisted and retrieved from DB');
  assert(storedTrans.title?.ar === 'شقة عصرية في بولي', 'Saved Arabic translation persisted and retrieved from DB');

  // Clean up test translation
  await query(`DELETE FROM content_translations WHERE entity_id = $1`, [testEntityId]);

  // TEST 6: Properties Schema Currency Column Verification
  console.log('\n--- TEST GROUP 6: Database Columns & Defaults ---');
  const propCols = await many(`
    SELECT column_name, column_default, data_type 
    FROM information_schema.columns 
    WHERE table_name = 'properties' AND column_name IN ('price', 'currency')
  `);
  const currCol = propCols.find((c) => c.column_name === 'currency');
  assert(Boolean(currCol), 'properties table has "currency" column');
  assert(currCol?.column_default?.includes('ETB'), `Default currency is ETB (got: ${currCol?.column_default})`);

  // Summary
  console.log(`\n==============================================`);
  console.log(`Test Execution Summary: ${passed} PASSED, ${failed} FAILED`);
  console.log(`==============================================\n`);

  if (failed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runTests().catch((err) => {
  console.error('Test Suite encountered unhandled error:', err);
  process.exit(1);
});
