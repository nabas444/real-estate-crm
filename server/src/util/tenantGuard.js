import { one } from '../db.js';

/**
 * Mapping of logical entity types to their table names and tenant column.
 */
const ENTITY_TABLE_MAP = {
  client: { table: 'clients', col: 'tenant_id' },
  owner: { table: 'clients', col: 'tenant_id' },
  lead: { table: 'leads', col: 'tenant_id' },
  property: { table: 'properties', col: 'tenant_id' },
  agent: { table: 'users', col: 'tenant_id' },
  user: { table: 'users', col: 'tenant_id' },
  deal: { table: 'deals', col: 'tenant_id' },
  role: { table: 'roles', col: 'tenant_id' },
  project: { table: 'development_projects', col: 'tenant_id' },
  task: { table: 'tasks', col: 'tenant_id' },
  appointment: { table: 'appointments', col: 'tenant_id' },
  maintenance: { table: 'maintenance', col: 'tenant_id' },
  payment: { table: 'payments', col: 'tenant_id' },
  building: { table: 'development_buildings', col: 'tenant_id' },
  phase: { table: 'development_phases', col: 'tenant_id' },
  payment_plan: { table: 'payment_plans', col: 'tenant_id' },
  reservation: { table: 'unit_reservations', col: 'tenant_id' },
  vehicle: { table: 'vehicles', col: 'tenant_id' }
};

/**
 * Verify that a foreign ID belongs to the specified tenant.
 * Rejects missing tenant IDs (unless caller is explicitly super_admin) and rejects NULL tenant rows
 * unless allowGlobalShared is explicitly set.
 *
 * @param {string} entityType - e.g. 'client', 'property', 'lead', 'agent', 'project', etc.
 * @param {number|string} id - the foreign ID
 * @param {number} tenantId - caller's tenant ID
 * @param {object} [options] - optional overrides (status, fieldName, isSuperAdmin, allowGlobalShared)
 */
export async function verifyTenantOwnership(entityType, id, tenantId, options = {}) {
  // If no foreign key was provided, nothing to validate
  if (id === undefined || id === null || id === '') return true;

  // Platform super-admin bypass
  if (options.isSuperAdmin && !tenantId) return true;

  if (!tenantId) {
    const err = new Error('Tenant ID required for ownership validation');
    err.status = 400;
    throw err;
  }

  const mapping = ENTITY_TABLE_MAP[entityType];
  if (!mapping) {
    throw new Error(`Unknown entity type for tenant validation: ${entityType}`);
  }

  const numericId = parseInt(id, 10);
  if (isNaN(numericId)) {
    const err = new Error(`Invalid ${options.fieldName || entityType}_id`);
    err.status = options.status || 400;
    throw err;
  }

  const row = await one(`SELECT id, ${mapping.col} FROM ${mapping.table} WHERE id = $1`, [numericId]);
  if (!row) {
    const err = new Error(`${options.fieldName || entityType} not found`);
    err.status = options.status || 404;
    throw err;
  }

  // Check tenant ownership: NULL tenant_id is NOT treated as universally shared unless allowGlobalShared is set
  const rowTenant = row[mapping.col];
  if (rowTenant === null || rowTenant === undefined) {
    if (!options.allowGlobalShared) {
      const err = new Error(`Forbidden: ${options.fieldName || entityType} does not belong to your organization`);
      err.status = options.status || 403;
      throw err;
    }
  } else if (Number(rowTenant) !== Number(tenantId)) {
    const err = new Error(`Forbidden: ${options.fieldName || entityType} does not belong to your organization`);
    err.status = options.status || 403;
    throw err;
  }

  return true;
}

/**
 * Batch validator for multiple foreign keys in a request body.
 * E.g. validateTenantForeignKeys({
 *   client_id: ['client', body.client_id],
 *   property_id: ['property', body.property_id],
 *   agent_id: ['agent', body.agent_id]
 * }, req.tenantId);
 */
export async function validateTenantForeignKeys(keysMap, tenantId, options = {}) {
  for (const [keyName, [entityType, idValue]] of Object.entries(keysMap)) {
    if (idValue !== undefined && idValue !== null && idValue !== '') {
      await verifyTenantOwnership(entityType, idValue, tenantId, {
        fieldName: keyName,
        status: options.status || 400,
        isSuperAdmin: options.isSuperAdmin || false,
        allowGlobalShared: options.allowGlobalShared || false
      });
    }
  }
}
