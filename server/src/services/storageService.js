import fs from 'fs';
import path from 'path';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import jwt from 'jsonwebtoken';
import config from '../config.js';
import { sanitizeSvg } from '../util/svgSanitizer.js';
import { UPLOAD_DIR, PRIVATE_UPLOAD_DIR, fileUrl } from '../middleware/upload.js';
import { logger } from '../util/logger.js';
import {
  sanitizeFilename,
  isProcessableImage,
  isVideo,
  processImageVariants,
  transcodeVideo,
  validateMagicBytes
} from './mediaService.js';

// Initialize S3 Client if configured
const isS3Configured = Boolean(
  config.storageProvider === 's3' &&
  config.s3.bucket &&
  config.s3.accessKeyId &&
  config.s3.secretAccessKey
);

const s3Client = isS3Configured
  ? new S3Client({
      region: config.s3.region,
      endpoint: config.s3.endpoint || undefined,
      credentials: {
        accessKeyId: config.s3.accessKeyId,
        secretAccessKey: config.s3.secretAccessKey
      },
      forcePathStyle: config.s3.forcePathStyle
    })
  : null;

/**
 * Check if the active storage driver is S3
 */
export function isUsingS3() {
  return isS3Configured;
}

/**
 * Generate a unique stored filename preserving sanitized base name without spaces
 */
export function generateStoredName(originalname, suffix = '', customExt = null) {
  const sanitized = sanitizeFilename(originalname);
  const ext = customExt || path.extname(sanitized);
  const base = path.basename(sanitized, path.extname(sanitized));
  const unique = `${Date.now()}-${Math.round(Math.random() * 1e6)}`;
  return `${base}-${unique}${suffix}${ext}`;
}

/**
 * Helper to write a single buffer to storage (S3 or Local)
 */
async function persistBuffer({
  buffer,
  storedName,
  mimetype,
  tenantId = null,
  isPrivate = false,
  metadata = {}
}) {
  if (isS3Configured && s3Client) {
    const visibilityFolder = isPrivate ? 'private' : 'public';
    const s3Key = `tenants/${tenantId || 'global'}/${visibilityFolder}/${storedName}`;

    await s3Client.send(
      new PutObjectCommand({
        Bucket: config.s3.bucket,
        Key: s3Key,
        Body: buffer,
        ContentType: mimetype,
        Metadata: {
          ...metadata,
          tenantId: String(tenantId || '')
        }
      })
    );

    let publicUrl = null;
    if (!isPrivate) {
      if (config.s3.publicUrlBase) {
        publicUrl = `${config.s3.publicUrlBase}/${s3Key}`;
      } else {
        publicUrl = `https://${config.s3.bucket}.s3.${config.s3.region}.amazonaws.com/${s3Key}`;
      }
    } else {
      publicUrl = `/api/files/pending/${storedName}`;
    }

    return {
      storageProvider: 's3',
      storageKey: s3Key,
      storedName,
      url: publicUrl,
      size: buffer.length,
      mimetype
    };
  } else {
    // Durable Local Disk Storage - Segregate private files from static public uploads
    const targetDir = isPrivate ? PRIVATE_UPLOAD_DIR : UPLOAD_DIR;
    const filePath = path.join(targetDir, storedName);
    await fs.promises.writeFile(filePath, buffer);

    const publicUrl = isPrivate
      ? `/api/files/pending/${storedName}`
      : fileUrl(storedName);

    return {
      storageProvider: 'local',
      storageKey: storedName,
      storedName,
      url: publicUrl,
      size: buffer.length,
      mimetype,
      isPrivate
    };
  }
}

/**
 * Upload a file buffer to storage driver (S3 or Local)
 * Automatically performs:
 * - SVG sanitization (stored XSS defense)
 * - Sharp image processing: optimized WebP, AVIF, thumbnail generation
 * - Video transcoding: MP4 (H.264/AAC with +faststart) and poster image extraction
 * - Filename sanitization across all paths
 */
