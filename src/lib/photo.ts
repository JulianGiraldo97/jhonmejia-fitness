import { PHOTO_BYTES } from "./coaching";

export async function compressPhoto(file: File) {
  if (file.size <= 0 || file.size > 20 * 1024 * 1024)
    throw new Error("Selecciona una foto de hasta 20 MB.");
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
    throw new Error("Selecciona una foto JPEG, PNG o WebP.");
  let source: ImageBitmap;
  try {
    source = await createImageBitmap(file);
  } catch {
    throw new Error(
      "No se pudo leer la foto. Elige otra imagen JPEG, PNG o WebP.",
    );
  }
  try {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Tu navegador no puede preparar esta foto.");
    const longerSide = Math.max(source.width, source.height);
    for (const [maxSide, quality] of [
      [1600, 0.82],
      [1440, 0.72],
      [1200, 0.65],
      [960, 0.57],
      [640, 0.5],
    ]) {
      const ratio = Math.min(1, maxSide / longerSide);
      canvas.width = Math.max(1, Math.round(source.width * ratio));
      canvas.height = Math.max(1, Math.round(source.height * ratio));
      context.drawImage(source, 0, 0, canvas.width, canvas.height);
      const result = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/webp", quality),
      );
      if (result?.type === "image/webp" && result.size <= PHOTO_BYTES)
        return new File([result], "foto.webp", { type: result.type });
    }
    throw new Error(
      "No se pudo comprimir la foto a 350 KiB. Elige otra imagen.",
    );
  } finally {
    source.close();
  }
}
