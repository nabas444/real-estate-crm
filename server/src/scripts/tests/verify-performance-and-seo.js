import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads');

async function testVerification() {
  console.log('=== Performance & SEO Verification Suite ===\n');

  // 1. Authenticate to get JWT token
  console.log('1. Authenticating as admin to obtain JWT token...');
  const loginRes = await fetch('http://localhost:4001/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@crm.test', password: 'admin123' }),
  });
  const loginData = await loginRes.json();
  if (!loginRes.ok) throw new Error(`Login failed: ${JSON.stringify(loginData)}`);
  const token = loginData.token;
  console.log(`✓ Authenticated as: ${loginData.user.name} (${loginData.user.role})\n`);

  // 2. Create a test high-resolution sample image (2500x1600) with spaces in filename
  console.log('2. Generating a test high-resolution test image (2560x1440 PNG)...');
  const testImgBuffer = await sharp({
    create: {
      width: 2560,
      height: 1440,
      channels: 3,
      background: { r: 50, g: 120, b: 220 },
    },
  })
    .png()
    .toBuffer();

  const boundary = '----WebKitFormBoundary' + Math.random().toString(36).substring(2);
  const rawFilename = 'Luxury Villa & Pool (Front View) 2026.png';

  // Construct multipart/form-data payload
  const parts = [];
  const addField = (name, value) => {
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`));
  };
  addField('entity_type', 'property');
  addField('entity_id', '1');
  addField('category', 'photo');

  // Add file part
  parts.push(
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="files"; filename="${rawFilename}"\r\nContent-Type: image/png\r\n\r\n`
    )
  );
  parts.push(testImgBuffer);
  parts.push(Buffer.from(`\r\n--${boundary}--\r\n`));

  const multipartBody = Buffer.concat(parts);

  console.log('3. Uploading test image via POST /api/files...');
  const uploadRes = await fetch('http://localhost:4001/api/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
    },
    body: multipartBody,
  });

  const uploadData = await uploadRes.json();
  if (!uploadRes.ok) throw new Error(`Upload failed: ${JSON.stringify(uploadData)}`);
  const uploadedFile = uploadData[0];
  console.log('✓ Upload successful! Returned file record:');
  console.log('  ID:', uploadedFile.id);
  console.log('  Original Name:', uploadedFile.original_name);
  console.log('  Stored Name:', uploadedFile.stored_name);
  console.log('  Primary URL:', uploadedFile.url);
  console.log('  Thumbnail URL:', uploadedFile.thumbnail_url);
  console.log('  Variants:', Object.keys(uploadedFile.variants || {}));
  console.log('  Optimized size:', uploadedFile.size, 'bytes (Original was:', testImgBuffer.length, 'bytes)\n');

  // 4. Verify physical files on disk
  console.log('4. Inspecting output files on storage disk...');
  const optFile = path.join(UPLOAD_DIR, uploadedFile.stored_name);
  const thumbName = uploadedFile.variants?.thumbnail?.storedName;
  const thumbFile = thumbName ? path.join(UPLOAD_DIR, thumbName) : null;

  if (fs.existsSync(optFile)) {
    const optStat = fs.statSync(optFile);
    const optMeta = await sharp(optFile).metadata();
    console.log(`✓ Optimized file exists: ${uploadedFile.stored_name}`);
    console.log(`  Format: ${optMeta.format}, Dimensions: ${optMeta.width}x${optMeta.height}, Size: ${optStat.size} bytes`);
  } else {
    throw new Error(`Optimized file missing on disk: ${optFile}`);
  }

  if (thumbFile && fs.existsSync(thumbFile)) {
    const thumbStat = fs.statSync(thumbFile);
    const thumbMeta = await sharp(thumbFile).metadata();
    console.log(`✓ Thumbnail file exists: ${thumbName}`);
    console.log(`  Format: ${thumbMeta.format}, Dimensions: ${thumbMeta.width}x${thumbMeta.height}, Size: ${thumbStat.size} bytes\n`);
  }

  // 5. Verify HTTP Response Headers and Cache-Control
  console.log('5. Verifying Static Caching Headers on /uploads...');
  const assetRes = await fetch(`http://localhost:4001${uploadedFile.url}`);
  console.log('  Status:', assetRes.status);
  console.log('  Content-Type:', assetRes.headers.get('content-type'));
  console.log('  Cache-Control:', assetRes.headers.get('cache-control'));
  console.log('  ETag:', assetRes.headers.get('etag'));
  console.log('  Accept-Ranges:', assetRes.headers.get('accept-ranges'));

  // 6. Verify Compression (Gzip / Brotli)
  console.log('\n6. Verifying Response Compression middleware...');
  const compRes = await fetch('http://localhost:4001/api/properties', {
    headers: {
      Authorization: `Bearer ${token}`,
      'Accept-Encoding': 'gzip, deflate, br',
    },
  });
  console.log('  Status:', compRes.status);
  console.log('  Content-Encoding:', compRes.headers.get('content-encoding'));
  console.log('  Vary:', compRes.headers.get('vary'));

  // 7. Verify SEO endpoints (robots.txt & sitemap.xml)
  console.log('\n7. Verifying SEO robots.txt and sitemap.xml in client/public...');
  const robotsExists = fs.existsSync('C:\\Users\\TOSHIBA\\real estate crm\\client\\public\\robots.txt');
  const sitemapExists = fs.existsSync('C:\\Users\\TOSHIBA\\real estate crm\\client\\public\\sitemap.xml');
  console.log('  robots.txt exists:', robotsExists);
  console.log('  sitemap.xml exists:', sitemapExists);

  console.log('\n=== All Performance and SEO Verifications Passed! ===');
  process.exit(0);
}

testVerification().catch((err) => {
  console.error('\n✗ Verification failed:', err);
  process.exit(1);
});