export async function uploadFile({
  buffer,
  originalname,
  mimetype,
  entityType,
  entityId,
  tenantId = null,
  isPrivate = false
}) {
  // 0. Server-side MIME & Magic-byte sniffing against executable & extension spoofing (P1-10)
  validateMagicBytes(buffer, originalname);

  let fileBuffer = buffer;
  const isSvg = mimetype === 'image/svg+xml' || originalname.toLowerCase().endsWith('.svg');

  // 1. SVG Security Check / Sanitization
  if (isSvg) {
    const { isClean, sanitized, error } = sanitizeSvg(fileBuffer.toString('utf8'));
    if (!isClean) {
      const err = new Error(`Security validation failed: SVG contains prohibited content (${error || 'Script tags/handlers'})`);
      err.status = 400;
      throw err;
    }
    fileBuffer = Buffer.from(sanitized, 'utf8');

    const storedName = generateStoredName(originalname);
    const persisted = await persistBuffer({
      buffer: fileBuffer,
      storedName,
      mimetype: 'image/svg+xml',
      tenantId,
      isPrivate,
      metadata: { originalName: encodeURIComponent(originalname), entityType, entityId }
    });

    return {
      ...persisted,
      thumbnailUrl: persisted.url,
      optimizedUrl: persisted.url,
      variants: {
        original: { url: persisted.url, storedName: persisted.storedName, size: persisted.size, mime_type: 'image/svg+xml' }
      },
      isPrivate
    };
  }

  // 2. Image Processing via sharp
  if (isProcessableImage(mimetype, originalname)) {
    try {
      const processed = await processImageVariants(fileBuffer, originalname);

      // Persist optimized WebP (Primary web asset)
      const optName = generateStoredName(originalname, '-opt', '.webp');
      const persistedOpt = await persistBuffer({
        buffer: processed.optimized.buffer,
        storedName: optName,
        mimetype: 'image/webp',
        tenantId,
        isPrivate
      });

      // Persist thumbnail WebP
      const thumbName = generateStoredName(originalname, '-thumb', '.webp');
      const persistedThumb = await persistBuffer({
        buffer: processed.thumbnail.buffer,
        storedName: thumbName,
        mimetype: 'image/webp',
        tenantId,
        isPrivate
      });

      // Persist original
      const origName = generateStoredName(originalname, '-orig', processed.original.extension);
      const persistedOrig = await persistBuffer({
        buffer: processed.original.buffer,
        storedName: origName,
        mimetype: processed.original.mime_type,
        tenantId,
        isPrivate
      });

      // Optional AVIF
      let persistedAvif = null;
      if (processed.avif) {
        const avifName = generateStoredName(originalname, '-opt', '.avif');
        persistedAvif = await persistBuffer({
          buffer: processed.avif.buffer,
          storedName: avifName,
          mimetype: 'image/avif',
          tenantId,
          isPrivate
        });
      }

      const variants = {
        original: {
          url: persistedOrig.url,
          storedName: persistedOrig.storedName,
          size: persistedOrig.size,
          mime_type: persistedOrig.mimetype,
          width: processed.original.width,
          height: processed.original.height
        },
        optimized: {
          url: persistedOpt.url,
          storedName: persistedOpt.storedName,
          size: persistedOpt.size,
          mime_type: 'image/webp',
          width: processed.optimized.width,
          height: processed.optimized.height
        },
        thumbnail: {
          url: persistedThumb.url,
          storedName: persistedThumb.storedName,
          size: persistedThumb.size,
          mime_type: 'image/webp',
          width: processed.thumbnail.width,
          height: processed.thumbnail.height
        }
      };

      if (persistedAvif) {
        variants.avif = {
          url: persistedAvif.url,
          storedName: persistedAvif.storedName,
          size: persistedAvif.size,
          mime_type: 'image/avif'
        };
      }

      return {
        storageProvider: persistedOpt.storageProvider,
        storageKey: persistedOpt.storageKey,
        storedName: persistedOpt.storedName,
        url: persistedOpt.url, // Default URL is the fast, optimized WebP
        size: persistedOpt.size,
        mimetype: 'image/webp',
        thumbnailUrl: persistedThumb.url,
        optimizedUrl: persistedOpt.url,
        variants,
        isPrivate
      };
    } catch (imgErr) {
      logger.warn('Image processing pipeline failed, falling back to raw upload:', imgErr.message);
    }
  }

  // 3. Video Transcoding via ffmpeg
  if (isVideo(mimetype, originalname)) {
    try {
      const transcoded = await transcodeVideo(fileBuffer, originalname);

      // Persist transcoded MP4 (Primary video asset)
      const mp4Name = generateStoredName(originalname, '-web', '.mp4');
      const persistedVideo = await persistBuffer({
        buffer: transcoded.transcoded.buffer,
        storedName: mp4Name,
        mimetype: 'video/mp4',
        tenantId,
        isPrivate
      });

      // Persist poster image
      const posterName = generateStoredName(originalname, '-poster', '.webp');
      const persistedPoster = await persistBuffer({
        buffer: transcoded.poster.buffer,
        storedName: posterName,
        mimetype: 'image/webp',
        tenantId,
        isPrivate
      });

      // Persist poster thumbnail
      const posterThumbName = generateStoredName(originalname, '-poster-thumb', '.webp');
      const persistedPosterThumb = await persistBuffer({
        buffer: transcoded.posterThumbnail.buffer,
        storedName: posterThumbName,
        mimetype: 'image/webp',
        tenantId,
        isPrivate
      });

      const variants = {
        transcoded: {
          url: persistedVideo.url,
          storedName: persistedVideo.storedName,
          size: persistedVideo.size,
          mime_type: 'video/mp4'
        },
        poster: {
          url: persistedPoster.url,
          storedName: persistedPoster.storedName,
          size: persistedPoster.size,
          mime_type: 'image/webp',
          width: transcoded.poster.width,
          height: transcoded.poster.height
        },
        thumbnail: {
          url: persistedPosterThumb.url,
          storedName: persistedPosterThumb.storedName,
          size: persistedPosterThumb.size,
          mime_type: 'image/webp'
        }
      };

      return {
        storageProvider: persistedVideo.storageProvider,
        storageKey: persistedVideo.storageKey,
        storedName: persistedVideo.storedName,
        url: persistedVideo.url,
        size: persistedVideo.size,
        mimetype: 'video/mp4',
        thumbnailUrl: persistedPosterThumb.url,
        optimizedUrl: persistedVideo.url,
        variants,
        isPrivate
      };
    } catch (videoErr) {
      logger.warn('Video transcoding pipeline failed, falling back to raw upload:', videoErr.message);
    }
  }

  // 4. Default raw storage for other files (PDF, DOCX, TXT, etc.)
  const storedName = generateStoredName(originalname);
  const persisted = await persistBuffer({
    buffer: fileBuffer,
    storedName,
    mimetype: mimetype || 'application/octet-stream',
    tenantId,
    isPrivate,
    metadata: { originalName: encodeURIComponent(originalname), entityType, entityId }
  });

  return {
    ...persisted,
    thumbnailUrl: null,
    optimizedUrl: persisted.url,
    variants: {
      original: {
        url: persisted.url,
        storedName: persisted.storedName,
        size: persisted.size,
        mime_type: mimetype || 'application/octet-stream'
      }
    },
    isPrivate
  };
}

