import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const accountId = requireEnv("R2_ACCOUNT_ID");
const accessKeyId = requireEnv("R2_ACCESS_KEY_ID");
const secretAccessKey = requireEnv("R2_SECRET_ACCESS_KEY");

export const R2_BUCKET = requireEnv("R2_BUCKET_NAME");

export const r2 = new S3Client({
  region: "auto",
  endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId, secretAccessKey },
  // Newer SDKs add a CRC32 checksum of the (empty) body to presigned PUT
  // URLs, so a browser upload of the real file fails the check. Only send
  // checksums when an operation requires one.
  requestChecksumCalculation: "WHEN_REQUIRED",
});

const DEFAULT_EXPIRES_IN_SECONDS = 300;

/**
 * Signed URL for a browser PUT straight to R2. Content type and length are
 * part of the signature, so the browser cannot send a bigger or different
 * file than the one the server approved.
 */
export async function getUploadUrl(
  key: string,
  contentType: string,
  contentLength: number,
  expiresIn = DEFAULT_EXPIRES_IN_SECONDS,
): Promise<string> {
  const command = new PutObjectCommand({
    Bucket: R2_BUCKET,
    Key: key,
    ContentType: contentType,
    ContentLength: contentLength,
  });
  return getSignedUrl(r2, command, {
    expiresIn,
    signableHeaders: new Set(["content-type", "content-length"]),
  });
}

/** Size of an uploaded object, or null when it does not exist. */
export async function getObjectSize(key: string): Promise<number | null> {
  try {
    const head = await r2.send(
      new HeadObjectCommand({ Bucket: R2_BUCKET, Key: key }),
    );
    return head.ContentLength ?? null;
  } catch {
    return null;
  }
}

export async function getDownloadUrl(
  key: string,
  expiresIn = DEFAULT_EXPIRES_IN_SECONDS,
): Promise<string> {
  const command = new GetObjectCommand({
    Bucket: R2_BUCKET,
    Key: key,
  });
  return getSignedUrl(r2, command, { expiresIn });
}

/**
 * Server-side upload — used while admin uploads stay small (audio clips ≤ a few MB).
 * For larger files later, switch the caller to `getUploadUrl` and PUT from the
 * browser directly to R2; this function can stay as the simple path.
 */
export async function uploadObject(
  key: string,
  body: Uint8Array,
  contentType: string,
): Promise<void> {
  await r2.send(
    new PutObjectCommand({
      Bucket: R2_BUCKET,
      Key: key,
      Body: body,
      ContentType: contentType,
    }),
  );
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}
