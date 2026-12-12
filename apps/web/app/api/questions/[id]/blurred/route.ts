import { GetObjectCommand } from "@aws-sdk/client-s3";
import sharp from "sharp";
import { apiError } from "@/lib/api/guard";
import { r2, R2_BUCKET } from "@/lib/r2";
import {
  BLURRED_IMAGE_WIDTH,
  blurSigma,
} from "@/lib/live-quiz/blurred-image";
import { loadBlurredPicture } from "@/lib/live-quiz/blurred-image-source";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/questions/[id]/blurred — the question's picture, blurred on
 * the server (see lib/live-quiz/blurred-image.ts). Open to anyone: it only
 * ever returns the blurred copy, never the picture itself.
 */
export async function GET(_request: Request, { params }: Params) {
  const { id } = await params;
  const picture = await loadBlurredPicture(id).catch(() => null);
  if (!picture) return apiError("notFound", "No blurred picture.", 404);

  let original: Uint8Array;
  try {
    const object = await r2.send(
      new GetObjectCommand({ Bucket: R2_BUCKET, Key: picture.key })
    );
    if (!object.Body) throw new Error("empty body");
    original = await object.Body.transformToByteArray();
  } catch (err) {
    console.error("R2 read for blurred picture failed:", err);
    return apiError("notFound", "Picture not available.", 404);
  }

  const blurred = await sharp(original)
    .rotate()
    .resize({ width: BLURRED_IMAGE_WIDTH, withoutEnlargement: true })
    .flatten({ background: "#000000" })
    .blur(blurSigma(picture.blurPx))
    .jpeg({ quality: 60 })
    .toBuffer();

  return new Response(new Uint8Array(blurred), {
    headers: {
      "Content-Type": "image/jpeg",
      // The URL carries a tag of the picture and its blur, so a cached
      // copy is never stale.
      "Cache-Control": "public, max-age=86400, s-maxage=86400, immutable",
    },
  });
}
