import React, { useState } from 'react';
import {
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Alert,
} from 'react-native';
import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from 'expo-speech-recognition';

const LANGUAGES = [
  { label: 'தமிழ்', code: 'ta-IN' },
  { label: 'English', code: 'en-IN' },
  { label: 'हिन्दी', code: 'hi-IN' },
];

export default function App() {
  const [language, setLanguage] = useState('ta-IN');
  const [recognizing, setRecognizing] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [message, setMessage] = useState('மொழியைத் தேர்ந்தெடுத்து பேசத் தொடங்குங்கள்.');

  useSpeechRecognitionEvent('start', () => {
    setRecognizing(true);
    setMessage('கேட்கிறது... பேசுங்கள்.');
  });

  useSpeechRecognitionEvent('end', () => {
    setRecognizing(false);
    setMessage('குரல் பதிவு முடிந்தது.');
  });

  useSpeechRecognitionEvent('result', (event) => {
    const spokenText = event.results?.[0]?.transcript ?? '';
    if (spokenText) setTranscript(spokenText);
  });

  useSpeechRecognitionEvent('error', (event) => {
    setRecognizing(false);
    setMessage(event.message || 'குரலை அடையாளம் காண முடியவில்லை. மீண்டும் முயற்சிக்கவும்.');
  });

  const startListening = async () => {
    try {
      setMessage('Microphone permission கேட்கப்படுகிறது...');
      const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!permission.granted) {
        setMessage('Microphone மற்றும் Speech Recognition permission தேவை.');
        return;
      }
      setTranscript('');
      ExpoSpeechRecognitionModule.start({
        lang: language,
        interimResults: true,
        continuous: false,
        addsPunctuation: true,
      });
    } catch (error) {
      setRecognizing(false);
      setMessage('Voice Recognition தொடங்கவில்லை. Development build தேவைப்படலாம்.');
    }
  };

  const showComingSoon = (feature) => {
    Alert.alert(feature, 'இந்த வசதியை அடுத்த கட்டத்தில் உருவாக்குவோம்.');
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <Text style={styles.logo}>🎙️</Text>
          <Text style={styles.title}>Voice Entry AI</Text>
          <Text style={styles.subtitle}>Speak • Scan • Enter • Convert</Text>
        </View>

        <Text style={styles.sectionTitle}>குரல் மொழி / Voice Language</Text>
        <View style={styles.languageRow}>
          {LANGUAGES.map((item) => (
            <TouchableOpacity
              key={item.code}
              accessibilityRole="button"
              style={[styles.languageButton, language === item.code && styles.languageSelected]}
              onPress={() => setLanguage(item.code)}
            >
              <Text style={[styles.languageText, language === item.code && styles.languageTextSelected]}>
                {item.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <TouchableOpacity
          accessibilityRole="button"
          style={[styles.voiceButton, recognizing && styles.stopButton]}
          onPress={recognizing ? () => ExpoSpeechRecognitionModule.stop() : startListening}
        >
          <Text style={styles.voiceButtonText}>
            {recognizing ? '⏹  Stop Listening' : '🎤  Speak Now'}
          </Text>
        </TouchableOpacity>

        <Text style={styles.status}>{message}</Text>

        <View style={styles.transcriptCard}>
          <Text style={styles.transcriptTitle}>Recognized Text / கண்டறிந்த உரை</Text>
          <Text style={styles.transcript}>
            {transcript || 'நீங்கள் பேசும் வார்த்தைகள் இங்கே தோன்றும்...'}
          </Text>
        </View>

        <TouchableOpacity
          accessibilityRole="button"
          style={styles.actionButton}
          onPress={() => showComingSoon('📷 Scan Paper Form')}
        >
          <Text style={styles.actionButtonText}>📷  Scan Paper Form</Text>
        </TouchableOpacity>

        <TouchableOpacity
          accessibilityRole="button"
          style={styles.actionButton}
          onPress={() => showComingSoon('📄 Documents & Files')}
        >
          <Text style={styles.actionButtonText}>📄  Documents & Files</Text>
        </TouchableOpacity>

        <TouchableOpacity
          accessibilityRole="button"
          style={styles.actionButton}
          onPress={() => showComingSoon('📊 Excel & Word')}
        >
          <Text style={styles.actionButtonText}>📊  Excel & Word</Text>
        </TouchableOpacity>

        <Text style={styles.footer}>Your Smart Data Entry Assistant</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#101827' },
  container: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 25 },
  header: { alignItems: 'center', marginBottom: 28 },
  logo: { fontSize: 65 },
  title: { color: '#FFFFFF', fontSize: 32, fontWeight: 'bold', marginTop: 10 },
  subtitle: { color: '#AAB6C8', marginTop: 10 },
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
  transcriptCard: { width: '100%', minHeight: 125, backgroundColor: '#1B2940', borderRadius: 14, padding: 16, marginBottom: 20 },
  transcriptTitle: { color: '#8FE0C2', fontSize: 15, fontWeight: 'bold', marginBottom: 12 },
  transcript: { color: '#FFFFFF', fontSize: 17, lineHeight: 26 },
  actionButton: { width: '100%', alignItems: 'center', backgroundColor: '#24344D', padding: 19, borderRadius: 14, marginBottom: 14 },
  actionButtonText: { color: '#FFFFFF', fontSize: 17 },
  footer: { color: '#AAB6C8', marginTop: 18, marginBottom: 12 },
});