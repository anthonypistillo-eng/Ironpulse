const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const androidRes = path.join(ROOT, 'android', 'app', 'src', 'main', 'res');
const varsPath = path.join(ROOT, 'android', 'variables.gradle');
const manifestPath = path.join(ROOT, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');

// 1. Ensure minSdkVersion >= 26 (required by Android Health Connect & Adaptive Icons)
if (fs.existsSync(varsPath)) {
  let vars = fs.readFileSync(varsPath, 'utf8');
  vars = vars.replace(/minSdkVersion\s*=\s*\d+/, 'minSdkVersion = 26');
  fs.writeFileSync(varsPath, vars, 'utf8');
  console.log('Patched android/variables.gradle (minSdkVersion = 26).');
}

// 2. Patch AndroidManifest.xml with Health Connect permissions, queries & Android 14+ intent filters
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf8');

  const permissions = [
    'android.permission.health.READ_STEPS',
    'android.permission.health.READ_HEART_RATE',
    'android.permission.health.READ_RESTING_HEART_RATE',
    'android.permission.health.READ_WEIGHT',
    'android.permission.health.READ_BLOOD_PRESSURE',
    'android.permission.health.READ_EXERCISE'
  ];

  const permBlock = permissions
    .filter((p) => !manifest.includes(p))
    .map((p) => `    <uses-permission android:name="${p}" />`)
    .join('\n');

  if (permBlock) {
    manifest = manifest.replace(
      '<application',
      `${permBlock}\n\n    <queries>\n        <package android:name="com.google.android.apps.healthdata" />\n    </queries>\n\n    <application`
    );
  }

  if (!manifest.includes('androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE')) {
    manifest = manifest.replace(
      '</activity>',
      `            <intent-filter>
                <action android:name="androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE" />
            </intent-filter>
        </activity>

        <activity-alias
            android:name="ViewPermissionUsageActivity"
            android:exported="true"
            android:targetActivity=".MainActivity"
            android:permission="android.permission.START_VIEW_PERMISSION_USAGE">
            <intent-filter>
                <action android:name="android.intent.action.VIEW_PERMISSION_USAGE" />
                <category android:name="android.intent.category.HEALTH_PERMISSIONS" />
            </intent-filter>
        </activity-alias>`
    );
  }

  fs.writeFileSync(manifestPath, manifest, 'utf8');
  console.log('Patched AndroidManifest.xml with Android Health Connect permissions & rationale filters.');
} else {
  console.error('AndroidManifest.xml not found at:', manifestPath);
  process.exit(1);
}

// 3. Apply Custom Orange IronPulse Adaptive App Launcher Icon (matches icon.svg)
const valuesDir = path.join(androidRes, 'values');
const drawableDir = path.join(androidRes, 'drawable');
const drawableV24Dir = path.join(androidRes, 'drawable-v24');
const mipmapAnyDir = path.join(androidRes, 'mipmap-anydpi-v26');

[valuesDir, drawableDir, drawableV24Dir, mipmapAnyDir].forEach((d) =>
  fs.mkdirSync(d, { recursive: true })
);

const bgXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#FC4C02</color>
</resources>
`;

const fgVectorXml = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path
        android:fillColor="#00000000"
        android:strokeColor="#44FFFFFF"
        android:strokeWidth="5"
        android:pathData="M54,26 A28,28 0 1,1 53.99,26 Z" />
    <path
        android:fillColor="#00000000"
        android:strokeColor="#FFFFFF"
        android:strokeWidth="5"
        android:strokeLineCap="round"
        android:pathData="M54,26 A28,28 0 1,1 29.75,68" />
    <path
        android:fillColor="#00000000"
        android:strokeColor="#FFFFFF"
        android:strokeWidth="5.2"
        android:strokeLineCap="round"
        android:strokeLineJoin="round"
        android:pathData="M34,56 L44,56 L49.5,42 L56.5,66 L62.5,49 L66.5,56 L74,56" />
</vector>
`;

const adaptiveIconXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground android:drawable="@drawable/ic_launcher_foreground"/>
</adaptive-icon>
`;

fs.writeFileSync(path.join(valuesDir, 'ic_launcher_background.xml'), bgXml, 'utf8');
fs.writeFileSync(path.join(drawableDir, 'ic_launcher_foreground.xml'), fgVectorXml, 'utf8');
fs.writeFileSync(path.join(drawableV24Dir, 'ic_launcher_foreground.xml'), fgVectorXml, 'utf8');
fs.writeFileSync(path.join(mipmapAnyDir, 'ic_launcher.xml'), adaptiveIconXml, 'utf8');
fs.writeFileSync(path.join(mipmapAnyDir, 'ic_launcher_round.xml'), adaptiveIconXml, 'utf8');
console.log('Applied orange IronPulse adaptive launcher icon.');
