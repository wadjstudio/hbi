import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  r2,
  settings,
  assertR2Request,
  R2RequestError,
  r2ErrorResponse,
} from "@/lib/r2/server";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
const ALLOWED_VIDEO_TYPES = new Set([
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-matroska",
  "video/ogg",
]);
export async function POST(request: Request) {
  try {
    assertR2Request(request);
    const { video_id } = z
      .object({ video_id: z.uuid() })
      .parse(await request.json());
    const c = await createClient();
    const {
      data: { user },
    } = await c.auth.getUser();
    if (!user)
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { data: video, error: videoError } = await c
      .from("videos")
      .select("*")
      .eq("id", video_id)
      .maybeSingle();
    if (videoError) throw videoError;
    if (!video)
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (video.storage_mode === "youtube")
      return NextResponse.json(
        { error: "Online YouTube sources cannot be uploaded to R2" },
        { status: 409 },
      );
    if (video.status === "ready" && video.storage_mode === "r2")
      return NextResponse.json(
        { error: "Video upload is already finalized in R2" },
        { status: 409 },
      );
    const { data: member, error: memberError } = await c
      .from("organization_members")
      .select("role")
      .eq("organization_id", video.organization_id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (memberError) throw memberError;
    if (!member || member.role === "viewer")
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    if (video.file_size_bytes == null || video.file_size_bytes <= 0)
      throw new R2RequestError("Video size is missing; relink source first", 400);
    const contentType = video.mime_type?.trim() || "video/mp4";
    if (!ALLOWED_VIDEO_TYPES.has(contentType.toLowerCase()))
      throw new R2RequestError("Unsupported video MIME type", 400);
    const config = settings();
    const key = `${video.organization_id}/${video.id}/source`;
    const { error } = await c.rpc("reserve_video_upload", {
      p_video: video.id,
    });
    if (error) {
      if (/quota exceeded/i.test(error.message)) {
        const [{ data: used }, { data: quota }] = await Promise.all([
          c.rpc("r2_org_usage_bytes", { p_org: video.organization_id }),
          c.rpc("r2_shared_quota_bytes"),
        ]);
        const usedMb = Math.round(((used ?? 0) / (1024 * 1024)) * 10) / 10;
        const quotaMb = Math.round(((quota ?? 0) / (1024 * 1024)) * 10) / 10;
        return NextResponse.json(
          {
            error: `Shared video quota exceeded (${usedMb} MB of ${quotaMb} MB used). Release failed uploads or delete unused videos.`,
            code: "QUOTA_EXCEEDED",
            used_bytes: used ?? null,
            quota_bytes: quota ?? null,
          },
          { status: 409 },
        );
      }
      throw new R2RequestError(error.message, 409);
    }
    return NextResponse.json({
      url: await getSignedUrl(
        r2(config),
        new PutObjectCommand({
          Bucket: config.bucket,
          Key: key,
          ContentType: contentType,
          ContentLength: video.file_size_bytes,
        }),
        {
          expiresIn: 1800,
          signableHeaders: new Set(["content-length", "content-type"]),
        },
      ),
      key,
      content_type: contentType,
    });
  } catch (e) {
    return r2ErrorResponse(e);
  }
}
