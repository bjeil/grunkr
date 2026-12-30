import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';

const svgPath = resolve('public/icons/icon.svg');
const svg = readFileSync(svgPath);

await sharp(svg).resize(192, 192).png().toFile(resolve('public/icons/icon-192.png'));
await sharp(svg).resize(512, 512).png().toFile(resolve('public/icons/icon-512.png'));

// Maskable icon with safe-zone padding around the main glyph
const inner = await sharp(svg).resize(392, 392).png().toBuffer();
await sharp({
  create: {
    width: 512,
    height: 512,
    channels: 4,
    background: { r: 13, g: 20, b: 18, alpha: 1 }
  }
})
  .composite([{ input: inner, left: 60, top: 60 }])
  .png()
  .toFile(resolve('public/icons/icon-512-maskable.png'));

console.log('Generated PNG icons in public/icons/');
