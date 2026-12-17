const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname);
const BACKEND_DIR = path.join(ROOT, 'Backend');
const FRONTEND_DIR = path.join(ROOT, 'Frontend');
const OUT_DIR = path.join(ROOT, 'hostinger-build');

function copyDir(src, dest, excludeNames = []) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (excludeNames.includes(entry.name)) continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath, excludeNames);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

console.log('[Build] Preparing unified Hostinger build (Backend + Frontend in one app)...');

if (fs.existsSync(OUT_DIR)) {
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
}
fs.mkdirSync(OUT_DIR, { recursive: true });

// 1. Copy backend source & server entry point
copyDir(path.join(BACKEND_DIR, 'src'), path.join(OUT_DIR, 'src'));
fs.copyFileSync(path.join(BACKEND_DIR, 'server.js'), path.join(OUT_DIR, 'server.js'));
fs.copyFileSync(path.join(BACKEND_DIR, '.env.example'), path.join(OUT_DIR, '.env.example'));

// 2. Copy frontend into unified `public/` folder (excluding vercel.json)
copyDir(FRONTEND_DIR, path.join(OUT_DIR, 'public'), ['vercel.json']);

// 3. Generate clean production package.json for Hostinger Node.js
const backendPkg = JSON.parse(fs.readFileSync(path.join(BACKEND_DIR, 'package.json'), 'utf8'));
const prodPkg = {
  name: 'taskpulse-employee-management',
  version: backendPkg.version || '1.0.0',
  description: 'Unified Employee Task Management System (Backend API + Frontend PWA)',
  main: 'server.js',
  engines: {
    node: '>=18.0.0',
  },
  scripts: {
    start: 'node server.js',
    seed: 'node src/scripts/seed.js',
  },
  dependencies: backendPkg.dependencies,
};
fs.writeFileSync(path.join(OUT_DIR, 'package.json'), JSON.stringify(prodPkg, null, 2) + '\n');

// 4. Copy package-lock.json if present for deterministic installs
const lockPath = path.join(BACKEND_DIR, 'package-lock.json');
if (fs.existsSync(lockPath)) {
  fs.copyFileSync(lockPath, path.join(OUT_DIR, 'package-lock.json'));
}

console.log(`[Build] Unified Hostinger build ready at: ${OUT_DIR}`);
