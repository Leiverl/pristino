const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('sharp');

const assetsDir = path.join(__dirname, 'assets');

async function renderInfographic() {
  const source = path.join(assetsDir, 'pristino-flow-infographic-4k.svg');
  const target = path.join(assetsDir, 'pristino-flow-infographic-4k.png');
  await sharp(await fs.readFile(source), { density: 96 })
    .resize(3840, 2160, { fit: 'fill' })
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toFile(target);
}

async function renderVerticalPoster() {
  const hero = path.join(assetsDir, 'pristino-key-visual-16x9.png');
  const target = path.join(assetsDir, 'pristino-poster-9x16.png');
  const overlay = Buffer.from(`
    <svg width="2160" height="3840" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="shade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#071410" stop-opacity=".05"/>
          <stop offset=".42" stop-color="#071410" stop-opacity=".25"/>
          <stop offset=".62" stop-color="#071410" stop-opacity=".96"/>
          <stop offset="1" stop-color="#071410"/>
        </linearGradient>
      </defs>
      <rect width="2160" height="3840" fill="url(#shade)"/>
      <rect x="150" y="170" width="120" height="120" rx="32" fill="#55C9B1"/>
      <text x="210" y="249" text-anchor="middle" fill="#071410" font-family="Bahnschrift, sans-serif" font-size="50" font-weight="700">PR</text>
      <text x="310" y="248" fill="#FFFFFF" font-family="Georgia, serif" font-size="76" font-weight="700">Pristino</text>
      <text x="150" y="2420" fill="#75D39A" font-family="Bahnschrift, sans-serif" font-size="40" font-weight="700" letter-spacing="8">TRAZABILIDAD SANITARIA</text>
      <text x="150" y="2605" fill="#FFFFFF" font-family="Georgia, serif" font-size="142" font-weight="700">Del campo</text>
      <text x="150" y="2760" fill="#FFFFFF" font-family="Georgia, serif" font-size="142" font-weight="700">al reporte.</text>
      <text x="150" y="2898" fill="#75D39A" font-family="Georgia, serif" font-size="142" font-weight="700">Sin perder la historia.</text>
      <text x="150" y="3065" fill="#C0CEC8" font-family="Bahnschrift, sans-serif" font-size="54">Inspección · Cribado WSSV · Semáforo</text>
      <text x="150" y="3145" fill="#C0CEC8" font-family="Bahnschrift, sans-serif" font-size="54">Laboratorio · Reporte verificable</text>
      <rect x="150" y="3315" width="1860" height="275" rx="54" fill="#0B2E27" stroke="#55C9B1" stroke-opacity=".45" stroke-width="4"/>
      <text x="225" y="3410" fill="#F0C66A" font-family="Bahnschrift, sans-serif" font-size="37" font-weight="700">DEMOSTRACIÓN COMERCIAL</text>
      <text x="225" y="3485" fill="#B5C7BF" font-family="Bahnschrift, sans-serif" font-size="39">El cribado visual no sustituye diagnóstico,</text>
      <text x="225" y="3545" fill="#B5C7BF" font-family="Bahnschrift, sans-serif" font-size="39">certificación de laboratorio ni aprobación regulatoria.</text>
    </svg>
  `);

  await sharp(hero)
    .resize(2160, 3840, { fit: 'cover', position: 'north' })
    .composite([{ input: overlay }])
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toFile(target);
}

Promise.all([renderInfographic(), renderVerticalPoster()]).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
