import jwt from 'jsonwebtoken';
import config from '../../config.js';
import { one } from '../../db.js';

async function main() {
  console.log('Testing Super Admin Invoice Creation & Management Flow...');

  // 1. Get Super Admin user
  const superAdmin = await one("SELECT id, email, role, token_version FROM users WHERE role = 'super_admin' LIMIT 1");
  if (!superAdmin) {
    throw new Error('Super Admin user not found in database');
  }

  const superToken = jwt.sign(
    {
      sub: superAdmin.id,
      role: superAdmin.role,
      tenant_id: null,
      is_super_admin: true,
      tv: superAdmin.token_version,
      typ: 'staff'
    },
    config.jwtSecret,
    { expiresIn: '1h' }
  );

  const headers = {
    'Authorization': `Bearer ${superToken}`,
    'Content-Type': 'application/json'
  };

  const baseUrl = `http://localhost:${config.port}/api/platform`;

  // 2. Fetch target tenant
  const tenant = await one("SELECT id, name, slug FROM organizations LIMIT 1");
  if (!tenant) {
    throw new Error('No tenant organization found');
  }
  console.log(`Target Tenant: ${tenant.name} (ID: ${tenant.id})`);

  // 3. Test POST /api/platform/invoices (The exact payload sent by PlatformInvoices.jsx)
  const createPayload = {
    tenant_id: tenant.id,
    amount: 349.50,
    currency: 'USD',
    period_start: '2026-10-01',
    period_end: '2026-10-31',
    due_date: '2026-10-25',
    status: 'unpaid',
    notes: 'Q4 Enterprise SaaS Subscription License fee with discount',
    line_items: [
      { description: 'Enterprise Plan - Monthly Seat Fee', amount: 299.50 },
      { description: 'Dedicated IP & SSL Addon', amount: 50.00 }
    ]
  };

  console.log('Sending POST /api/platform/invoices...');
  const createRes = await fetch(`${baseUrl}/invoices`, {
    method: 'POST',
    headers,
    body: JSON.stringify(createPayload)
  });

  const createdInvoice = await createRes.json();
  if (createRes.status !== 201) {
    console.error('Invoice creation failed with status', createRes.status, createdInvoice);
    throw new Error(`Failed to create invoice: ${JSON.stringify(createdInvoice)}`);
  }

  console.log('✅ Created Invoice successfully:');
  console.log({
    id: createdInvoice.id,
    invoice_number: createdInvoice.invoice_number,
    tenant_id: createdInvoice.tenant_id,
    amount: createdInvoice.amount,
    currency: createdInvoice.currency,
    status: createdInvoice.status,
    due_date: createdInvoice.due_date,
    period_start: createdInvoice.period_start,
    period_end: createdInvoice.period_end,
    notes: createdInvoice.notes
  });

  if (createdInvoice.currency !== 'USD') {
    throw new Error(`Expected currency 'USD', got '${createdInvoice.currency}'`);
  }
  if (createdInvoice.status !== 'unpaid') {
    throw new Error(`Expected status 'unpaid', got '${createdInvoice.status}'`);
  }

  // 4. Test GET /api/platform/invoices
  console.log('Testing GET /api/platform/invoices...');
  const listRes = await fetch(`${baseUrl}/invoices`, { headers });
  const invoicesList = await listRes.json();

  if (listRes.status !== 200 || !Array.isArray(invoicesList)) {
    throw new Error(`Failed to list invoices: ${JSON.stringify(invoicesList)}`);
  }

  const found = invoicesList.find(i => i.id === createdInvoice.id);
  if (!found) {
    throw new Error(`Created invoice ${createdInvoice.id} not found in listing`);
  }
  console.log(`✅ Verified invoice in platform listing. Organization name: "${found.organization_name}", Agency name: "${found.agency_name}"`);

  // 5. Test PUT /api/platform/invoices/:id/status (Mark as paid)
  console.log(`Testing PUT /api/platform/invoices/${createdInvoice.id}/status (Settling invoice)...`);
  const payRes = await fetch(`${baseUrl}/invoices/${createdInvoice.id}/status`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({
      status: 'paid',
      payment_method: 'Credit Card (Stripe)',
      notes: 'Paid via Stripe Charge ch_1N23test'
    })
  });

  const paidInvoice = await payRes.json();
  if (payRes.status !== 200 || paidInvoice.status !== 'paid') {
    throw new Error(`Failed to update status to paid: ${JSON.stringify(paidInvoice)}`);
  }

  console.log('✅ Invoice settled successfully:');
  console.log({
    id: paidInvoice.id,
    status: paidInvoice.status,
    paid_at: paidInvoice.paid_at,
    payment_method: paidInvoice.payment_method,
    notes: paidInvoice.notes
  });

  console.log('\n🎉 ALL INVOICE FEATURE CHECKS PASSED 100%!');
  process.exit(0);
}

main().catch(err => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
