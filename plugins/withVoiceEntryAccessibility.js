const { withAndroidManifest, withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const SERVICE_NAME = 'com.nambikkai.voiceentryai.VoiceEntryAccessibilityService';

function withVoiceEntryAccessibility(config) {
  config = withAndroidManifest(config, (mod) => {
    const app = mod.modResults.manifest.application?.[0];
    if (!app) throw new Error('Android application node was not found.');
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
    const packageName = mod.android.package;
    if (!packageName || !/^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/.test(packageName)) {
      throw new Error('Set a valid expo.android.package before enabling Voice Entry accessibility.');
    }
    if (packageName !== 'com.nambikkai.voiceentryai') {
      throw new Error('Voice Entry Accessibility native module requires expo.android.package to remain com.nambikkai.voiceentryai.');
    }
    const resRoot = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/res/xml');
    fs.mkdirSync(resRoot, { recursive: true });

    const xmlSource = `<?xml version="1.0" encoding="utf-8"?>
<accessibility-service xmlns:android="http://schemas.android.com/apk/res/android"
    android:accessibilityEventTypes="typeWindowStateChanged|typeViewFocused|typeViewClicked|typeWindowContentChanged"
    android:accessibilityFeedbackType="feedbackGeneric"
    android:notificationTimeout="100"
    android:canRetrieveWindowContent="true"
    android:description="@string/voice_entry_accessibility_description"
    android:accessibilityFlags="flagReportViewIds|flagRetrieveInteractiveWindows" />
`;

    const valuesRoot = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/res/values');
    fs.mkdirSync(valuesRoot, { recursive: true });
    const stringsPath = path.join(valuesRoot, 'voice_entry_accessibility_strings.xml');
    fs.writeFileSync(stringsPath, `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="voice_entry_accessibility_description">Allows Voice Entry AI to identify the currently focused editable field when you explicitly enable the service. Field contents are not read or sent.</string>
</resources>
`);
    fs.writeFileSync(path.join(resRoot, 'voice_entry_accessibility_service.xml'), xmlSource);
    return mod;
  }]);

  return config;
}

module.exports = withVoiceEntryAccessibility;
