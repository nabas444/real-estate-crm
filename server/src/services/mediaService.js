import fs from 'fs';
import path from 'path';
import os from 'os';
import sharp from 'sharp';
import ffmpeg from 'fluent-ffmpeg';
import ffmpegInstaller from '@ffmpeg-installer/ffmpeg';
import { logger } from '../util/logger.js';

// Configure ffmpeg binary path
ffmpeg.setFfmpegPath(ffmpegInstaller.path);

/**
 * Thoroughly sanitize a filename removing spaces, special characters, and path separators.
 * Example: "My Property (Hero & Front) 2026.PNG" -> "my-property-hero-front-2026.png"
 */
export function sanitizeFilename(filename) {
  if (!filename) return `file-${Date.now()}`;
  const ext = path.extname(filename).toLowerCase();
  const base = path.basename(filename, ext);

  const cleanBase = base
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '') // remove diacritics
    .replace(/[^a-z0-9]+/g, '-') // replace non-alphanumeric with hyphens
    .replace(/^-+|-+$/g, '') // strip leading/trailing hyphens
    .slice(0, 50);

  const cleanExt = ext.replace(/[^a-z0-9.]/gi, '');
  return `${cleanBase || 'file'}${cleanExt}`;
}

/**
 * Check if mimetype corresponds to an image format that sharp can process
 */
export function isProcessableImage(mimetype, originalname = '') {
  const m = (mimetype || '').toLowerCase();
  const ext = path.extname(originalname).toLowerCase();
  const validMimes = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/tiff', 'image/gif'];
  const validExts = ['.jpg', '.jpeg', '.png', '.webp', '.avif', '.tiff', '.gif'];
  return validMimes.includes(m) || validExts.includes(ext);
}

/**
 * Check if mimetype corresponds to a video format
 */
export function isVideo(mimetype, originalname = '') {
  const m = (mimetype || '').toLowerCase();
  const ext = path.extname(originalname).toLowerCase();
  const validExts = ['.mp4', '.mov', '.webm', '.avi', '.mkv', '.m4v'];
  return m.startsWith('video/') || validExts.includes(ext);
}

const SHARP_SAFETY_OPTS = {
  failOnError: false,
  limitInputPixels: 40_000_000 // 40 MP threshold defends against decompression bombs (P1-10)
};

/**
 * Server-side MIME & Magic-byte sniffing to prevent extension spoofing and executable uploads (P1-10)
 */
export function validateMagicBytes(buffer, filename = '') {
  if (!buffer || buffer.length < 4) return true;
  const ext = path.extname(filename).toLowerCase();

  // Block binary executables (PE, ELF, Mach-O)
  const isPE = buffer[0] === 0x4d && buffer[1] === 0x5a; // 'MZ'
  const isELF = buffer[0] === 0x7f && buffer[1] === 0x45 && buffer[2] === 0x4c && buffer[3] === 0x46; // '\x7fELF'
  if (isPE || isELF) {
    const err = new Error('Security rejection: Binary executable payloads are strictly prohibited.');
    err.status = 400;
    throw err;
  }

  if (['.jpg', '.jpeg'].includes(ext)) {
    const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    if (!isJpeg) {
      const err = new Error('Security validation failed: File signature does not match JPEG format.');
      err.status = 400;
      throw err;
    }
  } else if (ext === '.png') {
    const isPng = buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
    if (!isPng) {
      const err = new Error('Security validation failed: File signature does not match PNG format.');
      err.status = 400;
      throw err;
    }
  } else if (ext === '.gif') {
    const isGif = buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x38;
    if (!isGif) {
      const err = new Error('Security validation failed: File signature does not match GIF format.');
      err.status = 400;
      throw err;
    }
  } else if (ext === '.pdf') {
    const isPdf = buffer.slice(0, 5).toString('ascii') === '%PDF-';
    if (!isPdf) {
      const err = new Error('Security validation failed: File signature does not match PDF format.');
      err.status = 400;
      throw err;
    }
  }

  return true;
}

/**
 * Process uploaded image using sharp:
 * Generates:
 * 1. Optimized WebP & AVIF (max 1920x1080, quality 82)
 * 2. Thumbnail WebP & AVIF (max 400x300, quality 80)
 * 3. Preserves original buffer as fallback
 */
