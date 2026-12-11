import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { SpeechRecognition as NativeSpeech } from '@capacitor-community/speech-recognition';

// Android WebView has no Web Speech API, so the APK uses the platform recognizer.
const isNative = Capacitor.isNativePlatform();

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
}

interface SpeechRecognitionLike extends EventTarget {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
}

interface SpeechWindow extends Window {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
}

export function useVoiceSearch(onFinalTranscript: (query: string) => void) {
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const onFinalRef = useRef(onFinalTranscript);
  onFinalRef.current = onFinalTranscript;

  const speechCtor =
    typeof window !== 'undefined'
      ? (window as SpeechWindow).SpeechRecognition || (window as SpeechWindow).webkitSpeechRecognition
      : undefined;

  const supported = isNative || Boolean(speechCtor);

  const startNative = useCallback(async () => {
    setError(null);
    setTranscript('');
    try {
      const { available } = await NativeSpeech.available();
      if (!available) {
        setError('Speech recognition is not available on this device. Type your search instead.');
        return;
      }
      const perm = await NativeSpeech.requestPermissions();
      if (perm.speechRecognition !== 'granted') {
        setError('Microphone access was blocked. Allow it in Android settings or type your search.');
        return;
      }
      await NativeSpeech.removeAllListeners();
      let latest = '';
      let dispatched = false;
      const finish = () => {
        setIsListening(false);
        if (latest && !dispatched) {
          dispatched = true;
          onFinalRef.current(latest);
        }
      };
      await NativeSpeech.addListener('partialResults', (data) => {
        latest = (data.matches?.[0] || '').trim();
        setTranscript(latest);
      });
      await NativeSpeech.addListener('listeningState', (data) => {
        if (data.status === 'stopped') finish();
      });
      setIsListening(true);
      await NativeSpeech.start({ language: 'en-US', maxResults: 1, partialResults: true, popup: false });
    } catch {
      setIsListening(false);
      setError('Voice recognition paused. You can type your search instead.');
    }
  }, []);

  const stopListening = useCallback(() => {
    if (isNative) {
      void NativeSpeech.stop().catch(() => {});
      setIsListening(false);
      return;
    }
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore already stopped
    }
    setIsListening(false);
  }, []);

  const startListening = useCallback(() => {
    if (isNative) {
      void startNative();
      return;
    }
    if (!speechCtor) {
      setError('Live microphone speech recognition is unavailable in this browser. Type or tap a quick voice prompt below.');
      return;
    }

    setError(null);
    setTranscript('');

    try {
      recognitionRef.current?.abort();
    } catch {
      // ignore
    }

    const recognition = new speechCtor();
    recognition.lang = 'en-US';
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.continuous = false;

    let latestTranscript = '';
    let dispatched = false;

    recognition.onresult = (event) => {
      let combined = '';
      let hasFinal = false;
      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        combined += res[0]?.transcript || '';
        if (res.isFinal) hasFinal = true;
      }
      latestTranscript = combined.trim();
      setTranscript(latestTranscript);

      if (hasFinal && latestTranscript && !dispatched) {
        dispatched = true;
        setIsListening(false);
        onFinalRef.current(latestTranscript);
      }
    };

    recognition.onerror = (event) => {
      setIsListening(false);
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setError('Microphone access was blocked. Allow microphone permission or type your search below.');
      } else if (event.error === 'no-speech') {
        setError('No speech detected. Tap the microphone and try again.');
      } else {
        setError('Voice recognition paused. You can type or tap a quick voice prompt.');
      }
    };

    recognition.onend = () => {
      setIsListening(false);
      if (latestTranscript && !dispatched) {
        dispatched = true;
        onFinalRef.current(latestTranscript);
      }
    };

    recognitionRef.current = recognition;
    setIsListening(true);
    try {
      recognition.start();
    } catch {
      setIsListening(false);
      setError('Could not start voice capture. Try again or type your search.');
    }
  }, [speechCtor, startNative]);

  useEffect(() => {
    return () => {
      if (isNative) {
        void NativeSpeech.stop().catch(() => {});
        void NativeSpeech.removeAllListeners().catch(() => {});
      }
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }
    };
  }, []);

  return {
    supported,
    isListening,
    transcript,
    error,
    startListening,
    stopListening,
    clearError: () => setError(null),
  };
}
