export type LocalMedia = { kind: "image" | "video"; url: string };

function readData(file: File, onProgress?: (ratio: number) => void) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(event.loaded / event.total);
    };
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read that file"));
    reader.readAsDataURL(file);
  });
}

async function compressImage(file: File) {
  const bitmap = await createImageBitmap(file);
  const maxW = 1600;
  const scale = Math.min(1, maxW / bitmap.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not prepare that image");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  let quality = 0.82;
  let url = canvas.toDataURL("image/jpeg", quality);
  while (url.length > 1_200_000 && quality > 0.5) {
    quality -= 0.1;
    url = canvas.toDataURL("image/jpeg", quality);
  }
  if (url.length > 1_400_000) throw new Error("That image is still too large");
  return url;
}

export async function fileToMedia(file: File, onProgress?: (ratio: number) => void): Promise<LocalMedia> {
  if (file.type.startsWith("video/")) {
    if (file.size > 4_000_000) throw new Error("Videos need to be under 4 MB");
    const url = await readData(file, onProgress);
    if (!/^data:video\/(mp4|webm|quicktime);base64,/i.test(url)) {
      throw new Error("Use an MP4, WebM, or MOV video");
    }
    return { kind: "video", url };
  }
  if (!file.type.startsWith("image/")) throw new Error("Choose a photo or video");
  if (file.type === "image/gif") {
    if (file.size > 900_000) throw new Error("GIF is too large");
    return { kind: "image", url: await readData(file, onProgress) };
  }
  onProgress?.(0.35);
  const url = await compressImage(file);
  onProgress?.(1);
  return { kind: "image", url };
}
