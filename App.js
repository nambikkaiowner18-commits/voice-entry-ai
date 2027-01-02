import React, { useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  SafeAreaView, ScrollView, StyleSheet, Text, TextInput, Platform, Image, Share, AppState, BackHandler, Animated,
  TouchableOpacity, View, Alert, ActivityIndicator, ToastAndroid,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { scanDocument } from 'expo-document-scanner';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { parseCsvRows, parseDocxText, parseExcelBase64 } from './src/core/documentReader';
import { DEFAULT_MAX_FILE_SIZE, getAllowedMimeTypes, validatePickedFile } from './src/core/filePolicy';
import { unzipSync, strFromU8 } from 'fflate';
import * as XLSX from 'xlsx';
import { extractText as extractPdfText, getPageCount as getPdfPageCount, isAvailable as isPdfTextExtractionAvailable } from 'expo-pdf-text-extract';
import { getPdfLibrary, withPdfDocument } from 'react-native-pdf-jsi';
import { PdfView } from 'react-native-pdf-jsi';
import { PdfFiles } from 'react-native-pdf-jsi';
import { decode as decodeBase64 } from 'base64-arraybuffer';
import TextRecognition, { TextRecognitionScript } from '@react-native-ml-kit/text-recognition';
import { OCR_SCRIPT_OPTIONS, OCR_UNSUPPORTED_SCRIPTS } from './src/core/ocrScripts';
import { APP_LANGUAGES, translateAppText } from './src/core/appTranslations';
import { buildPdfOcrSummary } from './src/core/pdfOcrSummary';
import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from 'expo-speech-recognition';
import { createForm, FIELD_TYPES, validateForm, validateField, normalizeSpokenDigits, suggestFieldsFromOcr, protectExistingOcrSuggestions } from './src/core/formEngine';
import { parseVoiceFieldCommand } from './src/core/voiceFormParser';
import { parsePdfFormVoiceCommand } from './src/core/pdfVoiceMapper';
import { parseFocusedFieldUtterance, validateFocusedFieldValue } from './src/core/externalFieldParser';
import { isAccessibilityServiceEnabled, isAccessibilityServiceConnected, getFocusedAccessibilityFieldInfo, openAccessibilitySettings, requestConfirmedExternalInsert, startVoiceForegroundService, stopVoiceForegroundService, insertIntoFocusedAccessibilityField } from './modules/voice-entry-accessibility';
import {
  isSupabaseConfigured, isSupabaseProjectAllowed,
  createEmailAccount, signInWithEmail, sendPasswordReset, signOutUser,
  subscribeToAuth, fetchMyProfile, saveMyProfile,
} from './src/supabase';

const PERSONAL_FORM = createForm({
  id: 'personal-details',
  title: 'Personal Details',
  fields: [
    { id: 'fullName', label: 'முழுப் பெயர் / Full Name', type: FIELD_TYPES.TEXT, required: true },
    { id: 'phone', label: 'மொபைல் எண் / Mobile Number', type: FIELD_TYPES.PHONE, required: true },
    { id: 'email', label: 'மின்னஞ்சல் / Email', type: FIELD_TYPES.EMAIL },
    { id: 'age', label: 'வயது / Age', type: FIELD_TYPES.NUMBER },
    { id: 'address', label: 'முகவரி / Address', type: FIELD_TYPES.TEXT },
  ],
});

const LANGUAGES = [
  { label: 'தமிழ்', code: 'ta-IN' },
  { label: 'English', code: 'en-IN' },
  { label: 'हिन्दी', code: 'hi-IN' },
];

export default function App() {
  const [user, setUser] = useState(null);
  const previousAuthUserIdRef = useRef(null);
  const [authReady, setAuthReady] = useState(false);
  const [authMode, setAuthMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [signupName, setSignupName] = useState('');
  const [busy, setBusy] = useState(false);
  const [profileName, setProfileName] = useState('');
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileNotice, setProfileNotice] = useState('');
  const [language, setLanguage] = useState('ta-IN');
  const [appLanguage, setAppLanguage] = useState('ta');
  const [appLanguageReady, setAppLanguageReady] = useState(false);
  const t = (value) => translateAppText(value, appLanguage);
  const localizedFieldLabel = (field) => {
    if (appLanguage === 'hi') return ({ fullName: 'पूरा नाम', phone: 'मोबाइल नंबर', email: 'ईमेल', age: 'उम्र', address: 'पता' })[field.id] || field.label;
    if (appLanguage === 'en') return field.label.split('/').pop()?.trim() || field.label;
    return field.label;
  };
  const changeAppLanguage = (code) => {
    setAppLanguage(code);
    // Keep the speech language aligned with the selected app language by default.
    // Users can still choose a different voice language from the Voice Language control.
    const matchingVoiceLanguage = { ta: 'ta-IN', en: 'en-IN', hi: 'hi-IN' }[code];
    if (matchingVoiceLanguage) setLanguage(matchingVoiceLanguage);
    // Status text is stored as translated strings. Re-translate it as well so
    // switching the app language updates the currently visible notices immediately.
    setMessage((current) => translateAppText(current, code));
    setFormNotice((current) => translateAppText(current, code));
    setScanNotice((current) => translateAppText(current, code));
    setProfileNotice((current) => translateAppText(current, code));
    setPendingExternalError((current) => translateAppText(current, code));
    setPdfPreviewError((current) => translateAppText(current, code));
    AsyncStorage.setItem('voice-entry-ai-app-language-v1', code).catch(() => {});
  };
  const renderAppLanguageSelector = () => (
    <View style={styles.languagePanel}>
      <Text style={styles.languageLabel}>{t('APP_LANGUAGE')}</Text>
      <View style={styles.languageRow}>
        {APP_LANGUAGES.map((item) => (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('APP_LANGUAGE') + ': ' + item.label} key={item.code} style={[styles.languageButton, appLanguage === item.code && styles.languageSelected]} onPress={() => changeAppLanguage(item.code)}>
            <Text style={[styles.languageText, appLanguage === item.code && styles.languageTextSelected]}>{item.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
  const [recognizing, setRecognizing] = useState(false);
  const [listeningEnabled, setListeningEnabled] = useState(false);
  const [listeningPaused, setListeningPaused] = useState(false);
  const listeningEnabledRef = useRef(false);
  const listeningPausedRef = useRef(false);
  const restartTimerRef = useRef(null);
  const sessionStartingRef = useRef(false);
  const languageRef = useRef(language);

  useEffect(() => { languageRef.current = language; }, [language]);
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem('voice-entry-ai-app-language-v1')
      .then((saved) => { if (active && ['ta', 'en', 'hi'].includes(saved)) setAppLanguage(saved); })
      .catch(() => {})
      .finally(() => { if (active) setAppLanguageReady(true); });
    return () => { active = false; };
  }, []);
  useEffect(() => () => {
    listeningEnabledRef.current = false;
    if (restartTimerRef.current) clearTimeout(restartTimerRef.current);
    try { ExpoSpeechRecognitionModule.abort(); } catch (_) {}
    stopVoiceForegroundService().catch(() => {});
  }, []);

  const startRecognitionSession = () => {
    if (!listeningEnabledRef.current || listeningPausedRef.current || sessionStartingRef.current) return;
    sessionStartingRef.current = true;
    try {
      ExpoSpeechRecognitionModule.start({
        lang: languageRef.current,
        interimResults: true,
        continuous: Platform.OS === 'ios' || Number(Platform.Version) > 32,
        maxAlternatives: 1,
        addsPunctuation: true,
      });
    } catch (error) {
      sessionStartingRef.current = false;
      listeningEnabledRef.current = false;
      listeningPausedRef.current = false;
      setListeningEnabled(false);
      setListeningPaused(false);
      setRecognizing(false);
      if (restartTimerRef.current) clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
      setMessage(t('Voice Recognition தொடங்கவில்லை. Permission அல்லது Speech Service சரிபார்த்து மீண்டும் Start செய்யுங்கள்.'));
      stopVoiceForegroundService().catch(() => {});
    }
  };

  const scheduleRecognitionRestart = () => {
    if (!listeningEnabledRef.current || listeningPausedRef.current) return;
    if (restartTimerRef.current) clearTimeout(restartTimerRef.current);
    restartTimerRef.current = setTimeout(() => {
      restartTimerRef.current = null;
      startRecognitionSession();
    }, 800);
  };

  const stopListening = () => {
    listeningEnabledRef.current = false;
    listeningPausedRef.current = false;
    setListeningEnabled(false);
    setListeningPaused(false);
    if (restartTimerRef.current) clearTimeout(restartTimerRef.current);
    restartTimerRef.current = null;
    try { ExpoSpeechRecognitionModule.stop(); } catch (_) {}
    stopVoiceForegroundService().catch(() => {});
    setMessage(t('Voice Mode நிறுத்தப்பட்டது.'));
  };

  const pauseListening = () => {
    listeningPausedRef.current = true;
    setListeningPaused(true);
    if (restartTimerRef.current) clearTimeout(restartTimerRef.current);
    restartTimerRef.current = null;
    try { ExpoSpeechRecognitionModule.stop(); } catch (_) {}
    stopVoiceForegroundService().catch(() => {});
    setMessage(t('Voice Mode Pause செய்யப்பட்டது.'));
  };

  const resumeListening = async () => {
    if (Platform.OS === 'android') {
      const foregroundStarted = await startVoiceForegroundService();
      if (!foregroundStarted) {
        setMessage(t('Background Voice Mode service தொடங்கவில்லை. App-ஐ திறந்த நிலையில் மீண்டும் முயற்சிக்கவும்.'));
        return;
      }
    }
    listeningPausedRef.current = false;
    setListeningPaused(false);
    setMessage(t('மீண்டும் கேட்கத் தொடங்குகிறது...'));
    startRecognitionSession();
  };
  const [transcript, setTranscript] = useState('');
  const finalTranscriptRef = useRef('');
  const [message, setMessage] = useState('மொழியைத் தேர்ந்தெடுத்து பேசத் தொடங்குங்கள்.');
  const [screen, setScreen] = useState('home');
  const lastBackPressRef = useRef(0);
  const permissionIntroShownRef = useRef(false);
  const [accessibilityEnabled, setAccessibilityEnabled] = useState(false);
  const [accessibilityConnected, setAccessibilityConnected] = useState(false);
  const [accessibilityCheckBusy, setAccessibilityCheckBusy] = useState(false);
  const settingsGuidePulse = useRef(new Animated.Value(0)).current;
  const [focusedExternalField, setFocusedExternalField] = useState(null);
  const [focusedFieldCheckBusy, setFocusedFieldCheckBusy] = useState(false);
  const [pendingExternalValue, setPendingExternalValue] = useState('');
  const [pendingExternalTarget, setPendingExternalTarget] = useState(null);
  const [pendingExternalError, setPendingExternalError] = useState('');
  const [externalInsertBusy, setExternalInsertBusy] = useState(false);
  const [formValues, setFormValues] = useState({});
  const [pendingField, setPendingField] = useState(null);
  const [ocrSuggestionQueue, setOcrSuggestionQueue] = useState([]);
  const [formNotice, setFormNotice] = useState('Field பெயருடன் மதிப்பையும் சொல்லுங்கள்.');
  const [scanImage, setScanImage] = useState(null);
  const [scanFile, setScanFile] = useState(null);
  const [ocrText, setOcrText] = useState('');
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrScriptKey, setOcrScriptKey] = useState('LATIN');
  const [scanNotice, setScanNotice] = useState('படம் எடுக்கவும் அல்லது Gallery-யிலிருந்து தேர்ந்தெடுக்கவும்.');
  const [documentText, setDocumentText] = useState('');
  const [documentBusy, setDocumentBusy] = useState(false);
  const documentReadLockRef = useRef(false);
  const imageOcrLockRef = useRef(false);
  const pdfViewerRef = useRef(null);
  const [pdfPreviewOpen, setPdfPreviewOpen] = useState(false);
  const [pdfCurrentPage, setPdfCurrentPage] = useState(1);
  const [pdfTotalPages, setPdfTotalPages] = useState(0);
  const [pdfPreviewError, setPdfPreviewError] = useState('');
  const [pdfPageSelection, setPdfPageSelection] = useState('1');
  const [pdfExportBusy, setPdfExportBusy] = useState(false);
  const pdfExportLockRef = useRef(false);
  const pdfLocalSaveLockRef = useRef(false);
  const [pdfMergeFile, setPdfMergeFile] = useState(null);
  const [pdfMergeBusy, setPdfMergeBusy] = useState(false);
  const [pdfCompressLevel, setPdfCompressLevel] = useState(6);
  const [pdfCompressBusy, setPdfCompressBusy] = useState(false);
  const [pdfPageOrder, setPdfPageOrder] = useState('');
  const [pdfPassword, setPdfPassword] = useState('');
  const [pdfPasswordBusy, setPdfPasswordBusy] = useState(false);
  const [pdfWatermarkText, setPdfWatermarkText] = useState('CONFIDENTIAL');
  const [pdfAddPageNumbers, setPdfAddPageNumbers] = useState(true);
  const [pdfMarkBusy, setPdfMarkBusy] = useState(false);
  const [pdfSearchTerm, setPdfSearchTerm] = useState('');
  const [pdfSearchResults, setPdfSearchResults] = useState([]);
  const [pdfSearchBusy, setPdfSearchBusy] = useState(false);
  const [pdfBookmarks, setPdfBookmarks] = useState([]);
  const [pdfOutline, setPdfOutline] = useState([]);
  const [pdfBookmarkTitle, setPdfBookmarkTitle] = useState('');
  const [pdfNoteText, setPdfNoteText] = useState('');
  const [pdfNotes, setPdfNotes] = useState([]);
  const [pdfAnnotationBusy, setPdfAnnotationBusy] = useState(false);
  const [pdfFormFields, setPdfFormFields] = useState([{ id: 'field-1', label: '', value: '' }]);
  const [pdfDetectedFields, setPdfDetectedFields] = useState([]);
  const [pdfDetectedValues, setPdfDetectedValues] = useState({});
  const [pendingPdfVoiceField, setPendingPdfVoiceField] = useState(null);
  const [pdfFieldsBusy, setPdfFieldsBusy] = useState(false);
  const [pdfTypedSignature, setPdfTypedSignature] = useState('');
  const [pdfFillBusy, setPdfFillBusy] = useState(false);

  useEffect(() => {
    if (screen === 'crossApp') return;
    // A cross-app insertion preview is valid only while its target screen is active.
    setPendingExternalValue('');
    setPendingExternalTarget(null);
    setPendingExternalError('');
    setFocusedExternalField(null);
  }, [screen]);

  useEffect(() => {
    const pulse = Animated.loop(Animated.sequence([
      Animated.timing(settingsGuidePulse, { toValue: 0.35, duration: 650, useNativeDriver: true }),
      Animated.timing(settingsGuidePulse, { toValue: 0, duration: 650, useNativeDriver: true }),
    ]));
    if (screen === 'crossApp' && !accessibilityEnabled) pulse.start();
    else pulse.stop();
    return () => pulse.stop();
  }, [screen, accessibilityEnabled, settingsGuidePulse]);

  useEffect(() => {
    if (screen !== 'crossApp') return undefined;
    let alive = true;
    const refreshAccessibilityStatus = async () => {
      setAccessibilityCheckBusy(true);
      const [enabled, connected, focusedField] = await Promise.all([
        isAccessibilityServiceEnabled(),
        isAccessibilityServiceConnected(),
        getFocusedAccessibilityFieldInfo(),
      ]);
      if (alive) {
        setAccessibilityEnabled(enabled);
        setAccessibilityConnected(connected);
        setFocusedExternalField(focusedField);
        setAccessibilityCheckBusy(false);
      }
    };
    refreshAccessibilityStatus();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshAccessibilityStatus();
    });
    return () => {
      alive = false;
      subscription.remove();
    };
  }, [screen]);

  useEffect(() => subscribeToAuth((nextUser) => {
    setUser(nextUser);
    setAuthReady(true);
  }), []);

  // Explain permissions once before the user first opens camera or starts voice mode.
  useEffect(() => {
    if (!authReady || !appLanguageReady || permissionIntroShownRef.current) return;
    permissionIntroShownRef.current = true;
    let active = true;
    AsyncStorage.getItem('voice-entry-ai-permission-intro-v2')
      .then((seen) => {
        if (!active || seen) return;
        Alert.alert(
          t('Voice Entry AI அனுமதிகள்'),
          t('இந்த App-ல் Voice Entry-க்கு Microphone, ஆவணப் படம் எடுக்க Camera, படங்களைத் தேர்வு செய்ய Photos அனுமதி தேவை. ஒவ்வொரு வசதியையும் முதலில் பயன்படுத்தும்போது Android அனுமதி கேட்கும். All Apps Assistant பயன்படுத்தினால் Accessibility அனுமதியை Android Settings-ல் நீங்களே இயக்க வேண்டும். தேவையில்லாத அனுமதியை வழங்க வேண்டாம்.'),
          [{ text: t('சரி, தொடரலாம்'), onPress: () => {
            AsyncStorage.setItem('voice-entry-ai-permission-intro-v2', '1').catch(() => {});
            // Ask for microphone and speech-recognition permissions during first app setup,
            // using Android's native runtime permission dialog (not the Settings screen).
            ExpoSpeechRecognitionModule.requestPermissionsAsync()
              .then((permission) => {
                if (permission?.granted) setMessage(t('Microphone permission அனுமதிக்கப்பட்டது. Voice Mode பயன்படுத்தத் தயாராக உள்ளது.'));
                else setMessage(t('Microphone permission வழங்கப்படவில்லை. Voice Mode தொடங்கும்போது மீண்டும் அனுமதி கேட்கலாம்.'));
              })
              .catch(() => setMessage(t('Microphone permission கேட்க முடியவில்லை. Voice Mode-ல் Start அழுத்தி மீண்டும் முயற்சிக்கவும்.')));
          } }],
          { cancelable: false },
        );
      })
      .catch(() => {});
    return () => { active = false; };
  }, [authReady, appLanguageReady]);

  // Android Back always returns to the in-app menu instead of closing a feature screen.
  useEffect(() => {
    if (Platform.OS !== 'android' || !user) return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (screen !== 'home') {
        if (listeningEnabledRef.current) stopListening();
        setPendingField(null);
        setScreen('home');
        return true;
      }
      const now = Date.now();
      if (now - lastBackPressRef.current < 2000) {
        BackHandler.exitApp();
        return true;
      }
      lastBackPressRef.current = now;
      ToastAndroid.show(t('Press back again to exit'), ToastAndroid.SHORT);
      return true;
    });
    return () => subscription.remove();
  }, [screen, user?.id, appLanguage]);

  // Clear transient personal data whenever the authenticated account changes.
  // Device-stored PDF notes/bookmarks remain separated by account-specific keys.
  useEffect(() => {
    const nextUserId = user?.id ?? null;
    if (previousAuthUserIdRef.current === nextUserId) return;
    previousAuthUserIdRef.current = nextUserId;

    listeningEnabledRef.current = false;
    listeningPausedRef.current = false;
    sessionStartingRef.current = false;
    if (restartTimerRef.current) clearTimeout(restartTimerRef.current);
    restartTimerRef.current = null;
    try { ExpoSpeechRecognitionModule.abort(); } catch (_) {}
    stopVoiceForegroundService().catch(() => {});
    setListeningEnabled(false);
    setListeningPaused(false);
    setRecognizing(false);
    setTranscript('');
    finalTranscriptRef.current = '';
    setMessage(t('மொழியைத் தேர்ந்தெடுத்து பேசத் தொடங்குங்கள்.'));

    setPassword('');
    setSignupName('');
    setProfileName('');
    setProfileNotice('');
    setPendingExternalValue('');
    setPendingExternalTarget(null);
    setPendingExternalError('');
    setFocusedExternalField(null);
    setFormValues({});
    setPendingField(null);
    setOcrSuggestionQueue([]);
    setScanImage(null);
    setScanFile(null);
    setOcrText('');
    setDocumentText('');
    setPdfMergeFile(null);
    setPdfPassword('');
    setPdfSearchTerm('');
    setPdfSearchResults([]);
    setPdfBookmarks([]);
    setPdfNotes([]);
    setPdfNoteText('');
    setPdfBookmarkTitle('');
    setPdfFormFields([{ id: 'field-1', label: '', value: '' }]);
    setPdfDetectedFields([]);
    setPdfDetectedValues({});
    setPendingPdfVoiceField(null);
    setPdfTypedSignature('');
    setPdfPreviewOpen(false);
    setPdfTotalPages(0);
    setPdfCurrentPage(1);
    setScreen('home');
  }, [user?.id]);

  useEffect(() => {
    if (screen !== 'profile' || !user) return undefined;
    let alive = true;
    setProfileLoading(true);
    setProfileNotice('');
    setProfileName(String(user.user_metadata?.display_name || user.user_metadata?.full_name || ''));
    fetchMyProfile()
      .then(({ data, error }) => {
        if (error) throw error;
        if (alive && data) setProfileName(data.display_name || '');
      })
      .catch((error) => {
        if (alive) setProfileNotice(
          /profiles|schema cache|does not exist/i.test(String(error?.message || ''))
            ? t('Profile database இன்னும் அமைக்கப்படவில்லை. Supabase SQL Editor-ல் repository migration-ஐ முதலில் Run செய்யுங்கள்.')
            : t('Profile விவரங்களைப் பெற முடியவில்லை. இணைய இணைப்பைச் சரிபார்த்து மீண்டும் திறக்கவும்.')
        );
      })
      .finally(() => { if (alive) setProfileLoading(false); });
    return () => { alive = false; };
  }, [screen, user?.id]);


  useSpeechRecognitionEvent('start', () => {
    sessionStartingRef.current = false;
    setRecognizing(true);
    setMessage(t('🎙️ தொடர்ந்து கேட்கிறது... நீங்கள் பேசலாம்.'));
  });
  useSpeechRecognitionEvent('end', () => {
    sessionStartingRef.current = false;
    setRecognizing(false);
    if (listeningEnabledRef.current && !listeningPausedRef.current) {
      setMessage(t('குரல் இணைப்பு மீண்டும் தொடங்குகிறது...'));
      scheduleRecognitionRestart();
    } else if (!listeningPausedRef.current) {
      setMessage(t('Voice Mode நிறுத்தப்பட்டது.'));
    }
  });
  useSpeechRecognitionEvent('result', async (event) => {
    // Ignore late native events after Stop/Pause so stale speech cannot create a pending field value.
    if (!listeningEnabledRef.current || listeningPausedRef.current) return;
    const speechResult = event.results?.[0];
    const spokenText = speechResult?.transcript ?? '';
    const isFinalResult = speechResult?.isFinal === true;
    if (spokenText) {
      if (isFinalResult) {
        finalTranscriptRef.current = (finalTranscriptRef.current ? finalTranscriptRef.current + ' ' : '') + spokenText;
        setTranscript(finalTranscriptRef.current);
        if (screen === 'crossApp' || (Platform.OS === 'android' && AppState.currentState !== 'active')) {
          // Refresh field metadata at the moment speech arrives. Accessibility
          // only supplies structure (hint/type/IDs), never the field's contents.
          const currentField = await getFocusedAccessibilityFieldInfo();
          const parsedExternalValue = parseFocusedFieldUtterance(currentField?.hint, spokenText);
          const checkedExternalValue = validateFocusedFieldValue(currentField?.inputKind, parsedExternalValue);
          const target = currentField ? {
            appPackage: currentField.appPackage,
            viewId: currentField.viewId,
            windowId: currentField.windowId,
          } : null;

          // When the user has switched to another app, fill the exact focused
          // field automatically. Native code revalidates app/window/view ID and
          // rejects password, hidden, disabled, or non-editable fields.
          if (AppState.currentState !== 'active' && checkedExternalValue.value && !checkedExternalValue.error && target) {
            const inserted = await insertIntoFocusedAccessibilityField(checkedExternalValue.value, target);
            if (inserted) {
              setPendingExternalValue('');
              setPendingExternalTarget(null);
              setPendingExternalError('');
              setMessage(t('குரல் மதிப்பு வெளி App-ல் உள்ள சரியான Field-ல் தானாகச் சேர்க்கப்பட்டது.'));
            } else {
              setMessage(t('இந்த Field-ஐ பாதுகாப்பாக நிரப்ப முடியவில்லை. Field மாறியிருக்கலாம் அல்லது App ஆதரிக்கப்படாமல் இருக்கலாம்.'));
            }
          } else {
            setPendingExternalValue(checkedExternalValue.value);
            setPendingExternalError(checkedExternalValue.error || '');
            setPendingExternalTarget(target);
            setMessage(t('வெளி App field-க்கான மதிப்பு கிடைத்தது. சரிபார்த்து Confirm செய்யுங்கள்.'));
          }
        }
        if (screen === 'scan' && pdfDetectedFields.length > 0) {
          const parsedPdf = parsePdfFormVoiceCommand(pdfDetectedFields, spokenText);
          if (parsedPdf.matched) {
            setPendingPdfVoiceField(parsedPdf);
            setScanNotice(t('குரலில் சொன்ன மதிப்பு கண்டறியப்பட்டது. Confirm செய்வதற்கு முன் சரிபார்க்கவும்.'));
          } else {
            setScanNotice(parsedPdf.reason);
          }
        }
  if (screen === 'form') {
          const parsed = parseVoiceFieldCommand(PERSONAL_FORM, spokenText);
          setOcrSuggestionQueue([]);
          setPendingField(parsed.matched ? parsed : null);
          setFormNotice(parsed.matched ? t('மதிப்பைச் சரிபார்த்து Confirm அழுத்துங்கள்.') : parsed.reason);
        }
      } else {
        setTranscript((finalTranscriptRef.current ? finalTranscriptRef.current + ' ' : '') + spokenText);
      }
    }
  });
  useSpeechRecognitionEvent('error', (event) => {
    sessionStartingRef.current = false;
    setRecognizing(false);
    const fatal = ['not-allowed', 'service-not-allowed', 'audio-capture'].includes(event.error);
    if (fatal) {
      listeningEnabledRef.current = false;
      listeningPausedRef.current = false;
      setListeningEnabled(false);
      setListeningPaused(false);
      if (restartTimerRef.current) clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
      stopVoiceForegroundService().catch(() => {});
      setMessage(event.message || t('Microphone அல்லது Speech Recognition அனுமதி கிடைக்கவில்லை. Permission சரிபார்த்து மீண்டும் Start செய்யுங்கள்.'));
      return;
    }
    setMessage(event.message || t('குரலை அடையாளம் காண முடியவில்லை. மீண்டும் முயற்சிக்கிறது...'));
    if (listeningEnabledRef.current && !listeningPausedRef.current) {
      scheduleRecognitionRestart();
    }
  });

  const handleAuth = async () => {
    if (!isSupabaseConfigured) {
      Alert.alert(t('Supabase setup required'), t('Configure the Project URL and Publishable Key in the app environment.'));
      return;
    }
    if (!email.trim() || !password) {
      Alert.alert(t('Details required'), t('Enter both your email and password.'));
      return;
    }
    if (authMode === 'signup' && password.length < 6) {
      Alert.alert(t('Check your password'), t('Use a password with at least 6 characters.'));
      return;
    }
    setBusy(true);
    try {
      if (authMode === 'signup' && signupName.trim().length > 80) {
        Alert.alert(t('Check the name'), t('The name must be 80 characters or fewer.'));
        return;
      }
      const result = authMode === 'signup'
        ? await createEmailAccount(email.trim(), password, signupName.trim())
        : await signInWithEmail(email.trim(), password);
      if (result.error) throw result.error;
      if (authMode === 'signup' && !result.data.session) {
        Alert.alert(t('Email confirmation required'), t('Open the confirmation link sent by Supabase, then log in.'));
        setAuthMode('login');
        setPassword('');
      } else {
        // Do not retain the password in component state after successful auth.
        setPassword('');
      }
    } catch (error) {
      Alert.alert(t('Login problem'), t(friendlyAuthError(error)));
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    if (!email.trim()) {
      Alert.alert(t('Email required'), t('Enter your email to receive a password reset link.'));
      return;
    }
    if (!isSupabaseConfigured) {
      Alert.alert(t('Supabase setup தேவை'), t('முதலில் Supabase Project URL மற்றும் Publishable Key அமைக்க வேண்டும்.'));
      return;
    }
    setBusy(true);
    try {
      const { error } = await sendPasswordReset(email.trim());
      if (error) throw error;
      Alert.alert(t('Email sent'), t('A password reset link has been sent to your email.'));
      setAuthMode('login');
    } catch (error) {
      Alert.alert(t('Something went wrong'), t(friendlyAuthError(error)));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async () => {
    setProfileSaving(true);
    setProfileNotice('');
    try {
      const { error } = await saveMyProfile(profileName);
      if (error) throw error;
      setProfileNotice(t('Profile பெயர் பாதுகாப்பாகச் சேமிக்கப்பட்டது.'));
    } catch (error) {
      setProfileNotice(
        /profiles|schema cache|does not exist/i.test(String(error?.message || ''))
          ? t('Profile database இன்னும் அமைக்கப்படவில்லை. Supabase SQL Editor-ல் repository migration-ஐ Run செய்த பிறகு சேமிக்கலாம்.')
          : t('Profile சேமிக்க முடியவில்லை. இணைய இணைப்பு மற்றும் Login நிலையைச் சரிபார்க்கவும்.')
      );
    } finally {
      setProfileSaving(false);
    }
  };

  const handleSignOut = async () => {
    try {
      const { error } = await signOutUser();
      if (error) throw error;
    } catch (error) {
      Alert.alert(t('Logout problem'), t(friendlyAuthError(error)));
    }
  };

  const acceptSuggestedField = () => {
    if (!pendingField) return;
    if (pendingField.conflict) {
      setFormNotice(t('ஏற்கெனவே உள்ள மதிப்பு பாதுகாக்கப்பட்டுள்ளது. பழைய மதிப்பை வைத்திருக்க Reject / Keep Existing தேர்வு செய்யுங்கள்.'));
      return;
    }
    const rawCurrentValue = String(formValues[pendingField.fieldId] ?? '').trim();
    const rawSuggestedValue = String(pendingField.value ?? '').trim();
    const numericField = [FIELD_TYPES.NUMBER, FIELD_TYPES.PHONE].includes(pendingField.fieldType);
    const currentValue = numericField ? normalizeSpokenDigits(rawCurrentValue) : rawCurrentValue;
    const suggestedValue = numericField ? normalizeSpokenDigits(rawSuggestedValue) : rawSuggestedValue;
    if (currentValue && currentValue !== suggestedValue) {
      setPendingField({ ...pendingField, conflict: true, existingValue: currentValue });
      setFormNotice(t('இந்த Field-ல் புதிய மதிப்பு ஏற்கெனவே உள்ளது. OCR மதிப்பு தானாக மாற்றப்படாது.'));
      return;
    }
    if (pendingField.valid === false) {
      setFormNotice(pendingField.error || t('இந்த மதிப்பைச் சரிபார்த்து திருத்துங்கள்.'));
      return;
    }
    if (!currentValue) {
      setFormValues((current) => ({ ...current, [pendingField.fieldId]: pendingField.value }));
    }
    setFormNotice(pendingField.fieldLabel + ' சேமிக்கப்பட்டது.');
    if (ocrSuggestionQueue.length) {
      setPendingField(ocrSuggestionQueue[0]);
      setOcrSuggestionQueue(ocrSuggestionQueue.slice(1));
      setFormNotice(t('OCR-ல் கண்டறிந்த அடுத்த Field-ஐச் சரிபார்க்கவும்.'));
    } else {
      setPendingField(null);
      setFormNotice(t('OCR suggestions அனைத்தும் சரிபார்க்கப்பட்டன. Form-ஐ முழுமையாகப் பாருங்கள்.'));
    }
  };

  const updateManualField = (fieldId, value) => {
    setFormValues((current) => ({ ...current, [fieldId]: value }));
    setPendingField(null);
    setOcrSuggestionQueue([]);
  };

  const reviewForm = () => {
    const result = validateForm(PERSONAL_FORM, formValues);
    if (!result.valid) {
      const missing = PERSONAL_FORM.fields.filter((field) => result.errors[field.id]).map((field) => field.label).join(', ');
      Alert.alert(t('சில விவரங்கள் தேவை'), t('சரிபார்க்க வேண்டியவை:') + ' ' + missing);
      return;
    }
    Alert.alert(t('Form Review'), t('விவரங்கள் சரிபார்க்கப்பட்டன. இது local preview மட்டுமே; எந்த website-க்கும் submit செய்யப்படவில்லை.'));
  };


  const openScanner = () => {
    setScanImage(null);
    setScanFile(null);
    setOcrText('');
    setDocumentText('');
    setScanNotice(t('படம் எடுக்கவும் அல்லது Gallery-யிலிருந்து தேர்ந்தெடுக்கவும்.'));
    setScreen('scan');
  };

  const splitSelectedPdfPages = async () => {
    if (!scanFile?.uri || !pdfTotalPages) {
      setScanNotice(t('PDF முழுமையாக load ஆன பிறகு பக்கங்களைத் தேர்ந்தெடுக்கவும்.'));
      return;
    }
    const requestedPages = new Set();
    const parts = String(pdfPageSelection || '').split(',').map((part) => part.trim()).filter(Boolean);
    if (!parts.length) {
      setScanNotice(t('பிரிக்க வேண்டிய பக்க எண்களை உள்ளிடுங்கள். உதா: 1,3-5'));
      return;
    }
    for (const part of parts) {
      const match = part.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
      if (!match) {
        setScanNotice(t('பக்க எண் வடிவம் சரியில்லை. உதா: 1,3-5'));
        return;
      }
      const first = Number(match[1]);
      const last = match[2] ? Number(match[2]) : first;
      if (first < 1 || last < first || last > pdfTotalPages) {
        setScanNotice(t('பக்க எண்கள் 1 முதல்') + ' ' + pdfTotalPages + ' ' + t('வரை இருக்க வேண்டும்.'));
        return;
      }
      for (let page = first; page <= last; page += 1) requestedPages.add(page - 1);
    }
    if (!requestedPages.size || requestedPages.size >= pdfTotalPages) {
      setScanNotice(requestedPages.size === pdfTotalPages
        ? 'குறைந்தது ஒரு பக்கத்தை மீதமுள்ள PDF-ல் வைத்திருக்கவும்.'
        : 'சரியான பக்கங்களைத் தேர்ந்தெடுக்கவும்.');
      return;
    }
    if (pdfExportLockRef.current) {
      setScanNotice(t('மற்றொரு PDF page operation நடைபெறுகிறது. அது முடிந்ததும் மீண்டும் முயற்சிக்கவும்.'));
      return;
    }
    pdfExportLockRef.current = true;
    setPdfExportBusy(true);
    setScanNotice(t('தேர்ந்தெடுத்த பக்கங்களையும் மீதமுள்ள பக்கங்களையும் இரண்டு PDF-ஆக பிரிக்கிறது...'));
    try {
      if (!FileSystem.cacheDirectory) throw new Error('Local file storage கிடைக்கவில்லை.');
      const sourcePath = scanFile.uri.startsWith('file://')
        ? decodeURIComponent(scanFile.uri.slice(7))
        : scanFile.uri;
      const baseName = (scanFile.name || 'voice-entry-document')
        .replace(/\.[^.]+$/, '')
        .replace(/[^a-zA-Z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 38) || 'voice-entry-document';
      const stamp = Date.now();
      const selectedName = baseName + '-selected-pages.pdf';
      const remainingName = baseName + '-remaining-pages.pdf';
      const cachePath = decodeURIComponent(FileSystem.cacheDirectory.replace(/^file:\/\//, ''));
      const selectedPath = cachePath + stamp + '-' + selectedName;
      const remainingPath = cachePath + (stamp + 1) + '-' + remainingName;
      const createPart = async (keepPages, outputPath) => {
        await withPdfDocument(sourcePath, async (pdfDocument) => {
          if (pdfDocument.pageCount !== pdfTotalPages) {
            throw new Error('PDF பக்க எண்ணிக்கை மாறியுள்ளது. Preview-ஐ மீண்டும் திறக்கவும்.');
          }
          for (let pageIndex = pdfTotalPages - 1; pageIndex >= 0; pageIndex -= 1) {
            if (!keepPages.has(pageIndex)) await pdfDocument.deletePage(pageIndex);
          }
          await pdfDocument.save(outputPath);
        });
      };
      const remainingPages = new Set(
        Array.from({ length: pdfTotalPages }, (_, index) => index).filter((index) => !requestedPages.has(index))
      );
      await createPart(requestedPages, selectedPath);
      await createPart(remainingPages, remainingPath);
      await PdfFiles.saveToDownloads(selectedPath, selectedName);
      await PdfFiles.saveToDownloads(remainingPath, remainingName);
      const selectedList = Array.from(requestedPages).sort((a, b) => a - b).map((page) => page + 1).join(', ');
      const remainingList = Array.from(remainingPages).sort((a, b) => a - b).map((page) => page + 1).join(', ');
      setScanNotice('PDF இரண்டு கோப்புகளாக பிரிக்கப்பட்டது. Selected: ' + selectedList + '. Remaining: ' + remainingList + '. இரண்டும் Downloads-ல் சேமிக்கப்பட்டன; Original மாற்றப்படவில்லை.');
      setPdfPreviewOpen(false);
    } catch (error) {
      setScanNotice(t('PDF பிரிக்க முடியவில்லை:') + ' ' + (error.message || t('மீண்டும் முயற்சிக்கவும்.')));
    } finally {
      pdfExportLockRef.current = false;
      setPdfExportBusy(false);
    }
  };

  const editSelectedPdfPages = async (mode) => {
    if (!scanFile?.uri || !pdfTotalPages) {
      setScanNotice(t('PDF Preview முழுமையாக load ஆன பிறகு பக்கங்களைத் தேர்ந்தெடுக்கவும்.'));
      return;
    }
    const pages = new Set();
    const parts = String(pdfPageSelection || '').split(',').map((part) => part.trim()).filter(Boolean);
    if (!parts.length) {
      setScanNotice(t('பக்க எண்களை உள்ளிடுங்கள். உதா: 1,3-5'));
      return;
    }
    for (const part of parts) {
      const match = part.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
      if (!match) {
        setScanNotice(t('பக்க எண் வடிவம் சரியில்லை. உதா: 1,3-5'));
        return;
      }
      const first = Number(match[1]);
      const last = match[2] ? Number(match[2]) : first;
      if (first < 1 || last < first || last > pdfTotalPages) {
        setScanNotice(t('பக்க எண்கள் 1 முதல்') + ' ' + pdfTotalPages + ' ' + t('வரை இருக்க வேண்டும்.'));
        return;
      }
      for (let page = first; page <= last; page += 1) pages.add(page - 1);
    }
    if (mode === 'delete' && pages.size >= pdfTotalPages) {
      setScanNotice(t('குறைந்தது ஒரு பக்கமாவது PDF-ல் இருக்க வேண்டும். எல்லா பக்கங்களையும் நீக்க முடியாது.'));
      return;
    }
    if (pdfExportLockRef.current) {
      setScanNotice(t('மற்றொரு PDF page operation நடைபெறுகிறது. அது முடிந்ததும் மீண்டும் முயற்சிக்கவும்.'));
      return;
    }
    pdfExportLockRef.current = true;
    setPdfExportBusy(true);
    setScanNotice(mode === 'rotate' ? t('தேர்ந்தெடுத்த பக்கங்கள் 90° clockwise சுழற்றப்படுகின்றன...') : t('தேர்ந்தெடுத்த பக்கங்கள் நீக்கப்பட்டு புதிய PDF உருவாக்கப்படுகிறது...'));
    try {
      if (!FileSystem.cacheDirectory) throw new Error('Local file storage கிடைக்கவில்லை.');
      const sourcePath = scanFile.uri.startsWith('file://')
        ? decodeURIComponent(scanFile.uri.slice(7))
        : scanFile.uri;
      const baseName = (scanFile.name || 'voice-entry-document')
        .replace(/\.[^.]+$/, '')
        .replace(/[^a-zA-Z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 38) || 'voice-entry-document';
      const suffix = mode === 'rotate' ? '-rotated-pages.pdf' : '-without-selected-pages.pdf';
      const outputName = baseName + suffix;
      const outputPath = decodeURIComponent(FileSystem.cacheDirectory.replace(/^file:\/\//, '')) + Date.now() + '-' + outputName;
      await withPdfDocument(sourcePath, async (pdfDocument) => {
        if (pdfDocument.pageCount !== pdfTotalPages) {
          throw new Error('PDF பக்க எண்ணிக்கை மாறியுள்ளது. Preview-ஐ மீண்டும் திறக்கவும்.');
        }
        if (mode === 'rotate') {
          for (const pageIndex of Array.from(pages).sort((a, b) => a - b)) {
            await pdfDocument.rotatePage(pageIndex, 90);
          }
        } else {
          for (const pageIndex of Array.from(pages).sort((a, b) => b - a)) {
            await pdfDocument.deletePage(pageIndex);
          }
        }
        await pdfDocument.save(outputPath);
      });
      await PdfFiles.saveToDownloads(outputPath, outputName);
      const pageList = Array.from(pages).sort((a, b) => a - b).map((page) => page + 1).join(', ');
      setScanNotice(mode === 'rotate'
        ? 'பக்கங்கள் 90° clockwise சுழற்றப்பட்டு புதிய PDF சேமிக்கப்பட்டது. பக்கங்கள்: ' + pageList + '. Original மாற்றப்படவில்லை.'
        : 'தேர்ந்தெடுத்த பக்கங்கள் நீக்கப்பட்ட புதிய PDF சேமிக்கப்பட்டது. நீக்கப்பட்ட பக்கங்கள்: ' + pageList + '. Original மாற்றப்படவில்லை.');
      setPdfPreviewOpen(false);
    } catch (error) {
      setScanNotice((mode === 'rotate' ? t('PDF பக்கங்களைச் சுழற்ற முடியவில்லை:') + ' ' : t('PDF பக்கங்களை நீக்க முடியவில்லை:') + ' ') + (error.message || 'மீண்டும் முயற்சிக்கவும்.'));
    } finally {
      pdfExportLockRef.current = false;
      setPdfExportBusy(false);
    }
  };

  const rotateSelectedPdfPages = () => editSelectedPdfPages('rotate');
  const deleteSelectedPdfPages = () => editSelectedPdfPages('delete');


  const reorderPdfPages = async () => {
    if (!scanFile?.uri || !pdfTotalPages) {
      setScanNotice(t('PDF Preview முழுமையாக load ஆன பிறகு பக்க வரிசையை மாற்றவும்.'));
      return;
    }
    const order = String(pdfPageOrder || '').split(',').map((value) => Number(value.trim()));
    if (order.length !== pdfTotalPages || order.some((value) => !Number.isInteger(value) || value < 1 || value > pdfTotalPages) || new Set(order).size !== pdfTotalPages) {
      setScanNotice(t('எல்லா பக்க எண்களையும் ஒருமுறை மட்டும் சரியான வரிசையில் உள்ளிடுங்கள். உதா: 3,1,2 (மொத்தம்') + ' ' + pdfTotalPages + ' ' + t('பக்கங்கள்).'));
      return;
    }
    if (pdfExportLockRef.current) {
      setScanNotice(t('மற்றொரு PDF page operation நடைபெறுகிறது. அது முடிந்ததும் மீண்டும் முயற்சிக்கவும்.'));
      return;
    }
    pdfExportLockRef.current = true;
    setPdfExportBusy(true);
    setScanNotice(t('PDF பக்க வரிசை மாற்றப்படுகிறது...'));
    try {
      if (!FileSystem.cacheDirectory) throw new Error('Local file storage கிடைக்கவில்லை.');
      const sourcePath = scanFile.uri.startsWith('file://') ? decodeURIComponent(scanFile.uri.slice(7)) : scanFile.uri;
      const baseName = (scanFile.name || 'voice-entry-document').replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 38) || 'voice-entry-document';
      const outputName = baseName + '-reordered.pdf';
      const outputPath = decodeURIComponent(FileSystem.cacheDirectory.replace(/^file:\/\//, '')) + Date.now() + '-' + outputName;
      await withPdfDocument(sourcePath, async (pdfDocument) => {
        if (pdfDocument.pageCount !== pdfTotalPages) throw new Error('PDF பக்க எண்ணிக்கை மாறியுள்ளது. Preview-ஐ மீண்டும் திறக்கவும்.');
        const desiredOrder = order.slice();
        const currentOrder = Array.from({ length: pdfTotalPages }, (_, index) => index + 1);
        for (let target = 0; target < desiredOrder.length; target += 1) {
          const currentIndex = currentOrder.indexOf(desiredOrder[target], target);
          if (currentIndex < 0) throw new Error('பக்க வரிசையை சரிபார்க்க முடியவில்லை.');
          if (currentIndex !== target) {
            await pdfDocument.movePage(currentIndex, target);
            const [moved] = currentOrder.splice(currentIndex, 1);
            currentOrder.splice(target, 0, moved);
          }
        }
        await pdfDocument.save(outputPath);
      });
      await PdfFiles.saveToDownloads(outputPath, outputName);
      setScanNotice(t('புதிய PDF பக்க வரிசையுடன் சேமிக்கப்பட்டது. Original மாற்றப்படவில்லை.'));
      setPdfPreviewOpen(false);
    } catch (error) {
      setScanNotice(t('PDF பக்க வரிசையை மாற்ற முடியவில்லை:') + ' ' + (error.message || t('மீண்டும் முயற்சிக்கவும்.')));
    } finally {
      pdfExportLockRef.current = false;
      setPdfExportBusy(false);
    }
  };

  const protectPdfWithPassword = async () => {
    if (Platform.OS !== 'ios') {
      setScanNotice(t('இந்த PDF library-யில் password உடன் சேமித்தல் iOS-ல் மட்டுமே ஆதரிக்கப்படுகிறது. Android-ல் இந்த வசதி இன்னும் கிடைக்கவில்லை.'));
      return;
    }
    if (!scanFile?.uri || !pdfTotalPages) {
      setScanNotice(t('PDF Preview முழுமையாக load ஆன பிறகு password அமைக்கவும்.'));
      return;
    }
    if (String(pdfPassword || '').length < 8) {
      setScanNotice(t('குறைந்தது 8 எழுத்துகள் கொண்ட password உள்ளிடுங்கள்.'));
      return;
    }
    if (pdfExportLockRef.current) {
      setScanNotice(t('மற்றொரு PDF operation நடைபெறுகிறது. அது முடிந்ததும் மீண்டும் முயற்சிக்கவும்.'));
      return;
    }
    pdfExportLockRef.current = true;
    setPdfPasswordBusy(true);
    setScanNotice(t('Password பாதுகாப்புடன் புதிய PDF உருவாக்கப்படுகிறது...'));
    try {
      if (!FileSystem.cacheDirectory) throw new Error('Local file storage கிடைக்கவில்லை.');
      const sourcePath = scanFile.uri.startsWith('file://') ? decodeURIComponent(scanFile.uri.slice(7)) : scanFile.uri;
      const baseName = (scanFile.name || 'voice-entry-document').replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 38) || 'voice-entry-document';
      const outputName = baseName + '-protected.pdf';
      const outputPath = decodeURIComponent(FileSystem.cacheDirectory.replace(/^file:\/\//, '')) + Date.now() + '-' + outputName;
      await withPdfDocument(sourcePath, async (pdfDocument) => {
        if (pdfDocument.pageCount !== pdfTotalPages) throw new Error('PDF பக்க எண்ணிக்கை மாறியுள்ளது. Preview-ஐ மீண்டும் திறக்கவும்.');
        await pdfDocument.save(outputPath, { userPassword: pdfPassword });
      });
      await PdfFiles.saveToDownloads(outputPath, outputName);
      setPdfPassword('');
      setScanNotice(t('Password பாதுகாப்புள்ள புதிய PDF சேமிக்கப்பட்டது. Original மாற்றப்படவில்லை. Password-ஐ பாதுகாப்பாக வைத்துக்கொள்ளுங்கள்.'));
    } catch (error) {
      setScanNotice('Password பாதுகாப்பு PDF உருவாக்க முடியவில்லை: ' + (error.message || 'மீண்டும் முயற்சிக்கவும்.'));
    } finally {
      pdfExportLockRef.current = false;
      setPdfPasswordBusy(false);
    }
  };

  const addPdfWatermarkAndPageNumbers = async () => {
    if (!scanFile?.uri || !pdfTotalPages) {
      setScanNotice(t('PDF Preview முழுமையாக load ஆன பிறகு Watermark சேர்க்கவும்.'));
      return;
    }
    const watermark = String(pdfWatermarkText || '').trim();
    if (!watermark && !pdfAddPageNumbers) {
      setScanNotice(t('Watermark text உள்ளிடுங்கள் அல்லது Page Number-ஐ enable செய்யுங்கள்.'));
      return;
    }
    if (watermark.length > 60) {
      setScanNotice(t('Watermark 60 எழுத்துகளுக்குள் இருக்க வேண்டும்.'));
      return;
    }
    if (pdfExportLockRef.current) {
      setScanNotice(t('மற்றொரு PDF operation நடைபெறுகிறது. அது முடிந்ததும் மீண்டும் முயற்சிக்கவும்.'));
      return;
    }
    pdfExportLockRef.current = true;
    setPdfMarkBusy(true);
    setScanNotice(t('PDF-ல் Watermark மற்றும் Page Number சேர்க்கப்படுகிறது...'));
    try {
      if (!FileSystem.cacheDirectory) throw new Error('Local file storage கிடைக்கவில்லை.');
      const sourcePath = scanFile.uri.startsWith('file://') ? decodeURIComponent(scanFile.uri.slice(7)) : scanFile.uri;
      const baseName = (scanFile.name || 'voice-entry-document').replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 38) || 'voice-entry-document';
      const outputName = baseName + '-marked.pdf';
      const outputPath = decodeURIComponent(FileSystem.cacheDirectory.replace(/^file:\/\//, '')) + Date.now() + '-' + outputName;
      await withPdfDocument(sourcePath, async (pdfDocument) => {
        if (pdfDocument.pageCount !== pdfTotalPages) throw new Error('PDF பக்க எண்ணிக்கை மாறியுள்ளது. Preview-ஐ மீண்டும் திறக்கவும்.');
        for (let page = 0; page < pdfDocument.pageCount; page += 1) {
          const size = pdfDocument.pageSize(page);
          if (watermark) {
            await pdfDocument.addAnnotation({
              page,
              type: 'freeText',
              rect: { x: size.width * 0.12, y: size.height * 0.43, width: size.width * 0.76, height: Math.min(54, size.height * 0.12) },
              color: '#7C3AED',
              text: watermark,
            });
          }
          if (pdfAddPageNumbers) {
            await pdfDocument.addAnnotation({
              page,
              type: 'freeText',
              rect: { x: size.width * 0.78, y: size.height * 0.94, width: size.width * 0.16, height: Math.min(24, size.height * 0.05) },
              color: '#334155',
              text: String(page + 1) + ' / ' + pdfDocument.pageCount,
            });
          }
        }
        await pdfDocument.save(outputPath);
      });
      await PdfFiles.saveToDownloads(outputPath, outputName);
      setScanNotice(t('Watermark / Page Number சேர்த்த புதிய PDF Downloads-ல் சேமிக்கப்பட்டது. Original மாற்றப்படவில்லை. PDF reader-ல் annotation display ஆதரவு மாறுபடலாம்.'));
    } catch (error) {
      setScanNotice(t('PDF-ல் Watermark சேர்க்க முடியவில்லை:') + ' ' + (error.message || t('மீண்டும் முயற்சிக்கவும்.')));
    } finally {
      pdfExportLockRef.current = false;
      setPdfMarkBusy(false);
    }
  };

  const choosePdfToMerge = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const selected = result.assets[0];
      const fileCheck = validatePickedFile(selected, {
        allowedMimeTypes: ['application/pdf'],
      });
      if (!fileCheck.valid || !String(selected.name || '').toLowerCase().endsWith('.pdf')) {
        setScanNotice(fileCheck.valid ? t('PDF கோப்பை மட்டும் தேர்ந்தெடுக்கவும்.') : fileCheck.reason);
        return;
      }
      if (selected.uri === scanFile?.uri) {
        setScanNotice(t('முதன்மை PDF-ஐ மீண்டும் தேர்ந்தெடுக்க வேண்டாம். வேறு PDF தேர்ந்தெடுக்கவும்.'));
        return;
      }
      setPdfMergeFile(selected);
      setScanNotice(t('இணைக்க வேண்டிய PDF தேர்ந்தெடுக்கப்பட்டது:') + ' ' + selected.name);
    } catch (error) {
      setScanNotice(t('இரண்டாவது PDF தேர்வு செய்ய முடியவில்லை:') + ' ' + (error.message || t('மீண்டும் முயற்சிக்கவும்.')));
    }
  };

  const mergeSelectedPdfs = async () => {
    if (!scanFile?.uri || !pdfMergeFile?.uri || !pdfTotalPages) {
      setScanNotice(t('முதன்மை PDF Preview-ஐ திறந்து, இணைக்க வேண்டிய PDF-ஐயும் தேர்ந்தெடுக்கவும்.'));
      return;
    }
    if (scanFile.uri === pdfMergeFile.uri) {
      setScanNotice(t('ஒரே PDF-ஐ இரண்டு முறை இணைக்க முடியாது.'));
      return;
    }
    if (pdfExportLockRef.current) {
      setScanNotice(t('மற்றொரு PDF operation நடைபெறுகிறது. அது முடிந்ததும் மீண்டும் முயற்சிக்கவும்.'));
      return;
    }
    pdfExportLockRef.current = true;
    setPdfMergeBusy(true);
    setScanNotice(t('இரண்டு PDF கோப்புகளும் ஒன்றாக இணைக்கப்படுகின்றன...'));
    try {
      if (!FileSystem.cacheDirectory) throw new Error('Local file storage கிடைக்கவில்லை.');
      const toLocalPath = (uri) => uri.startsWith('file://')
        ? decodeURIComponent(uri.slice(7))
        : uri;
      const firstPath = toLocalPath(scanFile.uri);
      const secondPath = toLocalPath(pdfMergeFile.uri);
      const baseName = (scanFile.name || 'voice-entry-document')
        .replace(/\.[^.]+$/, '')
        .replace(/[^a-zA-Z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 38) || 'voice-entry-document';
      const outputName = baseName + '-merged.pdf';
      const outputPath = decodeURIComponent(FileSystem.cacheDirectory.replace(/^file:\/\//, '')) + Date.now() + '-' + outputName;
      const pdfLibrary = getPdfLibrary();
      const mergedPath = await pdfLibrary.mergePDFs([firstPath, secondPath], outputPath);
      await PdfFiles.saveToDownloads(mergedPath || outputPath, outputName);
      setScanNotice(t('PDF கோப்புகள் வெற்றிகரமாக இணைக்கப்பட்டன.') + ' ' + scanFile.name + ' + ' + pdfMergeFile.name + '. ' + t('Downloads folder-ல் பார்க்கவும்.'));
      setPdfPreviewOpen(false);
      setPdfMergeFile(null);
    } catch (error) {
      setScanNotice(t('PDF இணைக்க முடியவில்லை:') + ' ' + (error.message || t('கோப்புகள் பாதுகாப்பான PDF-களா எனச் சரிபார்த்து மீண்டும் முயற்சிக்கவும்.')));
    } finally {
      pdfExportLockRef.current = false;
      setPdfMergeBusy(false);
    }
  };

  const compressSelectedPdf = async () => {
    if (!scanFile?.uri || !String(scanFile.name || '').toLowerCase().endsWith('.pdf')) {
      setScanNotice(t('PDF கோப்பை முதலில் தேர்ந்தெடுக்கவும்.'));
      return;
    }
    if (![3, 6, 9].includes(pdfCompressLevel)) {
      setScanNotice(t('Compression quality-ஐத் தேர்ந்தெடுக்கவும்.'));
      return;
    }
    if (pdfExportLockRef.current) {
      setScanNotice(t('மற்றொரு PDF operation நடைபெறுகிறது. அது முடிந்ததும் மீண்டும் முயற்சிக்கவும்.'));
      return;
    }
    pdfExportLockRef.current = true;
    setPdfCompressBusy(true);
    setScanNotice(t('PDF அளவு குறைக்கப்படுகிறது. கோப்பின் அளவைப் பொறுத்து சிறிது நேரம் ஆகலாம்...'));
    try {
      if (!FileSystem.cacheDirectory) throw new Error('Local file storage கிடைக்கவில்லை.');
      const inputPath = scanFile.uri.startsWith('file://')
        ? decodeURIComponent(scanFile.uri.slice(7))
        : scanFile.uri;
      const baseName = (scanFile.name || 'voice-entry-document')
        .replace(/\.[^.]+$/, '')
        .replace(/[^a-zA-Z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 38) || 'voice-entry-document';
      const outputName = baseName + '-compressed.pdf';
      const outputPath = decodeURIComponent(FileSystem.cacheDirectory.replace(/^file:\/\//, '')) + Date.now() + '-' + outputName;
      const pdfLibrary = getPdfLibrary();
      if (typeof pdfLibrary.compressPDF !== 'function') {
        throw new Error('இந்த Development Build-ல் PDF Compression native module கிடைக்கவில்லை.');
      }
      await pdfLibrary.compressPDF(inputPath, outputPath, pdfCompressLevel);
      await PdfFiles.saveToDownloads(outputPath, outputName);
      const qualityLabel = pdfCompressLevel === 3 ? 'Light' : pdfCompressLevel === 6 ? 'Balanced' : 'Maximum';
      setScanNotice(t('Compressed PDF சேமிக்கப்பட்டது (') + qualityLabel + t('). Original PDF மாற்றப்படவில்லை. Downloads folder-ல் பார்க்கவும். சில PDF-களில் அளவு குறைவு குறைவாக இருக்கலாம்.'));
    } catch (error) {
      setScanNotice(t('PDF அளவைக் குறைக்க முடியவில்லை:') + ' ' + (error.message || t('மீண்டும் முயற்சிக்கவும்.')));
    } finally {
      pdfExportLockRef.current = false;
      setPdfCompressBusy(false);
    }
  };


  // Keep annotations separate by account and by the actual PDF content.
  // The native file-info API computes MD5 without loading the whole PDF into JS.
  const getPdfAnnotationStorageKey = async (kind) => {
    const file = scanFile;
    const accountId = String(user?.id || 'signed-out');
    const fileName = String(file?.name || 'document');
    let fingerprint = 'metadata-unavailable';
    try {
      if (file?.uri) {
        const info = await FileSystem.getInfoAsync(file.uri, { md5: true });
        if (info?.exists && info.md5) {
          fingerprint = String(info.md5).toLowerCase();
        } else if (info?.exists) {
          fingerprint = String(info.size || 0) + '-' + String(Math.round(Number(info.modificationTime || 0) * 1000));
        }
      }
    } catch (_) {}
    return 'voice-entry-ai:user:' + accountId + ':pdf-' + kind + ':' + encodeURIComponent(fileName) + ':' + fingerprint;
  };

  const loadPdfNotes = async () => {
    try {
      const raw = await AsyncStorage.getItem(await getPdfAnnotationStorageKey('notes'));
      const parsed = raw ? JSON.parse(raw) : [];
      setPdfNotes(Array.isArray(parsed)
        ? parsed
            .filter((note) => note && typeof note === 'object' && Number.isInteger(Number(note.page)) && Number(note.page) > 0 && typeof note.text === 'string' && String(note.text).trim())
            .map((note) => ({
              ...note,
              id: String(note.id || Date.now() + '-' + Math.random().toString(36).slice(2, 8)),
              page: Number(note.page),
              text: String(note.text).trim().slice(0, 1000),
            }))
        : []);
    } catch (error) {
      setPdfNotes([]);
    }
  };

  const saveCurrentPdfNote = async () => {
    const note = String(pdfNoteText || '').trim();
    if (!note || !pdfTotalPages) {
      setScanNotice(t('குறிப்பை எழுதுங்கள்; PDF Preview load ஆகியிருக்க வேண்டும்.'));
      return;
    }
    const next = [{ id: String(Date.now()), page: pdfCurrentPage, text: note.slice(0, 1000), createdAt: new Date().toISOString() }, ...pdfNotes].slice(0, 200);
    if (pdfLocalSaveLockRef.current) {
      setScanNotice(t('PDF குறிப்பு அல்லது bookmark சேமிக்கப்படுகிறது. காத்திருக்கவும்.'));
      return;
    }
    pdfLocalSaveLockRef.current = true;
    try {
      await AsyncStorage.setItem(await getPdfAnnotationStorageKey('notes'), JSON.stringify(next));
      setPdfNotes(next);
      setPdfNoteText('');
      setScanNotice('Page ' + pdfCurrentPage + ' ' + t('Page குறிப்பு சேமிக்கப்பட்டது.'));
    } catch (error) {
      setScanNotice(t('குறிப்பைச் சேமிக்க முடியவில்லை.'));
    }
    finally { pdfLocalSaveLockRef.current = false; }
  };

  const removePdfNote = async (id) => {
    if (pdfLocalSaveLockRef.current) {
      setScanNotice(t('PDF குறிப்பு அல்லது bookmark சேமிக்கப்படுகிறது. காத்திருக்கவும்.'));
      return;
    }
    pdfLocalSaveLockRef.current = true;
    try {
      const next = pdfNotes.filter((note) => note.id !== id);
      await AsyncStorage.setItem(await getPdfAnnotationStorageKey('notes'), JSON.stringify(next));
      setPdfNotes(next);
    } catch (error) {
      setScanNotice(t('குறிப்பை நீக்க முடியவில்லை.'));
    } finally {
      pdfLocalSaveLockRef.current = false;
    }
  };


  const scanExistingPdfFormFields = async () => {
    if (!scanFile?.uri) { setScanNotice(t('முதலில் PDF தேர்வு செய்யுங்கள்.')); return; }
    if (pdfExportLockRef.current) {
      setScanNotice(t('மற்றொரு PDF operation நடைபெறுகிறது. அது முடிந்ததும் மீண்டும் முயற்சிக்கவும்.'));
      return;
    }
    pdfExportLockRef.current = true;
    setPdfFieldsBusy(true);
    setScanNotice(t('PDF-ல் உள்ள உண்மையான Form Fields தேடப்படுகின்றன...'));
    try {
      const sourcePath = scanFile.uri.startsWith('file://') ? decodeURIComponent(scanFile.uri.slice(7)) : scanFile.uri;
      const detected = await withPdfDocument(sourcePath, async (pdfDocument) => await pdfDocument.getFormFields());
      setPdfDetectedFields(detected);
      const initialValues = {};
      detected.forEach((field) => {
        initialValues[field.name] = field.type === 'checkbox' ? (field.checked ? 'true' : 'false') : (field.value || '');
      });
      setPdfDetectedValues(initialValues);
      setScanNotice(detected.length
        ? detected.length + ' Form Fields கண்டறியப்பட்டன. மதிப்புகளைச் சரிபார்த்து நிரப்புங்கள்.'
        : 'இந்த PDF-ல் fillable AcroForm fields கிடைக்கவில்லை. இது scan/image PDF அல்லது சாதாரண PDF ஆக இருக்கலாம்.');
    } catch (error) {
      setScanNotice(t('PDF Form Fields கண்டறிய முடியவில்லை:') + ' ' + (error.message || t('மீண்டும் முயற்சிக்கவும்.')));
    } finally {
      pdfExportLockRef.current = false;
      setPdfFieldsBusy(false);
    }
  };

  const confirmPdfVoiceSuggestion = () => {
    if (!pendingPdfVoiceField?.matched) return;
    if (pendingPdfVoiceField.valid === false) {
      setScanNotice(pendingPdfVoiceField.error || t('இந்த மதிப்பைச் சரிபார்த்து மீண்டும் சொல்லுங்கள்.'));
      return;
    }
    setPdfDetectedValues((current) => ({
      ...current,
      [pendingPdfVoiceField.fieldName]: pendingPdfVoiceField.value,
    }));
    setScanNotice(pendingPdfVoiceField.fieldName + ' ' + t('மதிப்பு சேர்க்கப்பட்டது. PDF-ஐ சேமிப்பதற்கு முன் எல்லா values-யும் சரிபார்க்கவும்.'));
    setPendingPdfVoiceField(null);
  };

  const updateDetectedPdfFieldValue = (name, value) => {
    setPdfDetectedValues((current) => ({ ...current, [name]: value }));
  };

  const saveDetectedPdfFormFields = async () => {
    if (!scanFile?.uri || !pdfDetectedFields.length) { setScanNotice(t('முதலில் Detect Form Fields அழுத்துங்கள்.')); return; }
    const editableTypes = ['text', 'number', 'phone', 'checkbox', 'radio', 'combobox', 'listbox'];
    const editableFields = pdfDetectedFields.filter((field) => !field.readOnly && editableTypes.includes(field.type));
    const values = {};
    for (const field of editableFields) {
      let value = String(pdfDetectedValues[field.name] ?? '');
      if (field.type === 'number' || field.type === 'phone') value = normalizeSpokenDigits(value);
      const validationError = ['number', 'phone'].includes(field.type)
        ? validateField({ type: field.type, required: false }, value)
        : null;
      if (validationError) {
        setScanNotice(field.name + ': ' + validationError);
        return;
      }
      if ((field.type === 'combobox' || field.type === 'listbox') && value && field.options?.length && !field.options.includes(value)) {
        setScanNotice(field.name + ': பட்டியலில் உள்ள option-ஐத் தேர்வு செய்யுங்கள்.');
        return;
      }
      values[field.name] = value;
    }
    if (!Object.keys(values).length) { setScanNotice(t('நிரப்பக்கூடிய editable fields இல்லை.')); return; }
    if (pdfExportLockRef.current) {
      setScanNotice(t('மற்றொரு PDF operation நடைபெறுகிறது. அது முடிந்ததும் மீண்டும் முயற்சிக்கவும்.'));
      return;
    }
    pdfExportLockRef.current = true;
    setPdfFieldsBusy(true);
    setScanNotice(t('சரிபார்த்த Form Field values PDF-ல் சேர்க்கப்படுகின்றன...'));
    try {
      if (!FileSystem.cacheDirectory) throw new Error('Local file storage கிடைக்கவில்லை.');
      const sourcePath = scanFile.uri.startsWith('file://') ? decodeURIComponent(scanFile.uri.slice(7)) : scanFile.uri;
      const baseName = (scanFile.name || 'voice-entry-document').replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 38) || 'voice-entry-document';
      const outputName = baseName + '-form-filled.pdf';
      const outputPath = decodeURIComponent(FileSystem.cacheDirectory.replace(/^file:\/\//, '')) + Date.now() + '-' + outputName;
      await withPdfDocument(sourcePath, async (pdfDocument) => {
        await pdfDocument.setFormFieldValues(values);
        await pdfDocument.save(outputPath);
      });
      await PdfFiles.saveToDownloads(outputPath, outputName);
      setScanNotice(Object.keys(values).length + ' PDF Form Fields நிரப்பப்பட்டு புதிய PDF Downloads-ல் சேமிக்கப்பட்டது. Original மாற்றப்படவில்லை.');
    } catch (error) {
      setScanNotice(t('PDF Form Fields சேமிக்க முடியவில்லை:') + ' ' + (error.message || t('மதிப்புகளைச் சரிபார்க்கவும்.')));
    } finally {
      pdfExportLockRef.current = false;
      setPdfFieldsBusy(false);
    }
  };

  const updatePdfFormField = (id, key, value) => {
    setPdfFormFields((current) => current.map((field) => field.id === id ? { ...field, [key]: value } : field));
  };

  const addPdfFormFieldRow = () => {
    if (pdfFormFields.length >= 12) {
      setScanNotice(t('ஒரு பக்கத்திற்கு அதிகபட்சம் 12 fields சேர்க்கலாம்.'));
      return;
    }
    setPdfFormFields((current) => [...current, { id: 'field-' + Date.now(), label: '', value: '' }]);
  };

  const removePdfFormFieldRow = (id) => {
    setPdfFormFields((current) => current.length > 1 ? current.filter((field) => field.id !== id) : [{ id: 'field-' + Date.now(), label: '', value: '' }]);
  };

  const addPdfFormTextAndSignature = async () => {
    const fields = pdfFormFields
      .map((field) => ({ label: String(field.label || '').trim(), value: String(field.value || '').trim() }))
      .filter((field) => field.label && field.value);
    const hasIncomplete = pdfFormFields.some((field) => Boolean(String(field.label || '').trim()) !== Boolean(String(field.value || '').trim()));
    const signature = String(pdfTypedSignature || '').trim();
    if (!scanFile?.uri || !pdfTotalPages) {
      setScanNotice(t('PDF Preview load ஆன பிறகு தொடருங்கள்.'));
      return;
    }
    if (hasIncomplete) {
      setScanNotice(t('ஒவ்வொரு field-க்கும் Label மற்றும் Value இரண்டையும் நிரப்புங்கள்.'));
      return;
    }
    if (!fields.length && !signature) {
      setScanNotice(t('குறைந்தது ஒரு Form Field அல்லது typed signature உள்ளிடுங்கள்.'));
      return;
    }
    if (fields.some((field) => field.label.length > 60 || field.value.length > 300) || signature.length > 100) {
      setScanNotice(t('Field label 60, value 300, signature 100 எழுத்துகளுக்குள் இருக்க வேண்டும்.'));
      return;
    }
    if (pdfExportLockRef.current) {
      setScanNotice(t('மற்றொரு PDF operation நடைபெறுகிறது. அது முடிந்ததும் மீண்டும் முயற்சிக்கவும்.'));
      return;
    }
    pdfExportLockRef.current = true;
    setPdfFillBusy(true);
    setScanNotice(t('தற்போதைய PDF பக்கத்தில் தகவல்கள் சேர்க்கப்படுகின்றன...'));
    try {
      if (!FileSystem.cacheDirectory) throw new Error('Local file storage கிடைக்கவில்லை.');
      const sourcePath = scanFile.uri.startsWith('file://') ? decodeURIComponent(scanFile.uri.slice(7)) : scanFile.uri;
      const baseName = (scanFile.name || 'voice-entry-document').replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 38) || 'voice-entry-document';
      const outputName = baseName + '-filled.pdf';
      const outputPath = decodeURIComponent(FileSystem.cacheDirectory.replace(/^file:\/\//, '')) + Date.now() + '-' + outputName;
      await withPdfDocument(sourcePath, async (pdfDocument) => {
        if (pdfDocument.pageCount !== pdfTotalPages) throw new Error('PDF பக்க எண்ணிக்கை மாறியுள்ளது. Preview-ஐ மீண்டும் திறக்கவும்.');
        const pageIndex = pdfCurrentPage - 1;
        const size = pdfDocument.pageSize(pageIndex);
        const top = size.height * 0.72;
        const rowHeight = Math.min(42, size.height * 0.09);
        const rowGap = Math.min(8, size.height * 0.015);
        if (fields.length * (rowHeight + rowGap) > size.height * 0.62) {
          throw new Error('இந்தப் பக்கத்தில் இத்தனை fields பொருந்தாது. குறைந்த fields சேர்க்கவும்.');
        }
        for (let index = 0; index < fields.length; index += 1) {
          const field = fields[index];
          await pdfDocument.addAnnotation({
            page: pageIndex,
            type: 'freeText',
            rect: {
              x: size.width * 0.08,
              y: top - index * (rowHeight + rowGap),
              width: size.width * 0.84,
              height: rowHeight,
            },
            color: '#111827',
            text: field.label + ': ' + field.value,
          });
        }
        if (signature) {
          await pdfDocument.addAnnotation({
            page: pageIndex,
            type: 'freeText',
            rect: { x: size.width * 0.08, y: size.height * 0.08, width: size.width * 0.72, height: Math.min(42, size.height * 0.1) },
            color: '#1D4ED8',
            text: 'Signed: ' + signature,
          });
        }
        await pdfDocument.save(outputPath);
      });
      await PdfFiles.saveToDownloads(outputPath, outputName);
      setScanNotice(fields.length + ' Form Fields மற்றும் Signature சேர்த்த புதிய PDF Downloads-ல் சேமிக்கப்பட்டது. Original மாற்றப்படவில்லை.');
      setPdfFormFields([{ id: 'field-' + Date.now(), label: '', value: '' }]);
      setPdfTypedSignature('');
    } catch (error) {
      setScanNotice(t('PDF-ல் தகவல் சேர்க்க முடியவில்லை:') + ' ' + (error.message || t('மீண்டும் முயற்சிக்கவும்.')));
    } finally {
      pdfExportLockRef.current = false;
      setPdfFillBusy(false);
    }
  };

  const highlightPdfSearchResults = async () => {
    if (!scanFile?.uri || !pdfSearchResults.length || !pdfTotalPages) {
      setScanNotice(t('முதலில் PDF-ல் தேடி முடிவுகளைப் பெறுங்கள்.'));
      return;
    }
    if (pdfExportLockRef.current) {
      setScanNotice(t('மற்றொரு PDF operation நடைபெறுகிறது. அது முடிந்ததும் மீண்டும் முயற்சிக்கவும்.'));
      return;
    }
    pdfExportLockRef.current = true;
    setPdfAnnotationBusy(true);
    setScanNotice(t('தேடல் முடிவுகள் PDF-ல் highlight செய்யப்படுகின்றன...'));
    try {
      const sourcePath = scanFile.uri.startsWith('file://') ? decodeURIComponent(scanFile.uri.slice(7)) : scanFile.uri;
      const baseName = (scanFile.name || 'voice-entry-document').replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 38) || 'voice-entry-document';
      const outputName = baseName + '-highlighted.pdf';
      const outputPath = decodeURIComponent(FileSystem.cacheDirectory.replace(/^file:\/\//, '')) + Date.now() + '-' + outputName;
      let applied = 0;
      await withPdfDocument(sourcePath, async (pdfDocument) => {
        for (const result of pdfSearchResults.slice(0, 100)) {
          if (!result.rect || !Number.isFinite(result.page)) continue;
          await pdfDocument.addAnnotation({
            page: result.page,
            type: 'highlight',
            rect: result.rect,
            color: '#FDE047',
          });
          applied += 1;
        }
        if (!applied) throw new Error('Highlight செய்யக்கூடிய text match இல்லை.');
        await pdfDocument.save(outputPath);
      });
      await PdfFiles.saveToDownloads(outputPath, outputName);
      setScanNotice(applied + ' இடங்களில் highlight செய்த புதிய PDF Downloads-ல் சேமிக்கப்பட்டது. Original மாற்றப்படவில்லை.');
    } catch (error) {
      setScanNotice(t('PDF highlight செய்ய முடியவில்லை:') + ' ' + (error.message || t('மீண்டும் முயற்சிக்கவும்.')));
    } finally {
      pdfExportLockRef.current = false;
      setPdfAnnotationBusy(false);
    }
  };

  const loadPdfBookmarks = async () => {
    try {
      const raw = await AsyncStorage.getItem(await getPdfAnnotationStorageKey('bookmarks'));
      const parsed = raw ? JSON.parse(raw) : [];
      setPdfBookmarks(Array.isArray(parsed)
        ? parsed
            .filter((item) => item && typeof item === 'object' && Number.isInteger(Number(item.page)) && Number(item.page) > 0 && typeof item.title === 'string' && String(item.title).trim())
            .map((item) => ({
              ...item,
              page: Number(item.page),
              title: String(item.title).trim().slice(0, 60),
            }))
        : []);
    } catch (error) {
      setPdfBookmarks([]);
    }
  };

  const searchPdfText = async () => {
    const term = String(pdfSearchTerm || '').trim();
    if (!term) {
      setScanNotice(t('தேட வேண்டிய வார்த்தையை உள்ளிடுங்கள்.'));
      return;
    }
    if (!scanFile?.uri || !pdfTotalPages) {
      setScanNotice(t('PDF Preview load ஆன பிறகு தேடுங்கள்.'));
      return;
    }
    if (pdfExportLockRef.current) {
      setScanNotice(t('மற்றொரு PDF operation நடைபெறுகிறது. அது முடிந்ததும் மீண்டும் முயற்சிக்கவும்.'));
      return;
    }
    pdfExportLockRef.current = true;
    setPdfSearchBusy(true);
    setPdfSearchResults([]);
    setScanNotice(t('PDF முழுவதும் தேடப்படுகிறது...'));
    try {
      const sourcePath = scanFile.uri.startsWith('file://') ? decodeURIComponent(scanFile.uri.slice(7)) : scanFile.uri;
      const results = await withPdfDocument(sourcePath, async (pdfDocument) => {
        if (pdfDocument.pageCount !== pdfTotalPages) throw new Error('PDF பக்க எண்ணிக்கை மாறியுள்ளது. Preview-ஐ மீண்டும் திறக்கவும்.');
        return pdfDocument.searchText(term, 0, pdfDocument.pageCount - 1);
      });
      setPdfSearchResults(results || []);
      setScanNotice(results?.length ? results.length + ' இடங்கள் கிடைத்தன.' : t('இந்த வார்த்தை PDF-ல் கிடைக்கவில்லை. Scanned PDF என்றால் OCR text தேவைப்படலாம்.'));
    } catch (error) {
      setScanNotice(t('PDF-ல் தேட முடியவில்லை:') + ' ' + (error.message || t('மீண்டும் முயற்சிக்கவும்.')));
    } finally {
      pdfExportLockRef.current = false;
      setPdfSearchBusy(false);
    }
  };

  const addCurrentPdfBookmark = async () => {
    if (!pdfCurrentPage || !pdfTotalPages) return;
    const title = String(pdfBookmarkTitle || '').trim() || 'Page ' + pdfCurrentPage;
    const next = [...pdfBookmarks.filter((item) => item.page !== pdfCurrentPage), { page: pdfCurrentPage, title: title.slice(0, 60) }].sort((a, b) => a.page - b.page);
    if (pdfLocalSaveLockRef.current) {
      setScanNotice(t('PDF குறிப்பு அல்லது bookmark சேமிக்கப்படுகிறது. காத்திருக்கவும்.'));
      return;
    }
    pdfLocalSaveLockRef.current = true;
    try {
      await AsyncStorage.setItem(await getPdfAnnotationStorageKey('bookmarks'), JSON.stringify(next));
      setPdfBookmarks(next);
      setPdfBookmarkTitle('');
      setScanNotice('Page ' + pdfCurrentPage + ' ' + t('PDF bookmark சேமிக்கப்பட்டது.'));
    } catch (error) {
      setScanNotice(t('Bookmark சேமிக்க முடியவில்லை. Storage அனுமதியைச் சரிபார்க்கவும்.'));
    }
    finally { pdfLocalSaveLockRef.current = false; }
  };

  const removePdfBookmark = async (page) => {
    if (pdfLocalSaveLockRef.current) {
      setScanNotice(t('PDF குறிப்பு அல்லது bookmark சேமிக்கப்படுகிறது. காத்திருக்கவும்.'));
      return;
    }
    pdfLocalSaveLockRef.current = true;
    try {
      const next = pdfBookmarks.filter((item) => item.page !== page);
      await AsyncStorage.setItem(await getPdfAnnotationStorageKey('bookmarks'), JSON.stringify(next));
      setPdfBookmarks(next);
    } catch (error) {
      setScanNotice(t('Bookmark நீக்க முடியவில்லை.'));
    } finally {
      pdfLocalSaveLockRef.current = false;
    }
  };

  const openPdfPreview = () => {
    if (!scanFile?.uri || !String(scanFile.name || '').toLowerCase().endsWith('.pdf')) {
      setScanNotice(t('PDF கோப்பை முதலில் தேர்ந்தெடுக்கவும்.'));
      return;
    }
    setPdfCurrentPage(1);
    setPdfTotalPages(0);
    setPdfPreviewError('');
    setPdfSearchResults([]);
    setPdfOutline([]);
    setPdfPreviewOpen(true);
    loadPdfBookmarks();
    loadPdfNotes();
  };

  const goToPdfPage = (pageNumber) => {
    if (!pdfTotalPages || !pdfViewerRef.current) return;
    const nextPage = Math.max(1, Math.min(pdfTotalPages, pageNumber));
    pdfViewerRef.current.goToPage(nextPage - 1);
    setPdfCurrentPage(nextPage);
  };

  const captureScanPhoto = async () => {
    try {
      setScanNotice(t('Document Scanner திறக்கப்படுகிறது...'));
      const isAndroid = Platform.OS === 'android';
      const result = await scanDocument({
        maxNumDocuments: isAndroid ? 20 : 1,
        scannerMode: 'full',
        galleryImportAllowed: true,
        includePdf: isAndroid,
        quality: 1.0, // Preserve maximum image quality on iOS; Android ML Kit uses its native JPEG output.
      });
      const firstPage = result?.pages?.[0];
      if (!firstPage?.uri) {
        setScanNotice(t('Scan முடிக்கப்படவில்லை. மீண்டும் முயற்சிக்கவும்.'));
        return;
      }
      setOcrText('');
      setDocumentText('');
      if (isAndroid && result?.pdfUri) {
        setScanImage(null);
        setScanFile({
          uri: result.pdfUri,
          name: 'voice-entry-scanned-document.pdf',
          mimeType: 'application/pdf',
        });
        setScanNotice(result.pages.length > 1
          ? t('பல பக்கங்கள் scan செய்யப்பட்டன. PDF தயார். Read Document அழுத்தி எல்லா பக்கங்களையும் வாசிக்கவும்.')
          : t('Scan செய்யப்பட்ட PDF தயார். Read Document அழுத்தி வாசிக்கவும்.'));
      } else {
        setScanFile(null);
        setScanImage({
          uri: firstPage.uri,
          fileName: 'voice-entry-scanned-document.jpg',
          mimeType: 'image/jpeg',
        });
        setScanNotice(!isAndroid && result.pages.length > 1
          ? t('இந்த சாதனத்தில் முதல் scan பக்கம் மட்டும் சேமிக்கப்பட்டது. மற்ற பக்கங்கள் சேர்க்கப்படவில்லை.')
          : t('Document crop செய்து தயார். Preview சரிபார்த்து OCR அழுத்துங்கள்.'));
      }
    } catch (error) {
      const message = String(error?.message || error || '');
      if (/cancel/i.test(message)) {
        setScanNotice(t('Document scan ரத்து செய்யப்பட்டது.'));
        return;
      }
      setScanNotice(t('Document Scanner கிடைக்கவில்லை') + '. ' + t('Google Play Services உள்ளதா, update செய்யப்பட்டுள்ளதா எனச் சரிபார்த்து மீண்டும் முயற்சிக்கவும்.') + ' ' + message);
      Alert.alert(t('Document Scanner கிடைக்கவில்லை'), t('Google Play Services உள்ளதா, update செய்யப்பட்டுள்ளதா எனச் சரிபார்த்து மீண்டும் முயற்சிக்கவும்.'));
    }
  };

  const chooseScanImage = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.9,
      });
      if (!result.canceled && result.assets?.[0]) {
        setScanImage(result.assets[0]);
        setScanFile(null);
        setOcrText('');
        setScanNotice(t('படம் தயார். Printed text-ஐ வாசிக்க OCR அழுத்துங்கள்.'));
      }
    } catch (error) {
      Alert.alert(t('Gallery திறக்கவில்லை'), error.message || t('மீண்டும் முயற்சிக்கவும்.'));
    }
  };

  const chooseDocument = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: [
          'application/pdf',
          'application/msword',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'application/vnd.ms-excel',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'text/csv',
          'text/plain',
        ],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (!result.canceled && result.assets?.[0]) {
        const file = result.assets[0];
        const fileCheck = validatePickedFile(file, {
          allowedMimeTypes: getAllowedMimeTypes(),
        });
        if (!fileCheck.valid) {
          setScanNotice(fileCheck.reason);
          return;
        }
        setScanFile(file);
        setPdfPreviewOpen(false);
        setPdfCurrentPage(1);
        setPdfTotalPages(0);
        setPdfPreviewError('');
        setPdfMergeFile(null);
        setScanImage(null);
        setOcrText('');
        setDocumentText('');
        setScanNotice(t('கோப்பு தேர்ந்தெடுக்கப்பட்டது. Read Document அழுத்தி ஆதரிக்கப்படும் format-களின் உள்ளடக்கத்தை வாசிக்கவும்.'));
      }
    } catch (error) {
      Alert.alert(t('கோப்பைத் திறக்க முடியவில்லை'), error.message || t('மீண்டும் முயற்சிக்கவும்.'));
    }
  };

  const readTextDocument = async () => {
    if (!scanFile?.uri) return;
    if (documentReadLockRef.current) {
      setScanNotice(t('கோப்பு ஏற்கெனவே வாசிக்கப்படுகிறது. முடியும் வரை காத்திருக்கவும்.'));
      return;
    }
    const fileName = (scanFile.name || '').toLowerCase();
    const isText = fileName.endsWith('.txt');
    const isCsv = fileName.endsWith('.csv');
    const isDocx = fileName.endsWith('.docx');
    const isExcel = /\.(xlsx|xls)$/.test(fileName);
    const isPdf = fileName.endsWith('.pdf');
    if (!isText && !isCsv && !isDocx && !isExcel && !isPdf) {
      setScanNotice(t('இந்த கோப்பு வகையை இன்னும் வாசிக்க முடியவில்லை. TXT, CSV, DOCX, XLSX, XLS, PDF ஆதரிக்கப்படுகின்றன.'));
      return;
    }
    documentReadLockRef.current = true;
    setDocumentBusy(true);
    setScanNotice(t('கோப்பின் உள்ளடக்கம் மொபைலில் வாசிக்கப்படுகிறது...'));
    try {
      const fileInfo = await FileSystem.getInfoAsync(scanFile.uri);
      if (fileInfo?.exists && Number.isFinite(fileInfo.size) && fileInfo.size > DEFAULT_MAX_FILE_SIZE) {
        setScanNotice(t('இந்த கோப்பு 20 MB-ஐ விட பெரியது. சிறிய கோப்பைத் தேர்ந்தெடுக்கவும்.'));
        return;
      }
      if (isPdf) {
        if (!isPdfTextExtractionAvailable()) {
          setScanNotice(t('PDF வாசிப்புக்கு புதிய Android/iOS Development Build தேவை. Expo Go-வில் இது இயங்காது.'));
          return;
        }
        const [text, pageCount] = await Promise.all([
          extractPdfText(scanFile.uri),
          getPdfPageCount(scanFile.uri),
        ]);
        const cleanedText = String(text || '').trim();
        if (!cleanedText) {
          setDocumentText('');
          setScanNotice(t('Scanned PDF கண்டறியப்பட்டது. ஒவ்வொரு பக்கத்தையும் on-device OCR மூலம் வாசிக்கிறது...'));
          const pdfLibrary = getPdfLibrary();
          if (!pdfLibrary.ocrAvailable) {
            setScanNotice(t('இந்த Development Build-ல் PDF OCR engine கிடைக்கவில்லை. OCR-enabled build தேவை.'));
            return;
          }
          const pdfPath = scanFile.uri.startsWith('file://')
            ? decodeURIComponent(scanFile.uri.slice(7))
            : scanFile.uri;
          const ocrResult = await withPdfDocument(pdfPath, async (pdfDocument) => {
            const totalPages = pdfDocument.pageCount;
            const pagesToRead = Math.min(totalPages, 30);
            const pageResults = [];
            for (let pageIndex = 0; pageIndex < pagesToRead; pageIndex += 1) {
              const pageNumber = pageIndex + 1;
              setScanNotice('Scanned PDF OCR · Page ' + pageNumber + ' / ' + pagesToRead + '...');
              try {
                const pageText = await pdfDocument.recognizeText(pageIndex, false);
                pageResults.push({ pageNumber, text: String(pageText || '') });
              } catch (pageError) {
                pageResults.push({ pageNumber, error: true });
              }
            }
            return buildPdfOcrSummary(pageResults, totalPages);
          });
          setDocumentText(ocrResult.text);
          const pageLimitNote = ocrResult.totalPages > ocrResult.pagesToRead
            ? ' முதல் ' + ocrResult.pagesToRead + ' பக்கங்கள் மட்டும் OCR செய்யப்பட்டன.'
            : '';
          const failedPageNote = ocrResult.failedPageNumbers.length
            ? ' வாசிக்க முடியாத பக்கங்கள்: ' + ocrResult.failedPageNumbers.join(', ') + '.'
            : '';
          const emptyPageNote = ocrResult.emptyPageNumbers.length
            ? ' உரை கிடைக்காத பக்கங்கள்: ' + ocrResult.emptyPageNumbers.join(', ') + '.'
            : '';
          const textLimitNote = ocrResult.truncated
            ? ' Preview-ல் முதல் 30,000 எழுத்துகள் மட்டும் காட்டப்படும்.'
            : '';
          if (!ocrResult.hasText) {
            setScanNotice('PDF-ல் OCR உரை கிடைக்கவில்லை. தெளிவான scan முயற்சிக்கவும்.' + failedPageNote + emptyPageNote + pageLimitNote);
          } else {
            setScanNotice('Scanned PDF OCR முடிந்தது · ' + ocrResult.pagesToRead + ' / ' + ocrResult.totalPages + ' pages.' + pageLimitNote + failedPageNote + emptyPageNote + textLimitNote + ' உரையைச் சரிபார்க்கவும்.');
          }
        } else {
          setDocumentText(cleanedText.slice(0, 30000));
          setScanNotice('PDF வாசிக்கப்பட்டது · ' + pageCount + ' pages. ' + (cleanedText.length > 30000 ? 'முதல் 30,000 எழுத்துகள் மட்டும் காட்டப்படுகின்றன.' : 'உரையைச் சரிபார்க்கவும்.'));
        }
      } else if (isText || isCsv) {
        const content = await FileSystem.readAsStringAsync(scanFile.uri, { encoding: FileSystem.EncodingType.UTF8 });
        if (isCsv) {
          const rows = parseCsvRows(content, 101);
          const preview = rows.slice(0, 100).map((row) => row.join('  |  ')).join('\n');
          setDocumentText(preview);
          setScanNotice(rows.length > 100 ? 'CSV வாசிக்கப்பட்டது. முதல் 100 வரிசைகள் மட்டும் preview-ல் காட்டப்படுகின்றன.' : 'CSV வாசிக்கப்பட்டது. உள்ளடக்கத்தைச் சரிபார்க்கவும்.');
        } else {
          setDocumentText(content.slice(0, 30000));
          setScanNotice(content.length > 30000 ? 'TXT வாசிக்கப்பட்டது. முதல் 30,000 எழுத்துகள் மட்டும் காட்டப்படுகின்றன.' : 'TXT வாசிக்கப்பட்டது. உள்ளடக்கத்தைச் சரிபார்க்கவும்.');
        }
      } else {
        const base64 = await FileSystem.readAsStringAsync(scanFile.uri, { encoding: FileSystem.EncodingType.Base64 });
        if (isExcel) {
          const sheets = parseExcelBase64(base64, XLSX);
          const preview = sheets.map((sheet) => 'SHEET: ' + sheet.sheetName + ' (' + sheet.rowCount + ' rows)\n' + sheet.preview).join('\n\n');
          setDocumentText(preview.slice(0, 30000));
          setScanNotice('Excel வாசிக்கப்பட்டது. ஒவ்வொரு sheet-இன் முதல் 100 rows வரை preview காட்டப்படும்.');
        } else {
          const docxArrayBuffer = decodeBase64(base64);
          const text = parseDocxText(docxArrayBuffer, unzipSync, strFromU8);
          setDocumentText(text.slice(0, 30000));
          setScanNotice(text.length > 30000 ? 'Word DOCX வாசிக்கப்பட்டது. முதல் 30,000 எழுத்துகள் மட்டும் காட்டப்படுகின்றன.' : 'Word DOCX வாசிக்கப்பட்டது. உள்ளடக்கத்தைச் சரிபார்க்கவும்.');
        }
      }
    } catch (error) {
      setScanNotice(t('கோப்பை வாசிக்க முடியவில்லை:') + ' ' + (error.message || t('மீண்டும் முயற்சிக்கவும்.')));
    } finally {
      documentReadLockRef.current = false;
      setDocumentBusy(false);
    }
  };

  const runImageOcr = async () => {
    if (ocrScriptKey === 'TAMIL') {
      setOcrText('');
      setScanNotice(t('தமிழ் OCR இந்த build-ல் இன்னும் செயல்படுத்தப்படவில்லை. Tamil எழுத்துகளை தவறாக English ஆக வாசிக்காமல் பாதுகாப்புக்காக நிறுத்தியுள்ளோம்.'));
      return;
    }
    if (!scanImage?.uri) {
      setScanNotice(t('முதலில் ஒரு படம் எடுக்கவும் அல்லது தேர்ந்தெடுக்கவும்.'));
      return;
    }
    if (imageOcrLockRef.current) {
      setScanNotice(t('படம் ஏற்கெனவே வாசிக்கப்படுகிறது. முடியும் வரை காத்திருக்கவும்.'));
      return;
    }
    imageOcrLockRef.current = true;
    setOcrBusy(true);
    setScanNotice(t('படத்தில் உள்ள எழுத்துகளை மொபைலிலேயே வாசிக்கிறது...'));
    try {
      const imageInfo = await FileSystem.getInfoAsync(scanImage.uri);
      if (imageInfo?.exists && Number.isFinite(imageInfo.size) && imageInfo.size > DEFAULT_MAX_FILE_SIZE) {
        setOcrText('');
        setScanNotice(t('இந்த படம் 20 MB-ஐ விட பெரியது. சிறிய படத்தைத் தேர்ந்தெடுக்கவும்.'));
        return;
      }
      const selectedScript = TextRecognitionScript[ocrScriptKey] || TextRecognitionScript.LATIN;
      const result = await TextRecognition.recognize(scanImage.uri, selectedScript);
      const recognizedText = typeof result?.text === 'string' ? result.text.trim() : '';
      const text = recognizedText.slice(0, 30000);
      setOcrText(text);
      const selectedLabel = OCR_SCRIPT_OPTIONS.find((option) => option.key === ocrScriptKey)?.label || 'English / Latin';
      setScanNotice(text
        ? selectedLabel + ' எழுத்துமுறை வாசிப்பு முடிந்தது. ' +
          (recognizedText.length > 30000 ? 'முதல் 30,000 எழுத்துகள் மட்டும் காட்டப்படுகின்றன. ' : '') +
          'கீழே உள்ள உரையைச் சரிபார்க்கவும்.'
        : 'எழுத்துகள் தெளிவாகக் கிடைக்கவில்லை. வெளிச்சம் அதிகமாக வைத்து மீண்டும் படம் எடுக்கவும்.');
    } catch (error) {
      setScanNotice(t('OCR இயக்க முடியவில்லை. புதிய Development Build தேவைப்படலாம்.') + ' ' + (error.message || ''));
    } finally {
      imageOcrLockRef.current = false;
      setOcrBusy(false);
    }
  };

  const exportDocumentTextAsTxt = async () => {
    const content = String(documentText || '').trim();
    if (!content) {
      setScanNotice(t('TXT ஆக சேமிக்க உரை இல்லை. முதலில் Document வாசிக்கவும்.'));
      return;
    }
    try {
      if (!FileSystem.cacheDirectory) {
        throw new Error('Local file storage கிடைக்கவில்லை.');
      }
      const baseName = (scanFile?.name || 'voice-entry-document')
        .replace(/\.[^.]+$/, '')
        .replace(/[^a-zA-Z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48) || 'voice-entry-document';
      const fileUri = FileSystem.cacheDirectory + baseName + '-reviewed.txt';
      await FileSystem.writeAsStringAsync(fileUri, documentText, {
        encoding: FileSystem.EncodingType.UTF8,
      });
      if (!(await Sharing.isAvailableAsync())) {
        setScanNotice(t('TXT கோப்பு app cache-ல் உருவாக்கப்பட்டது; இந்த சாதனத்தில் Share வசதி கிடைக்கவில்லை.'));
        return;
      }
      await Sharing.shareAsync(fileUri, {
        mimeType: 'text/plain',
        dialogTitle: 'Share reviewed TXT file',
        UTI: 'public.plain-text',
      });
      setScanNotice(t('சரிபார்த்த உரைக்கான TXT கோப்பு தயார். Share menu-ல் சேமிக்க அல்லது அனுப்பலாம்.'));
    } catch (error) {
      setScanNotice(t('TXT கோப்பை உருவாக்க முடியவில்லை:') + ' ' + (error.message || t('மீண்டும் முயற்சிக்கவும்.')));
    }
  };

  const shareDocumentText = async () => {
    const content = String(documentText || '').trim();
    if (!content) {
      setScanNotice(t('பகிர்வதற்கு உரை இல்லை. முதலில் Document வாசிக்கவும்.'));
      return;
    }
    try {
      await Share.share({
        title: (scanFile?.name || 'Voice Entry AI document') + ' - Text',
        message: content,
      });
    } catch (error) {
      setScanNotice(t('உரையைப் பகிர முடியவில்லை:') + ' ' + (error.message || t('மீண்டும் முயற்சிக்கவும்.')));
    }
  };

  const useRecognizedTextInForm = (rawText, sourceLabel) => {
    const text = String(rawText || '').trim();
    if (!text) return;
    const classified = protectExistingOcrSuggestions(
      suggestFieldsFromOcr(PERSONAL_FORM, text),
      formValues,
    );
    const suggestions = classified.filter((item) => !item.alreadyPresent);
    const alreadyPresentCount = classified.filter((item) => item.alreadyPresent).length;
    const conflictCount = suggestions.filter((item) => item.conflict).length;
    setTranscript(text);
    setScreen('form');
    setPendingField(suggestions[0] || null);
    setOcrSuggestionQueue(suggestions.slice(1));
    setFormNotice(suggestions.length
      ? suggestions.length + ' ' + sourceLabel + ' ' + t('Field suggestion(s) கிடைத்தன.') + ' ' +
        (alreadyPresentCount ? alreadyPresentCount + ' ' + t('ஏற்கெனவே சரியாக உள்ள மதிப்புகள் மாற்றப்படாமல் வைக்கப்பட்டன.') + ' ' : '') +
        (conflictCount ? conflictCount + ' ' + t('Field-ல் ஏற்கெனவே வேறு மதிப்பு உள்ளது; OCR அதை மாற்றாது.') + ' ' : '') +
        t('ஒவ்வொன்றையும் சரிபார்க்கவும்.')
      : alreadyPresentCount
        ? t('OCR மதிப்புகள் ஏற்கெனவே உள்ள Form மதிப்புகளுடன் பொருந்துகின்றன. எதுவும் மாற்றப்படவில்லை.')
        : t('Label: Value வடிவில் தெளிவான பொருத்தம் கிடைக்கவில்லை. உரையைப் பார்த்து கைமுறையாக நிரப்புங்கள்.'));
  };

  const useOcrTextInForm = () => useRecognizedTextInForm(ocrText, 'OCR');
  const useDocumentTextInForm = () => useRecognizedTextInForm(documentText, 'Document/OCR');

  const startListening = async () => {
    try {
      if (screen === 'crossApp') {
        // Starting Voice Mode also refreshes the focused field; no separate
        // "Check" button is required before the user can begin speaking.
        const latestField = await getFocusedAccessibilityFieldInfo();
        if (!latestField?.appPackage || !latestField?.viewId || !latestField?.windowId) {
          setFocusedExternalField(latestField);
          setPendingExternalValue('');
          setPendingExternalTarget(null);
          setPendingExternalError('');
          setMessage(t('வெளி App-ல் password அல்லாத editable field ஒன்றைத் தேர்ந்தெடுத்து மீண்டும் Start செய்யுங்கள். இந்த App அந்த Field-ஐ பாதுகாப்பாக அடையாளம் காண வேண்டும்.'));
          return;
        }
        setFocusedExternalField(latestField);
      }
      setMessage(t('Microphone permission கேட்கப்படுகிறது...'));
      const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!permission.granted) {
        setMessage(t('Microphone மற்றும் Speech Recognition permission தேவை.'));
        return;
      }
      if (Platform.OS === 'android') {
        const foregroundStarted = await startVoiceForegroundService();
        if (!foregroundStarted) {
          setMessage(t('Background Voice Mode service தொடங்கவில்லை. மீண்டும் முயற்சிக்கவும்.'));
          return;
        }
      }
      setTranscript('');
      finalTranscriptRef.current = '';
      listeningEnabledRef.current = true;
      listeningPausedRef.current = false;
      setListeningEnabled(true);
      setListeningPaused(false);
      setMessage(t('🎙️ Voice Mode தொடங்குகிறது...'));
      startRecognitionSession();
    } catch (error) {
      listeningEnabledRef.current = false;
      listeningPausedRef.current = false;
      setListeningEnabled(false);
      setListeningPaused(false);
      setRecognizing(false);
      if (restartTimerRef.current) clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
      setMessage(error?.message
        ? t('Voice Recognition தொடங்கவில்லை:') + ' ' + error.message + '. ' + t('Microphone permission மற்றும் Speech Service-ஐச் சரிபார்த்து மீண்டும் முயற்சிக்கவும்.')
        : t('Voice Recognition தொடங்கவில்லை. Microphone permission மற்றும் Speech Service-ஐச் சரிபார்த்து மீண்டும் முயற்சிக்கவும்.'));
    }
  };

  if (!authReady) {
    return <SafeAreaView style={styles.safeArea}><View style={styles.loading}>
      <ActivityIndicator accessible accessibilityLabel={t('செயல்படுகிறது')} size="large" color="#A99BFF" />
      <Text style={styles.status}>{t('தயாராகிறது...')}</Text>
    </View></SafeAreaView>;
  }

  if (!user) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.authContainer} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={styles.authBrandMark}>
            <View style={styles.brandWave}>
              {[12, 22, 32, 22, 12].map((height, index) => <View key={index} style={[styles.brandWaveBar, { height }]} />)}
            </View>
          </View>
          <Text style={styles.authEyebrow}>{t('YOUR PERSONAL AI ASSISTANT')}</Text>
          <Text style={styles.authMainTitle}>Voice Entry AI</Text>
          <Text style={styles.authSubtitle}>{t('உங்கள் Smart Data Entry Assistant')}</Text>
          <View style={styles.authTrustLine}><Text style={styles.authTrustText}>SPEAK  •  SCAN  •  ENTER  •  CONVERT</Text></View>
          {!isSupabaseProjectAllowed && <Text style={styles.setupNote}>{t('Supabase URL அமைக்கப்படவில்லை அல்லது அது உறுதிப்படுத்திய Voice Entry AI Project அல்ல. பாதுகாப்புக்காக இணைப்பு நிறுத்தப்பட்டுள்ளது.')}</Text>}
          <View style={styles.languagePanel}>
            <Text style={styles.languageLabel}>{t('APP_LANGUAGE')}</Text>
            <View style={styles.languageRow}>
              {APP_LANGUAGES.map((item) => <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('APP_LANGUAGE') + ': ' + item.label} key={item.code} style={[styles.languageButton, appLanguage === item.code && styles.languageSelected]} onPress={() => changeAppLanguage(item.code)}><Text style={[styles.languageText, appLanguage === item.code && styles.languageTextSelected]}>{item.label}</Text></TouchableOpacity>)}
            </View>
          </View>
          <View style={styles.authCard}>
            <Text style={styles.authTitle}>
              {t(authMode === 'signup' ? 'Create Account' : 'Welcome Back')}
            </Text>
            {authMode === 'signup' && <>
              <Text style={styles.authFieldLabel}>{t('Display Name')}</Text>
              <TextInput accessibilityLabel={t('உங்கள் பெயர்')}
                style={styles.authInput}
                value={signupName}
                onChangeText={setSignupName}
                placeholder={t('உங்கள் பெயர்')}
                placeholderTextColor="#8190A5"
                autoCapitalize="words"
                autoCorrect={false}
                maxLength={80}
                textContentType="name"
              />
            </>}
            <Text style={styles.authFieldLabel}>{t('Email')}</Text>
            <TextInput accessibilityLabel={t('உங்கள் email')}
              style={styles.authInput}
              value={email}
              onChangeText={setEmail}
              placeholder={t('Email address')}
              placeholderTextColor="#8190A5"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              textContentType="emailAddress"
            />
            {authMode !== 'reset' && <>
              <Text style={styles.authFieldLabel}>{t('Password')}</Text>
              <TextInput accessibilityLabel={t('குறைந்தது 6 எழுத்துகள்')}
                style={styles.authInput}
                value={password}
                onChangeText={setPassword}
                placeholder={t('At least 6 characters')}
                placeholderTextColor="#8190A5"
                secureTextEntry
                autoCapitalize="none"
                textContentType={authMode === 'signup' ? 'newPassword' : 'password'}
              />
            </>}
            <TouchableOpacity
              accessibilityRole="button"
              style={[styles.primaryButton, busy && styles.disabledButton]}
              onPress={authMode === 'reset' ? handleReset : handleAuth}
              disabled={busy}
            >
              {busy ? <ActivityIndicator accessible accessibilityLabel={t('செயல்படுகிறது')} color="#FFFFFF" /> :
                <Text style={styles.primaryButtonText}>
                  {t(authMode === 'signup' ? 'Create Account' : authMode === 'reset' ? 'Send Reset Link' : 'Login')}
                </Text>}
            </TouchableOpacity>
            {authMode === 'login' && (
              <TouchableOpacity accessibilityRole="button" onPress={() => setAuthMode('reset')} style={styles.textButton}>
                <Text style={styles.linkText}>{t('Forgot Password?')}</Text>
              </TouchableOpacity>
            )}
            <View style={styles.switchRow}>
              <Text style={styles.switchText}>
                {t(authMode === 'signup' ? 'ஏற்கெனவே account உள்ளதா? ' : 'புதியவரா? ')}
              </Text>
              <TouchableOpacity accessibilityRole="button" onPress={() => { setAuthMode(authMode === 'signup' ? 'login' : 'signup'); setPassword(''); setSignupName(''); }}>
                <Text style={styles.linkText}>{t(authMode === 'signup' ? 'Login' : 'Create Account')}</Text>
              </TouchableOpacity>
            </View>
            {authMode === 'reset' && (
              <TouchableOpacity accessibilityRole="button" onPress={() => setAuthMode('login')} style={styles.textButton}>
                <Text style={styles.linkText}>{t('Back to Login')}</Text>
              </TouchableOpacity>
            )}
          </View>
          {!isSupabaseConfigured && isSupabaseProjectAllowed && (
            <Text style={styles.setupNote}>
              {t('Voice Entry AI Project சரியாகத் தேர்ந்தெடுக்கப்பட்டுள்ளது. ஆனால் Publishable Key அமைக்கப்படாததால் Login தற்போது கிடைக்கவில்லை.')}
            </Text>
          )}
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (screen === 'scan') {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <View style={styles.topRow}>
            <TouchableOpacity accessibilityRole="button" onPress={() => setScreen('home')}>
              <Text style={styles.linkText}>{t('⌂ Menu')}</Text>
            </TouchableOpacity>
            <Text style={styles.sectionTitle}>{t('Smart Scanner')}</Text>
          </View>
          {renderAppLanguageSelector()}
          <Text style={styles.title}>{t('Smart Document Scanner')}</Text>
          <Text style={styles.subtitle}>{t('காகிதத்தை frame-க்குள் வைத்தால் edge detection மற்றும் auto-capture உதவும். பிறகு crop, rotate, filters, clean-up செய்து PDF-ஆக சேமிக்கலாம்.')}</Text>
          <View style={styles.scanActionGrid}>
            <TouchableOpacity accessibilityRole="button" style={styles.scanAction} onPress={captureScanPhoto}>
              <Text style={styles.scanIcon}>📷</Text>
              <Text style={styles.scanActionTitle}>{t('Auto Document Scan')}</Text>
              <Text style={styles.scanActionHint}>{t('Auto edge • capture • crop')}</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" style={styles.scanAction} onPress={chooseScanImage}>
              <Text style={styles.scanIcon}>🖼️</Text>
              <Text style={styles.scanActionTitle}>{t('Gallery')}</Text>
              <Text style={styles.scanActionHint}>{t('படத்தைத் தேர்வு')}</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" style={styles.scanAction} onPress={chooseDocument}>
              <Text style={styles.scanIcon}>📄</Text>
              <Text style={styles.scanActionTitle}>{t('Choose File')}</Text>
              <Text style={styles.scanActionHint}>{t('PDF / Word / Excel')}</Text>
            </TouchableOpacity>
          </View>
          {scanImage?.uri ? (
            <View style={styles.scanPreviewCard}>
              <Image source={{ uri: scanImage.uri }} style={styles.scanPreviewImage} resizeMode="contain" />
              <Text style={styles.scanFileName}>{scanImage.fileName || t('Scanned image')}</Text>
            </View>
          ) : null}
          {scanFile ? (
            <View style={styles.scanFileCard}>
              <Text style={styles.scanIcon}>📎</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.scanFileName}>{scanFile.name}</Text>
                <Text style={styles.scanActionHint}>{scanFile.mimeType || 'Document'} · {scanFile.size ? Math.round(scanFile.size / 1024) + ' KB' : t('Size unavailable')}</Text>
                <TouchableOpacity accessibilityRole="button" style={styles.documentReadButton} onPress={readTextDocument} disabled={documentBusy}>
                  {documentBusy ? <ActivityIndicator accessible accessibilityLabel={t('செயல்படுகிறது')} color="#FFFFFF" /> : <Text style={styles.documentReadButtonText}>{t('Read Document')}</Text>}
                </TouchableOpacity>
                {String(scanFile.name || '').toLowerCase().endsWith('.pdf') ? (
                  <TouchableOpacity accessibilityRole="button" style={styles.documentReadButton} onPress={openPdfPreview}>
                    <Text style={styles.documentReadButtonText}>{t('▣ Open PDF Preview')}</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          ) : null}
          {pdfPreviewOpen && scanFile?.uri ? (
            <View style={styles.pdfPreviewCard}>
              <View style={styles.pdfPreviewHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.pdfPreviewTitle}>{t("PDF PREVIEW")}</Text>
                  <Text style={styles.pdfPreviewMeta}>{pdfTotalPages ? t('Page') + ' ' + pdfCurrentPage + ' ' + t('of') + ' ' + pdfTotalPages : t('Loading document...')}</Text>
                </View>
                <TouchableOpacity accessibilityRole="button" style={styles.pdfCloseButton} onPress={() => setPdfPreviewOpen(false)}>
                  <Text style={styles.pdfCloseText}>{t('Close')}</Text>
                </TouchableOpacity>
              </View>
              {pdfPreviewError ? (
                <Text style={styles.status}>{pdfPreviewError}</Text>
              ) : (
                <PdfView
                  ref={pdfViewerRef}
                  source={{ uri: scanFile.uri }}
                  style={styles.pdfViewer}
                  fitPolicy="width"
                  spacing={12}
                  enableDoubleTapZoom
                  onLoad={({ pageCount }) => {
                    setPdfTotalPages(pageCount);
                    setPdfCurrentPage(1);
                    setPdfPreviewError('');
                    const sourcePath = scanFile.uri.startsWith('file://') ? decodeURIComponent(scanFile.uri.slice(7)) : scanFile.uri;
                    withPdfDocument(sourcePath, async (pdfDocument) => pdfDocument.getOutline())
                      .then((items) => setPdfOutline(items || []))
                      .catch(() => setPdfOutline([]));
                  }}
                  onPageChange={({ page, pageCount }) => {
                    setPdfCurrentPage(page + 1);
                    setPdfTotalPages(pageCount);
                  }}
                  onError={(error) => setPdfPreviewError(error.message || t('PDF preview திறக்க முடியவில்லை.'))}
                />
              )}
              {!pdfPreviewError ? (
                <View style={styles.pdfPageControls}>
                  <TouchableOpacity accessibilityRole="button"
                    style={[styles.pdfPageButton, pdfCurrentPage <= 1 && styles.pdfPageButtonDisabled]}
                    onPress={() => goToPdfPage(pdfCurrentPage - 1)}
                    disabled={!pdfTotalPages || pdfCurrentPage <= 1}
                  >
                    <Text style={styles.pdfPageButtonText}>{t('← Previous')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity accessibilityRole="button"
                    style={[styles.pdfPageButton, (!pdfTotalPages || pdfCurrentPage >= pdfTotalPages) && styles.pdfPageButtonDisabled]}
                    onPress={() => goToPdfPage(pdfCurrentPage + 1)}
                    disabled={!pdfTotalPages || pdfCurrentPage >= pdfTotalPages}
                  >
                    <Text style={styles.pdfPageButtonText}>{t('Next →')}</Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              <View style={styles.pdfExtractPanel}>
                <Text style={styles.pdfExtractTitle}>{t("SAVE SELECTED PAGES")}</Text>
                <Text style={styles.pdfExtractHint}>{t("பக்க எண்களை comma அல்லது range மூலம் உள்ளிடுங்கள். உதா: 1,3-5")}</Text>
                <TextInput
                  style={styles.pdfPageInput}
                  value={pdfPageSelection}
                  onChangeText={setPdfPageSelection}
                  placeholder="1,3-5"
                  placeholderTextColor="#8190A5"
                  keyboardType="numbers-and-punctuation"
                  editable={!pdfExportBusy}
                  accessibilityLabel={t('PDF page numbers to save')}
                />
                <TouchableOpacity accessibilityRole="button"
                  style={[styles.pdfSaveButton, (pdfExportBusy || !pdfTotalPages) && styles.pdfPageButtonDisabled]}
                  onPress={splitSelectedPdfPages}
                  disabled={pdfExportBusy || !pdfTotalPages}
                >
                  {pdfExportBusy
                    ? <ActivityIndicator accessible accessibilityLabel={t('செயல்படுகிறது')} color="#FFFFFF" />
                    : <Text style={styles.pdfPageButtonText}>{t("⇄ Split PDF and Save Both Files")}</Text>}
                </TouchableOpacity>
                <TouchableOpacity accessibilityRole="button"
                  style={[styles.pdfSaveButton, (pdfExportBusy || !pdfTotalPages) && styles.pdfPageButtonDisabled]}
                  onPress={rotateSelectedPdfPages}
                  disabled={pdfExportBusy || !pdfTotalPages}
                >
                  {pdfExportBusy
                    ? <ActivityIndicator accessible accessibilityLabel={t('செயல்படுகிறது')} color="#FFFFFF" />
                    : <Text style={styles.pdfPageButtonText}>{t("↻ Rotate Selected Pages 90°")}</Text>}
                </TouchableOpacity>
                <TouchableOpacity accessibilityRole="button"
                  style={[styles.pdfSaveButton, (pdfExportBusy || !pdfTotalPages) && styles.pdfPageButtonDisabled]}
                  onPress={deleteSelectedPdfPages}
                  disabled={pdfExportBusy || !pdfTotalPages}
                >
                  {pdfExportBusy
                    ? <ActivityIndicator accessible accessibilityLabel={t('செயல்படுகிறது')} color="#FFFFFF" />
                    : <Text style={styles.pdfPageButtonText}>{t("− Delete Selected Pages and Save")}</Text>}
                </TouchableOpacity>
              </View>

              <View style={styles.pdfExtractPanel}>
                <Text style={styles.pdfExtractTitle}>{t("MERGE PDF FILES")}</Text>
                <Text style={styles.pdfExtractHint}>{t("இந்த PDF-உடன் இணைக்க இன்னொரு PDF கோப்பைத் தேர்ந்தெடுக்கவும்.")}</Text>
                <TouchableOpacity accessibilityRole="button"
                  style={styles.pdfMergeSelectButton}
                  onPress={choosePdfToMerge}
                  disabled={pdfMergeBusy}
                >
                  <Text style={styles.pdfPageButtonText}>{pdfMergeFile ? '✓ ' + pdfMergeFile.name : '+ Choose another PDF'}</Text>
                </TouchableOpacity>
                <TouchableOpacity accessibilityRole="button"
                  style={[styles.pdfSaveButton, (!pdfMergeFile || pdfMergeBusy || !pdfTotalPages) && styles.pdfPageButtonDisabled]}
                  onPress={mergeSelectedPdfs}
                  disabled={!pdfMergeFile || pdfMergeBusy || !pdfTotalPages}
                >
                  {pdfMergeBusy
                    ? <ActivityIndicator accessible accessibilityLabel={t('செயல்படுகிறது')} color="#FFFFFF" />
                    : <Text style={styles.pdfPageButtonText}>{t("＋ Merge PDFs and Save")}</Text>}
                </TouchableOpacity>
              </View>
              <View style={styles.pdfExtractPanel}>
                <Text style={styles.pdfExtractTitle}>{t("COMPRESS PDF")}</Text>
                <Text style={styles.pdfExtractHint}>{t("கோப்பின் அளவைக் குறைத்து புதிய PDF-ஆக சேமிக்கவும். Original கோப்பு பாதுகாப்பாக இருக்கும்.")}</Text>
                <View style={styles.pdfCompressOptions}>
                  {[{ level: 3, label: 'Light', hint: 'Quality first' }, { level: 6, label: 'Balanced', hint: 'Recommended' }, { level: 9, label: 'Maximum', hint: 'Smaller file' }].map((option) => (
                    <TouchableOpacity accessibilityRole="button"
                      key={option.level}
                      style={[styles.pdfCompressOption, pdfCompressLevel === option.level && styles.pdfCompressSelected]}
                      onPress={() => setPdfCompressLevel(option.level)}
                      disabled={pdfCompressBusy}
                    >
                      <Text style={styles.pdfPageButtonText}>{option.label}</Text>
                      <Text style={styles.pdfCompressHint}>{option.hint}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <TouchableOpacity accessibilityRole="button"
                  style={[styles.pdfSaveButton, (pdfCompressBusy || !pdfTotalPages) && styles.pdfPageButtonDisabled]}
                  onPress={compressSelectedPdf}
                  disabled={pdfCompressBusy || !pdfTotalPages}
                >
                  {pdfCompressBusy
                    ? <ActivityIndicator accessible accessibilityLabel={t('செயல்படுகிறது')} color="#FFFFFF" />
                    : <Text style={styles.pdfPageButtonText}>{t("↓ Compress PDF and Save")}</Text>}
                </TouchableOpacity>
                <Text style={styles.pdfCompressHint}>{t("குறிப்பு: Compression-ல் பக்கங்கள் image-ஆக மாற்றப்படலாம்; text select/search செய்ய முடியாமல் போகலாம். சேமிப்பதற்கு முன் தரத்தைச் சரிபார்க்கவும்." )}</Text>
              </View>
              <View style={styles.pdfExtractPanel}>
                <Text style={styles.pdfExtractTitle}>{t("REORDER PDF PAGES")}</Text>
                <Text style={styles.pdfExtractHint}>{t("புதிய வரிசையில் எல்லா பக்க எண்களையும் கமாவால் பிரித்து எழுதுங்கள். உதா: 3,1,2.")}</Text>
                <TextInput
                  style={styles.pdfPageInput}
                  value={pdfPageOrder}
                  onChangeText={setPdfPageOrder}
                  placeholder={Array.from({ length: pdfTotalPages }, (_, index) => index + 1).join(',')}
                  placeholderTextColor="#8190A5"
                  keyboardType="numbers-and-punctuation"
                  editable={!pdfExportBusy}
                  accessibilityLabel={t('New PDF page order')}
                />
                <TouchableOpacity accessibilityRole="button"
                  style={[styles.pdfSaveButton, (pdfExportBusy || !pdfTotalPages) && styles.pdfPageButtonDisabled]}
                  onPress={reorderPdfPages}
                  disabled={pdfExportBusy || !pdfTotalPages}
                >
                  {pdfExportBusy ? <ActivityIndicator accessible accessibilityLabel={t('செயல்படுகிறது')} color="#FFFFFF" /> : <Text style={styles.pdfPageButtonText}>{t("↕ Reorder Pages and Save")}</Text>}
                </TouchableOpacity>
              </View>
              <View style={styles.pdfExtractPanel}>
                <Text style={styles.pdfExtractTitle}>{t("PASSWORD PROTECT PDF")}</Text>
                <Text style={styles.pdfExtractHint}>{Platform.OS === 'ios' ? 'புதிய PDF-க்கு திறக்கும் password அமைக்கவும் (குறைந்தது 8 எழுத்துகள்).' : 'குறிப்பு: இந்த native library-யில் password உடன் சேமித்தல் iOS-ல் மட்டுமே ஆதரிக்கப்படுகிறது; Android-ல் கிடைக்காது.'}</Text>
                <TextInput
                  style={styles.pdfPageInput}
                  value={pdfPassword}
                  onChangeText={setPdfPassword}
                  placeholder={t("Enter a strong password")}
                  placeholderTextColor="#8190A5"
                  secureTextEntry
                  autoCapitalize="none"
                  editable={!pdfPasswordBusy && Platform.OS === 'ios'}
                  accessibilityLabel={t('New PDF password')}
                />
                <TouchableOpacity accessibilityRole="button"
                  style={[styles.pdfSaveButton, (pdfPasswordBusy || !pdfTotalPages || Platform.OS !== 'ios') && styles.pdfPageButtonDisabled]}
                  onPress={protectPdfWithPassword}
                  disabled={pdfPasswordBusy || !pdfTotalPages || Platform.OS !== 'ios'}
                >
                  {pdfPasswordBusy ? <ActivityIndicator accessible accessibilityLabel={t('செயல்படுகிறது')} color="#FFFFFF" /> : <Text style={styles.pdfPageButtonText}>{t("🔒 Protect PDF and Save")}</Text>}
                </TouchableOpacity>
              </View>
              <View style={styles.pdfExtractPanel}>
                <Text style={styles.pdfExtractTitle}>{t("PDF WATERMARK & PAGE NUMBERS")}</Text>
                <Text style={styles.pdfExtractHint}>{t("ஒவ்வொரு பக்கத்திலும் சேர்க்க வேண்டிய Watermark text (விருப்பம்).")}</Text>
                <TextInput
                  style={styles.pdfPageInput}
                  value={pdfWatermarkText}
                  onChangeText={setPdfWatermarkText}
                  placeholder={t("CONFIDENTIAL")}
                  placeholderTextColor="#8190A5"
                  maxLength={60}
                  editable={!pdfMarkBusy}
                  accessibilityLabel={t('PDF watermark text')}
                />
                <TouchableOpacity accessibilityRole="button"
                  style={[styles.pdfPageButton, pdfAddPageNumbers && styles.pdfSaveButton]}
                  onPress={() => setPdfAddPageNumbers((value) => !value)}
                  disabled={pdfMarkBusy}
                >
                  <Text style={styles.pdfPageButtonText}>{pdfAddPageNumbers ? '✓ Page numbers ON' : '＋ Add page numbers'}</Text>
                </TouchableOpacity>
                <TouchableOpacity accessibilityRole="button"
                  style={[styles.pdfSaveButton, (pdfMarkBusy || !pdfTotalPages) && styles.pdfPageButtonDisabled]}
                  onPress={addPdfWatermarkAndPageNumbers}
                  disabled={pdfMarkBusy || !pdfTotalPages}
                >
                  {pdfMarkBusy ? <ActivityIndicator accessible accessibilityLabel={t('செயல்படுகிறது')} color="#FFFFFF" /> : <Text style={styles.pdfPageButtonText}>{t("✦ Add Watermark / Page Numbers and Save")}</Text>}
                </TouchableOpacity>
                <Text style={styles.pdfExtractHint}>{t("குறிப்பு: இவை PDF annotations ஆகச் சேர்க்கப்படும்; எல்லா PDF readers-லும் ஒரே மாதிரி காட்டப்படும் என்று உறுதி இல்லை." )}</Text>
              </View>
              <View style={styles.pdfExtractPanel}>
                <Text style={styles.pdfExtractTitle}>{t("SEARCH PDF TEXT")}</Text>
                <TextInput
                  style={styles.pdfPageInput}
                  value={pdfSearchTerm}
                  onChangeText={setPdfSearchTerm}
                  placeholder={t("Search words in this PDF")}
                  placeholderTextColor="#8190A5"
                  returnKeyType="search"
                  onSubmitEditing={searchPdfText}
                  editable={!pdfSearchBusy}
                  accessibilityLabel={t('Search text inside PDF')}
                />
                <TouchableOpacity accessibilityRole="button" style={[styles.pdfSaveButton, (pdfSearchBusy || !pdfTotalPages) && styles.pdfPageButtonDisabled]} onPress={searchPdfText} disabled={pdfSearchBusy || !pdfTotalPages}>
                  {pdfSearchBusy ? <ActivityIndicator accessible accessibilityLabel={t('செயல்படுகிறது')} color="#FFFFFF" /> : <Text style={styles.pdfPageButtonText}>{t("⌕ Search PDF")}</Text>}
                </TouchableOpacity>
                {pdfSearchResults.slice(0, 30).map((result, index) => (
                  <TouchableOpacity accessibilityRole="button" key={'pdf-search-' + index} style={styles.pdfPageButton} onPress={() => goToPdfPage(result.page + 1)}>
                    <Text style={styles.pdfPageButtonText}>{t('Page')} {result.page + 1}: {String(result.text || '').slice(0, 140)}</Text>
                  </TouchableOpacity>
                ))}
                {pdfSearchResults.length ? (
                  <TouchableOpacity accessibilityRole="button" style={[styles.pdfSaveButton, pdfAnnotationBusy && styles.pdfPageButtonDisabled]} onPress={highlightPdfSearchResults} disabled={pdfAnnotationBusy}>
                    {pdfAnnotationBusy ? <ActivityIndicator accessible accessibilityLabel={t('செயல்படுகிறது')} color="#FFFFFF" /> : <Text style={styles.pdfPageButtonText}>{t("✎ Highlight All Search Matches and Save PDF")}</Text>}
                  </TouchableOpacity>
                ) : null}
                {pdfSearchResults.length > 30 ? <Text style={styles.pdfExtractHint}>{t("முதல் 30 தேடல் முடிவுகள் மட்டும் காட்டப்படுகின்றன." )}</Text> : null}
              </View>
              <View style={styles.pdfExtractPanel}>
                <Text style={styles.pdfExtractTitle}>{t("MY BOOKMARKS")}</Text>
                <Text style={styles.pdfExtractHint}>{t("தற்போதைய பக்கத்தை bookmark ஆகச் சேமிக்கலாம்.")}</Text>
                <TextInput accessibilityLabel={t('Text input')}
                  style={styles.pdfPageInput}
                  value={pdfBookmarkTitle}
                  onChangeText={setPdfBookmarkTitle}
                  placeholder={'Bookmark name (optional)'}
                  placeholderTextColor="#8190A5"
                  maxLength={60}
                  editable={!!pdfTotalPages}
                />
                <TouchableOpacity accessibilityRole="button" style={[styles.pdfSaveButton, !pdfTotalPages && styles.pdfPageButtonDisabled]} onPress={addCurrentPdfBookmark} disabled={!pdfTotalPages}>
                  <Text style={styles.pdfPageButtonText}>{t('＋ Bookmark Current Page')} ({pdfCurrentPage})</Text>
                </TouchableOpacity>
                {pdfBookmarks.map((bookmark) => (
                  <View key={'pdf-bookmark-' + bookmark.page} style={styles.pdfPageControls}>
                    <TouchableOpacity accessibilityRole="button" style={[styles.pdfPageButton, { flex: 1 }]} onPress={() => goToPdfPage(bookmark.page)}>
                      <Text style={styles.pdfPageButtonText}>🔖 {bookmark.title} · {t('Page')} {bookmark.page}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity accessibilityRole="button" style={styles.pdfPageButton} onPress={() => removePdfBookmark(bookmark.page)}>
                      <Text style={styles.pdfPageButtonText}>{t('Remove')}</Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
              <View style={styles.pdfExtractPanel}>
                <Text style={styles.pdfExtractTitle}>{t("AUTO-DETECT PDF FORM FIELDS")}</Text>
                <Text style={styles.pdfExtractHint}>{t("PDF-ல் ஏற்கெனவே உள்ள fillable fields-ஐ கண்டறிந்து, பெயர் / வகை / தற்போதைய மதிப்பைக் காட்டும். Values சரிபார்த்து புதிய PDF ஆகச் சேமிக்கலாம்." )}</Text>
                <TouchableOpacity accessibilityRole="button" style={[styles.pdfSaveButton, pdfFieldsBusy && styles.pdfPageButtonDisabled]} onPress={scanExistingPdfFormFields} disabled={pdfFieldsBusy || !scanFile?.uri}>
                  {pdfFieldsBusy ? <ActivityIndicator accessible accessibilityLabel={t('செயல்படுகிறது')} color="#FFFFFF" /> : <Text style={styles.pdfPageButtonText}>{t("⌕ Detect Existing Form Fields")}</Text>}
                </TouchableOpacity>
                {pdfDetectedFields.length > 0 && (
                  <View style={styles.pdfExtractPanel}>
                    <Text style={styles.pdfExtractTitle}>{t("VOICE FIELD ENTRY")}</Text>
                    <Text style={styles.pdfExtractHint}>{t("Voice Mode-ஐ தொடங்கி, “Name is Arun” அல்லது “Phone 9876543210” என்று சொல்லுங்கள். ஒவ்வொரு குரல் மதிப்பும் Confirm செய்த பிறகே சேர்க்கப்படும்." )}</Text>
                    {!listeningEnabled ? (
                      <TouchableOpacity accessibilityRole="button" style={styles.pdfSaveButton} onPress={startListening} disabled={pdfFieldsBusy}>
                        <Text style={styles.pdfPageButtonText}>{t("🎙 Start Voice Mode")}</Text>
                      </TouchableOpacity>
                    ) : (
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                        <TouchableOpacity accessibilityRole="button" style={styles.pdfPageButton} onPress={listeningPaused ? resumeListening : pauseListening} disabled={pdfFieldsBusy}>
                          <Text style={styles.pdfPageButtonText}>{t(listeningPaused ? '▶ Resume' : 'Ⅱ Pause')}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity accessibilityRole="button" style={styles.pdfPageButton} onPress={stopListening} disabled={pdfFieldsBusy}>
                          <Text style={styles.pdfPageButtonText}>{t('■ Stop')}</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                    {listeningEnabled && <Text style={styles.pdfExtractHint}>{t(listeningPaused ? 'Voice Mode paused' : 'Listening is active • Field name + value சொல்லுங்கள்.')}</Text>}
                    {pendingPdfVoiceField?.matched && (
                      <View style={styles.pdfExtractPanel}>
                        <Text style={styles.pdfExtractTitle}>{t("REVIEW VOICE VALUE")}</Text>
                        <Text style={styles.pdfExtractHint}>{t('Field:')} {pendingPdfVoiceField.fieldName}</Text>
                        <Text style={styles.pdfExtractHint}>{t('Recognized value:')} {pendingPdfVoiceField.value}</Text>
                        {pendingPdfVoiceField.error ? <Text style={styles.pdfExtractHint}>{pendingPdfVoiceField.error}</Text> : null}
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                          <TouchableOpacity accessibilityRole="button" disabled={pendingPdfVoiceField.valid === false} style={[styles.pdfSaveButton, pendingPdfVoiceField.valid === false && styles.pdfPageButtonDisabled]} onPress={confirmPdfVoiceSuggestion}>
                            <Text style={styles.pdfPageButtonText}>{t("✓ Confirm Value")}</Text>
                          </TouchableOpacity>
                          <TouchableOpacity accessibilityRole="button" style={styles.pdfPageButton} onPress={() => setPendingPdfVoiceField(null)}>
                            <Text style={styles.pdfPageButtonText}>{t("Discard")}</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    )}
                  </View>
                )}
                {pdfDetectedFields.length > 0 && (
                  <View>
                    <Text style={styles.pdfExtractHint}>{pdfDetectedFields.length} {t('fields found • Values are editable below')}</Text>
                    {pdfDetectedFields.map((field, index) => {
                      const supported = ['text', 'number', 'phone', 'checkbox', 'radio', 'combobox', 'listbox'].includes(field.type);
                      const hint = field.type === 'checkbox' ? 'Enter true or false' : field.type === 'number' ? 'Enter a number' : field.type === 'phone' ? 'Enter 7–15 phone digits' : (field.type === 'radio' || field.type === 'combobox' || field.type === 'listbox') ? 'Options: ' + (field.options?.join(', ') || 'No options listed') : 'Enter value';
                      return (
                        <View key={field.name + '-' + index} style={styles.pdfExtractPanel}>
                          <Text style={styles.pdfExtractTitle}>{field.name}</Text>
                          <Text style={styles.pdfExtractHint}>{t('Type:')} {t(field.type)} • {t('Page:')} {field.page + 1}{field.readOnly ? ' • ' + t('Read-only') : ''}</Text>
                          <TextInput accessibilityLabel={t('PDF field value')} style={styles.pdfPageInput} value={String(pdfDetectedValues[field.name] ?? '')} onChangeText={(value) => updateDetectedPdfFieldValue(field.name, value)} placeholder={hint} placeholderTextColor="#8190A5" editable={!pdfFieldsBusy && !field.readOnly && supported} />
                          {!supported && <Text style={styles.pdfExtractHint}>{t("இந்த field type-ஐ இந்த editor மூலம் மாற்ற முடியாது.")}</Text>}
                        </View>
                      );
                    })}
                    <Text style={styles.pdfExtractHint}>{t("Checkbox: true/false. Radio மற்றும் list fields: காட்டப்பட்ட option-ஐ அப்படியே உள்ளிடுங்கள். Save செய்வதற்கு முன் values சரிபார்க்கவும்." )}</Text>
                    <TouchableOpacity accessibilityRole="button" style={[styles.pdfSaveButton, pdfFieldsBusy && styles.pdfPageButtonDisabled]} onPress={saveDetectedPdfFormFields} disabled={pdfFieldsBusy}>
                      {pdfFieldsBusy ? <ActivityIndicator accessible accessibilityLabel={t('செயல்படுகிறது')} color="#FFFFFF" /> : <Text style={styles.pdfPageButtonText}>{t("✓ Apply Reviewed Values & Save New PDF")}</Text>}
                    </TouchableOpacity>
                  </View>
                )}
              </View>
              <View style={styles.pdfExtractPanel}>
                <Text style={styles.pdfExtractTitle}>{t("PDF FORM FILL & SIGN")}</Text>
                <Text style={styles.pdfExtractHint}>{t("தற்போதைய பக்கத்தில் பல தகவல்களைச் சேர்த்து புதிய PDF உருவாக்கலாம். ஒவ்வொரு field-க்கும் Label மற்றும் Value கொடுங்கள்.")}</Text>
                {pdfFormFields.map((field, index) => (
                  <View key={field.id} style={styles.pdfExtractPanel}>
                    <Text style={styles.pdfExtractTitle}>{t('FIELD')} {index + 1}</Text>
                    <TextInput accessibilityLabel={t('PDF form field label')}
                      style={styles.pdfPageInput}
                      value={field.label}
                      onChangeText={(value) => updatePdfFormField(field.id, 'label', value)}
                      placeholder={t("Field label (e.g. Name)")}
                      placeholderTextColor="#8190A5"
                      maxLength={60}
                      editable={!pdfFillBusy}
                    />
                    <TextInput accessibilityLabel={t('PDF form field value')}
                      style={styles.pdfPageInput}
                      value={field.value}
                      onChangeText={(value) => updatePdfFormField(field.id, 'value', value)}
                      placeholder={t("Field value")}
                      placeholderTextColor="#8190A5"
                      maxLength={300}
                      editable={!pdfFillBusy}
                    />
                    <TouchableOpacity accessibilityRole="button" style={styles.pdfPageButton} onPress={() => removePdfFormFieldRow(field.id)} disabled={pdfFillBusy}>
                      <Text style={styles.pdfPageButtonText}>{t("− Remove Field")}</Text>
                    </TouchableOpacity>
                  </View>
                ))}
                <TouchableOpacity accessibilityRole="button" style={styles.pdfPageButton} onPress={addPdfFormFieldRow} disabled={pdfFillBusy || pdfFormFields.length >= 12}>
                  <Text style={styles.pdfPageButtonText}>{t("＋ Add Another Field (up to 12)")}</Text>
                </TouchableOpacity>
                <TextInput accessibilityLabel={"Type your name as signature (optional)"}
                  style={styles.pdfPageInput}
                  value={pdfTypedSignature}
                  onChangeText={setPdfTypedSignature}
                  placeholder={t("Type your name as signature (optional)")}
                  placeholderTextColor="#8190A5"
                  maxLength={100}
                  editable={!pdfFillBusy}
                />
                <Text style={styles.pdfExtractHint}>{t("இது typed signature annotation மட்டுமே; certificate-based cryptographic அல்லது சட்டப்பூர்வ e-signature அல்ல. Text fields பக்கத்தின் மேல் பகுதியில் வரிசையாக சேர்க்கப்படும்; PDF form boxes-ஐ தானாகக் கண்டறியாது." )}</Text>
                <TouchableOpacity accessibilityRole="button" style={[styles.pdfSaveButton, (pdfFillBusy || !pdfTotalPages) && styles.pdfPageButtonDisabled]} onPress={addPdfFormTextAndSignature} disabled={pdfFillBusy || !pdfTotalPages}>
                  {pdfFillBusy ? <ActivityIndicator accessible accessibilityLabel={t('செயல்படுகிறது')} color="#FFFFFF" /> : <Text style={styles.pdfPageButtonText}>{t("＋ Add Fields to Current Page & Save New PDF")}</Text>}
                </TouchableOpacity>
              </View>
              <View style={styles.pdfExtractPanel}>
                <Text style={styles.pdfExtractTitle}>{t("PDF NOTES")}</Text>
                <Text style={styles.pdfExtractHint}>{t("இந்த PDF-க்கான தனிப்பட்ட குறிப்பை தற்போதைய பக்கத்துடன் சேமிக்கலாம். Notes app-ல் மட்டும் இருக்கும்; PDF-க்குள் சேராது.")}</Text>
                <TextInput accessibilityLabel={"இந்தப் பக்கத்தைப் பற்றிய குறிப்பு..."}
                  style={[styles.pdfPageInput, { minHeight: 90, textAlignVertical: 'top' }]}
                  value={pdfNoteText}
                  onChangeText={setPdfNoteText}
                  placeholder={t("இந்தப் பக்கத்தைப் பற்றிய குறிப்பு...")}
                  placeholderTextColor="#8190A5"
                  multiline
                  maxLength={1000}
                  editable={!!pdfTotalPages}
                />
                <TouchableOpacity accessibilityRole="button" style={[styles.pdfSaveButton, !pdfTotalPages && styles.pdfPageButtonDisabled]} onPress={saveCurrentPdfNote} disabled={!pdfTotalPages}>
                  <Text style={styles.pdfPageButtonText}>{t('＋ Save Note for Page')} {pdfCurrentPage}</Text>
                </TouchableOpacity>
                {pdfNotes.map((note) => (
                  <View key={'pdf-note-' + note.id} style={styles.pdfExtractPanel}>
                    <TouchableOpacity accessibilityRole="button" onPress={() => goToPdfPage(note.page)}>
                      <Text style={styles.pdfPageButtonText}>{t('Page')} {note.page} · {new Date(note.createdAt).toLocaleDateString()}</Text>
                      <Text style={styles.pdfExtractHint}>{note.text}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity accessibilityRole="button" style={styles.pdfPageButton} onPress={() => removePdfNote(note.id)}>
                      <Text style={styles.pdfPageButtonText}>{t("Delete Note")}</Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
                {pdfOutline.length ? (
                  <>
                    <Text style={styles.pdfExtractTitle}>{t("PDF DOCUMENT OUTLINE")}</Text>
                    {pdfOutline.slice(0, 30).map((item, index) => (
                      <TouchableOpacity accessibilityRole="button" key={'pdf-outline-' + index} style={styles.pdfPageButton} onPress={() => goToPdfPage(item.page + 1)}>
                        <Text style={styles.pdfPageButtonText}>{'  '.repeat(Math.min(item.level || 0, 4))}{item.title} · Page {item.page + 1}</Text>
                      </TouchableOpacity>
                    ))}
                  </>
                ) : null}
              <Text style={styles.pdfPreviewHint}>{t("Swipe to move between pages. Pinch or double-tap to zoom.")}</Text>
            </View>
          ) : null}
          <Text style={styles.status}>{scanNotice}</Text>
          {documentText ? (
            <View style={styles.transcriptCard}>
              <Text style={styles.transcriptTitle}>{t("DOCUMENT CONTENT · REVIEW REQUIRED")}</Text>
              <TextInput accessibilityLabel={t('Document text')}
                style={[styles.input, styles.ocrTextInput]}
                value={documentText}
                onChangeText={setDocumentText}
                multiline
                textAlignVertical="top"
                placeholder={t("Document text")}
                placeholderTextColor="#8190A5"
              />
              <TouchableOpacity accessibilityRole="button" style={styles.primaryButton} onPress={useDocumentTextInForm}>
                <Text style={styles.primaryButtonText}>{t('Use Text in Form Assistant')}</Text>
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" style={styles.documentReadButton} onPress={shareDocumentText}>
                <Text style={styles.documentReadButtonText}>{t("↗ Share Reviewed Text")}</Text>
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" style={styles.documentReadButton} onPress={exportDocumentTextAsTxt}>
                <Text style={styles.documentReadButtonText}>{t("↓ Export Reviewed Preview as TXT")}</Text>
              </TouchableOpacity>
            </View>
          ) : null}
          <View style={styles.ocrScriptCard}>
            <Text style={styles.scanFileName}>{t('Photo Text Language / எழுத்துமுறை')}</Text>
            <Text style={styles.scanActionHint}>{t('Photo எடுப்பதற்கு முன்பே படத்தில் உள்ள எழுத்தின் மொழியைத் தேர்வு செய்யலாம்.')}</Text>
            <View style={styles.ocrScriptOptions}>
              {[...OCR_SCRIPT_OPTIONS, ...OCR_UNSUPPORTED_SCRIPTS].map((option) => (
                <TouchableOpacity accessibilityRole="button"
                  key={option.key}
                  style={[styles.ocrScriptOption, ocrScriptKey === option.key && styles.ocrScriptOptionSelected]}
                  onPress={() => { setOcrScriptKey(option.key); setOcrText(''); setScanNotice(option.key === 'TAMIL' ? t('தமிழ் OCR விருப்பம் தேர்ந்தெடுக்கப்பட்டது. இந்த build-ல் Tamil OCR engine இன்னும் சேர்க்கப்படவில்லை.') : option.label + ' OCR தேர்ந்தெடுக்கப்பட்டது. படம் எடுத்த பிறகு Read OCR அழுத்துங்கள்.'); }}
                  disabled={ocrBusy}
                >
                  <Text style={[styles.ocrScriptOptionText, ocrScriptKey === option.key && styles.ocrScriptOptionTextSelected]}>{option.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.setupNote}>தமிழ் OCR: {OCR_UNSUPPORTED_SCRIPTS.find((option) => option.key === 'TAMIL')?.reason} தமிழ் OCR-ஐ சேர்க்க தனி OCR engine தேவை; தவறான Latin வாசிப்பாக காட்டாமல் இப்போது தெளிவாகக் குறிப்பிடுகிறோம்.</Text>
          </View>
          {scanImage?.uri ? (
            <TouchableOpacity accessibilityRole="button" style={[styles.primaryButton, ocrBusy && styles.disabledButton]} onPress={runImageOcr} disabled={ocrBusy}>
              {ocrBusy ? <ActivityIndicator accessible accessibilityLabel={t('செயல்படுகிறது')} color="#FFFFFF" /> : <Text style={styles.primaryButtonText}>{t('✨ Read Printed Text (OCR)')}</Text>}
            </TouchableOpacity>
          ) : null}
          {ocrText ? (
            <View style={styles.transcriptCard}>
              <Text style={styles.transcriptTitle}>{t("OCR Result · Review Required")}</Text>
              <TextInput accessibilityLabel={t('Detected text')}
                style={[styles.input, styles.ocrTextInput]}
                value={ocrText}
                onChangeText={setOcrText}
                multiline
                textAlignVertical="top"
                placeholder={t('Detected text')}
                placeholderTextColor="#8190A5"
              />
              <TouchableOpacity accessibilityRole="button" style={styles.primaryButton} onPress={useOcrTextInForm}>
                <Text style={styles.primaryButtonText}>{t('Use Text in Form Assistant')}</Text>
              </TouchableOpacity>
            </View>
          ) : null}
          <Text style={styles.setupNote}>{t('Privacy: Image OCR on-device-ல் நடைபெறும். எந்த கோப்பும் இப்போது server-க்கு upload செய்யப்படாது. கையெழுத்து மற்றும் தமிழ் OCR துல்லியம் இன்னும் உறுதிப்படுத்தப்படவில்லை; எல்லா முடிவுகளையும் சரிபார்க்கவும்.')}</Text>
        </ScrollView>
      </SafeAreaView>
    );
  }

        if (screen === 'crossApp') {
    const handleOpenAccessibilitySettings = async () => {
      if (Platform.OS !== 'android') {
        Alert.alert(t('Android only'), t('Cross-app Accessibility setup Android-ல் மட்டுமே கிடைக்கும்.'));
        return;
      }
      try {
        const opened = await openAccessibilitySettings();
        if (!opened) {
          Alert.alert(t('Settings திறக்க முடியவில்லை'), t('Android Settings → Accessibility → Installed apps பகுதியில் Voice Entry AI-ஐத் திறக்கவும்.'));
        }
      } catch (_) {
        Alert.alert(t('Settings திறக்க முடியவில்லை'), t('Android Settings → Accessibility பகுதியில் Voice Entry AI-ஐ கைமுறையாகத் திறக்கவும்.'));
      }
    };

    const handleCheckFocusedField = async () => {
      setFocusedFieldCheckBusy(true);
      // A new field check invalidates any voice value tied to the previous field.
      setPendingExternalValue('');
      setPendingExternalTarget(null);
      setPendingExternalError('');
      try {
        const fieldInfo = await getFocusedAccessibilityFieldInfo();
        setFocusedExternalField(fieldInfo);
        if (!fieldInfo?.appPackage || !fieldInfo?.viewId || !fieldInfo?.windowId) {
          setMessage(t('இந்த Field-க்கு பாதுகாப்பான நிலையான அடையாளம் கிடைக்கவில்லை. இதை Voice மூலம் நிரப்ப முடியாது.'));
        } else {
          setMessage(t('Field அடையாளம் சரிபார்க்கப்பட்டது. இப்போது Voice மூலம் மதிப்பைச் சொல்லலாம்.'));
        }
      } catch (_) {
        setFocusedExternalField(null);
        setMessage(t('Focused Field விவரங்களைப் பெற முடியவில்லை. Accessibility permission மற்றும் service connection-ஐச் சரிபார்த்து மீண்டும் முயற்சிக்கவும்.'));
      } finally {
        setFocusedFieldCheckBusy(false);
      }
    };

    const handleConfirmExternalInsert = async () => {
      const value = pendingExternalValue.trim();
      if (!value) return;
      if (pendingExternalError) {
        Alert.alert(t('Field மதிப்பு சரிபார்க்கவும்'), pendingExternalError);
        return;
      }
      if (!focusedExternalField?.appPackage || !focusedExternalField.viewId || !pendingExternalTarget) {
        Alert.alert(t('Field உறுதி செய்ய முடியவில்லை'), t('இந்த குரல் மதிப்புடன் Field அடையாளம் இணைக்கப்படவில்லை. புதிய Field தேர்ந்தெடுத்து மீண்டும் பேசுங்கள்.'));
        return;
      }
      let latestField = null;
      try {
        latestField = await getFocusedAccessibilityFieldInfo();
      } catch (_) {
        setFocusedExternalField(null);
        setPendingExternalValue('');
        setPendingExternalTarget(null);
        setPendingExternalError('');
        Alert.alert(t('Field சரிபார்க்க முடியவில்லை'), t('Accessibility service பதிலளிக்கவில்லை. Permission மற்றும் Service இணைப்பைச் சரிபார்த்து புதிய Field-ஐத் தேர்ந்தெடுக்கவும்.'));
        return;
      }
      const sameTarget = latestField &&
        latestField.appPackage === pendingExternalTarget.appPackage &&
        latestField.viewId === pendingExternalTarget.viewId &&
        latestField.windowId === pendingExternalTarget.windowId &&
        latestField.appPackage === focusedExternalField.appPackage &&
        latestField.viewId === focusedExternalField.viewId &&
        latestField.windowId === focusedExternalField.windowId;
      if (!sameTarget) {
        setFocusedExternalField(latestField);
        setPendingExternalValue('');
        setPendingExternalTarget(null);
        setPendingExternalError('');
        Alert.alert(t('Field மாறிவிட்டது'), t('பேசிய பிறகு Field அடையாளம் மாறியிருக்கலாம் அல்லது காலாவதியாகியிருக்கலாம். புதிய Field-ஐத் தேர்ந்தெடுத்து மீண்டும் பேசுங்கள்.'));
        return;
      }
      Alert.alert(
        t('மதிப்பை நிரப்பவா?'),
        t('Android Recent Apps திறக்கும். அங்கே நீங்கள் அதே App-ஐத் தேர்ந்தெடுத்தால், அதே அடையாளமுள்ள field இன்னும் தேர்ந்தெடுக்கப்பட்டிருந்தால் மட்டும் இந்த உரை நிரப்பப்படும். ஏற்கனவே உள்ள field text மாற்றப்படலாம். Form submit செய்யப்படாது.'),
        [
          { text: t('Cancel'), style: 'cancel' },
          { text: t('Confirm & Open Recent Apps'), onPress: async () => {
            if (screen !== 'crossApp' || externalInsertBusy) return;
            setExternalInsertBusy(true);
            try {
              const accepted = await requestConfirmedExternalInsert(value, pendingExternalTarget);
              if (accepted) {
                setPendingExternalValue('');
                setPendingExternalTarget(null);
                setPendingExternalError('');
                setMessage(t('Recent Apps திறக்கிறது. அதே App-ஐத் தேர்ந்தெடுத்தால், அதே field உறுதிப்படுத்தப்பட்டால் மட்டும் நிரப்பப்படும்.'));
              } else {
                Alert.alert(t('நிரப்ப முடியவில்லை'), t('Field அடையாளம் காலாவதியாகியிருக்கலாம் அல்லது Accessibility service இணைக்கப்படவில்லை. மீண்டும் field தேர்ந்தெடுத்து முயற்சிக்கவும்.'));
              }
            } catch (_) {
              Alert.alert(t('நிரப்ப முடியவில்லை'), t('Accessibility service பதிலளிக்கவில்லை. Field-ஐ மீண்டும் தேர்ந்தெடுத்து முயற்சிக்கவும்.'));
            } finally {
              setExternalInsertBusy(false);
            }
          } },
        ]
      );
    };
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.container}>
          <View style={styles.topRow}>
            <TouchableOpacity accessibilityRole="button" onPress={() => setScreen('home')}>
              <Text style={styles.linkText}>{t('⌂ Menu')}</Text>
            </TouchableOpacity>
            <Text style={styles.sectionTitle}>{t('All Apps Assistant')}</Text>
          </View>
          {renderAppLanguageSelector()}
          <Text style={styles.title}>{t('எந்த App-லிருந்தாலும் உதவி')}</Text>
          <Text style={styles.subtitle}>{t('Android Accessibility அனுமதி மூலம் ஆதரிக்கப்படும் Apps-ல் form fields-ஐ கண்டறிய அடித்தளம்.')}</Text>
{Platform.OS === 'android' ? (
            <>
          <Animated.View style={[styles.transcriptCard, { opacity: settingsGuidePulse.interpolate({ inputRange: [0, 0.35], outputRange: [1, 0.78] }) }]}>
            <Text style={styles.transcriptTitle}>{t('STEP 1 · ACCESSIBILITY PERMISSION')}</Text>
            <Text style={styles.status}>{t('Voice Entry AI Settings பக்கத்தைத் திறக்கும். அங்கே “Use Voice Entry AI” switch-ஐ ON செய்து Allow/Enable அழுத்துங்கள். பிறகு Back அழுத்தி இந்த App-க்கு வாருங்கள்; permission தானாகச் சரிபார்க்கப்படும்.')}</Text>
            <Text style={styles.status}>{t(accessibilityCheckBusy ? 'Permission status சரிபார்க்கப்படுகிறது...' : accessibilityEnabled ? '✓ Accessibility அனுமதி Enable செய்யப்பட்டுள்ளது.' : 'Accessibility அனுமதி இன்னும் Enable செய்யப்படவில்லை.')}</Text>
            <Text style={styles.status}>{t(accessibilityConnected ? '✓ Accessibility service தற்போது இயங்குகிறது.' : accessibilityEnabled ? 'Permission ON. Service connection இன்னும் உறுதியாகவில்லை.' : 'Service connect ஆகவில்லை; முதலில் permission Enable செய்யுங்கள்.')}</Text>
            <TouchableOpacity accessibilityRole="button" style={styles.documentReadButton} onPress={async () => {
              setAccessibilityCheckBusy(true);
              const [enabled, connected] = await Promise.all([
                isAccessibilityServiceEnabled(),
                isAccessibilityServiceConnected(),
              ]);
              setAccessibilityEnabled(enabled);
              setAccessibilityConnected(connected);
              setAccessibilityCheckBusy(false);
            }}>
              <Text style={styles.documentReadButtonText}>{t('Check Permission & Service')}</Text>
            </TouchableOpacity>

            <TouchableOpacity accessibilityRole="button" style={styles.primaryButton} onPress={handleOpenAccessibilitySettings}>
              <Text style={styles.primaryButtonText}>{t('Open Voice Entry AI Permission Settings')}</Text>
            </TouchableOpacity>
          </Animated.View>
          <View style={styles.transcriptCard}>
            <Text style={styles.transcriptTitle}>{t('STEP 2 · FOCUSED FIELD CHECK')}</Text>
            <Text style={styles.status}>{t('வேறு App-ல் ஒரு சாதாரண text field-ஐத் தேர்ந்தெடுத்து Voice Entry AI-க்கு திரும்பி கீழே Check அழுத்துங்கள். சமீபத்திய field-ன் label metadata மட்டும் காட்டப்படும்; உள்ளே உள்ள text/value படிக்கப்படாது.')}</Text>
            <TouchableOpacity accessibilityRole="button" style={styles.documentReadButton} onPress={handleCheckFocusedField} disabled={focusedFieldCheckBusy}>
              <Text style={styles.documentReadButtonText}>{focusedFieldCheckBusy ? t('Checking...') : '⌕ ' + t('Check Last Focused Field')}</Text>
            </TouchableOpacity>
            {focusedExternalField ? (
              <View style={styles.transcriptCard}>
                <Text style={styles.status}>{t('✓ Field metadata கிடைத்தது')}</Text>
                <Text style={styles.status}>{t('Hint:')} {focusedExternalField.hint || t('கிடைக்கவில்லை')}</Text>
                <Text style={styles.status}>{t('View ID:')} {focusedExternalField.viewId || t('கிடைக்கவில்லை')}</Text>
                <Text style={styles.status}>{t('Field வகை:')} {focusedExternalField.inputKind || t('அடையாளம் இல்லை')}</Text>
                <Text style={styles.status}>{t('UI Type:')} {focusedExternalField.className || t('கிடைக்கவில்லை')}</Text>
                <Text style={styles.status}>{t('App ID:')} {focusedExternalField.appPackage || t('கிடைக்கவில்லை')}</Text>
                {!focusedExternalField.viewId ? <Text style={styles.status}>{t('இந்த App நிலையான Field ID தரவில்லை. Hint/வகை மட்டும் வைத்து நிரப்புவது பாதுகாப்பானதல்ல.')}</Text> : null}
              </View>
            ) : (
              <Text style={styles.status}>{t('இன்னும் field தகவல் இல்லை. சாதாரண editable field ஒன்றைத் தேர்ந்தெடுத்து மீண்டும் முயற்சிக்கவும். சில Apps இந்த தகவலை வழங்காது.')}</Text>
            )}
          </View>
          <View style={styles.transcriptCard}>
            <Text style={styles.transcriptTitle}>{t('STEP 3 · VOICE VALUE PREVIEW')}</Text>
            <Text style={styles.status}>{t('Field வகை (text, email, number, phone போன்றது) கிடைத்தால் காட்டப்படும். ஒவ்வொரு App-மும் வேறுபட்ட metadata தரலாம்; நிலையான View ID இல்லாத field-ஐ பாதுகாப்பாக நிரப்ப முடியாது. உறுதிப்படுத்திய பிறகும் அதே App + அதே Field பொருந்தினால் மட்டுமே நிரப்ப முயற்சிக்கும்.')}</Text>
            <Text style={styles.status}>{t('பயன்படுத்தும் முறை: வெளி App-ல் field தேர்வு → இங்கே திரும்பி Check → இங்கேயே Voice மூலம் மதிப்பு சொல்லுங்கள் → Confirm → Recent Apps-ல் அதே App-ஐத் தேர்வு செய்யுங்கள். வேறு App-க்கு மாறியபின் Voice Mode தொடர்ந்து கேட்கும் என்று உறுதி இல்லை; Android சில நேரங்களில் background speech recognition-ஐ நிறுத்தலாம்.')}</Text>
            <Text style={styles.transcript}>{pendingExternalValue || t('இன்னும் குரல் மதிப்பு இல்லை')}</Text>
            {pendingExternalError ? <Text style={styles.status}>{pendingExternalError}</Text> : null}
            <TouchableOpacity accessibilityRole="button" style={styles.voiceButton} onPress={listeningEnabled ? stopListening : startListening}>
              <Text style={styles.voiceButtonText}>{listeningEnabled ? '⏹ ' + t('Stop Voice Mode') : '🎤 ' + t('Start Voice Mode')}</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" style={styles.primaryButton} onPress={handleConfirmExternalInsert} disabled={!pendingExternalValue.trim() || Boolean(pendingExternalError) || externalInsertBusy}>
              <Text style={styles.primaryButtonText}>{externalInsertBusy ? 'Preparing...' : '✓ ' + t('Confirm & Choose App')}</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" style={styles.textButton} onPress={() => { setPendingExternalValue(''); setPendingExternalTarget(null); setPendingExternalError(''); }}>
              <Text style={styles.linkText}>{t('Clear spoken value')}</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.transcriptCard}>
            <Text style={styles.transcriptTitle}>{t('STEP 4 · SAFETY')}</Text>
            <Text style={styles.status}>{t('Password fields நிரப்பப்படாது. App package + exact View ID பொருந்தினால் மட்டுமே முயற்சி செய்யப்படும். View ID இல்லாவிட்டால் text நிரப்பப்படாது. Confirm செய்தாலும் form தானாக submit ஆகாது. OTP, banking/payment மற்றும் secure screens ஆதரவு உறுதி இல்லை.')}</Text>
          </View>
          <View style={styles.transcriptCard}>
            <Text style={styles.transcriptTitle}>{t('NEXT STEP')}</Text>
            <Text style={styles.status}>{t('Field Hint-ஐத் தெளிவாகச் சொல்லி, “Name is Arun” அல்லது “Name: Arun” என்றால் பொருந்தும் பெயர் prefix மட்டும் நீக்கப்படும்; சாதாரணமாகச் சொன்ன மதிப்பு அப்படியே இருக்கும். இறுதி நிரப்புதல் முன் உங்கள் confirmation அவசியம். சில Apps இந்த metadata-ஐ வழங்காமல் இருக்கலாம்.')}</Text>
          </View>
            </>
          ) : (
            <View style={styles.transcriptCard}>
              <Text style={styles.transcriptTitle}>{t('iPHONE VOICE ASSISTANT')}</Text>
              <Text style={styles.status}>{t('iPhone பாதுகாப்பு விதிகளால் Voice Entry AI மற்ற Apps-ஐ பின்னணியில் கேட்டு அவற்றின் fields-ஐ நேரடியாக நிரப்ப முடியாது.')}</Text>
              <Text style={styles.status}>{t('இந்த App-க்குள் Voice Mode பயன்படுத்தலாம். மற்ற Apps-ல் எழுத, iPhone keyboard-இல் உள்ள microphone Dictation வசதியைப் பயன்படுத்துங்கள்.')}</Text>
              <Text style={styles.status}>{t('Document Scanner மற்றும் PDF tools iPhone-ல் native iOS வசதிகளைப் பயன்படுத்தும். iOS build மற்றும் iPhone test முடிந்த பிறகே முழு ஆதரவை உறுதி செய்ய முடியும்.')}</Text>
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    );
  }


  if (screen === 'form') {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <View style={styles.topRow}>
            <TouchableOpacity accessibilityRole="button" onPress={() => { setScreen('home'); setPendingField(null); }}>
              <Text style={styles.linkText}>{t('⌂ Menu')}</Text>
            </TouchableOpacity>
            <Text style={styles.sectionTitle}>{t('Form Assistant')}</Text>
          </View>
          {renderAppLanguageSelector()}
          <Text style={styles.title}>{t('Form Assistant')}</Text>
          <Text style={styles.subtitle}>{t('குரல் அல்லது Keyboard மூலம் விவரங்களை நிரப்புங்கள்')}</Text>
          <View style={styles.transcriptCard}>
            <Text style={styles.transcriptTitle}>{t('Voice command')}</Text>
            <Text style={styles.transcript}>{transcript || t('உதா: பெயர் அருண் / Name Arun')}</Text>
            <Text style={styles.status}>{formNotice}</Text>
            {pendingField && (
              <View style={styles.confirmCard}>
                <Text style={styles.confirmTitle}>{t('சரிபார்க்கவும்')}</Text>
                <Text style={styles.transcript}>{pendingField.fieldLabel}: {pendingField.value}</Text>
                {pendingField.conflict ? (
                  <Text style={styles.status}>ஏற்கெனவே உள்ள மதிப்பு: {pendingField.existingValue}. இது மாற்றப்படாது. OCR மதிப்பு: {pendingField.value}</Text>
                ) : null}
                {pendingField.error ? <Text style={styles.status}>{pendingField.error}</Text> : null}
                <TouchableOpacity accessibilityRole="button" disabled={pendingField.valid === false || pendingField.conflict === true} style={[styles.primaryButton, (pendingField.valid === false || pendingField.conflict === true) && styles.disabledButton]} onPress={acceptSuggestedField}>
                  <Text style={styles.primaryButtonText}>{t('✓ Confirm this value')}</Text>
                </TouchableOpacity>
                <TouchableOpacity accessibilityRole="button" style={styles.textButton} onPress={() => { if (ocrSuggestionQueue.length) { setPendingField(ocrSuggestionQueue[0]); setOcrSuggestionQueue(ocrSuggestionQueue.slice(1)); } else { setPendingField(null); } setFormNotice(t('இந்த OCR suggestion நிராகரிக்கப்பட்டது. அடுத்த suggestion-ஐச் சரிபார்க்கவும்.')); }}>
                  <Text style={styles.linkText}>{t(pendingField.conflict ? 'Keep Existing & Continue' : 'Reject')}</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
          <TouchableOpacity accessibilityRole="button" style={[styles.voiceButton, recognizing && styles.stopButton]} onPress={listeningEnabled ? stopListening : startListening}>
            <Text style={styles.voiceButtonText}>{listeningEnabled ? '⏹ ' + t('STOP VOICE MODE') : t('🎤 ' + t('🎤 Start Continuous Voice'))}</Text>
          </TouchableOpacity>
          {PERSONAL_FORM.fields.map((field) => (
            <View key={field.id} style={styles.formField}>
              <Text style={styles.fieldLabel}>{localizedFieldLabel(field)}{field.required ? ' *' : ''}</Text>
              <TextInput accessibilityLabel={field.label}
                style={styles.input}
                value={formValues[field.id] || ''}
                onChangeText={(value) => updateManualField(field.id, value)}
                placeholder={t('இங்கே உள்ளிடுங்கள்')}
                placeholderTextColor="#8190A5"
                keyboardType={field.type === FIELD_TYPES.PHONE || field.type === FIELD_TYPES.NUMBER ? 'numeric' : field.type === FIELD_TYPES.EMAIL ? 'email-address' : 'default'}
                autoCapitalize={field.type === FIELD_TYPES.EMAIL ? 'none' : 'sentences'}
              />
            </View>
          ))}
          <TouchableOpacity accessibilityRole="button" style={styles.primaryButton} onPress={reviewForm}>
            <Text style={styles.primaryButtonText}>{t('Review Form')}</Text>
          </TouchableOpacity>
          <Text style={styles.setupNote}>{t('உங்கள் உறுதிப்படுத்தல் இல்லாமல் எந்த Form-மும் Submit செய்யப்படாது.')}</Text>
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (screen === 'profile') {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.homeContainer} keyboardShouldPersistTaps="handled">
          <View style={styles.homeHeader}>
            <TouchableOpacity accessibilityRole="button" onPress={() => setScreen('home')} style={styles.profileButton} accessibilityLabel={t('⌂ Menu')}>
              <Text style={styles.profileButtonText}>‹</Text>
            </TouchableOpacity>
            <View style={styles.homeHeaderText}>
              <Text style={styles.brandEyebrow}>{t('YOUR ACCOUNT')}</Text>
              <Text style={styles.homeGreeting}>{t('My Profile')}</Text>
            </View>
          </View>
          {renderAppLanguageSelector()}
          <View style={styles.authCard}>
            <Text style={styles.authTitle}>{t('Account Details')}</Text>
            <Text style={styles.authFieldLabel}>{t('Signed-in Email')}</Text>
            <Text style={styles.profileReadOnly}>{user?.email || t('Email unavailable')}</Text>
            <Text style={styles.authFieldLabel}>{t('Display Name')}</Text>
            <TextInput accessibilityLabel={t('Display name')}
              style={styles.authInput}
              value={profileName}
              onChangeText={setProfileName}
              placeholder={t('உங்கள் பெயர்')}
              placeholderTextColor="#8190A5"
              maxLength={80}
              autoCapitalize="words"
              editable={!profileLoading && !profileSaving}
            />
            {profileLoading ? <ActivityIndicator accessible accessibilityLabel={t('செயல்படுகிறது')} color="#A99AFF" /> : null}
            {!!profileNotice && <Text style={styles.setupNote}>{profileNotice}</Text>}
            <TouchableOpacity accessibilityRole="button"
              style={[styles.primaryButton, (profileSaving || profileLoading) && styles.disabledButton]}
              onPress={handleSaveProfile}
              disabled={profileSaving || profileLoading}
            >
              {profileSaving ? <ActivityIndicator accessible accessibilityLabel={t('செயல்படுகிறது')} color="#FFFFFF" /> : <Text style={styles.primaryButtonText}>{t('Save Profile')}</Text>}
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" onPress={handleSignOut} style={styles.textButton}>
              <Text style={styles.linkText}>{t('Logout')}</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.setupNote}>{t('உங்கள் Profile விவரங்களை உங்கள் Login account மட்டுமே பார்க்கவும் மாற்றவும் முடியும். இதற்கான Supabase RLS migration-ஐ Project-ல் Apply செய்ய வேண்டும்.')}</Text>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.homeContainer} showsVerticalScrollIndicator={false}>
        <View style={styles.homeHeader}>
          <View style={styles.brandMark}>
            <View style={styles.brandWave}>
              {[7, 12, 18, 12, 7].map((height, index) => <View key={index} style={[styles.brandWaveBar, { height }]} />)}
            </View>
          </View>
          <View style={styles.homeHeaderText}>
            <Text style={styles.brandEyebrow}>{t('YOUR PERSONAL AI ASSISTANT')}</Text>
            <Text style={styles.homeGreeting}>{t('வணக்கம்!')}</Text>
          </View>
          <TouchableOpacity accessibilityRole="button" onPress={() => setScreen('profile')} style={styles.profileButton} accessibilityLabel={t('My Profile')}>
            <Text style={styles.profileButtonText}>●</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.heroCard}>
          <View style={styles.heroGlow} />
          <View style={styles.heroGlowSecondary} />
          <Text style={styles.heroEyebrow}>VOICE ENTRY AI</Text>
          <Text style={styles.heroTitle}>{t('சொல்லுங்கள்.\nநாங்கள் நிரப்புகிறோம்.')}</Text>
          <Text style={styles.heroSubtitle}>{t('Speak naturally. Fill forms smarter.')}</Text>
          <View style={styles.languagePanel}>
            <Text style={styles.languageLabel}>{t('APP_LANGUAGE')}</Text>
            <View style={styles.languageRow}>
              {APP_LANGUAGES.map((item) => <TouchableOpacity accessibilityRole="button" key={item.code} style={[styles.languageButton, appLanguage === item.code && styles.languageSelected]} onPress={() => changeAppLanguage(item.code)}><Text style={[styles.languageText, appLanguage === item.code && styles.languageTextSelected]}>{item.label}</Text></TouchableOpacity>)}
            </View>
            <Text style={[styles.languageLabel, { marginTop: 14 }]}>{t('VOICE_LANGUAGE')}</Text>
            <View style={styles.languageRow}>
              {LANGUAGES.map((item) => (
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('VOICE_LANGUAGE') + ': ' + item.label} key={item.code} style={[styles.languageButton, language === item.code && styles.languageSelected]} onPress={() => setLanguage(item.code)}>
                  <Text style={[styles.languageText, language === item.code && styles.languageTextSelected]}>{item.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
          <TouchableOpacity accessibilityRole="button" style={[styles.heroMicButton, listeningEnabled && styles.heroMicActive]} onPress={listeningEnabled ? stopListening : startListening}>
            <Text style={styles.heroMicIcon}>{listeningEnabled ? '■' : '🎙️'}</Text>
            <Text style={styles.heroMicText}>{t(listeningEnabled ? 'STOP VOICE MODE' : 'START VOICE MODE')}</Text>
          </TouchableOpacity>
          <Text style={styles.heroStatus}>{message}</Text>
          {listeningEnabled && (
            <View style={styles.voiceControls}>
              <TouchableOpacity accessibilityRole="button" style={styles.smallControl} onPress={listeningPaused ? resumeListening : pauseListening}>
                <Text style={styles.smallControlText}>{listeningPaused ? t('▶ Resume') : t('Ⅱ Pause')}</Text>
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" style={[styles.smallControl, styles.stopSmallControl]} onPress={stopListening}>
                <Text style={styles.smallControlText}>{t('■ Stop')}</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionEyebrow}>{t('GET THINGS DONE')}</Text>
            <Text style={styles.homeSectionTitle}>{t('என்ன செய்ய வேண்டும்?')}</Text>
          </View>
          <Text style={styles.sectionCount}>01 — 05</Text>
        </View>
        <View style={styles.featureGrid}>
          <TouchableOpacity accessibilityRole="button" style={[styles.featureCard, styles.featureCardPrimary]} onPress={() => { setScreen('form'); setPendingField(null); setFormNotice(t('Field பெயருடன் மதிப்பையும் சொல்லுங்கள்.')); }}>
            <Text style={styles.featureIcon}>✦</Text>
            <Text style={styles.featureTitle}>{t('Form Assistant')}</Text>
            <Text style={styles.featureDescription}>{t('குரலில் சொல்லி படிவம் நிரப்புங்கள்')}</Text>
            <Text style={styles.featureArrow}>↗</Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" style={styles.featureCard} onPress={openScanner}>
            <Text style={styles.featureIcon}>▧</Text>
            <Text style={styles.featureTitle}>{t('Smart Scanner')}</Text>
            <Text style={styles.featureDescription}>{t('படம் எடுத்து எழுத்துகளை வாசிக்கவும்')}</Text>
            <Text style={styles.featureArrow}>↗</Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" style={styles.featureCard} onPress={openScanner}>
            <Text style={styles.featureIcon}>▤</Text>
            <Text style={styles.featureTitle}>{t('Document Reader')}</Text>
            <Text style={styles.featureDescription}>{t('PDF, Word, Excel உரைகளை வாசிக்கவும்')}</Text>
            <Text style={styles.featureArrow}>↗</Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" style={styles.featureCard} onPress={openScanner}>
            <Text style={styles.featureIcon}>⇄</Text>
            <Text style={styles.featureTitle}>{t('PDF Workspace')}</Text>
            <Text style={styles.featureDescription}>{t('PDF split, merge, fill & sign கருவிகள்')}</Text>
            <Text style={styles.featureArrow}>↗</Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" style={styles.featureCard} onPress={() => setScreen('crossApp')}>
            <Text style={styles.featureIcon}>◎</Text>
            <Text style={styles.featureTitle}>{t('All Apps Assistant')}</Text>
            <Text style={styles.featureDescription}>{t('Android cross-app setup & permissions')}</Text>
            <Text style={styles.featureArrow}>↗</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.transcriptCard}>
          <View style={styles.transcriptHeader}>
            <Text style={styles.transcriptTitle}>{t('LIVE TRANSCRIPT')}</Text>
            <View style={styles.liveIndicator}>
              <View style={[styles.liveDot, listeningEnabled && styles.liveDotActive]} />
              <Text style={styles.liveLabel}>{t(listeningEnabled ? 'LISTENING' : 'READY')}</Text>
            </View>
          </View>
          <Text style={styles.transcript}>{transcript || t('நீங்கள் பேசும் வார்த்தைகள் இங்கே தோன்றும்...')}</Text>
        </View>
        <Text style={styles.homeFooter}>{t('MADE TO MAKE EVERYDAY TASKS EASIER')}</Text>
      </ScrollView>
    </SafeAreaView>
  );

}

function friendlyAuthError(error) {
  const message = String(error?.message || '');
  const code = error?.code || '';
  if (code === 'invalid_credentials' || /invalid login credentials/i.test(message)) return 'Email அல்லது Password தவறாக உள்ளது.';
  if (code === 'user_already_exists' || /already registered/i.test(message)) return 'இந்த Email ஏற்கெனவே பதிவு செய்யப்பட்டுள்ளது.';
  if (/password should be at least/i.test(message)) return 'குறைந்தது 6 எழுத்துகள் கொண்ட Password பயன்படுத்துங்கள்.';
  if (/email not confirmed/i.test(message)) return 'முதலில் உங்கள் Email confirmation link-ஐ திறக்கவும்.';
  if (/rate limit/i.test(message)) return 'பலமுறை முயற்சி செய்துள்ளீர்கள். சிறிது நேரம் கழித்து முயற்சிக்கவும்.';
  if (/network|fetch/i.test(message)) return 'Internet connection மற்றும் Supabase URL சரிபார்க்கவும்.';
  return message || 'மீண்டும் முயற்சிக்கவும்.';
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#0D1222' },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  authContainer: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24, paddingTop: 42, paddingBottom: 42, backgroundColor: '#0D1222' },
  authBrandMark: { width: 72, height: 72, borderRadius: 24, backgroundColor: '#7658F5', alignItems: 'center', justifyContent: 'center', marginBottom: 16, borderWidth: 1, borderColor: '#A99BFF' },
  brandWave: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3 },
  brandWaveBar: { width: 4, borderRadius: 4, backgroundColor: '#FFFFFF' },
  authEyebrow: { color: '#A99BFF', fontSize: 9, fontWeight: '900', letterSpacing: 2.1, marginBottom: 8 },
  authMainTitle: { color: '#FFFFFF', fontSize: 30, fontWeight: '900', textAlign: 'center' },
  authSubtitle: { color: '#AEB8CD', marginTop: 8, textAlign: 'center', fontSize: 13 },
  authTrustLine: { marginTop: 17, marginBottom: 4, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 20, backgroundColor: '#1A2038', borderWidth: 1, borderColor: '#37345F' },
  authTrustText: { color: '#BDB3FF', fontSize: 9, fontWeight: '800', letterSpacing: 1.1 },
  authCard: { width: '100%', maxWidth: 460, backgroundColor: '#1A2038', borderRadius: 24, padding: 22, marginTop: 22, borderWidth: 1, borderColor: '#494078' },
  authTitle: { color: '#FFFFFF', fontSize: 23, fontWeight: '900', marginBottom: 18, textAlign: 'left' },
  authFieldLabel: { color: '#D7D1FF', fontSize: 13, fontWeight: '700', marginBottom: 8, marginTop: 12 },
  authInput: { width: '100%', backgroundColor: '#10182B', borderWidth: 1, borderColor: '#414C68', borderRadius: 13, padding: 15, color: '#FFFFFF', fontSize: 16, minHeight: 52 },
  fieldLabel: { color: '#D7D1FF', fontSize: 14, fontWeight: '700', marginBottom: 8, marginTop: 10 },
  disabledButton: { opacity: 0.65 },
  textButton: { alignItems: 'center', padding: 14 },
  linkText: { color: '#BDB3FF', fontWeight: 'bold' },
  switchRow: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', marginTop: 12 },
  switchText: { color: '#D5DEEA' },
  container: { flexGrow: 1, alignItems: 'stretch', paddingHorizontal: 20, paddingTop: 18, paddingBottom: 42 },
  topRow: { width: '100%', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, paddingVertical: 10 },
  sectionTitle: { color: '#D7D1FF', fontSize: 14, fontWeight: '800', letterSpacing: 0.3 },
  title: { color: '#FFFFFF', fontSize: 27, lineHeight: 34, fontWeight: '900', textAlign: 'left', alignSelf: 'stretch', marginBottom: 7 },
  subtitle: { color: '#AEB8CD', fontSize: 13, lineHeight: 20, textAlign: 'left', alignSelf: 'stretch', marginBottom: 20 },
  transcriptCard: { width: '100%', minHeight: 125, backgroundColor: '#1A2038', borderRadius: 22, padding: 17, marginBottom: 18, borderWidth: 1, borderColor: '#3D3967' },
  transcriptTitle: { color: '#BDB3FF', fontSize: 11, fontWeight: '900', letterSpacing: 1.1, marginBottom: 12 },
  transcript: { color: '#FFFFFF', fontSize: 16, lineHeight: 25 },
  primaryButton: { width: '100%', alignItems: 'center', justifyContent: 'center', backgroundColor: '#7658F5', paddingVertical: 16, paddingHorizontal: 18, borderRadius: 15, marginTop: 12, marginBottom: 14, minHeight: 52 },
  primaryButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900', letterSpacing: 0.2, textAlign: 'center' },
  voiceButton: { width: '100%', alignItems: 'center', justifyContent: 'center', backgroundColor: '#7658F5', padding: 17, borderRadius: 16, marginBottom: 18, minHeight: 54 },
  stopButton: { backgroundColor: '#9D405C' },
  voiceButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
  formField: { width: '100%', marginBottom: 14, backgroundColor: '#1A2038', borderRadius: 18, padding: 14, borderWidth: 1, borderColor: '#3D3967' },
  input: { width: '100%', backgroundColor: '#10182B', borderWidth: 1, borderColor: '#414C68', borderRadius: 12, padding: 14, color: '#FFFFFF', fontSize: 16, minHeight: 50 },
  status: { color: '#B6C1D5', textAlign: 'left', marginBottom: 14, lineHeight: 21 },
  confirmCard: { backgroundColor: '#252044', borderColor: '#6255A1', borderWidth: 1, borderRadius: 16, padding: 15, marginTop: 14 },
  confirmTitle: { color: '#BDB3FF', fontWeight: '900', fontSize: 15, marginBottom: 8 },
  setupNote: { color: '#9DAAC0', textAlign: 'left', lineHeight: 21, marginTop: 16, marginBottom: 10, backgroundColor: '#182238', padding: 14, borderRadius: 14 },
  homeContainer: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 18, paddingBottom: 36 },
  homeHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 22 },
  brandMark: { width: 44, height: 44, borderRadius: 15, backgroundColor: '#7C5CFA', alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  brandMarkText: { color: '#FFFFFF', fontSize: 25, fontWeight: '900' },
  homeHeaderText: { flex: 1 },
  brandEyebrow: { color: '#A99BFF', fontSize: 9, fontWeight: '800', letterSpacing: 1.6 },
  homeGreeting: { color: '#FFFFFF', fontSize: 22, fontWeight: '800', marginTop: 2 },
  profileButton: { width: 42, height: 42, borderRadius: 14, backgroundColor: '#202B43', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#34415C' },
  profileButtonText: { color: '#D9D3FF', fontSize: 22, fontWeight: '700' },
  profileReadOnly: { color: '#E6EAF4', backgroundColor: '#111A2D', borderRadius: 12, padding: 14, marginBottom: 14, overflow: 'hidden' },
  heroCard: { width: '100%', overflow: 'hidden', backgroundColor: '#222044', borderRadius: 26, padding: 21, borderWidth: 1, borderColor: '#51458C', marginBottom: 28 },
  heroGlow: { position: 'absolute', width: 190, height: 190, borderRadius: 95, backgroundColor: '#5946A8', opacity: 0.28, right: -65, top: -75 },
  heroGlowSecondary: { position: 'absolute', width: 125, height: 125, borderRadius: 63, backgroundColor: '#2E8BCE', opacity: 0.11, left: -55, bottom: -48 },
  heroEyebrow: { color: '#BDB3FF', fontSize: 10, fontWeight: '800', letterSpacing: 2 },
  heroTitle: { color: '#FFFFFF', fontSize: 29, lineHeight: 37, fontWeight: '900', marginTop: 12 },
  heroSubtitle: { color: '#C7C2E7', fontSize: 13, marginTop: 7 },
  languagePanel: { marginTop: 20, padding: 12, borderRadius: 16, backgroundColor: '#191A36' },
  languageLabel: { color: '#AAA5CE', fontSize: 9, fontWeight: '800', letterSpacing: 1.5, marginBottom: 10 },
  languageRow: { flexDirection: 'row', gap: 8, marginBottom: 0, flexWrap: 'wrap' },
  languageButton: { borderWidth: 1, borderColor: '#555174', paddingVertical: 9, paddingHorizontal: 14, borderRadius: 11 },
  languageSelected: { backgroundColor: '#7257E8', borderColor: '#A99BFF' },
  languageText: { color: '#D5DEEA', fontSize: 14 },
  languageTextSelected: { color: '#FFFFFF', fontWeight: 'bold' },
  heroMicButton: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: '#8B6CFF', paddingVertical: 16, borderRadius: 16, marginTop: 16 },
  heroMicActive: { backgroundColor: '#B94A64' },
  heroMicIcon: { color: '#FFFFFF', fontSize: 18 },
  heroMicText: { color: '#FFFFFF', fontSize: 14, fontWeight: '900', letterSpacing: 0.8 },
  heroStatus: { color: '#C7C2E7', textAlign: 'center', fontSize: 12, marginTop: 12 },
  sectionHeader: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 14 },
  sectionEyebrow: { color: '#8E81D8', fontSize: 9, fontWeight: '800', letterSpacing: 1.7 },
  homeSectionTitle: { color: '#FFFFFF', fontSize: 20, fontWeight: '800', marginTop: 4 },
  sectionCount: { color: '#71809A', fontSize: 10, fontWeight: '700', paddingBottom: 4 },
  featureGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12, marginBottom: 22 },
  featureCard: { width: '48%', minHeight: 155, backgroundColor: '#1A263B', borderRadius: 20, padding: 15, borderWidth: 1, borderColor: '#2D3B55' },
  featureCardPrimary: { backgroundColor: '#29244D', borderColor: '#6255A1' },
  featureIcon: { color: '#B6A9FF', fontSize: 24, fontWeight: '700', marginBottom: 14 },
  featureTitle: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  featureDescription: { color: '#AAB6C8', fontSize: 11, lineHeight: 17, marginTop: 7, paddingRight: 6 },
  featureArrow: { color: '#A99BFF', fontSize: 18, textAlign: 'right', marginTop: 12 },
  transcriptHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  liveIndicator: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#66758D' },
  liveDotActive: { backgroundColor: '#45D6A0' },
  liveLabel: { color: '#AAB6C8', fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  homeFooter: { color: '#66758D', textAlign: 'center', fontSize: 9, fontWeight: '700', letterSpacing: 1.4, marginTop: 10, marginBottom: 12 },
  logoutButton: { backgroundColor: '#252D49', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 },
  logoutText: { color: '#FFFFFF', fontWeight: '600' },
  logo: { fontSize: 65, textAlign: 'center', marginBottom: 12 },
  voiceControls: { width: '100%', flexDirection: 'row', justifyContent: 'center', gap: 12, marginBottom: 16 },
  smallControl: { backgroundColor: '#37345F', paddingVertical: 11, paddingHorizontal: 22, borderRadius: 12 },
  stopSmallControl: { backgroundColor: '#9D405C' },
  smallControlText: { color: '#FFFFFF', fontWeight: '700' },
  actionButton: { width: '100%', alignItems: 'center', backgroundColor: '#252D49', padding: 19, borderRadius: 14, marginBottom: 14 },
  actionButtonText: { color: '#FFFFFF', fontSize: 17 },
  footer: { color: '#AAB6C8', marginTop: 18, marginBottom: 12 },
  scanActionGrid: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10, marginTop: 20, marginBottom: 18 },
  scanAction: { width: '30%', minHeight: 125, backgroundColor: '#1A2038', borderColor: '#494078', borderWidth: 1, borderRadius: 18, padding: 12, alignItems: 'center', justifyContent: 'center' },
  ocrScriptCard: { width: '100%', backgroundColor: '#1A2038', borderColor: '#3D3967', borderWidth: 1, borderRadius: 18, padding: 14, marginTop: 12, marginBottom: 12 },
  ocrScriptOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  ocrScriptOption: { borderWidth: 1, borderColor: '#494078', borderRadius: 12, paddingVertical: 9, paddingHorizontal: 13, backgroundColor: '#10182B' },
  ocrScriptOptionSelected: { borderColor: '#A99BFF', backgroundColor: '#393064' },
  ocrScriptOptionText: { color: '#C4CDDD', fontSize: 12, fontWeight: '700' },
  ocrScriptOptionTextSelected: { color: '#FFFFFF' },
  scanIcon: { fontSize: 28, marginBottom: 8 },
  scanActionTitle: { color: '#FFFFFF', fontWeight: '700', fontSize: 14, textAlign: 'center' },
  scanActionHint: { color: '#AAB6C8', fontSize: 11, textAlign: 'center', marginTop: 5 },
  scanPreviewCard: { width: '100%', backgroundColor: '#1A2038', borderRadius: 18, padding: 13, marginBottom: 14, borderWidth: 1, borderColor: '#3D3967' },
  scanPreviewImage: { width: '100%', height: 300, borderRadius: 10, backgroundColor: '#0D1222' },
  documentReadButton: { alignSelf: 'flex-start', backgroundColor: '#7658F5', paddingVertical: 9, paddingHorizontal: 13, borderRadius: 10, marginTop: 10 },
  documentReadButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  scanFileCard: { width: '100%', flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#1A2038', borderRadius: 18, padding: 16, marginBottom: 14, borderWidth: 1, borderColor: '#3D3967' },
  pdfPreviewCard: { width: '100%', backgroundColor: '#171F34', borderRadius: 20, padding: 13, marginBottom: 18, borderWidth: 1, borderColor: '#51458C' },
  pdfPreviewHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  pdfPreviewTitle: { color: '#BDB3FF', fontSize: 11, fontWeight: '900', letterSpacing: 1.4 },
  pdfPreviewMeta: { color: '#FFFFFF', fontSize: 14, fontWeight: '800', marginTop: 4 },
  pdfCloseButton: { backgroundColor: '#343052', borderRadius: 10, paddingVertical: 8, paddingHorizontal: 13 },
  pdfCloseText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  pdfViewer: { width: '100%', height: 520, borderRadius: 12, overflow: 'hidden', backgroundColor: '#FFFFFF' },
  pdfPageControls: { flexDirection: 'row', justifyContent: 'space-between', gap: 10, marginTop: 12 },
  pdfPageButton: { flex: 1, backgroundColor: '#7658F5', borderRadius: 11, paddingVertical: 12, alignItems: 'center' },
  pdfPageButtonDisabled: { opacity: 0.35 },
  pdfPageButtonText: { color: '#FFFFFF', fontWeight: '800', fontSize: 12 },
  pdfPreviewHint: { color: '#9DAAC0', fontSize: 11, textAlign: 'center', marginTop: 11, lineHeight: 17 },
  pdfExtractPanel: { marginTop: 16, padding: 13, backgroundColor: '#202744', borderRadius: 15, borderWidth: 1, borderColor: '#494276' },
  pdfExtractTitle: { color: '#BDB3FF', fontSize: 10, fontWeight: '900', letterSpacing: 1.2, marginBottom: 6 },
  pdfExtractHint: { color: '#AEB8CD', fontSize: 11, lineHeight: 17, marginBottom: 10 },
  pdfPageInput: { width: '100%', backgroundColor: '#10182B', borderWidth: 1, borderColor: '#51458C', borderRadius: 10, padding: 12, color: '#FFFFFF', fontSize: 15, minHeight: 46 },
  pdfSaveButton: { backgroundColor: '#7658F5', borderRadius: 11, paddingVertical: 13, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', minHeight: 46, marginTop: 10 },
  pdfMergeSelectButton: { backgroundColor: '#343052', borderWidth: 1, borderColor: '#6255A1', borderRadius: 11, paddingVertical: 12, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', minHeight: 46, marginTop: 4 },
  pdfCompressOptions: { flexDirection: 'row', gap: 7, marginTop: 4 },
  pdfCompressOption: { flex: 1, backgroundColor: '#252D49', borderWidth: 1, borderColor: '#414C68', borderRadius: 10, paddingVertical: 11, paddingHorizontal: 5, alignItems: 'center' },
  pdfCompressSelected: { backgroundColor: '#393064', borderColor: '#A99BFF' },
  pdfCompressHint: { color: '#AEB8CD', fontSize: 9, textAlign: 'center', marginTop: 5, lineHeight: 13 },
  scanFileName: { color: '#FFFFFF', fontSize: 15, fontWeight: '700', flexShrink: 1 },
  ocrTextInput: { minHeight: 180, textAlignVertical: 'top' },
});
