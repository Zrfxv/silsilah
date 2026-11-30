import { NextResponse } from "next/server";
import { BodyTooLargeError, readBodyLimited } from "@/lib/body-limit";
import { MAX_PHOTO_BYTES, photoMimeFromName } from "@/lib/photo";
import { ServiceError, getActor, handle } from "@/lib/services/common";
import { readPersonPhoto, removePersonPhoto, savePersonPhoto } from "@/lib/services/photos";

type Ctx = { params: Promise<{ id: string }> };

// Slack for multipart framing on top of the file itself.
const MAX_BODY_BYTES = MAX_PHOTO_BYTES + 64 * 1024;

export async function GET(_req: Request, { params }: Ctx) {
  try {
    const actor = await getActor();
    const { id } = await params;
    const photo = await readPersonPhoto(actor, id);
    if (!photo) return NextResponse.json({ error: "Foto tidak ditemukan" }, { status: 404 });
    return new NextResponse(new Uint8Array(photo.bytes), {
      headers: {
        "Content-Type": photoMimeFromName(photo.name),
        "Content-Length": String(photo.bytes.length),
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
        // File names are random and change on every upload, so the name is a safe ETag.
        ETag: `"${photo.name}"`,
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (e) {
    if (e instanceof ServiceError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server" }, { status: 500 });
  }
}

export function POST(req: Request, { params }: Ctx) {
  return handle(async () => {
    const actor = await getActor();
    const { id } = await params;
    const bytes = await readBodyLimited(req, MAX_BODY_BYTES).catch((e: unknown) => {
      if (e instanceof BodyTooLargeError) throw new ServiceError(413, "Ukuran foto maksimal 5 MB");
      throw new ServiceError(400, "Berkas foto wajib diisi");
    });
    const contentType = req.headers.get("content-type") ?? "";
    const form = await new Response(bytes as BodyInit, { headers: { "content-type": contentType } })
      .formData()
      .catch(() => null);
    const file = form?.get("photo");
    if (!(file instanceof File)) throw new ServiceError(400, "Berkas foto wajib diisi");
    if (file.size > MAX_PHOTO_BYTES) throw new ServiceError(413, "Ukuran foto maksimal 5 MB");
    return savePersonPhoto(actor, id, { bytes: new Uint8Array(await file.arrayBuffer()), mime: file.type });
  }, 201);
}

export function DELETE(_req: Request, { params }: Ctx) {
  return handle(async () => {
    const actor = await getActor();
    const { id } = await params;
    return removePersonPhoto(actor, id);
  });
}
