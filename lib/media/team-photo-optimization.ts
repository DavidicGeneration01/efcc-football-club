import sharp from "sharp";

export async function optimizeTeamPhoto(image: Buffer) {
  return sharp(image, { limitInputPixels: 40_000_000 })
    .rotate()
    .resize({
      width: 1200,
      height: 1500,
      fit: "inside",
      withoutEnlargement: true
    })
    .webp({ quality: 80, effort: 4 })
    .toBuffer();
}