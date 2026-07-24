import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as fontkit from 'fontkit';
import sharp from 'sharp';

const brandDir = dirname(fileURLToPath(import.meta.url));
const assetsDir = dirname(brandDir);
const repoDir = join(brandDir, '..', '..', '..', '..');
const fontPath = join(
  repoDir,
  'node_modules',
  'next',
  'dist',
  'compiled',
  '@vercel',
  'og',
  'Geist-Regular.ttf',
);

const COLORS = {
  dark: [7, 60, 52],
  mint: [85, 201, 177],
  coral: [242, 123, 104],
  ivory: [247, 245, 239],
  white: [255, 255, 255],
};

const CUSTOM_R_PATH =
  'M80 0L80 710L365 710C492 710 570 638 570 520C570 414 508 350 405 334L630 0L480 0L275 326L200 326L200 0ZM200 590L354 590C416 590 450 564 450 516C450 468 416 442 354 442L200 442Z';

const masterEmblem = await readFile(
  join(brandDir, 'pristino-emblem-v4.png'),
);

async function recolor(source, replacements, monochrome = false) {
  const { data, info } = await sharp(source)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  for (let index = 0; index < data.length; index += 4) {
    if (data[index + 3] === 0) continue;

    if (monochrome) {
      [data[index], data[index + 1], data[index + 2]] = COLORS.white;
      continue;
    }

    for (const [sourceColor, targetColor] of replacements) {
      if (
        data[index] === sourceColor[0] &&
        data[index + 1] === sourceColor[1] &&
        data[index + 2] === sourceColor[2]
      ) {
        [data[index], data[index + 1], data[index + 2]] = targetColor;
        break;
      }
    }
  }

  return sharp(data, { raw: info }).png().toBuffer();
}

function createWordmarkPaths() {
  const font = fontkit.openSync(fontPath);
  const run = font.layout('PRISTINO');
  const scale = 0.205;
  const tracking = 92;
  const baseline = 912;
  const totalUnits =
    run.positions.reduce((total, position) => total + position.xAdvance, 0) +
    tracking * (run.glyphs.length - 1);
  let penX = (1400 - totalUnits * scale) / 2;

  return run.glyphs
    .map((glyph, index) => {
      const glyphPath = index === 1 ? CUSTOM_R_PATH : glyph.path.toSVG();
      const path = `<path d="${glyphPath}" fill-rule="evenodd" transform="translate(${penX.toFixed(
        2,
      )} ${baseline}) scale(${scale} ${-scale})"/>`;
      penX += (run.positions[index].xAdvance + tracking) * scale;
      return path;
    })
    .join('');
}

function createFullLogoSvg(emblem, wordColor) {
  const emblemData = emblem.toString('base64');
  const paths = createWordmarkPaths();

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="1100" viewBox="0 0 1400 1100">
  <image href="data:image/png;base64,${emblemData}" x="390" y="20" width="620" height="620"/>
  <g fill="${wordColor}" stroke="${wordColor}" stroke-width="9" paint-order="stroke">${paths}</g>
</svg>`;
}

const lightEmblem = await recolor(masterEmblem, [
  [COLORS.dark, COLORS.ivory],
]);
const monochromeEmblem = await recolor(masterEmblem, [], true);
const lightFullLogoSvg = createFullLogoSvg(masterEmblem, '#073C34');
const darkFullLogoSvg = createFullLogoSvg(lightEmblem, '#F7F5EF');
const wordmarkSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="260" viewBox="0 650 1400 260">
  <g fill="#073C34" stroke="#073C34" stroke-width="9" paint-order="stroke">${createWordmarkPaths()}</g>
</svg>`;

const launcherEmblem = await sharp(masterEmblem)
  .resize(820, 820)
  .extend({
    top: 102,
    bottom: 102,
    left: 102,
    right: 102,
    background: { r: 0, g: 0, b: 0, alpha: 0 },
  })
  .png()
  .toBuffer();

const appIcon = await sharp({
  create: {
    width: 1024,
    height: 1024,
    channels: 4,
    background: '#FFFFFF',
  },
})
  .composite([{ input: launcherEmblem, left: 0, top: 0 }])
  .png()
  .toBuffer();

const adaptiveForeground = await sharp(masterEmblem)
  .resize(720, 720)
  .extend({
    top: 152,
    bottom: 152,
    left: 152,
    right: 152,
    background: { r: 0, g: 0, b: 0, alpha: 0 },
  })
  .png()
  .toBuffer();

const adaptiveMonochrome = await sharp(monochromeEmblem)
  .resize(720, 720)
  .extend({
    top: 152,
    bottom: 152,
    left: 152,
    right: 152,
    background: { r: 0, g: 0, b: 0, alpha: 0 },
  })
  .png()
  .toBuffer();

await Promise.all([
  sharp(appIcon).toFile(join(assetsDir, 'icon-pristino.png')),
  sharp(adaptiveForeground).toFile(
    join(assetsDir, 'android-icon-foreground-pristino.png'),
  ),
  sharp(adaptiveMonochrome).toFile(
    join(assetsDir, 'android-icon-monochrome-pristino.png'),
  ),
  sharp(Buffer.from(lightFullLogoSvg))
    .resize(1024, 1024, { fit: 'contain' })
    .png()
    .toFile(join(assetsDir, 'splash-icon-pristino.png')),
  sharp(Buffer.from(darkFullLogoSvg))
    .resize(1024, 1024, { fit: 'contain' })
    .png()
    .toFile(join(assetsDir, 'splash-icon-pristino-dark.png')),
  sharp(appIcon)
    .resize(192, 192)
    .png()
    .toFile(join(assetsDir, 'favicon-pristino.png')),
  sharp(Buffer.from(lightFullLogoSvg))
    .png()
    .toFile(join(brandDir, 'pristino-full-logo-v4.png')),
  writeFile(
    join(brandDir, 'pristino-full-logo-v4.svg'),
    lightFullLogoSvg,
    'utf8',
  ),
  writeFile(
    join(brandDir, 'pristino-wordmark-v4.svg'),
    wordmarkSvg,
    'utf8',
  ),
]);

console.log('Pristino v4 brand assets generated.');
