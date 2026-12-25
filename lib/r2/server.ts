import "server-only";
import { S3Client } from "@aws-sdk/client-s3";
import { z } from "zod";
export class R2RequestError extends Error {
  constructor(
    message: string,
    public readonly status: number = 400,
  ) {
    super(message);
  }
}
export function settings() {
  return z
    .object({
      account: z.string().min(1),
      bucket: z.string().min(1),
      access: z.string().min(1),
      secret: z.string().min(1),
    })
    .parse({
      account: process.env.R2_ACCOUNT_ID,
      bucket: process.env.R2_BUCKET_NAME,
      access: process.env.R2_ACCESS_KEY_ID,
      secret: process.env.R2_SECRET_ACCESS_KEY,
    });
}
export function r2(c: ReturnType<typeof settings>) {
  return new S3Client({
    region: "auto",
    endpoint: `https://${c.account}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: c.access, secretAccessKey: c.secret },
  });
}
export function assertR2Request(request: Request) {
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite === "cross-site")
    throw new R2RequestError("Cross-origin request rejected", 403);
  const origin = request.headers.get("origin");
  if (origin) {
    const allowed = new Set<string>([new URL(request.url).origin]);
    if (process.env.NEXT_PUBLIC_APP_URL) {
      try {
        allowed.add(new URL(process.env.NEXT_PUBLIC_APP_URL).origin);
      } catch {
        console.error("Invalid NEXT_PUBLIC_APP_URL configuration");
      }
    }
    if (!allowed.has(origin))
      throw new R2RequestError("Cross-origin request rejected", 403);
  }
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json"))
    throw new R2RequestError("Content-Type must be application/json", 400);
}
export function r2ErrorResponse(e: unknown) {
  if (e instanceof R2RequestError)
    return Response.json({ error: e.message }, { status: e.status });
  if (e instanceof z.ZodError)
    return Response.json({ error: "Invalid request" }, { status: 400 });
  console.error("R2 route error:", e);
  return Response.json({ error: "Storage request failed" }, { status: 500 });
}
