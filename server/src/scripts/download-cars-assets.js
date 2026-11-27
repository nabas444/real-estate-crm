import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const targetDir = path.resolve(__dirname, '../../../client/public/cars');

const targets = {
  'office-main.jpg': '1559416523-140ddc3d238c',
  'car-nissan-skyline.jpg': '1544829099-b9a0c07fad1a',
  'car-honda-rz.jpg': '1542362567-b07e54358753',
  'car-mercedes-gtr.jpg': '1618843479313-40f8afb4b4d8',
  'car-hyundai-z5.jpg': '1568605117036-5fe5e7bab0b7',
  'car-audi-r8.jpg': '1617814076367-b759c7d7e738',
  'car-bugatti-gtr.jpg': '1525609004556-c46c7d6cf023',
  'car-jaguar-gtr.jpg': '1503376780353-7e6692767b70',
  'car-toyota-lc.jpg': '1519641471654-76ce0107ad1b',
  'car-ferrari.jpg': '1549399542-7e3f8b79c341',
  'car-chevrolet.jpg': '1552519507-da3b142c6e3d',
  'detail-photo-1.jpg': '1618843479313-40f8afb4b4d8',
  'detail-photo-2.jpg': '1542362567-b07e54358753',
  'detail-photo-3.jpg': '1508974239320-0a029497e820',
  'detail-photo-4.jpg': '1605559424843-9e4c228bf1c2',
  'gallery-1.jpg': '1533473359331-0135ef1b58bf',
  'gallery-2.jpg': '1503376780353-7e6692767b70',
  'gallery-3.jpg': '1542362567-b07e54358753',
  'gallery-4.jpg': '1549399542-7e3f8b79c341',
  'gallery-5.jpg': '1553440569-bcc63803a83d',
  'gallery-6.jpg': '1519641471654-76ce0107ad1b',
  'gallery-7.jpg': '1544829099-b9a0c07fad1a',
  'gallery-8.jpg': '1552519507-da3b142c6e3d',
  'gallery-9.jpg': '1617814076367-b759c7d7e738',
  'driver-roberto.jpg': '1500648767791-00dcc994a43e',
  'driver-luis.jpg': '1507003211169-0a1dd7228f2d',
  'driver-daniel.jpg': '1472099645785-5658abf4ff4e',
  'customer-maria.jpg': '1534528741775-53994a69daeb',
  'insta-1.jpg': '1503376780353-7e6692767b70',
  'insta-2.jpg': '1544829099-b9a0c07fad1a',
  'insta-3.jpg': '1552519507-da3b142c6e3d',
  'insta-4.jpg': '1618843479313-40f8afb4b4d8',
  'insta-5.jpg': '1525609004556-c46c7d6cf023',
  'insta-6.jpg': '1617814076367-b759c7d7e738',
  'blog-1.jpg': '1563720223185-11003d516935',
  'blog-2.jpg': '1618843479313-40f8afb4b4d8',
  'blog-3.jpg': '1519641471654-76ce0107ad1b',
};

async function fetchWithTimeout(url, ms = 6000) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), ms);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { 'User-Agent': 'Mozilla/5.0' } });
    clearTimeout(id);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  } catch (e) {
    clearTimeout(id);
    throw e;
  }
}

async function run() {
  const defaultFallback = path.join(targetDir, 'car-vw-gtr.jpg');
  const fallbackBuf = fs.existsSync(defaultFallback) ? fs.readFileSync(defaultFallback) : null;

  for (const [name, id] of Object.entries(targets)) {
    const dest = path.join(targetDir, name);
    if (fs.existsSync(dest) && fs.statSync(dest).size > 2000) {
      console.log(`[EXISTS] ${name}`);
      continue;
    }

    const url = `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=800&q=75`;
    try {
      const buf = await fetchWithTimeout(url, 6000);
      fs.writeFileSync(dest, buf);
      console.log(`[DOWNLOADED] ${name} (${Math.round(buf.length / 1024)} KB)`);
    } catch (err) {
      console.warn(`[FALLBACK] ${name} failed (${err.message}), using fallback asset`);
      if (fallbackBuf) fs.writeFileSync(dest, fallbackBuf);
    }
  }

  console.log('Finished populating all automotive images!');
}

run();
