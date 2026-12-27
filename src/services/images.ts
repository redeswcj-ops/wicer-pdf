/** Lectura de imágenes: un PDF solo admite PNG y JPEG, el resto se convierte en el navegador. */

const IMAGE_NAME = /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif|svg|tiff?)$/i;

/** Muchos sistemas entregan los HEIC y WebP sin indicar su tipo: se mira también el nombre. */
export const isImageFile = (file: File) => file.type.startsWith('image/') || IMAGE_NAME.test(file.name);

const isPngData = (b: Uint8Array) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
const isJpegData = (b: Uint8Array) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

/** Giro anotado por la cámara (1 = derecha). Un PDF lo ignora y la foto saldría tumbada. */
export function jpegOrientation(b: Uint8Array): number {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let pos = 2;
  while (pos + 10 < b.length && b[pos] === 0xff) {
    const marker = b[pos + 1];
    const size = view.getUint16(pos + 2);
    if (marker === 0xda) return 1;
    if (marker === 0xe1 && view.getUint32(pos + 4) === 0x45786966) {
      const tiff = pos + 10;
      const end = Math.min(b.length, pos + 2 + size);
      if (tiff + 8 > end) return 1;
      const little = view.getUint16(tiff) === 0x4949;
      const dir = tiff + view.getUint32(tiff + 4, little);
      if (dir + 2 > end) return 1;
      const count = view.getUint16(dir, little);
      for (let i = 0; i < count && dir + 14 + i * 12 <= end; i++) {
        const entry = dir + 2 + i * 12;
        if (view.getUint16(entry, little) === 0x0112) return view.getUint16(entry + 8, little);
      }
      return 1;
    }
    pos += 2 + size;
  }
  return 1;
}

async function decode(file: File): Promise<CanvasImageSource & { width: number; height: number }> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    // Safari lee HEIC y SVG solo como imagen normal.
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    if (!img.naturalWidth) throw new Error('sin tamaño');
    return img;
  } catch {
    throw new Error(
      `Este navegador no puede leer «${file.name}». Guarda la imagen como JPG o PNG y vuelve a intentarlo.`
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

function hasTransparency(ctx: CanvasRenderingContext2D, w: number, h: number): boolean {
  const { data } = ctx.getImageData(0, 0, w, h);
  for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return true;
  return false;
}

/** Devuelve la imagen lista para incrustarla en un PDF, ya derecha. */
export async function toPdfImage(file: File): Promise<{ bytes: Uint8Array; isPng: boolean }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (isPngData(bytes)) return { bytes, isPng: true };
  if (isJpegData(bytes) && jpegOrientation(bytes) === 1) return { bytes, isPng: false };

  const source = await decode(file);
  const scale = Math.min(1, 6000 / Math.max(source.width, source.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const isPng = hasTransparency(ctx, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, isPng ? 'image/png' : 'image/jpeg', 0.92)
  );
  if (!blob) throw new Error(`No se ha podido convertir «${file.name}».`);
  return { bytes: new Uint8Array(await blob.arrayBuffer()), isPng };
}

export async function toPdfImageUrl(file: File): Promise<string> {
  const { bytes, isPng } = await toPdfImage(file);
  const blob = new Blob([bytes as BlobPart], { type: isPng ? 'image/png' : 'image/jpeg' });
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
