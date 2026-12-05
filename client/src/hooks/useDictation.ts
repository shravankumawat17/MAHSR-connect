import { useCallback, useEffect, useRef, useState } from 'react';

export type DictationStatus = 'idle' | 'listening' | 'unsupported' | 'denied' | 'error';

interface DictationOptions {
  lang?: string;
  onFinal?: (text: string) => void;
  onInterim?: (text: string) => void;
}

function getRecognitionCtor(): any {
  if (typeof window === 'undefined') return undefined;
  const w = window as any;
  return w.SpeechRecognition || w.webkitSpeechRecognition;
}

export function useDictation({ lang = 'en-IN', onFinal, onInterim }: DictationOptions = {}) {
  const supported = Boolean(getRecognitionCtor());
  const [status, setStatus] = useState<DictationStatus>(supported ? 'idle' : 'unsupported');
  const [message, setMessage] = useState(
    supported ? '' : 'Voice dictation is not supported in this browser. Type instead.'
  );
  const recognitionRef = useRef<any>(null);
  const finalRef = useRef(onFinal);
  const interimRef = useRef(onInterim);
  finalRef.current = onFinal;
  interimRef.current = onInterim;

  const stop = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore stop races
    }
  }, []);

  const start = useCallback(() => {
    if (recognitionRef.current) return;
    const Ctor = getRecognitionCtor();
    if (!Ctor) {
      setStatus('unsupported');
      setMessage('Voice dictation is not supported in this browser. Type instead.');
      return;
    }

    let recognition: any;
    try {
      recognition = new Ctor();
    } catch {
      setStatus('error');
      setMessage('Voice dictation could not start. Type instead.');
      return;
    }

    recognition.lang = lang;
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      setStatus('listening');
      setMessage('Listening… speak now, then pause to finish.');
    };

    recognition.onresult = (event: any) => {
      let interim = '';
      let finalText = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const transcript = result[0]?.transcript || '';
        if (result.isFinal) finalText += transcript;
        else interim += transcript;
      }
      if (interim.trim()) interimRef.current?.(interim.trim());
      if (finalText.trim()) finalRef.current?.(finalText.trim());
    };

    recognition.onerror = (event: any) => {
      const error = event?.error;
      if (error === 'not-allowed' || error === 'service-not-allowed') {
        setStatus('denied');
        setMessage(
          'Microphone permission was denied. Allow microphone access in your browser settings, or type instead.'
        );
      } else if (error === 'no-speech') {
        setStatus('error');
        setMessage('No speech was detected. Check your microphone and try again, or type instead.');
      } else if (error === 'audio-capture') {
        setStatus('error');
        setMessage('No microphone was found. Type instead.');
      } else if (error === 'network') {
        setStatus('error');
        setMessage('Speech recognition needs a network connection. Check your connection, or type instead.');
      } else if (error === 'aborted') {
        setStatus('idle');
      } else {
        setStatus('error');
        setMessage('Voice dictation stopped unexpectedly. Try again, or type instead.');
      }
    };

    recognition.onend = () => {
      recognitionRef.current = null;
      setStatus((prev) => (prev === 'listening' ? 'idle' : prev));
      setMessage((prev) =>
        prev === 'Listening… speak now, then pause to finish.' ? '' : prev
      );
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setStatus('error');
      setMessage('Voice dictation could not start. Try again, or type instead.');
    }
  }, [lang]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort?.();
      } catch {
        // ignore teardown races
      }
      recognitionRef.current = null;
    };
  }, []);

  return {
    supported,
    status,
    message,
    listening: status === 'listening',
    start,
    stop,
  };
}
