import { requireOptionalNativeModule } from 'expo';
import { useEffect } from 'react';
import type {
  ExpoSpeechRecognitionNativeEventMap,
  ExpoSpeechRecognitionOptions,
} from 'expo-speech-recognition';

type EventName = keyof ExpoSpeechRecognitionNativeEventMap;
type EventListener<Name extends EventName> = (
  event: ExpoSpeechRecognitionNativeEventMap[Name],
) => void;

type SpeechRecognitionModule = {
  addListener<Name extends EventName>(
    eventName: Name,
    listener: EventListener<Name>,
  ): { remove: () => void };
  start(options: ExpoSpeechRecognitionOptions): void;
  stop(): void;
  abort(): void;
  requestPermissionsAsync(): Promise<{ granted: boolean }>;
  getSpeechRecognitionServices(): string[];
  isRecognitionAvailable(): boolean;
};

const nativeModule = requireOptionalNativeModule('ExpoSpeechRecognition') as
  | SpeechRecognitionModule
  | null;

export const speechRecognitionAvailable = nativeModule !== null;

export const ExpoSpeechRecognitionModule: SpeechRecognitionModule = nativeModule ?? {
  addListener: () => ({ remove: () => undefined }),
  start: () => undefined,
  stop: () => undefined,
  abort: () => undefined,
  requestPermissionsAsync: async () => ({ granted: false }),
  getSpeechRecognitionServices: () => [],
  isRecognitionAvailable: () => false,
};

export function useSpeechRecognitionEvent<Name extends EventName>(
  eventName: Name,
  listener: EventListener<Name>,
) {
  useEffect(() => {
    if (!nativeModule) return;
    const subscription = nativeModule.addListener(eventName, listener);
    return () => subscription.remove();
  }, [eventName, listener]);
}
