import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

async function generateFavicons() {
  const logoPath = path.resolve('../client/public/logo.png');
  const publicDir = path.resolve('../client/public');

  if (!fs.existsSync(logoPath)) {
    throw new Error(`Logo file not found at ${logoPath}`);
  }

  console.log('Reading main logo:', logoPath);
  const logoBuffer = fs.readFileSync(logoPath);

  // 1. Generate favicon-16x16.png
  await sharp(logoBuffer)
    .resize(16, 16, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toFile(path.join(publicDir, 'favicon-16x16.png'));
  console.log('✓ Created favicon-16x16.png');

  // 2. Generate favicon-32x32.png
  await sharp(logoBuffer)
    .resize(32, 32, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toFile(path.join(publicDir, 'favicon-32x32.png'));
  console.log('✓ Created favicon-32x32.png');

  // 3. Generate favicon-48x48.png
  await sharp(logoBuffer)
    .resize(48, 48, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toFile(path.join(publicDir, 'favicon-48x48.png'));
  console.log('✓ Created favicon-48x48.png');

  // 4. Generate apple-touch-icon.png (180x180)
  await sharp(logoBuffer)
    .resize(180, 180, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toFile(path.join(publicDir, 'apple-touch-icon.png'));
  console.log('✓ Created apple-touch-icon.png');

  // 5. Generate favicon.ico (copy 32x32 PNG to favicon.ico or generate ICO header)
  const icoBuffer = await sharp(logoBuffer)
    .resize(32, 32, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
  fs.writeFileSync(path.join(publicDir, 'favicon.ico'), icoBuffer);
  console.log('✓ Created favicon.ico');

  // 6. Generate favicon.svg with embedded base64 data URI of the crisp 240x240 logo
  const base64Png = logoBuffer.toString('base64');
  const svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="100%" height="100%">
  <image width="240" height="240" href="data:image/png;base64,${base64Png}"/>
</svg>
`;
  fs.writeFileSync(path.join(publicDir, 'favicon.svg'), svgContent, 'utf-8');
  console.log('✓ Updated favicon.svg to embed main logo');

  console.log('\n🎉 All favicon variants generated successfully!');
}

generateFavicons()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Error generating favicons:', err);
    process.exit(1);
  });
