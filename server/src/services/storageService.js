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
import { UPLOAD_DIR, fileUrl } from '../middleware/upload.js';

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
 * Generate a unique stored filename preserving sanitized base name
 */
export function generateStoredName(originalname) {
  const ext = path.extname(originalname);
  const base = path
    .basename(originalname, ext)
    .replace(/[^a-z0-9]/gi, '-')
    .slice(0, 40);
  const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
  return `${base}-${unique}${ext.toLowerCase()}`;
}

/**
 * Upload a file buffer or stream to the configured storage driver (S3 or Local)
 * Automatically runs SVG sanitization if the file is an SVG.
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
  let fileBuffer = buffer;
  const isSvg = mimetype === 'image/svg+xml' || originalname.toLowerCase().endsWith('.svg');

  // SVG Security Check / Sanitization to prevent Stored XSS
  if (isSvg) {
    const { isClean, sanitized, error } = sanitizeSvg(fileBuffer.toString('utf8'));
    if (!isClean) {
      throw new Error(`Security validation failed: SVG contains prohibited content (${error || 'Script tags/handlers'})`);
    }
    fileBuffer = Buffer.from(sanitized, 'utf8');
  }

  const storedName = generateStoredName(originalname);
  const size = fileBuffer.length;

  if (isS3Configured && s3Client) {
    const visibilityFolder = isPrivate ? 'private' : 'public';
    const s3Key = `tenants/${tenantId || 'global'}/${visibilityFolder}/${storedName}`;

    await s3Client.send(
      new PutObjectCommand({
        Bucket: config.s3.bucket,
        Key: s3Key,
        Body: fileBuffer,
        ContentType: mimetype,
        Metadata: {
          originalName: encodeURIComponent(originalname),
          entityType: String(entityType || ''),
          entityId: String(entityId || ''),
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
      // Private files don't have a static public URL — they are accessed via /api/files/:id/view or signed URL
      publicUrl = `/api/files/pending/${storedName}`;
    }

    return {
      storageProvider: 's3',
      storageKey: s3Key,
      storedName,
      url: publicUrl,
      size,
      mimetype: isSvg ? 'image/svg+xml' : mimetype,
      isPrivate
    };
  } else {
    // Durable Local Disk Storage Fallback
    const filePath = path.join(UPLOAD_DIR, storedName);
    await fs.promises.writeFile(filePath, fileBuffer);

    const publicUrl = isPrivate
      ? `/api/files/pending/${storedName}`
      : fileUrl(storedName);

    return {
      storageProvider: 'local',
      storageKey: storedName,
      storedName,
      url: publicUrl,
      size,
      mimetype: isSvg ? 'image/svg+xml' : mimetype,
      isPrivate
    };
  }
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
  // Generates a short-lived token to safely access local private files
  const token = jwt.sign(
    {
      sub: userId || fileRecord.uploaded_by,
      fileId: fileRecord.id,
      tenantId: fileRecord.tenant_id,
      type: 'file_view'
    },
    config.jwtSecret,
    { expiresIn: expiresInSeconds }
  );

  return `/api/files/${fileRecord.id}/view?token=${encodeURIComponent(token)}`;
}

/**
 * Delete file from physical storage (S3 or local disk)
 */
export async function deleteStoredFile(fileRecord) {
  if (!fileRecord) return;

  try {
    if (fileRecord.storage_provider === 's3' && s3Client && fileRecord.storage_key) {
      await s3Client.send(
        new DeleteObjectCommand({
          Bucket: config.s3.bucket,
          Key: fileRecord.storage_key
        })
      );
    } else {
      const storedName = fileRecord.stored_name || fileRecord.storage_key;
      if (storedName) {
        await fs.promises.unlink(path.join(UPLOAD_DIR, storedName)).catch(() => {});
      }
    }
  } catch (err) {
    console.error(`Failed to delete stored file ${fileRecord.id}:`, err.message);
  }
}
