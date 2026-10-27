import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

const publicDir = 'C:\\Users\\TOSHIBA\\real estate crm\\client\\public';

async function run() {
  console.log('Optimizing static assets in client/public...');

  // 1. logo.png (1.18 MB) -> resize to max width 240px (display is 38-44px), WebP, AVIF, PNG
  const logoPath = path.join(publicDir, 'logo.png');
  if (fs.existsSync(logoPath)) {
    const buf = await fs.promises.readFile(logoPath);
    await sharp(buf).resize({ width: 240, withoutEnlargement: true }).webp({ quality: 85 }).toFile(path.join(publicDir, 'logo.webp'));
    await sharp(buf).resize({ width: 240, withoutEnlargement: true }).avif({ quality: 80 }).toFile(path.join(publicDir, 'logo.avif'));
    await sharp(buf).resize({ width: 240, withoutEnlargement: true }).png({ compressionLevel: 9, quality: 85 }).toFile(path.join(publicDir, 'logo-opt.png'));
    // Replace original logo.png with the optimized version
    await fs.promises.copyFile(path.join(publicDir, 'logo-opt.png'), logoPath);
    await fs.promises.unlink(path.join(publicDir, 'logo-opt.png')).catch(() => {});
    console.log('✓ logo optimized (WebP, AVIF, PNG)');
  }

  // 2. manage-diagram.png (1.17 MB) -> max width 1200px, WebP, AVIF, PNG
  const manageDiagPath = path.join(publicDir, 'manage-diagram.png');
  if (fs.existsSync(manageDiagPath)) {
    const buf = await fs.promises.readFile(manageDiagPath);
    await sharp(buf).resize({ width: 1200, withoutEnlargement: true }).webp({ quality: 82 }).toFile(path.join(publicDir, 'manage-diagram.webp'));
    await sharp(buf).resize({ width: 1200, withoutEnlargement: true }).avif({ quality: 78 }).toFile(path.join(publicDir, 'manage-diagram.avif'));
    await sharp(buf).resize({ width: 1200, withoutEnlargement: true }).png({ compressionLevel: 9 }).toFile(path.join(publicDir, 'manage-diagram-opt.png'));
    await fs.promises.copyFile(path.join(publicDir, 'manage-diagram-opt.png'), manageDiagPath);
    await fs.promises.unlink(path.join(publicDir, 'manage-diagram-opt.png')).catch(() => {});
    console.log('✓ manage-diagram optimized (WebP, AVIF, PNG)');
  }

  // 3. hero section.png (844 KB) -> rename to hero-section.png, WebP, AVIF
  const heroPath = path.join(publicDir, 'hero section.png');
  if (fs.existsSync(heroPath)) {
    const buf = await fs.promises.readFile(heroPath);
    await sharp(buf).resize({ width: 1600, withoutEnlargement: true }).webp({ quality: 82 }).toFile(path.join(publicDir, 'hero-section.webp'));
    await sharp(buf).resize({ width: 1600, withoutEnlargement: true }).avif({ quality: 78 }).toFile(path.join(publicDir, 'hero-section.avif'));
    await sharp(buf).resize({ width: 1600, withoutEnlargement: true }).png({ compressionLevel: 9 }).toFile(path.join(publicDir, 'hero-section.png'));
    console.log('✓ hero-section created (WebP, AVIF, PNG)');
  }

  // 4. manage section.png (2.06 MB) -> rename to manage-section.png, WebP, AVIF
  const manageSecPath = path.join(publicDir, 'manage section.png');
  if (fs.existsSync(manageSecPath)) {
    const buf = await fs.promises.readFile(manageSecPath);
    await sharp(buf).resize({ width: 1600, withoutEnlargement: true }).webp({ quality: 82 }).toFile(path.join(publicDir, 'manage-section.webp'));
    await sharp(buf).resize({ width: 1600, withoutEnlargement: true }).avif({ quality: 78 }).toFile(path.join(publicDir, 'manage-section.avif'));
    await sharp(buf).resize({ width: 1600, withoutEnlargement: true }).png({ compressionLevel: 9 }).toFile(path.join(publicDir, 'manage-section.png'));
    console.log('✓ manage-section created (WebP, AVIF, PNG)');
  }

  // 5. hero-building-bg.png & "her section background building image.png"
  const bgPath = path.join(publicDir, 'hero-building-bg.png');
  if (fs.existsSync(bgPath)) {
    const buf = await fs.promises.readFile(bgPath);
    await sharp(buf).resize({ width: 1920, withoutEnlargement: true }).webp({ quality: 80 }).toFile(path.join(publicDir, 'hero-building-bg.webp'));
    await sharp(buf).resize({ width: 1920, withoutEnlargement: true }).avif({ quality: 75 }).toFile(path.join(publicDir, 'hero-building-bg.avif'));
    console.log('✓ hero-building-bg created (WebP, AVIF)');
  }

  console.log('All static assets optimized successfully!');
}

run().catch(console.error);
