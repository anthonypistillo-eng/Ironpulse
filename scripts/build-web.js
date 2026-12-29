const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'www');

const WEB_FILES = [
  'index.html',
  'styles.css',
  'data.js',
  'charts.js',
  'health_import.js',
  'cloud_sync.js',
  'native_health.js',
  'exercise_demos.js',
  'app.js',
  'manifest.json',
  'sw.js',
  'icon.svg',
  'privacy-policy.html'
];

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

for (const file of WEB_FILES) {
  const src = path.join(ROOT, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(OUT, file));
  }
}

console.log(`Built www/ with ${WEB_FILES.length} files.`);
