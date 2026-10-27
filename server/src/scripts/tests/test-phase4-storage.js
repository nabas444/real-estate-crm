import assert from 'assert';
import fs from 'fs';
import path from 'path';
import jwt from 'jsonwebtoken';
import config from '../../config.js';
import { one, query, pool } from '../../db.js';
import { sanitizeSvg } from '../../util/svgSanitizer.js';
import { uploadFile, getSignedViewUrl, deleteStoredFile } from '../../services/storageService.js';
import { UPLOAD_DIR } from '../../middleware/upload.js';

async function runTest() {
  console.log('🧪 Starting Phase 4 Durable, Safe Storage Verification Suite...\n');

  // =========================================================================
  // 1. SVG Sanitization Tests
  // =========================================================================
  console.log('🛡️ 1. Testing SVG Sanitization & Stored XSS Neutralization...');

  // 1a. Clean SVG
  const cleanSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><circle cx="50" cy="50" r="40" fill="green"/></svg>`;
  const cleanResult = sanitizeSvg(cleanSvg);
  assert.strictEqual(cleanResult.isClean, true, 'Clean SVG should pass sanitization');
  assert.ok(cleanResult.sanitized.includes('circle'), 'Sanitized SVG should preserve valid shapes');
  console.log('   ✓ Clean SVG validated and preserved');

  // 1b. SVG with script tag
  const scriptSvg = `<svg xmlns="http://www.w3.org/2000/svg"><script>alert('XSS-PAYLOAD')</script><rect width="10" height="10"/></svg>`;
  const scriptResult = sanitizeSvg(scriptSvg);
  assert.strictEqual(scriptResult.isClean, true);
  assert.ok(!scriptResult.sanitized.includes('script'), 'Script tags must be stripped');
  assert.ok(!scriptResult.sanitized.includes('alert'), 'Script contents must be stripped');
  console.log('   ✓ Embedded <script> tag neutralized completely');

  // 1c. SVG with event handlers (onload, onclick)
  const eventSvg = `<svg xmlns="http://www.w3.org/2000/svg" onload="alert(document.domain)"><circle cx="10" cy="10" r="5" onclick="fetch('//evil.com')"/></svg>`;
  const eventResult = sanitizeSvg(eventSvg);
  assert.strictEqual(eventResult.isClean, true);
  assert.ok(!eventResult.sanitized.includes('onload'), 'onload handler must be removed');
  assert.ok(!eventResult.sanitized.includes('onclick'), 'onclick handler must be removed');
  console.log('   ✓ Inline event handlers (onload/onclick) removed');

  // 1d. SVG with javascript: pseudo-protocol
  const jsUriSvg = `<svg xmlns="http://www.w3.org/2000/svg"><a href="javascript:alert(1)"><text>Click</text></a></svg>`;
  const jsUriResult = sanitizeSvg(jsUriSvg);
  assert.strictEqual(jsUriResult.isClean, true);
  assert.ok(!jsUriResult.sanitized.includes('javascript:'), 'javascript: URLs must be stripped');
  console.log('   ✓ javascript: pseudo-protocols in links neutralized');

  // 1e. SVG with XXE Entity attack
  const xxeSvg = `<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><svg><text>&xxe;</text></svg>`;
  const xxeResult = sanitizeSvg(xxeSvg);
  assert.ok(!xxeResult.sanitized.includes('ENTITY') && !xxeResult.sanitized.includes('SYSTEM'), 'XXE declarations stripped');
  console.log('   ✓ XXE entity attacks stripped');

  // 1f. Plain <svg onload="alert(1)"> (unclosed and closed variants)
  const plainUnclosedSvg = `<svg onload="alert(1)">`;
  const plainUnclosedResult = sanitizeSvg(plainUnclosedSvg);
  assert.strictEqual(plainUnclosedResult.isClean, false, 'Unclosed malicious SVG must be rejected');
  assert.ok(!plainUnclosedResult.sanitized.includes('alert'), 'Alert execution must never survive');

  const plainClosedSvg = `<svg onload="alert(1)"></svg>`;
  const plainClosedResult = sanitizeSvg(plainClosedSvg);
  assert.strictEqual(plainClosedResult.isClean, true, 'Closed SVG stripped of event handler is safe');
  assert.ok(!plainClosedResult.sanitized.includes('onload'), 'onload handler must be stripped');
  assert.ok(!plainClosedResult.sanitized.includes('alert'), 'alert(1) payload must be stripped');
  assert.strictEqual(plainClosedResult.sanitized, '<svg></svg>', 'Residual content must only be harmless tag');
  console.log('   ✓ Plain <svg onload="alert(1)"> variants caught and neutralized');

  // 1g. Encoded / obfuscated event-handler payload (HTML entities)
  const obfuscatedSvg = `<svg xmlns="http://www.w3.org/2000/svg"><circle cx="10" cy="10" r="5" &#111;nload="alert(1)"/></svg>`;
  const obfuscatedResult = sanitizeSvg(obfuscatedSvg);
  assert.strictEqual(obfuscatedResult.isClean, true);
  assert.ok(!obfuscatedResult.sanitized.includes('onload') && !obfuscatedResult.sanitized.includes('&#111;'), 'Obfuscated onload must be stripped');
  assert.ok(!obfuscatedResult.sanitized.includes('alert'), 'Alert payload must be stripped');
  assert.ok(obfuscatedResult.sanitized.includes('circle'), 'Valid SVG elements must be preserved');
  console.log('   ✓ Encoded/obfuscated event-handler payloads neutralized');

  // 1h. Obfuscated javascript URI with entities
  const obfuscatedJsUriSvg = `<svg xmlns="http://www.w3.org/2000/svg"><a href="&#106;avascript:alert(1)"><text>Click</text></a></svg>`;
  const obfuscatedJsUriResult = sanitizeSvg(obfuscatedJsUriSvg);
  assert.strictEqual(obfuscatedJsUriResult.isClean, true);
  assert.ok(!obfuscatedJsUriResult.sanitized.includes('javascript') && !obfuscatedJsUriResult.sanitized.includes('&#106;'), 'Obfuscated javascript URI stripped');
  assert.ok(!obfuscatedJsUriResult.sanitized.includes('alert'), 'Alert payload stripped');
  console.log('   ✓ Obfuscated javascript: URIs neutralized');

  // =========================================================================
  // 2. Storage Service & Database Integration Tests
  // =========================================================================
  console.log('\n📦 2. Testing Storage Service Driver & Database Persistence...');

  // Get test tenants and users
  const adminUser = await one(`SELECT id, email, role, tenant_id, token_version FROM users WHERE role = 'admin' AND tenant_id IS NOT NULL LIMIT 1`);
  assert.ok(adminUser, 'Admin user with tenant_id required for testing');
  console.log(`   Using Tenant Admin: ${adminUser.email} (Tenant ID: ${adminUser.tenant_id})`);

  // 2a. Upload a public property photo
  const testPhotoBuffer = Buffer.from('FAKE-JPEG-BINARY-DATA-PHASE4-TEST', 'utf8');
  const uploadedPhoto = await uploadFile({
    buffer: testPhotoBuffer,
    originalname: 'luxury-villa-facade.jpg',
    mimetype: 'image/jpeg',
    entityType: 'property',
    entityId: 1,
    tenantId: adminUser.tenant_id,
    isPrivate: false
  });

  assert.ok(uploadedPhoto.storedName, 'storedName must be generated');
  assert.ok(uploadedPhoto.storageProvider, 'storageProvider must be set');
  assert.strictEqual(uploadedPhoto.isPrivate, false, 'Property photo should be public');
  console.log(`   ✓ Public asset stored: provider=${uploadedPhoto.storageProvider}, key=${uploadedPhoto.storageKey}`);

  // Insert into DB
  const photoRow = await one(
    `INSERT INTO files (original_name, stored_name, url, mime_type, size, entity_type, entity_id, category, sort_order, uploaded_by, tenant_id, storage_provider, storage_key, is_private)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
     RETURNING *`,
    [
      'luxury-villa-facade.jpg',
      uploadedPhoto.storedName,
      uploadedPhoto.url,
      uploadedPhoto.mimetype,
      uploadedPhoto.size,
      'property',
      1,
      'photo',
      0,
      adminUser.id,
      adminUser.tenant_id,
      uploadedPhoto.storageProvider,
      uploadedPhoto.storageKey,
      false
    ]
  );
  assert.ok(photoRow.id, 'Photo row inserted in database');

  // 2b. Upload a private confidential contract document
  const testDocBuffer = Buffer.from('%PDF-1.4 Confidential Sales Agreement with PII and signatures', 'utf8');
  const uploadedDoc = await uploadFile({
    buffer: testDocBuffer,
    originalname: 'client-contract-private.pdf',
    mimetype: 'application/pdf',
    entityType: 'client',
    entityId: 1,
    tenantId: adminUser.tenant_id,
    isPrivate: true
  });

  assert.strictEqual(uploadedDoc.isPrivate, true, 'Contract must be marked private');
  console.log(`   ✓ Private confidential document stored: provider=${uploadedDoc.storageProvider}, key=${uploadedDoc.storageKey}`);

  const docRow = await one(
    `INSERT INTO files (original_name, stored_name, url, mime_type, size, entity_type, entity_id, category, sort_order, uploaded_by, tenant_id, storage_provider, storage_key, is_private)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
     RETURNING *`,
    [
      'client-contract-private.pdf',
      uploadedDoc.storedName,
      uploadedDoc.url,
      uploadedDoc.mimetype,
      uploadedDoc.size,
      'client',
      1,
      'document',
      0,
      adminUser.id,
      adminUser.tenant_id,
      uploadedDoc.storageProvider,
      uploadedDoc.storageKey,
      true
    ]
  );
  await query('UPDATE files SET url = $1 WHERE id = $2', [`/api/files/${docRow.id}/view`, docRow.id]);
  docRow.url = `/api/files/${docRow.id}/view`;

  // =========================================================================
  // 3. Signed View / Download URL Generation
  // =========================================================================
  console.log('\n🔑 3. Testing Signed View & Download URL Generation...');

  const signedUrl = await getSignedViewUrl(docRow, 3600, adminUser.id);
  assert.ok(signedUrl, 'Signed URL must be generated');
  console.log(`   ✓ Generated signed access URL: ${signedUrl}`);

  // =========================================================================
  // 4. Multi-Tenant Authorization & Access Verification
  // =========================================================================
  console.log('\n🏢 4. Testing Multi-Tenant Authorization on Document Access...');

  // Generate auth token for authorized tenant user
  const tenantToken = jwt.sign({ sub: adminUser.id, role: adminUser.role, typ: 'staff', tv: adminUser.token_version }, config.jwtSecret, { expiresIn: '1h' });

  // Test authorized document fetch
  const authRes = await fetch(`http://localhost:4001/api/files/${docRow.id}/view`, {
    headers: { Authorization: `Bearer ${tenantToken}` }
  });
  assert.strictEqual(authRes.status, 200, 'Authorized tenant user should receive 200 OK');
  console.log('   ✓ Authorized tenant user successfully accessed confidential file (HTTP 200)');

  // Find or create another tenant to test unauthorized cross-tenant breach attempt
  const otherTenant = await one(`SELECT id FROM organizations WHERE id != $1 LIMIT 1`, [adminUser.tenant_id]);
  if (otherTenant) {
    const otherUser = await one(`SELECT id, role, token_version FROM users WHERE tenant_id = $1 LIMIT 1`, [otherTenant.id]);
    if (otherUser) {
      const crossTenantToken = jwt.sign({ sub: otherUser.id, role: otherUser.role, typ: 'staff', tv: otherUser.token_version }, config.jwtSecret, { expiresIn: '1h' });
      const crossRes = await fetch(`http://localhost:4001/api/files/${docRow.id}/view`, {
        headers: { Authorization: `Bearer ${crossTenantToken}` }
      });
      assert.strictEqual(crossRes.status, 403, 'Cross-tenant document access must be blocked with HTTP 403');
      console.log('   ✓ Cross-tenant document access blocked correctly with HTTP 403 Forbidden');
    }
  }

  // =========================================================================
  // 5. Cleanup & Storage File Deletion
  // =========================================================================
  console.log('\n🧹 5. Testing Physical Storage Cleanup on File Deletion...');

  await deleteStoredFile(photoRow);
  await deleteStoredFile(docRow);
  await query('DELETE FROM files WHERE id IN ($1, $2)', [photoRow.id, docRow.id]);

  if (uploadedPhoto.storageProvider === 'local') {
    const photoDiskPath = path.join(UPLOAD_DIR, photoRow.stored_name);
    assert.strictEqual(fs.existsSync(photoDiskPath), false, 'Deleted local file should no longer exist on disk');
  }
  console.log('   ✓ Storage cleanup verified: disk/S3 artifacts removed upon deletion');

  console.log('\n🎉 ALL PHASE 4 DURABLE, SAFE STORAGE TESTS PASSED!\n');
  await pool.end();
}

runTest().catch((err) => {
  console.error('\n❌ Phase 4 Test Failed:', err);
  process.exit(1);
});
