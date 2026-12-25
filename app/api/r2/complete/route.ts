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
import { HeadObjectCommand } from "@aws-sdk/client-s3";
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
      .select("*")
      .eq("id", video_id)
      .maybeSingle();
    if (videoError) throw videoError;
    if (!v)
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    const { data: member, error: memberError } = await c
      .from("organization_members")
      .select("role")
      .eq("organization_id", v.organization_id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (memberError) throw memberError;
    if (!member || member.role === "viewer")
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    // The key is derived, never read from the client-editable row.
    const key = `${v.organization_id}/${v.id}/source`;
    if (v.r2_object_key !== key || v.status !== "uploading")
      throw new R2RequestError("No upload reservation", 409);
    const config = settings();
    const head = await r2(config).send(
      new HeadObjectCommand({ Bucket: config.bucket, Key: key }),
    );
    if (head.ContentLength !== v.file_size_bytes)
      throw new R2RequestError("Uploaded size mismatch", 400);
    const { error } = await c.rpc("complete_video_upload", {
      p_video: v.id,
    });
    if (error) throw new R2RequestError(error.message, 409);
    return NextResponse.json({ ready: true });
  } catch (e) {
    return r2ErrorResponse(e);
  }
}
