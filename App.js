import React from 'react';
import {
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

export default function App() {
  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <Text style={styles.logo}>🎙️</Text>
          <Text style={styles.title}>Voice Entry AI</Text>
          <Text style={styles.subtitle}>Speak • Scan • Enter • Convert</Text>
        </View>

        <TouchableOpacity
          accessibilityRole="button"
          style={styles.voiceButton}
          onPress={() => {}}
        >
          <Text style={styles.voiceButtonText}>🎤  Speak Now</Text>
        </TouchableOpacity>

        <TouchableOpacity
          accessibilityRole="button"
          style={styles.actionButton}
          onPress={() => {}}
        >
          <Text style={styles.actionButtonText}>📷  Scan Paper Form</Text>
        </TouchableOpacity>

        <TouchableOpacity
          accessibilityRole="button"
          style={styles.actionButton}
          onPress={() => {}}
        >
          <Text style={styles.actionButtonText}>📄  Documents & Files</Text>
        </TouchableOpacity>

        <TouchableOpacity
          accessibilityRole="button"
          style={styles.actionButton}
          onPress={() => {}}
        >
          <Text style={styles.actionButtonText}>📊  Excel & Word</Text>
        </TouchableOpacity>

        <Text style={styles.footer}>Your Smart Data Entry Assistant</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#101827',
  },
  container: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 25,
  },
  header: {
    alignItems: 'center',
    marginBottom: 35,
  },
  logo: {
    fontSize: 65,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 32,
    fontWeight: 'bold',
    marginTop: 10,
  },
  subtitle: {
    color: '#AAB6C8',
    marginTop: 10,
  },
  voiceButton: {
    width: '100%',
    alignItems: 'center',
    backgroundColor: '#13A879',
    padding: 20,
    borderRadius: 16,
    marginBottom: 18,
  },
  voiceButtonText: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: 'bold',
  },
  actionButton: {
    width: '100%',
    alignItems: 'center',
    backgroundColor: '#24344D',
    padding: 19,
    borderRadius: 14,
    marginBottom: 14,
  },
  actionButtonText: {
    color: '#FFFFFF',
    fontSize: 17,
  },
  footer: {
    color: '#AAB6C8',
    marginTop: 30,
  },
});