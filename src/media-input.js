const MAX_SOURCE_IMAGE_BYTES = 12 * 1024 * 1024;
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
const MAX_IMAGE_DIMENSION = 1600;

function readBlobAsBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read the selected photo."));
    reader.onload = () => {
      const dataUrl = String(reader.result ?? "");
      const separator = dataUrl.indexOf(",");
      if (separator < 0) {
        reject(new Error("Could not prepare the selected photo."));
        return;
      }
      resolve(dataUrl.slice(separator + 1));
    };
    reader.readAsDataURL(blob);
  });
}

export async function imageFileToInlineData(file) {
  validatePhotoFile(file);
  if (typeof createImageBitmap !== "function") {
    throw new Error("This browser cannot prepare photos for AI. Try a recent browser.");
  }

  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
    const scale = Math.min(
      1,
      MAX_IMAGE_DIMENSION / Math.max(bitmap.width, bitmap.height)
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Could not prepare the selected photo.");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    const compressed = await new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) =>
          blob ? resolve(blob) : reject(new Error("Could not compress the selected photo.")),
        "image/jpeg",
        0.82
      );
    });
    if (compressed.size > MAX_IMAGE_BYTES) {
      throw new Error("The photo is still too large after compression. Choose a smaller image.");
    }
    return {
      inlineData: {
        mimeType: "image/jpeg",
        data: await readBlobAsBase64(compressed),
      },
    };
  } catch (error) {
    if (error instanceof Error) throw error;
    throw new Error("Could not prepare the selected photo.");
  } finally {
    bitmap?.close();
  }
}

export function validatePhotoFile(file) {
  if (!file || !String(file.type).startsWith("image/")) {
    throw new Error("Choose an image file, such as a receipt photo.");
  }
  if (file.size > MAX_SOURCE_IMAGE_BYTES) {
    throw new Error("The selected photo is too large. Choose an image under 12 MB.");
  }
}
