const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const varsPath = path.join(ROOT, 'android', 'variables.gradle');
const manifestPath = path.join(ROOT, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');

// 1. Ensure minSdkVersion >= 26 (required by Android Health Connect)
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
    'android.permission.health.READ_WEIGHT',
    'android.permission.health.READ_BLOOD_PRESSURE'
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

  // Add mandatory Health Connect permissions rationale intent filter to MainActivity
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
