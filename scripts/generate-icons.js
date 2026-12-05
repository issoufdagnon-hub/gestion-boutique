#!/usr/bin/env node
// Génère les icônes Android PNG à partir d'un canvas (sans dépendance externe)
// Utilise le module sharp si disponible, sinon crée des PNG basiques via HTML canvas

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const RESDIR = path.join('android', 'app', 'src', 'main', 'res');

const SIZES = {
  'mipmap-mdpi': 48,
  'mipmap-hdpi': 72,
  'mipmap-xhdpi': 96,
  'mipmap-xxhdpi': 144,
  'mipmap-xxxhdpi': 192,
};

// Supprimer les adaptive icons XML de Capacitor
const anydpiDir = path.join(RESDIR, 'mipmap-anydpi-v26');
if (fs.existsSync(anydpiDir)) {
  fs.rmSync(anydpiDir, { recursive: true });
  console.log('  ✗ Supprimé mipmap-anydpi-v26');
}

// Essayer d'installer sharp temporairement
try {
  execSync('npm install --no-save sharp@0.33.2 2>/dev/null', { stdio: 'pipe' });
} catch {
  console.log('  ⚠ sharp non disponible, tentative avec @napi-rs/canvas');
  try {
    execSync('npm install --no-save @napi-rs/canvas@0.1.44 2>/dev/null', { stdio: 'pipe' });
  } catch {
    // On continue quand même
  }
}

async function generateWithSharp() {
  const sharp = require('sharp');
  const svgPath = path.join('public', 'icon.svg');
  const svgBuffer = fs.readFileSync(svgPath);

  for (const [dir, size] of Object.entries(SIZES)) {
    const outDir = path.join(RESDIR, dir);
    fs.mkdirSync(outDir, { recursive: true });

    const pngBuffer = await sharp(svgBuffer)
      .resize(size, size)
      .png()
      .toBuffer();

    fs.writeFileSync(path.join(outDir, 'ic_launcher.png'), pngBuffer);
    fs.writeFileSync(path.join(outDir, 'ic_launcher_round.png'), pngBuffer);
    console.log(`  ✓ ${dir} → ${size}x${size}`);
  }
}

function generateFallbackPNG(size) {
  // Crée un PNG minimal avec fond bleu #1e40af et texte "GB"
  // Format PNG basique : header + IHDR + IDAT (non compressé) + IEND
  // On utilise un SVG converti via resvg-js ou on crée un SVG inline

  // Approche simple : écrire le SVG comme fichier et utiliser resvg
  try {
    execSync('npm install --no-save @resvg/resvg-js@2.6.0 2>/dev/null', { stdio: 'pipe' });
    const { Resvg } = require('@resvg/resvg-js');
    const svgContent = fs.readFileSync(path.join('public', 'icon.svg'), 'utf8');
    const resvg = new Resvg(svgContent, {
      fitTo: { mode: 'width', value: size },
    });
    const pngData = resvg.render();
    return pngData.asPng();
  } catch {
    return null;
  }
}

async function main() {
  console.log('=== Génération des icônes Android ===');

  try {
    await generateWithSharp();
    console.log('=== Icônes générées avec sharp ===');
    return;
  } catch (e) {
    console.log('  sharp échoué, essai resvg...');
  }

  // Fallback : resvg-js
  let ok = false;
  for (const [dir, size] of Object.entries(SIZES)) {
    const outDir = path.join(RESDIR, dir);
    fs.mkdirSync(outDir, { recursive: true });
    const png = generateFallbackPNG(size);
    if (png) {
      fs.writeFileSync(path.join(outDir, 'ic_launcher.png'), png);
      fs.writeFileSync(path.join(outDir, 'ic_launcher_round.png'), png);
      console.log(`  ✓ ${dir} → ${size}x${size}`);
      ok = true;
    }
  }

  if (ok) {
    console.log('=== Icônes générées avec resvg ===');
  } else {
    console.error('❌ Impossible de générer les icônes');
    process.exit(1);
  }
}

main();
