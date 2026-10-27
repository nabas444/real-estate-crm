import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { many } from '../../db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const uploadDir = path.resolve(__dirname, '../../uploads');
const privateUploadDir = path.resolve(uploadDir, 'private');

export async function runPrivateFilesSegregation() {
  try {
    if (!fs.existsSync(privateUploadDir)) {
      fs.mkdirSync(privateUploadDir, { recursive: true });
    }
    const rows = await many('SELECT stored_name FROM files WHERE is_private = true');
    for (const r of rows) {
      const publicPath = path.join(uploadDir, r.stored_name);
      const privatePath = path.join(privateUploadDir, r.stored_name);
      if (fs.existsSync(publicPath) && !fs.existsSync(privatePath)) {
        fs.renameSync(publicPath, privatePath);
      }
    }
  } catch (err) {
    console.error('File segregation warning:', err.message);
  }
}
