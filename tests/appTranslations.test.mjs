import test from 'node:test';
import assert from 'node:assert/strict';
import { APP_LANGUAGES, translateAppText } from '../src/core/appTranslations.js';

test('app language choices are Tamil, English and Hindi', () => {
  assert.deepEqual(APP_LANGUAGES.map((item) => item.code), ['ta', 'en', 'hi']);
});

test('core home and scanner labels translate in all supported languages', () => {
  for (const language of ['ta', 'en', 'hi']) {
    assert.ok(translateAppText('Smart Scanner', language));
    assert.ok(translateAppText('Take Photo', language));
    assert.ok(translateAppText('APP_LANGUAGE', language));
    assert.ok(translateAppText('⌂ Menu', language));
    assert.ok(translateAppText('Press back again to exit', language));
    assert.ok(translateAppText('STEP 1 · ACCESSIBILITY PERMISSION', language));
    assert.ok(translateAppText('PDF PREVIEW', language));
    assert.ok(translateAppText('✓ Apply Reviewed Values & Save New PDF', language));
    assert.ok(translateAppText('VOICE_LANGUAGE', language));
    assert.ok(translateAppText('Start Continuous Voice', language));
    assert.ok(translateAppText('சரி, தொடரலாம்', language));
    assert.ok(translateAppText('Privacy: Image OCR on-device-ல் நடைபெறும். எந்த கோப்பும் இப்போது server-க்கு upload செய்யப்படாது. கையெழுத்து மற்றும் தமிழ் OCR துல்லியம் இன்னும் உறுதிப்படுத்தப்படவில்லை; எல்லா முடிவுகளையும் சரிபார்க்கவும்.', language));
    assert.ok(translateAppText('வணக்கம்!', language));
  }
  assert.equal(translateAppText('Smart Scanner', 'en'), 'Smart Scanner');
  assert.equal(translateAppText('வணக்கம்!', 'hi'), 'नमस्ते!');
});

test('unknown text and language safely fall back to source Tamil text', () => {
  assert.equal(translateAppText('unmapped label', 'en'), 'unmapped label');
  assert.equal(translateAppText('வணக்கம்!', 'unknown'), 'வணக்கம்!');
  assert.equal(translateAppText(null, 'en'), null);
});
