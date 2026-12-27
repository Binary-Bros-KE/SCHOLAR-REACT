import { ApiError } from "./api";
// Profile photos are cropped to a square and shrunk in the browser before upload, so a phone
// picture of several megabytes is stored as a small JPEG of a few kilobytes.
export async function squarePhoto(file: File, size = 256): Promise<string> {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type)) throw new Error("PHOTO_TYPE");
  if (file.size > 15 * 1024 * 1024) throw new Error("PHOTO_SIZE");
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("PHOTO_TYPE");
  g.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.85);
}

// Reads a file as base64 (without the data: prefix), for document uploads.
export function fileBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

// Larger photos (sign-in page, course covers) are resized in the browser to at most maxSide
// pixels and sent as JPEG under the server's 2.5 MB limit.
export async function photoForUpload(file: File, maxSide = 2400, tooLarge = "SIGN_IN_IMAGE_TOO_LARGE") {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height)),
    canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const quality of [0.86, 0.78, 0.68, 0.58]) {
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", quality));
    if (blob && blob.size <= 2400000) {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let binary = "";
      for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
      return { contentType: "image/jpeg", data: btoa(binary) };
    }
  }
  throw new ApiError(413, tooLarge);
}
