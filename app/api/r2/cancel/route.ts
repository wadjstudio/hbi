import { NextResponse } from "next/server";
import { z } from "zod";
import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import { createClient } from "@/lib/supabase/server";
import {
  r2,
  settings,
  assertR2Request,
  R2RequestError,
  r2ErrorResponse,
} from "@/lib/r2/server";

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
    const { data: v, error: videoError } = await c
      .from("videos")
      .select("id,organization_id,r2_object_key,status")
      .eq("id", video_id)
      .maybeSingle();
    if (videoError) throw videoError;
    if (!v) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const { data: member, error: memberError } = await c
      .from("organization_members")
      .select("role")
      .eq("organization_id", v.organization_id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (memberError) throw memberError;
    if (!member || member.role === "viewer")
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    if (v.status !== "uploading")
      throw new R2RequestError("No active upload reservation", 409);

    const key = `${v.organization_id}/${v.id}/source`;
    const { error } = await c.rpc("release_video_upload", { p_video: v.id });
    if (error) throw new R2RequestError(error.message, 409);

    // Best-effort cleanup of any partial object in R2.
    try {
      const config = settings();
      await r2(config).send(
        new DeleteObjectCommand({ Bucket: config.bucket, Key: key }),
      );
    } catch {
      // Reservation is already released in DB.
    }
    return NextResponse.json({ released: true });
  } catch (e) {
    return r2ErrorResponse(e);
  }
}
