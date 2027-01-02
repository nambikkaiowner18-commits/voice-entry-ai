import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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

test('permission notices can be retranslated after the user changes app language', () => {
  const tamil = translateAppText('Microphone permission அனுமதிக்கப்பட்டது. Voice Mode பயன்படுத்தத் தயாராக உள்ளது.', 'ta');
  assert.equal(translateAppText(tamil, 'en'), 'Microphone permission is granted. Voice Mode is ready.');
  assert.equal(translateAppText(tamil, 'hi'), 'Microphone की अनुमति मिल गई है। Voice Mode तैयार है।');
});

test('Android app manifest explicitly requests microphone permission', () => {
  const appConfig = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8'));
  assert.ok(appConfig.expo.android.permissions.includes('android.permission.RECORD_AUDIO'));
});

test('unknown text and language safely fall back to source Tamil text', () => {
  assert.equal(translateAppText('unmapped label', 'en'), 'unmapped label');
  assert.equal(translateAppText('வணக்கம்!', 'unknown'), 'வணக்கம்!');
  assert.equal(translateAppText(null, 'en'), null);
});


test('authentication prompts and input hints translate in all supported languages', () => {
  const keys = [
    'Supabase setup required',
    'Configure the Project URL and Publishable Key in the app environment.',
    'Details required',
    'Enter both your email and password.',
    'Check your password',
    'Use a password with at least 6 characters.',
    'Check the name',
    'The name must be 80 characters or fewer.',
    'Email confirmation required',
    'Open the confirmation link sent by Supabase, then log in.',
    'Email required',
    'Enter your email to receive a password reset link.',
    'Email sent',
    'A password reset link has been sent to your email.',
    'Something went wrong',
    'Login problem',
    'Logout problem',
    'Email address',
    'At least 6 characters',
  ];
  for (const key of keys) {
    assert.equal(translateAppText(key, 'en'), key, key + ' should remain readable in English');
    assert.notEqual(translateAppText(key, 'ta'), key, key + ' should have a Tamil translation');
    assert.notEqual(translateAppText(key, 'hi'), key, key + ' should have a Hindi translation');
  }
});

test('remaining authentication, PDF loading and accessibility labels translate in all supported languages', () => {
  const keys = [
    'உங்கள் email',
    'குறைந்தது 6 எழுத்துகள்',
    'Page',
    'of',
    'Loading document...',
    'Checking...',
  ];
  const tamilSourceKeys = ['உங்கள் email', 'குறைந்தது 6 எழுத்துகள்'];
  const englishSourceKeys = ['Page', 'of', 'Loading document...', 'Checking...'];
  for (const key of tamilSourceKeys) {
    const expectedTamil = {
      'உங்கள் email': 'உங்கள் மின்னஞ்சல் முகவரி',
      'குறைந்தது 6 எழுத்துகள்': 'குறைந்தது 6 எழுத்துகள் கொண்ட கடவுச்சொல்',
    }[key] || key;
    assert.equal(translateAppText(key, 'ta'), expectedTamil, key + ' should have the expected Tamil wording');
    assert.notEqual(translateAppText(key, 'en'), key, key + ' should have an English translation');
    assert.notEqual(translateAppText(key, 'hi'), key, key + ' should have a Hindi translation');
  }
  for (const key of englishSourceKeys) {
    assert.equal(translateAppText(key, 'en'), key, key + ' should remain readable in English');
    assert.notEqual(translateAppText(key, 'ta'), key, key + ' should have a Tamil translation');
    assert.notEqual(translateAppText(key, 'hi'), key, key + ' should have a Hindi translation');
  }
  assert.equal(translateAppText('Page', 'en'), 'Page');
  assert.equal(translateAppText('Loading document...', 'ta'), 'ஆவணம் ஏற்றப்படுகிறது...');
});

test('PDF and accessibility status messages translate in Tamil, English and Hindi', () => {
  const keys = [
    'PDF பக்க எண்ணிக்கை மாறியுள்ளது. Preview-ஐ மீண்டும் திறக்கவும்.',
    'PDF இரண்டு கோப்புகளாக பிரிக்கப்பட்டது. Selected: ',
    'Password பாதுகாப்பு PDF உருவாக்க முடியவில்லை: ',
    'இந்த Development Build-ல் PDF Compression native module கிடைக்கவில்லை.',
    'Scanned PDF OCR · Page ',
    'Field suggestion(s) கிடைத்தன.',
    'Accessibility service பதிலளிக்கவில்லை. Permission மற்றும் Service இணைப்பைச் சரிபார்த்து புதிய Field-ஐத் தேர்ந்தெடுக்கவும்.',
  ];
  for (const key of keys) {
    if (key === 'Scanned PDF OCR · Page ') {
      assert.equal(translateAppText(key, 'en'), key, key + ' should preserve English source text');
      assert.notEqual(translateAppText(key, 'ta'), key, key + ' should have a Tamil translation');
      assert.notEqual(translateAppText(key, 'hi'), key, key + ' should have a Hindi translation');
    } else {
      assert.equal(translateAppText(key, 'ta'), key, key + ' should preserve Tamil source text');
      assert.notEqual(translateAppText(key, 'en'), key, key + ' should have an English translation');
      assert.notEqual(translateAppText(key, 'hi'), key, key + ' should have a Hindi translation');
    }
  }
});
