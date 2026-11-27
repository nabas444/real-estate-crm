import crypto from 'crypto';
import { query, one, many } from '../db.js';
import { logActivity } from '../util/helpers.js';

/**
 * Generate collision-safe sequential stock number (e.g. CAR-000101)
 */
export async function generateStockNo(tenantId = 1) {
  const latest = await one(
    `SELECT stock_no FROM vehicles WHERE tenant_id = $1 ORDER BY id DESC LIMIT 1`,
    [tenantId]
  );

  let nextNum = 1;
  if (latest && latest.stock_no) {
    const match = latest.stock_no.match(/CAR-(\d+)/i);
    if (match) {
      nextNum = parseInt(match[1], 10) + 1;
    }
  }

  // Ensure uniqueness
  for (let attempt = 0; attempt < 50; attempt++) {
    const candidate = `CAR-${String(nextNum + attempt).padStart(6, '0')}`;
    const exists = await one(
      `SELECT 1 FROM vehicles WHERE tenant_id = $1 AND stock_no = $2`,
      [tenantId, candidate]
    );
    if (!exists) return candidate;
  }

  // Fallback with random suffix
  return `CAR-${Date.now().toString().slice(-6)}`;
}

/**
 * Generate collision-safe SEO slug: e.g. 2021-toyota-rav4-limited-car000101
 */
export async function generateVehicleSlug(tenantId, { year, makeName, modelName, trim, stockNo, excludeId = null }) {
  const parts = [year, makeName, modelName, trim]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  let baseSlug = parts || 'vehicle';
  let candidate = baseSlug;

  const idCheck = excludeId ? 'AND id != $3' : '';
  const params = excludeId ? [tenantId, candidate, excludeId] : [tenantId, candidate];

  const existing = await one(
    `SELECT id FROM vehicles WHERE tenant_id = $1 AND slug = $2 ${idCheck}`,
    params
  );

  if (!existing) return candidate;

  // Append sanitized stock_no or random short hex
  const suffix = stockNo ? stockNo.toLowerCase().replace(/[^a-z0-9]/g, '') : crypto.randomBytes(3).toString('hex');
  candidate = `${baseSlug}-${suffix}`;

  const secondCheck = await one(
    `SELECT id FROM vehicles WHERE tenant_id = $1 AND slug = $2 ${idCheck}`,
    excludeId ? [tenantId, candidate, excludeId] : [tenantId, candidate]
  );

  if (!secondCheck) return candidate;

  return `${candidate}-${crypto.randomBytes(2).toString('hex')}`;
}

/**
 * Handle price history tracking and original_price assignment
 */
export async function handlePriceUpdate(tenantId, vehicleId, oldPrice, newPrice, currency = 'ETB', userId = null) {
  const numOld = Number(oldPrice);
  const numNew = Number(newPrice);

  if (isNaN(numOld) || isNaN(numNew) || numOld === numNew) {
    return;
  }

  // Log in price history table
  await query(`
    INSERT INTO vehicle_price_history (tenant_id, vehicle_id, old_price, new_price, currency, changed_by, changed_at)
    VALUES ($1, $2, $3, $4, $5, $6, now())
  `, [tenantId, vehicleId, numOld, numNew, currency, userId]);

  // If new price is lower, ensure original_price is set so UI displays "Price Reduced"
  if (numNew < numOld) {
    await query(`
      UPDATE vehicles 
      SET original_price = COALESCE(original_price, $1)
      WHERE id = $2 AND tenant_id = $3
    `, [numOld, vehicleId, tenantId]);
  }
}

/**
 * Calculate vehicle gross margin
 */