export async function processImageVariants(buffer, originalname) {
  try {
    const pipeline = sharp(buffer, SHARP_SAFETY_OPTS);
    const metadata = await pipeline.metadata();

    const originalWidth = metadata.width || 1920;
    const originalHeight = metadata.height || 1080;

    // 1. Optimized WebP (Max 1920px, preserving aspect ratio)
    const optimizedWebpBuffer = await sharp(buffer, SHARP_SAFETY_OPTS)
      .rotate() // auto-orient from EXIF
      .resize({
        width: 1920,
        height: 1080,
        fit: 'inside',
        withoutEnlargement: true
      })
      .webp({ quality: 82, effort: 4 })
      .toBuffer();

    const optimizedMeta = await sharp(optimizedWebpBuffer, SHARP_SAFETY_OPTS).metadata();

    // 2. Thumbnail WebP (400px wide, ideal for cards and list views)
    const thumbnailWebpBuffer = await sharp(buffer, SHARP_SAFETY_OPTS)
      .rotate()
      .resize({
        width: 400,
        height: 300,
        fit: 'inside',
        withoutEnlargement: true
      })
      .webp({ quality: 80, effort: 3 })
      .toBuffer();

    const thumbnailMeta = await sharp(thumbnailWebpBuffer, SHARP_SAFETY_OPTS).metadata();

    // 3. Optimized AVIF (Next-gen modern format with superior compression)
    let optimizedAvifBuffer = null;
    let thumbnailAvifBuffer = null;
    try {
      optimizedAvifBuffer = await sharp(buffer, SHARP_SAFETY_OPTS)
        .rotate()
        .resize({ width: 1920, height: 1080, fit: 'inside', withoutEnlargement: true })
        .avif({ quality: 75, effort: 3 })
        .toBuffer();

      thumbnailAvifBuffer = await sharp(buffer, SHARP_SAFETY_OPTS)
        .rotate()
        .resize({ width: 400, height: 300, fit: 'inside', withoutEnlargement: true })
        .avif({ quality: 75, effort: 2 })
        .toBuffer();
    } catch (avifErr) {
      logger.warn('AVIF encoding skipped:', avifErr.message);
    }

    return {
      original: {
        buffer,
        width: originalWidth,
        height: originalHeight,
        size: buffer.length,
        mime_type: metadata.format ? `image/${metadata.format}` : 'image/jpeg',
        extension: path.extname(originalname) || '.jpg'
      },
      optimized: {
        buffer: optimizedWebpBuffer,
        width: optimizedMeta.width,
        height: optimizedMeta.height,
        size: optimizedWebpBuffer.length,
        mime_type: 'image/webp',
        extension: '.webp'
      },
      thumbnail: {
        buffer: thumbnailWebpBuffer,
        width: thumbnailMeta.width,
        height: thumbnailMeta.height,
        size: thumbnailWebpBuffer.length,
        mime_type: 'image/webp',
        extension: '.webp'
      },
      avif: optimizedAvifBuffer ? {
        buffer: optimizedAvifBuffer,
        size: optimizedAvifBuffer.length,
        mime_type: 'image/avif',
        extension: '.avif'
      } : null,
      thumbnailAvif: thumbnailAvifBuffer ? {
        buffer: thumbnailAvifBuffer,
        size: thumbnailAvifBuffer.length,
        mime_type: 'image/avif',
        extension: '.avif'
      } : null
    };
  } catch (err) {
    logger.error('Failed to process image variants with sharp:', err);
    throw err;
  }
}

/**
 * Transcode video to web-ready MP4 (H.264/AAC with +faststart) and extract poster image
 */
export async function transcodeVideo(inputBuffer, originalname) {
  const tempDir = os.tmpdir();
  const uniquePrefix = `video-${Date.now()}-${Math.round(Math.random() * 1e6)}`;
  const inputExt = path.extname(originalname) || '.mp4';
  const inputPath = path.join(tempDir, `${uniquePrefix}-input${inputExt}`);
  const outputPath = path.join(tempDir, `${uniquePrefix}-transcoded.mp4`);
  const posterRawPath = path.join(tempDir, `${uniquePrefix}-poster.png`);

  try {
    // Write buffer to temp file for ffmpeg processing
    await fs.promises.writeFile(inputPath, inputBuffer);

    // 1. Transcode video with fluent-ffmpeg (with 60s processing timeout, P1-10)
    await new Promise((resolve, reject) => {
      ffmpeg(inputPath)
        .timeout(60)
        .videoCodec('libx264')
        .audioCodec('aac')
        .audioBitrate('128k')
        .outputOptions([
          '-preset fast',
          '-crf 24',
          '-pix_fmt yuv420p',
          '-movflags +faststart', // Essential for web streaming
          "-vf scale='min(1920,iw)':-2" // Max 1080p, even dimensions
        ])
        .toFormat('mp4')
        .on('start', (cmd) => {
          logger.info(`Starting video transcoding: ${originalname}`);
        })
        .on('end', () => {
          logger.info(`Video transcoding completed: ${originalname}`);
          resolve();
        })
        .on('error', (err) => {
          logger.error(`Video transcoding failed: ${err.message}`);
          reject(err);
        })
        .save(outputPath);
    });

    // 2. Extract poster frame at 1s (or 0s)
    await new Promise((resolve, reject) => {
      ffmpeg(inputPath)
        .seekInput(1)
        .frames(1)
        .output(posterRawPath)
        .on('end', resolve)
        .on('error', () => {
          // If seeking to 1s fails (e.g. video < 1s), extract first frame
          ffmpeg(inputPath)
            .frames(1)
            .output(posterRawPath)
            .on('end', resolve)
            .on('error', reject)
            .run();
        })
        .run();
    });

    const transcodedBuffer = await fs.promises.readFile(outputPath);
    const posterRawBuffer = await fs.promises.readFile(posterRawPath);

    // 3. Process poster with sharp for optimized WebP delivery
    const posterPipeline = sharp(posterRawBuffer);
    const posterMeta = await posterPipeline.metadata();

    const posterOptimizedBuffer = await sharp(posterRawBuffer)
      .resize({ width: 1920, height: 1080, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();

    const posterThumbBuffer = await sharp(posterRawBuffer)
      .resize({ width: 400, height: 300, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();

    return {
      transcoded: {
        buffer: transcodedBuffer,
        size: transcodedBuffer.length,
        mime_type: 'video/mp4',
        extension: '.mp4'
      },
      poster: {
        buffer: posterOptimizedBuffer,
        width: posterMeta.width,
        height: posterMeta.height,
        size: posterOptimizedBuffer.length,
        mime_type: 'image/webp',
        extension: '.webp'
      },
      posterThumbnail: {
        buffer: posterThumbBuffer,
        size: posterThumbBuffer.length,
        mime_type: 'image/webp',
        extension: '.webp'
      }
    };
  } finally {
    // Clean up temporary files
    await fs.promises.unlink(inputPath).catch(() => {});
    await fs.promises.unlink(outputPath).catch(() => {});
    await fs.promises.unlink(posterRawPath).catch(() => {});
  }
}
