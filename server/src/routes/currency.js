import { Router } from 'express';
import { exchangeRateService, SUPPORTED_CURRENCIES } from '../services/exchangeRateService.js';
import { query } from '../db.js';
import { authRequired } from '../middleware/auth.js';

const router = Router();

function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }
  next();
}

// GET /api/currency/rates — public exchange rates and currency metadata
router.get('/rates', async (req, res) => {
  try {
    const data = await exchangeRateService.getRates();
    res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
    res.json({
      success: true,
      base: data.base,
      rates: data.rates,
      lastUpdated: data.lastUpdated,
      currencies: SUPPORTED_CURRENCIES,
    });
  } catch (err) {
    console.error('Error fetching currency rates:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/currency/convert?amount=1000&from=ETB&to=USD — on-the-fly conversion
router.get('/convert', (req, res) => {
  const { amount = 0, from = 'ETB', to = 'USD' } = req.query;
  const result = exchangeRateService.convert(amount, from, to);
  res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
  res.json({
    success: true,
    input: { amount: parseFloat(amount), from, to },
    result,
  });
});

// POST /api/currency/refresh — trigger fresh rates sync (Admin only)
router.post('/refresh', authRequired, requireAdmin, async (req, res) => {
  try {
    await exchangeRateService.refreshFromApi();
    const data = await exchangeRateService.getRates();
    res.json({ success: true, message: 'Exchange rates refreshed', data });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/currency/settings — list of system currencies from DB
router.get('/settings', async (req, res) => {
  try {
    const { rows } = await query(`
      SELECT code, name, symbol, symbol_native, decimal_digits, rounding, is_enabled, is_base, format_template
      FROM currency_settings
      ORDER BY is_base DESC, code ASC
    `);
    res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/currency/settings/:code — update currency configuration (Admin only)
router.put('/settings/:code', authRequired, requireAdmin, async (req, res) => {
  const { code } = req.params;
  const { is_enabled, format_template, decimal_digits } = req.body;

  try {
    const { rows } = await query(
      `UPDATE currency_settings
       SET is_enabled = COALESCE($1, is_enabled),
           format_template = COALESCE($2, format_template),
           decimal_digits = COALESCE($3, decimal_digits),
           updated_at = NOW()
       WHERE code = $4
       RETURNING *`,
      [is_enabled, format_template, decimal_digits, code.toUpperCase()]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Currency not found' });
    }

    res.json({ success: true, currency: rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