export function calculateVehicleMargin(vehicle, expenses = []) {
  const soldPrice = Number(vehicle.sold_price || vehicle.price || 0);
  const purchasePrice = Number(vehicle.purchase_price || 0);
  const totalExpenses = expenses.reduce((acc, curr) => acc + Number(curr.amount || 0), 0);

  let margin = 0;
  if (vehicle.acquisition_type === 'consignment') {
    const commPct = Number(vehicle.consignment_commission || 0);
    margin = (soldPrice * commPct) / 100;
  } else {
    margin = soldPrice - purchasePrice - totalExpenses;
  }

  const marginPct = soldPrice > 0 ? (margin / soldPrice) * 100 : 0;

  return {
    soldPrice,
    purchasePrice,
    totalExpenses,
    grossMargin: Number(margin.toFixed(2)),
    marginPercentage: Number(marginPct.toFixed(2))
  };
}

/**
 * Complete Vehicle Sold Flow:
 * - Mark vehicle as sold with timestamp and price
 * - Close linked vehicle deal or update deal stage to closed_won
 * - Create transaction in financial ledger (income)
 * - Compute margin
 * - Log activity
 */
export async function executeSoldFlow(tenantId, vehicleId, { soldPrice, soldAt, clientId, notes }, user) {
  const vehicle = await one(`
    SELECT v.*, m.name AS make_name, mo.name AS model_name
    FROM vehicles v
    LEFT JOIN vehicle_makes m ON m.id = v.make_id
    LEFT JOIN vehicle_models mo ON mo.id = v.model_id
    WHERE v.id = $1 AND v.tenant_id = $2
  `, [vehicleId, tenantId]);

  if (!vehicle) {
    throw new Error('Vehicle not found');
  }

  const price = Number(soldPrice || vehicle.price || 0);
  const finalSoldAt = soldAt ? new Date(soldAt) : new Date();

  // 1. Update vehicle status
  await query(`
    UPDATE vehicles
    SET status = 'sold',
        sold_price = $1,
        sold_at = $2,
        updated_at = now()
    WHERE id = $3 AND tenant_id = $4
  `, [price, finalSoldAt, vehicleId, tenantId]);

  // 2. Close any open deal associated with this vehicle
  let dealId = null;
  const activeDeal = await one(`
    SELECT id FROM deals
    WHERE vehicle_id = $1 AND tenant_id = $2 AND stage NOT IN ('closed_won', 'closed_lost', 'paid', 'delivered')
    ORDER BY id DESC LIMIT 1
  `, [vehicleId, tenantId]);

  if (activeDeal) {
    dealId = activeDeal.id;
    await query(`
      UPDATE deals
      SET stage = 'delivered',
          payment_status = 'paid',
          value = $1,
          updated_at = now()
      WHERE id = $2
    `, [price, activeDeal.id]);
  }

  // 3. Create income row in transactions ledger
  const title = `${vehicle.year || ''} ${vehicle.make_name || ''} ${vehicle.model_name || ''}`.trim() || vehicle.stock_no;
  await query(`
    INSERT INTO transactions (tenant_id, kind, category, amount, currency, date, description, deal_id, agent_id, created_by, created_at)
    VALUES ($1, 'income', 'vehicle_sale', $2, $3, $4, $5, $6, $7, $8, now())
  `, [
    tenantId,
    price,
    vehicle.currency || 'ETB',
    finalSoldAt,
    `Vehicle Sale: ${vehicle.stock_no} (${title}) ${notes ? '- ' + notes : ''}`.trim(),
    dealId,
    vehicle.agent_id || null,
    user.id
  ]);

  // 4. Fetch expenses and compute margin
  const expenses = await many(`
    SELECT amount FROM vehicle_expenses WHERE vehicle_id = $1 AND tenant_id = $2
  `, [vehicleId, tenantId]);

  const marginSummary = calculateVehicleMargin({ ...vehicle, sold_price: price }, expenses);

  // 5. Audit log
  await logActivity(
    user.id,
    'sold',
    'vehicle',
    vehicleId,
    `${user.name} marked vehicle ${vehicle.stock_no} (${title}) as SOLD for ${price} ${vehicle.currency || 'ETB'} (Margin: ${marginSummary.grossMargin})`,
    marginSummary,
    tenantId
  );

  return {
    success: true,
    vehicleId,
    stockNo: vehicle.stock_no,
    soldPrice: price,
    soldAt: finalSoldAt,
    margin: marginSummary
  };
}
