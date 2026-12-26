import React, { useEffect, useRef, useState } from 'react';
import {
  SafeAreaView, ScrollView, StyleSheet, Text, TextInput, Platform,
  TouchableOpacity, View, Alert, ActivityIndicator,
} from 'react-native';
import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from 'expo-speech-recognition';
import { createForm, FIELD_TYPES, validateForm } from './src/core/formEngine';
import { parseVoiceFieldCommand } from './src/core/voiceFormParser';
import {
  isSupabaseConfigured,
  createEmailAccount, signInWithEmail, sendPasswordReset, signOutUser,
  subscribeToAuth,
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
  const [authReady, setAuthReady] = useState(false);
  const [authMode, setAuthMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [language, setLanguage] = useState('ta-IN');
  const [recognizing, setRecognizing] = useState(false);
  const [listeningEnabled, setListeningEnabled] = useState(false);
  const [listeningPaused, setListeningPaused] = useState(false);
  const listeningEnabledRef = useRef(false);
  const listeningPausedRef = useRef(false);
  const restartTimerRef = useRef(null);
  const sessionStartingRef = useRef(false);
  const languageRef = useRef(language);

  useEffect(() => { languageRef.current = language; }, [language]);
  useEffect(() => () => {
    listeningEnabledRef.current = false;
    if (restartTimerRef.current) clearTimeout(restartTimerRef.current);
    try { ExpoSpeechRecognitionModule.abort(); } catch (_) {}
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
      setMessage('Voice Recognition மீண்டும் தொடங்கவில்லை. Start அழுத்தி முயற்சிக்கவும்.');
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
    setMessage('Voice Mode நிறுத்தப்பட்டது.');
  };

  const pauseListening = () => {
    listeningPausedRef.current = true;
    setListeningPaused(true);
    if (restartTimerRef.current) clearTimeout(restartTimerRef.current);
    restartTimerRef.current = null;
    try { ExpoSpeechRecognitionModule.stop(); } catch (_) {}
    setMessage('Voice Mode Pause செய்யப்பட்டது.');
  };

  const resumeListening = () => {
    listeningPausedRef.current = false;
    setListeningPaused(false);
    setMessage('மீண்டும் கேட்கத் தொடங்குகிறது...');
    startRecognitionSession();
  };
  const [transcript, setTranscript] = useState('');
  const finalTranscriptRef = useRef('');
  const [message, setMessage] = useState('மொழியைத் தேர்ந்தெடுத்து பேசத் தொடங்குங்கள்.');
  const [screen, setScreen] = useState('home');
  const [formValues, setFormValues] = useState({});
  const [pendingField, setPendingField] = useState(null);
  const [formNotice, setFormNotice] = useState('Field பெயருடன் மதிப்பையும் சொல்லுங்கள்.');

  useEffect(() => subscribeToAuth((nextUser) => {
    setUser(nextUser);
    setAuthReady(true);
  }), []);

  useSpeechRecognitionEvent('start', () => {
    sessionStartingRef.current = false;
    setRecognizing(true);
    setMessage('🎙️ தொடர்ந்து கேட்கிறது... நீங்கள் பேசலாம்.');
  });
  useSpeechRecognitionEvent('end', () => {
    sessionStartingRef.current = false;
    setRecognizing(false);
    if (listeningEnabledRef.current && !listeningPausedRef.current) {
      setMessage('குரல் இணைப்பு மீண்டும் தொடங்குகிறது...');
      scheduleRecognitionRestart();
    } else if (!listeningPausedRef.current) {
      setMessage('Voice Mode நிறுத்தப்பட்டது.');
    }
  });
  useSpeechRecognitionEvent('result', (event) => {
    const speechResult = event.results?.[0];
    const spokenText = speechResult?.transcript ?? '';
    const isFinalResult = speechResult?.isFinal === true;
    if (spokenText) {
      if (isFinalResult) {
        finalTranscriptRef.current = (finalTranscriptRef.current ? finalTranscriptRef.current + ' ' : '') + spokenText;
        setTranscript(finalTranscriptRef.current);
        if (screen === 'form') {
          const parsed = parseVoiceFieldCommand(PERSONAL_FORM, spokenText);
          setPendingField(parsed.matched ? parsed : null);
          setFormNotice(parsed.matched ? 'மதிப்பைச் சரிபார்த்து Confirm அழுத்துங்கள்.' : parsed.reason);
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
    setMessage(event.message || 'குரலை அடையாளம் காண முடியவில்லை.');
    if (!fatal && listeningEnabledRef.current && !listeningPausedRef.current) {
      scheduleRecognitionRestart();
    }
  });

  const handleAuth = async () => {
    if (!isSupabaseConfigured) {
      Alert.alert('Supabase setup தேவை', 'Project URL மற்றும் Publishable Key-ஐ app environment-ல் அமைக்க வேண்டும்.');
      return;
    }
    if (!email.trim() || !password) {
      Alert.alert('விவரங்கள் தேவை', 'Email மற்றும் Password இரண்டையும் உள்ளிடுங்கள்.');
      return;
    }
    if (authMode === 'signup' && password.length < 6) {
      Alert.alert('Password சரிபார்க்கவும்', 'குறைந்தது 6 எழுத்துகள் கொண்ட Password பயன்படுத்துங்கள்.');
      return;
    }
    setBusy(true);
    try {
      const result = authMode === 'signup'
        ? await createEmailAccount(email.trim(), password)
        : await signInWithEmail(email.trim(), password);
      if (result.error) throw result.error;
      if (authMode === 'signup' && !result.data.session) {
        Alert.alert('Email சரிபார்ப்பு தேவை', 'Supabase அனுப்பிய confirmation link-ஐ திறந்த பிறகு Login செய்யுங்கள்.');
        setAuthMode('login');
        setPassword('');
      }
    } catch (error) {
      Alert.alert('Login பிரச்சினை', friendlyAuthError(error));
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    if (!email.trim()) {
      Alert.alert('Email தேவை', 'Password reset link பெற உங்கள் Email-ஐ உள்ளிடுங்கள்.');
      return;
    }
    if (!isSupabaseConfigured) {
      Alert.alert('Supabase setup தேவை', 'முதலில் Supabase Project URL மற்றும் Publishable Key அமைக்க வேண்டும்.');
      return;
    }
    setBusy(true);
    try {
      const { error } = await sendPasswordReset(email.trim());
      if (error) throw error;
      Alert.alert('Email அனுப்பப்பட்டது', 'Password reset link உங்கள் Email-க்கு அனுப்பப்பட்டது.');
      setAuthMode('login');
    } catch (error) {
      Alert.alert('பிரச்சினை', friendlyAuthError(error));
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    try {
      const { error } = await signOutUser();
      if (error) throw error;
    } catch (error) {
      Alert.alert('Logout பிரச்சினை', friendlyAuthError(error));
    }
  };

  const acceptSuggestedField = () => {
    if (!pendingField) return;
    setFormValues((current) => ({ ...current, [pendingField.fieldId]: pendingField.value }));
    setFormNotice(pendingField.fieldLabel + ' சேமிக்கப்பட்டது. அடுத்த Field-ஐ சொல்லலாம்.');
    setPendingField(null);
  };

  const updateManualField = (fieldId, value) => {
    setFormValues((current) => ({ ...current, [fieldId]: value }));
    setPendingField(null);
  };

  const reviewForm = () => {
    const result = validateForm(PERSONAL_FORM, formValues);
    if (!result.valid) {
      const missing = PERSONAL_FORM.fields.filter((field) => result.errors[field.id]).map((field) => field.label).join(', ');
      Alert.alert('சில விவரங்கள் தேவை', 'சரிபார்க்க வேண்டியவை: ' + missing);
      return;
    }
    Alert.alert('Form Review', 'விவரங்கள் சரிபார்க்கப்பட்டன. இது local preview மட்டுமே; எந்த website-க்கும் submit செய்யப்படவில்லை.');
  };

  const startListening = async () => {
    try {
      setMessage('Microphone permission கேட்கப்படுகிறது...');
      const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!permission.granted) {
        setMessage('Microphone மற்றும் Speech Recognition permission தேவை.');
        return;
      }
      setTranscript('');
      finalTranscriptRef.current = '';
      listeningEnabledRef.current = true;
      listeningPausedRef.current = false;
      setListeningEnabled(true);
      setListeningPaused(false);
      setMessage('🎙️ Voice Mode தொடங்குகிறது...');
      startRecognitionSession();
    } catch (error) {
      listeningEnabledRef.current = false;
      setListeningEnabled(false);
      setRecognizing(false);
      setMessage('Voice Recognition தொடங்கவில்லை. Development build தேவைப்படலாம்.');
    }
  };

  if (!authReady) {
    return <SafeAreaView style={styles.safeArea}><View style={styles.loading}>
      <ActivityIndicator size="large" color="#13A879" />
      <Text style={styles.status}>தயாராகிறது...</Text>
    </View></SafeAreaView>;
  }

  if (!user) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.authContainer} keyboardShouldPersistTaps="handled">
          <Text style={styles.logo}>🎙️</Text>
          <Text style={styles.title}>Voice Entry AI</Text>
          <Text style={styles.subtitle}>உங்கள் Smart Data Entry Assistant</Text>
          <View style={styles.authCard}>
            <Text style={styles.authTitle}>
              {authMode === 'signup' ? 'Create Account' : 'Welcome Back'}
            </Text>
            <Text style={styles.fieldLabel}>Email</Text>
            <TextInput
              style={styles.input}
              value={email}
              onChangeText={setEmail}
              placeholder="உங்கள் email"
              placeholderTextColor="#8190A5"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              textContentType="emailAddress"
            />
            {authMode !== 'reset' && <>
              <Text style={styles.fieldLabel}>Password</Text>
              <TextInput
                style={styles.input}
                value={password}
                onChangeText={setPassword}
                placeholder="குறைந்தது 6 எழுத்துகள்"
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
              {busy ? <ActivityIndicator color="#FFFFFF" /> :
                <Text style={styles.primaryButtonText}>
                  {authMode === 'signup' ? 'Create Account' : authMode === 'reset' ? 'Send Reset Link' : 'Login'}
                </Text>}
            </TouchableOpacity>
            {authMode === 'login' && (
              <TouchableOpacity onPress={() => setAuthMode('reset')} style={styles.textButton}>
                <Text style={styles.linkText}>Forgot Password?</Text>
              </TouchableOpacity>
            )}
            <View style={styles.switchRow}>
              <Text style={styles.switchText}>
                {authMode === 'signup' ? 'ஏற்கெனவே account உள்ளதா? ' : 'புதியவரா? '}
              </Text>
              <TouchableOpacity onPress={() => { setAuthMode(authMode === 'signup' ? 'login' : 'signup'); setPassword(''); }}>
                <Text style={styles.linkText}>{authMode === 'signup' ? 'Login' : 'Create Account'}</Text>
              </TouchableOpacity>
            </View>
            {authMode === 'reset' && (
              <TouchableOpacity onPress={() => setAuthMode('login')} style={styles.textButton}>
                <Text style={styles.linkText}>Back to Login</Text>
              </TouchableOpacity>
            )}
          </View>
          {!isSupabaseConfigured && (
            <Text style={styles.setupNote}>
              Login சேவையை இயக்குவதற்கான பாதுகாப்பான Supabase configuration அடுத்த கட்டத்தில் இணைக்கப்படும்.
            </Text>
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
            <TouchableOpacity onPress={() => { setScreen('home'); setPendingField(null); }}>
              <Text style={styles.linkText}>← Home</Text>
            </TouchableOpacity>
            <Text style={styles.sectionTitle}>Form Assistant</Text>
          </View>
          <Text style={styles.title}>{PERSONAL_FORM.title}</Text>
          <Text style={styles.subtitle}>குரல் அல்லது Keyboard மூலம் விவரங்களை நிரப்புங்கள்</Text>
          <View style={styles.transcriptCard}>
            <Text style={styles.transcriptTitle}>Voice command</Text>
            <Text style={styles.transcript}>{transcript || 'உதா: பெயர் அருண் / Name Arun'}</Text>
            <Text style={styles.status}>{formNotice}</Text>
            {pendingField && (
              <View style={styles.confirmCard}>
                <Text style={styles.confirmTitle}>சரிபார்க்கவும்</Text>
                <Text style={styles.transcript}>{pendingField.fieldLabel}: {pendingField.value}</Text>
                <TouchableOpacity style={styles.primaryButton} onPress={acceptSuggestedField}>
                  <Text style={styles.primaryButtonText}>✓ Confirm this value</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.textButton} onPress={() => { setPendingField(null); setFormNotice('நிராகரிக்கப்பட்டது. மீண்டும் சொல்லுங்கள்.'); }}>
                  <Text style={styles.linkText}>Reject</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
          <TouchableOpacity style={[styles.voiceButton, recognizing && styles.stopButton]} onPress={listeningEnabled ? stopListening : startListening}>
            <Text style={styles.voiceButtonText}>{listeningEnabled ? '⏹ Stop Voice Mode' : '🎤 Start Continuous Voice'}</Text>
          </TouchableOpacity>
          {PERSONAL_FORM.fields.map((field) => (
            <View key={field.id} style={styles.formField}>
              <Text style={styles.fieldLabel}>{field.label}{field.required ? ' *' : ''}</Text>
              <TextInput
                style={styles.input}
                value={formValues[field.id] || ''}
                onChangeText={(value) => updateManualField(field.id, value)}
                placeholder="இங்கே உள்ளிடுங்கள்"
                placeholderTextColor="#8190A5"
                keyboardType={field.type === FIELD_TYPES.PHONE || field.type === FIELD_TYPES.NUMBER ? 'numeric' : field.type === FIELD_TYPES.EMAIL ? 'email-address' : 'default'}
                autoCapitalize={field.type === FIELD_TYPES.EMAIL ? 'none' : 'sentences'}
              />
            </View>
          ))}
          <TouchableOpacity style={styles.primaryButton} onPress={reviewForm}>
            <Text style={styles.primaryButtonText}>Review Form</Text>
          </TouchableOpacity>
          <Text style={styles.setupNote}>உங்கள் உறுதிப்படுத்தல் இல்லாமல் எந்த Form-மும் Submit செய்யப்படாது.</Text>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.topRow}>
          <View>
            <Text style={styles.title}>Voice Entry AI</Text>
            <Text style={styles.subtitle}>{user.email}</Text>
          </View>
          <TouchableOpacity onPress={handleSignOut} style={styles.logoutButton}>
            <Text style={styles.logoutText}>Logout</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.logo}>🎙️</Text>
        <Text style={styles.sectionTitle}>குரல் மொழி / Voice Language</Text>
        <View style={styles.languageRow}>
          {LANGUAGES.map((item) => (
            <TouchableOpacity key={item.code} style={[styles.languageButton, language === item.code && styles.languageSelected]} onPress={() => setLanguage(item.code)}>
              <Text style={[styles.languageText, language === item.code && styles.languageTextSelected]}>{item.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <TouchableOpacity style={[styles.voiceButton, recognizing && styles.stopButton]} onPress={listeningEnabled ? stopListening : startListening}>
          <Text style={styles.voiceButtonText}>{listeningEnabled ? '⏹  Stop Voice Mode' : '🎤  Start Voice Mode'}</Text>
        </TouchableOpacity>
        <Text style={styles.status}>{message}</Text>
        {listeningEnabled && <View style={styles.voiceControls}>
          <TouchableOpacity style={styles.smallControl} onPress={listeningPaused ? resumeListening : pauseListening}>
            <Text style={styles.smallControlText}>{listeningPaused ? '▶ Resume' : 'Ⅱ Pause'}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.smallControl, styles.stopSmallControl]} onPress={stopListening}>
            <Text style={styles.smallControlText}>■ Stop</Text>
          </TouchableOpacity>
        </View>}
        <View style={styles.transcriptCard}>
          <Text style={styles.transcriptTitle}>Recognized Text / கண்டறிந்த உரை</Text>
          <Text style={styles.transcript}>{transcript || 'நீங்கள் பேசும் வார்த்தைகள் இங்கே தோன்றும்...'}</Text>
        </View>
        <TouchableOpacity style={styles.actionButton} onPress={() => { setScreen('form'); setTranscript(''); setPendingField(null); setFormNotice('Field பெயருடன் மதிப்பையும் சொல்லுங்கள்.'); }}><Text style={styles.actionButtonText}>📝  Open Form Assistant</Text></TouchableOpacity>
        <TouchableOpacity style={styles.actionButton} onPress={() => Alert.alert('📷 Scan Paper Form', 'இந்த வசதியை அடுத்த கட்டத்தில் உருவாக்குவோம்.')}><Text style={styles.actionButtonText}>📷  Scan Paper Form</Text></TouchableOpacity>
        <TouchableOpacity style={styles.actionButton} onPress={() => Alert.alert('📄 Documents & Files', 'இந்த வசதியை அடுத்த கட்டத்தில் உருவாக்குவோம்.')}><Text style={styles.actionButtonText}>📄  Documents & Files</Text></TouchableOpacity>
        <TouchableOpacity style={styles.actionButton} onPress={() => Alert.alert('📊 Excel & Word', 'இந்த வசதியை அடுத்த கட்டத்தில் உருவாக்குவோம்.')}><Text style={styles.actionButtonText}>📊  Excel & Word</Text></TouchableOpacity>
        <Text style={styles.footer}>Your Smart Data Entry Assistant</Text>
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
  safeArea: { flex: 1, backgroundColor: '#101827' },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  authContainer: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  authCard: { width: '100%', backgroundColor: '#1B2940', borderRadius: 18, padding: 22, marginTop: 28 },
  authTitle: { color: '#FFFFFF', fontSize: 24, fontWeight: 'bold', marginBottom: 22, textAlign: 'center' },
  fieldLabel: { color: '#D5DEEA', fontSize: 15, marginBottom: 8, marginTop: 10 },
  input: { width: '100%', backgroundColor: '#101827', borderWidth: 1, borderColor: '#52627A', borderRadius: 12, padding: 15, color: '#FFFFFF', fontSize: 16 },
  primaryButton: { backgroundColor: '#13A879', borderRadius: 12, padding: 16, alignItems: 'center', marginTop: 22 },
  disabledButton: { opacity: 0.65 },
  primaryButtonText: { color: '#FFFFFF', fontSize: 17, fontWeight: 'bold' },
  textButton: { alignItems: 'center', padding: 14 },
  linkText: { color: '#8FE0C2', fontWeight: 'bold' },
  switchRow: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', marginTop: 12 },
  switchText: { color: '#D5DEEA' },
  setupNote: { color: '#AAB6C8', textAlign: 'center', lineHeight: 21, marginTop: 18 },
  container: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 25 },
  topRow: { width: '100%', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  logoutButton: { backgroundColor: '#24344D', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 },
  logoutText: { color: '#FFFFFF', fontWeight: '600' },
  logo: { fontSize: 65, textAlign: 'center', marginBottom: 12 },
  title: { color: '#FFFFFF', fontSize: 30, fontWeight: 'bold', textAlign: 'center' },
  subtitle: { color: '#AAB6C8', marginTop: 8, textAlign: 'center' },
  sectionTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '600', marginBottom: 12 },
  languageRow: { flexDirection: 'row', gap: 10, marginBottom: 20 },
  languageButton: { borderWidth: 1, borderColor: '#52627A', paddingVertical: 10, paddingHorizontal: 17, borderRadius: 12 },
  languageSelected: { backgroundColor: '#13A879', borderColor: '#13A879' },
  languageText: { color: '#D5DEEA', fontSize: 15 },
  languageTextSelected: { color: '#FFFFFF', fontWeight: 'bold' },
  voiceButton: { width: '100%', alignItems: 'center', backgroundColor: '#13A879', padding: 20, borderRadius: 16, marginBottom: 12 },
  stopButton: { backgroundColor: '#B94747' },
  voiceButtonText: { color: '#FFFFFF', fontSize: 20, fontWeight: 'bold' },
  status: { color: '#AAB6C8', textAlign: 'center', marginBottom: 16 },
  voiceControls: { width: '100%', flexDirection: 'row', justifyContent: 'center', gap: 12, marginBottom: 16 },
  smallControl: { backgroundColor: '#344765', paddingVertical: 11, paddingHorizontal: 22, borderRadius: 12 },
  stopSmallControl: { backgroundColor: '#8F343F' },
  smallControlText: { color: '#FFFFFF', fontWeight: '700' },
  transcriptCard: { width: '100%', minHeight: 125, backgroundColor: '#1B2940', borderRadius: 14, padding: 16, marginBottom: 20 },
  formField: { width: '100%', marginBottom: 12 },
  confirmCard: { backgroundColor: '#24344D', borderRadius: 12, padding: 14, marginTop: 12 },
  confirmTitle: { color: '#8FE0C2', fontWeight: 'bold', fontSize: 16, marginBottom: 8 },
  transcriptTitle: { color: '#8FE0C2', fontSize: 15, fontWeight: 'bold', marginBottom: 12 },
  transcript: { color: '#FFFFFF', fontSize: 17, lineHeight: 26 },
  actionButton: { width: '100%', alignItems: 'center', backgroundColor: '#24344D', padding: 19, borderRadius: 14, marginBottom: 14 },
  actionButtonText: { color: '#FFFFFF', fontSize: 17 },
  footer: { color: '#AAB6C8', marginTop: 18, marginBottom: 12 },
});