/**
 * Generate a short-lived signed URL or authenticated view token for downloading/viewing a file.
 */
export async function getSignedViewUrl(fileRecord, expiresInSeconds = config.signedUrlExpiresSeconds, userId = null) {
  if (!fileRecord) return null;

  // 1. S3 Presigned URL
  if (fileRecord.storage_provider === 's3' && s3Client && fileRecord.storage_key) {
    const command = new GetObjectCommand({
      Bucket: config.s3.bucket,
      Key: fileRecord.storage_key,
      ResponseContentDisposition: `inline; filename="${encodeURIComponent(fileRecord.original_name)}"`
    });

    return await getSignedUrl(s3Client, command, { expiresIn: expiresInSeconds });
  }

  // 2. Local File signed token
  const token = jwt.sign(
    {
      sub: `file_${fileRecord.id}`,
      fid: fileRecord.id,
      fileId: fileRecord.id,
      tenantId: fileRecord.tenant_id,
      typ: 'file_view'
    },
    config.jwtSecret,
    { expiresIn: expiresInSeconds }
  );

  return `/api/files/${fileRecord.id}/view?token=${encodeURIComponent(token)}`;
}

/**
 * Delete file from physical storage (S3 or local disk), including all variant files
 */
export async function deleteStoredFile(fileRecord) {
  if (!fileRecord) return;

  const namesToDelete = new Set();
  if (fileRecord.stored_name) namesToDelete.add(fileRecord.stored_name);
  if (fileRecord.storage_key && fileRecord.storage_provider === 'local') namesToDelete.add(fileRecord.storage_key);

  // Collect all variant stored names
  if (fileRecord.variants && typeof fileRecord.variants === 'object') {
    for (const v of Object.values(fileRecord.variants)) {
      if (v?.storedName) namesToDelete.add(v.storedName);
    }
  }

  for (const storedName of namesToDelete) {
    try {
      if (fileRecord.storage_provider === 's3' && s3Client) {
        const visibilityFolder = fileRecord.is_private ? 'private' : 'public';
        const s3Key = `tenants/${fileRecord.tenant_id || 'global'}/${visibilityFolder}/${storedName}`;
        await s3Client.send(
          new DeleteObjectCommand({
            Bucket: config.s3.bucket,
            Key: s3Key
          })
        );
      } else {
        await fs.promises.unlink(path.join(UPLOAD_DIR, storedName)).catch(() => {});
        await fs.promises.unlink(path.join(PRIVATE_UPLOAD_DIR, storedName)).catch(() => {});
      }
    } catch (err) {
      logger.error(`Failed to delete stored file variant ${storedName}:`, err.message);
    }
  }
}
