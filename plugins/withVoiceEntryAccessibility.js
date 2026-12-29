const { withAndroidManifest, withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const SERVICE_NAME = 'com.nambikkai.voiceentryai.VoiceEntryAccessibilityService';

function withVoiceEntryAccessibility(config) {
  const packageName = config.android?.package;
  config = withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    const app = manifest.application?.[0];
    if (!app) throw new Error('Android application node was not found.');
    app.$ = app.$ || {};
    manifest['uses-permission'] = manifest['uses-permission'] || [];
    for (const permissionName of [
      'android.permission.FOREGROUND_SERVICE',
      'android.permission.FOREGROUND_SERVICE_MICROPHONE',
      'android.permission.POST_NOTIFICATIONS',
    ]) {
      if (!manifest['uses-permission'].some((item) => item.$?.['android:name'] === permissionName)) {
        manifest['uses-permission'].push({ $: { 'android:name': permissionName } });
      }
    }
    app.service = app.service || [];
    const microphoneServiceName = 'com.nambikkai.voiceentryai.VoiceEntryMicrophoneService';
    if (!app.service.some((item) => item.$?.['android:name'] === microphoneServiceName)) {
      app.service.push({
        $: {
          'android:name': microphoneServiceName,
          'android:label': 'Voice Entry AI Voice Mode',
          'android:exported': 'false',
          'android:foregroundServiceType': 'microphone',
        },
      });
    }
    app.$['android:icon'] = '@mipmap/ic_launcher';
    app.$['android:roundIcon'] = '@mipmap/ic_launcher_round';
    app.service = app.service || [];
    const exists = app.service.some((item) => {
      const name = item.$?.['android:name'];
      return name === SERVICE_NAME || name === '.VoiceEntryAccessibilityService';
    });
    if (!exists) {
      app.service.push({
        $: {
          'android:name': SERVICE_NAME,
          'android:label': 'Voice Entry AI',
          'android:permission': 'android.permission.BIND_ACCESSIBILITY_SERVICE',
          'android:exported': 'true',
        },
        'intent-filter': [{
          action: [{ $: { 'android:name': 'android.accessibilityservice.AccessibilityService' } }],
        }],
        'meta-data': [{
          $: {
            'android:name': 'android.accessibilityservice',
            'android:resource': '@xml/voice_entry_accessibility_service',
          },
        }],
      });
    }
    return mod;
  });

  config = withDangerousMod(config, ['android', async (mod) => {
    if (!packageName || !/^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/.test(packageName)) {
      throw new Error('Set a valid expo.android.package before enabling Voice Entry accessibility.');
    }
    if (packageName !== 'com.nambikkai.voiceentryai') {
      throw new Error('Voice Entry Accessibility native module requires expo.android.package to remain com.nambikkai.voiceentryai.');
    }
    const projectRoot = mod.modRequest.platformProjectRoot;
    const resRoot = path.join(projectRoot, 'app/src/main/res');
    const xmlRoot = path.join(resRoot, 'xml');
    const drawableRoot = path.join(resRoot, 'drawable');
    const mipmapRoot = path.join(resRoot, 'mipmap');
    const adaptiveRoot = path.join(resRoot, 'mipmap-anydpi-v26');
    for (const dir of [xmlRoot, drawableRoot, mipmapRoot, adaptiveRoot]) fs.mkdirSync(dir, { recursive: true });

    const xmlSource = `<?xml version="1.0" encoding="utf-8"?>
<accessibility-service xmlns:android="http://schemas.android.com/apk/res/android"
    android:accessibilityEventTypes="typeWindowStateChanged|typeViewFocused|typeViewClicked|typeWindowContentChanged"
    android:accessibilityFeedbackType="feedbackGeneric"
    android:notificationTimeout="100"
    android:canRetrieveWindowContent="true"
    android:description="@string/voice_entry_accessibility_description"
    android:accessibilityFlags="flagReportViewIds|flagRetrieveInteractiveWindows" />
`;
    const background = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="#080D2B" /><corners android:radius="24dp" />
</shape>
`;
    const foreground = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
    <path android:fillColor="#FFFFFF" android:pathData="M59,13 L82,35 L82,82 Q82,87 77,87 L32,87 Q27,87 27,82 L27,24 Q27,19 32,19 L59,19 Z M59,23 L59,35 L75,35 Z" />
    <path android:fillColor="#536DFF" android:pathData="M36,42 L70,42 L70,47 L36,47 Z M36,53 L65,53 L65,58 L36,58 Z" />
    <path android:fillColor="#00D6A0" android:pathData="M68,64 A10,10 0,1 0,88 64 A10,10 0,1 0,68 64" />
    <path android:fillColor="#FFFFFF" android:pathData="M74,64 L78,68 L85,59 L88,62 L78,73 L71,67 Z" />
    <path android:fillColor="#6F82FF" android:pathData="M15,49 Q15,45 19,45 Q23,45 23,49 L23,60 Q23,64 19,64 Q15,64 15,60 Z M89,49 Q89,45 93,45 Q97,45 97,49 L97,60 Q97,64 93,64 Q89,64 89,60 Z" />
    <path android:fillColor="#FFFFFF" android:pathData="M38,60 A16,16 0,0 1,70 60 L70,68 A16,16 0,0 1,38 68 Z" />
    <path android:fillColor="#273BBD" android:pathData="M50,56 Q54,52 58,56 L58,70 Q54,74 50,70 Z" />
    <path android:fillColor="#FFFFFF" android:pathData="M42,75 Q54,83 66,75 L66,80 Q54,89 42,80 Z M52,81 L56,81 L56,91 L52,91 Z" />
    <path android:fillColor="#7B5CFF" android:pathData="M43,91 L65,91 Q69,91 69,95 L69,97 L39,97 L39,95 Q39,91 43,91 Z" />
</vector>
`;
    const adaptive = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/voice_entry_icon_background" />
    <foreground android:drawable="@drawable/voice_entry_icon_foreground" />
</adaptive-icon>
`;
    fs.writeFileSync(path.join(xmlRoot, 'voice_entry_accessibility_service.xml'), xmlSource);
    fs.writeFileSync(path.join(drawableRoot, 'voice_entry_icon_background.xml'), background);
    fs.writeFileSync(path.join(drawableRoot, 'voice_entry_icon_foreground.xml'), foreground);
    fs.writeFileSync(path.join(mipmapRoot, 'ic_launcher.xml'), foreground);
    fs.writeFileSync(path.join(mipmapRoot, 'ic_launcher_round.xml'), foreground);
    fs.writeFileSync(path.join(adaptiveRoot, 'ic_launcher.xml'), adaptive);
    fs.writeFileSync(path.join(adaptiveRoot, 'ic_launcher_round.xml'), adaptive);

    const valuesRoot = path.join(resRoot, 'values');
    fs.mkdirSync(valuesRoot, { recursive: true });
    fs.writeFileSync(path.join(valuesRoot, 'voice_entry_accessibility_strings.xml'), `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="voice_entry_accessibility_description">Allows Voice Entry AI to identify the currently focused editable field when you explicitly enable the service. Field contents are not read or sent.</string>
</resources>
`);
    return mod;
  }]);
  return config;
}
module.exports = withVoiceEntryAccessibility;
