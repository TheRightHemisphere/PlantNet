import { IDENTIFICATION_LIMITS } from "@flora/shared/constants/limits";

export async function prepareImageForAnalysis(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(
      1,
      IDENTIFICATION_LIMITS.maxFrameDimension /
        Math.max(bitmap.width, bitmap.height)
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("This browser cannot prepare the selected image.");
    }

    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const jpeg = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error("The selected image could not be prepared."));
            return;
          }
          resolve(blob);
        },
        "image/jpeg",
        0.88
      );
    });

    const safeBaseName = file.name.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]/g, "_");
    return new File([jpeg], `${safeBaseName || "plant-image"}.jpg`, {
      type: "image/jpeg",
      lastModified: Date.now()
    });
  } finally {
    bitmap.close();
  }
}
