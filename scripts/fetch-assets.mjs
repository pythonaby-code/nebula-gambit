import { mkdir, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const PUBLIC_DIR = join(ROOT, 'public');
const UA = 'NebulaGambit/1.0 (https://github.com/nebula-gambit)';

async function existsNonEmpty(path) {
  try {
    const s = await stat(path);
    return s.size > 0;
  } catch {
    return false;
  }
}

async function downloadFile(url, destPath, label) {
  if (await existsNonEmpty(destPath)) {
    const s = await stat(destPath);
    console.log(`[skip] ${label} (${(s.size / 1024).toFixed(1)} KB)`);
    return;
  }
  await mkdir(dirname(destPath), { recursive: true });
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) {
    throw new Error(`Failed to download ${label} from ${url}: HTTP ${res.status} ${res.statusText}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length === 0) {
    throw new Error(`Empty download for ${label} from ${url}`);
  }
  await writeFile(destPath, buf);
  console.log(`[ok]   ${label} (${(buf.length / 1024).toFixed(1)} KB)`);
}

async function downloadPolyHavenModel(slug, resolution, outDir) {
  console.log(`\nFetching Poly Haven model metadata: ${slug} (${resolution})...`);
  const res = await fetch(`https://api.polyhaven.com/files/${slug}`, {
    headers: { 'User-Agent': UA },
  });
  if (!res.ok) {
    throw new Error(`Poly Haven metadata failed for ${slug}: HTTP ${res.status}`);
  }
  const data = await res.json();
  const entry = data?.gltf?.[resolution]?.gltf;
  if (!entry?.url) {
    throw new Error(`Poly Haven model ${slug} missing gltf/${resolution}`);
  }
  const gltfFileName = `${slug}_${resolution}.gltf`;
  await downloadFile(entry.url, join(outDir, gltfFileName), `${slug}/${gltfFileName}`);

  const includes = entry.include || {};
  for (const [relPath, info] of Object.entries(includes)) {
    await downloadFile(info.url, join(outDir, relPath), `${slug}/${relPath}`);
  }
}

async function main() {
  console.log('=== Nebula Gambit Asset Fetcher ===');

  // 1. Stockfish 19 Lite Single-Threaded WASM (GPL-3.0)
  console.log('\nFetching Stockfish 19 Lite Single-Threaded...');
  await downloadFile(
    'https://github.com/nmrugg/stockfish.js/releases/download/v19.0.2/stockfish-19-lite-single.js',
    join(PUBLIC_DIR, 'engine/stockfish-19-lite-single.js'),
    'engine/stockfish-19-lite-single.js'
  );
  await downloadFile(
    'https://github.com/nmrugg/stockfish.js/releases/download/v19.0.2/stockfish-19-lite-single.wasm',
    join(PUBLIC_DIR, 'engine/stockfish-19-lite-single.wasm'),
    'engine/stockfish-19-lite-single.wasm'
  );

  // 2. Poly Haven CC0 3D models
  await downloadPolyHavenModel(
    'chess_set',
    '2k',
    join(PUBLIC_DIR, 'assets/models/chess_set')
  );
  await downloadPolyHavenModel(
    'dining_table',
    '1k',
    join(PUBLIC_DIR, 'assets/models/dining_table')
  );
  await downloadPolyHavenModel(
    'dining_chair_02',
    '1k',
    join(PUBLIC_DIR, 'assets/models/dining_chair_02')
  );

  // 3. Poly Haven CC0 1K HDRIs
  console.log('\nFetching Poly Haven HDRIs...');
  await downloadFile(
    'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/anniversary_lounge_1k.hdr',
    join(PUBLIC_DIR, 'assets/hdri/anniversary_lounge_1k.hdr'),
    'hdri/anniversary_lounge_1k.hdr'
  );
  await downloadFile(
    'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/billiard_hall_1k.hdr',
    join(PUBLIC_DIR, 'assets/hdri/billiard_hall_1k.hdr'),
    'hdri/billiard_hall_1k.hdr'
  );

  // 4. CC0 Rigged Hand (Blender Studio Human Base Meshes via PabloMesquida/the-hand)
  console.log('\nFetching CC0 rigged hand & CC-BY seated opponent...');
  await downloadFile(
    'https://raw.githubusercontent.com/PabloMesquida/the-hand/main/static/hand.glb',
    join(PUBLIC_DIR, 'assets/models/hand.glb'),
    'models/hand.glb'
  );

  // 5. CC-BY 4.0 Rigged Opponent (Khronos glTF-Sample-Assets CesiumMan)
  await downloadFile(
    'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/CesiumMan/glTF-Binary/CesiumMan.glb',
    join(PUBLIC_DIR, 'assets/models/CesiumMan.glb'),
    'models/CesiumMan.glb'
  );

  console.log('\nAll assets fetched successfully!');
}

main().catch((err) => {
  console.error('Asset fetch failed:', err);
  process.exit(1);
});
