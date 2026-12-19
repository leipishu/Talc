/** 背景图片入站处理：先在画布里限尺寸、压成 JPEG，再写进设置。
 *
 *  本地设置存在 localStorage，原始照片动辄 5~10MB，直接存会撞配额；
 *  压到 1920 边长、质量 0.82 之后通常是几百 KB，足够当背景。 */

const MAX_EDGE = 1920;
const MAX_DATA_LENGTH = 2_800_000;

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("read failed"));
    reader.readAsDataURL(file);
  });
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("decode failed"));
    image.src = url;
  });
}

/** 成功返回可直接写进设置的 data URL；压不下来返回空串，由调用方提示。 */
export async function prepareBackground(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("not an image");

  const source = await readFile(file);
  const image = await loadImage(source);
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  if (width === 0 || height === 0) throw new Error("empty image");

  const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));

  const context = canvas.getContext("2d");
  if (!context) throw new Error("canvas unavailable");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);

  let quality = 0.82;
  let output = canvas.toDataURL("image/jpeg", quality);
  while (output.length > MAX_DATA_LENGTH && quality > 0.45) {
    quality -= 0.1;
    output = canvas.toDataURL("image/jpeg", quality);
  }
  if (output.length > MAX_DATA_LENGTH) throw new Error("image too large");
  return output;
}
