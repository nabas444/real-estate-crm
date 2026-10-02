import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import multer from 'multer';
import config from '../config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads');
export const PRIVATE_UPLOAD_DIR = path.join(__dirname, '..', '..', 'private_uploads');

// Ensure the public and private uploads directories exist at startup.
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
fs.mkdirSync(PRIVATE_UPLOAD_DIR, { recursive: true });

// Multer memory storage — files are streamed/processed into S3 or durable local storage via storageService
const storage = multer.memoryStorage();

const ALLOWED = /jpeg|jpg|png|gif|webp|avif|svg|pdf|doc|docx|xls|xlsx|ppt|pptx|txt|csv|mp4|webm|mov/;

function fileFilter(req, file, cb) {
  const ext = path.extname(file.originalname).toLowerCase().replace('.', '');
  if (ALLOWED.test(ext)) return cb(null, true);
  cb(new Error(`File type ".${ext}" is not allowed`));
}

/** Multer instance — supports single and multiple file uploads. */
export const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: config.maxUploadMb * 1024 * 1024 },
});

/** Build the public URL a stored file is served from. */
export function fileUrl(storedName) {
  return `/uploads/${storedName}`;
}
