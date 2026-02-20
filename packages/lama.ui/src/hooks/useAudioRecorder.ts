/**
 * useAudioRecorder - Hook for recording audio with MediaRecorder
 *
 * Records audio, converts to Float32Array for Whisper, encodes to MP3 for storage.
 */
/// <reference path="../lamejs.d.ts" />

import { useState, useRef, useCallback, useEffect } from 'react';

// lamejs types (loaded via shim from lama.ui/src/lib/lamejs-shim.ts)
interface LamejsModule {
  Mp3Encoder: new (channels: number, sampleRate: number, kbps: number) => Mp3EncoderInterface;
}

interface Mp3EncoderInterface {
  encodeBuffer(samples: Int16Array): Int8Array;
  flush(): Int8Array;
}

// Lazy load lamejs to avoid blocking initial render
let lamejsModule: LamejsModule | null = null;

async function getLamejs(): Promise<LamejsModule> {
  if (!lamejsModule) {
    // Dynamic import - Vite aliases 'lamejs' to our ESM shim
    const module = await import('lamejs');
    const shim = module.default || module;
    // Shim requires async init to load the bundle (cast to any - init may not be in types)
    if (typeof (shim as any).init === 'function') {
      await (shim as any).init();
    }
    lamejsModule = shim as LamejsModule;
  }
  return lamejsModule!;
}

export type RecordingState = 'idle' | 'recording' | 'processing';

export interface AudioRecordingResult {
  /** Audio data for Whisper (16kHz mono Float32Array) */
  audioData: Float32Array;
  /** MP3 blob for storage */
  mp3Blob: Blob;
  /** Duration in seconds */
  duration: number;
}

export interface UseAudioRecorderReturn {
  state: RecordingState;
  duration: number;
  error: string | null;
  startRecording: () => Promise<void>;
  stopRecording: () => Promise<AudioRecordingResult>;
  cancelRecording: () => void;
}

/**
 * Resample audio to 16kHz mono for Whisper
 */
function resampleTo16kHz(audioBuffer: AudioBuffer): Float32Array {
  const targetSampleRate = 16000;
  const sourceSampleRate = audioBuffer.sampleRate;
  const sourceData = audioBuffer.getChannelData(0); // Mono: channel 0

  const ratio = sourceSampleRate / targetSampleRate;
  const targetLength = Math.round(sourceData.length / ratio);
  const targetData = new Float32Array(targetLength);

  for (let i = 0; i < targetLength; i++) {
    const sourceIndex = i * ratio;
    const sourceIndexFloor = Math.floor(sourceIndex);
    const sourceIndexCeil = Math.min(sourceIndexFloor + 1, sourceData.length - 1);
    const fraction = sourceIndex - sourceIndexFloor;

    // Linear interpolation
    targetData[i] = sourceData[sourceIndexFloor] * (1 - fraction) +
                    sourceData[sourceIndexCeil] * fraction;
  }

  return targetData;
}

/**
 * Encode Float32Array to MP3 using lamejs
 */
async function encodeToMp3(audioData: Float32Array, sampleRate: number): Promise<Blob> {
  const lamejs = await getLamejs();
  const mp3encoder = new lamejs.Mp3Encoder(1, sampleRate, 128); // mono, 128kbps
  const samples = new Int16Array(audioData.length);

  // Convert Float32 (-1 to 1) to Int16 (-32768 to 32767)
  for (let i = 0; i < audioData.length; i++) {
    const s = Math.max(-1, Math.min(1, audioData[i]));
    samples[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
  }

  const mp3Data: BlobPart[] = [];
  const blockSize = 1152;

  for (let i = 0; i < samples.length; i += blockSize) {
    const chunk = samples.subarray(i, i + blockSize);
    const mp3buf = mp3encoder.encodeBuffer(chunk);
    if (mp3buf.length > 0) {
      mp3Data.push(new Uint8Array(mp3buf.buffer) as BlobPart);
    }
  }

  const end = mp3encoder.flush();
  if (end.length > 0) {
    mp3Data.push(new Uint8Array(end.buffer) as BlobPart);
  }

  return new Blob(mp3Data, { type: 'audio/mp3' });
}

export function useAudioRecorder(): UseAudioRecorderReturn {
  const [state, setState] = useState<RecordingState>('idle');
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);

  // Cleanup on unmount to prevent memory leaks
  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
      if (mediaRecorderRef.current?.state === 'recording') {
        mediaRecorderRef.current.stop();
      }
      streamRef.current?.getTracks().forEach(track => track.stop());
    };
  }, []);

  const startRecording = useCallback(async () => {
    try {
      setError(null);
      chunksRef.current = [];

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: 48000,
          echoCancellation: true,
          noiseSuppression: true
        }
      });

      streamRef.current = stream;

      const mediaRecorder = new MediaRecorder(stream, {
        mimeType: 'audio/webm;codecs=opus'
      });

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      mediaRecorderRef.current = mediaRecorder;
      mediaRecorder.start(100); // Collect data every 100ms

      startTimeRef.current = Date.now();
      setState('recording');
      setDuration(0);

      // Update duration every 100ms
      timerRef.current = window.setInterval(() => {
        setDuration(Math.floor((Date.now() - startTimeRef.current) / 1000));
      }, 100);

    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to access microphone';
      setError(message);
      throw new Error(message);
    }
  }, []);

  const stopRecording = useCallback(async (): Promise<AudioRecordingResult> => {
    return new Promise((resolve, reject) => {
      const mediaRecorder = mediaRecorderRef.current;
      if (!mediaRecorder || state !== 'recording') {
        reject(new Error('Not recording'));
        return;
      }

      // Clear timer
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }

      const finalDuration = (Date.now() - startTimeRef.current) / 1000;

      mediaRecorder.onstop = async () => {
        setState('processing');

        try {
          // Stop all tracks
          streamRef.current?.getTracks().forEach(track => track.stop());

          // Combine chunks into blob
          const webmBlob = new Blob(chunksRef.current, { type: 'audio/webm' });

          // Decode to AudioBuffer
          const arrayBuffer = await webmBlob.arrayBuffer();
          const audioContext = new AudioContext({ sampleRate: 48000 });
          const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
          await audioContext.close();

          // Resample to 16kHz for Whisper
          const audioData = resampleTo16kHz(audioBuffer);

          // Encode to MP3 for storage
          const mp3Blob = await encodeToMp3(audioData, 16000);

          setState('idle');

          resolve({
            audioData,
            mp3Blob,
            duration: finalDuration
          });
        } catch (err) {
          setState('idle');
          const message = err instanceof Error ? err.message : 'Failed to process audio';
          setError(message);
          reject(new Error(message));
        }
      };

      mediaRecorder.stop();
    });
  }, [state]);

  const cancelRecording = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    mediaRecorderRef.current?.stop();
    streamRef.current?.getTracks().forEach(track => track.stop());

    chunksRef.current = [];
    setState('idle');
    setDuration(0);
  }, []);

  return {
    state,
    duration,
    error,
    startRecording,
    stopRecording,
    cancelRecording
  };
}
