import Ionicons from '@expo/vector-icons/Ionicons';
import * as Speech from 'expo-speech';
import {
  ExpoSpeechRecognitionModule,
  speechRecognitionAvailable,
  useSpeechRecognitionEvent,
} from './speech-recognition';
import { useEffect, useRef, useState, type ComponentProps } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as SecureStore from '../secure-storage';
import { applyPlexTypography } from '../design/typography';
import { createAssistantGreeting, runAssistantCommand } from './assistant-engine';
import type {
  AssistantAction,
  AssistantContext,
  AssistantMessage,
  AssistantVoiceProfile,
} from './assistant-types';

type IoniconName = ComponentProps<typeof Ionicons>['name'];

type AssistantColors = {
  harbor: string;
  harborDeep: string;
  petrol: string;
  petrolRaised: string;
  petrolPressed: string;
  line: string;
  lineStrong: string;
  salt: string;
  saltMuted: string;
  kelp: string;
  kelpDeep: string;
  coral: string;
  coralPressed: string;
  ink: string;
  trafficRed: string;
};

type Props = {
  visible: boolean;
  colors: AssistantColors;
  context: AssistantContext;
  onClose: () => void;
  onAction: (action: AssistantAction) => void;
};

const voicePreferenceKey = 'pristino_assistant_voice_v1';
const voiceEnabledPreferenceKey = 'pristino_assistant_voice_enabled_v1';
const suggestionPrompts = [
  '¿Qué falta?',
  '¿Cómo está el semáforo?',
  'Revisa laboratorio',
  'Abre inspección',
];
const femaleVoiceHints = [
  'female',
  'mujer',
  'paulina',
  'monica',
  'luciana',
  'sabina',
  'helena',
  'sofia',
  'carmen',
];
const maleVoiceHints = [
  'male',
  'hombre',
  'jorge',
  'diego',
  'carlos',
  'andres',
  'pablo',
  'miguel',
];

export function PristinoAssistant({
  visible,
  colors,
  context,
  onClose,
  onAction,
}: Props) {
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollView | null>(null);
  const messageSequenceRef = useRef(0);
  const finalTranscriptRef = useRef('');
  const visibleRef = useRef(visible);
  const speechSequenceRef = useRef(0);
  const pendingTraceQueryRef = useRef<{ lotId: string; input: string } | null>(null);
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [input, setInput] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [isStartingListening, setIsStartingListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [speechNotice, setSpeechNotice] = useState<string | null>(null);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [voiceProfile, setVoiceProfile] = useState<AssistantVoiceProfile>('female');
  const [availableVoices, setAvailableVoices] = useState<Speech.Voice[]>([]);
  const [preferencesReady, setPreferencesReady] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  visibleRef.current = visible;

  useEffect(() => {
    let active = true;
    void Promise.allSettled([
      SecureStore.getItemAsync(voicePreferenceKey),
      SecureStore.getItemAsync(voiceEnabledPreferenceKey),
    ]).then(([voiceResult, enabledResult]) => {
      if (!active) return;
      if (
        voiceResult.status === 'fulfilled' &&
        (voiceResult.value === 'female' || voiceResult.value === 'male')
      ) {
        setVoiceProfile(voiceResult.value);
      }
      if (enabledResult.status === 'fulfilled' && enabledResult.value === 'false') {
        setVoiceEnabled(false);
      }
      setPreferencesReady(true);
    });
    void Speech.getAvailableVoicesAsync()
      .then((voices) => {
        if (active) setAvailableVoices(voices);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!visible || !preferencesReady || messages.length > 0) return;
    const greeting = createAssistantGreeting(context);
    setMessages([createMessage('assistant', greeting)]);
    speak(greeting);
  }, [context, messages.length, preferencesReady, visible]);

  useEffect(() => {
    if (!visible) {
      ExpoSpeechRecognitionModule.abort();
      setIsListening(false);
      setIsStartingListening(false);
      setKeyboardVisible(false);
      pendingTraceQueryRef.current = null;
    }
  }, [visible]);

  useEffect(() => {
    if (!visible) return;

    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSubscription = Keyboard.addListener(showEvent, () => {
      setKeyboardVisible(true);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    });
    const hideSubscription = Keyboard.addListener(hideEvent, () => {
      setKeyboardVisible(false);
    });

    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, [visible]);

  useEffect(() => {
    return () => {
      speechSequenceRef.current += 1;
      ExpoSpeechRecognitionModule.abort();
      void Speech.stop();
    };
  }, []);

  useEffect(() => {
    const timeout = setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 80);
    return () => clearTimeout(timeout);
  }, [messages]);

  useEffect(() => {
    const pendingQuery = pendingTraceQueryRef.current;
    if (
      !visible ||
      !pendingQuery ||
      context.selectedLot?.id !== pendingQuery.lotId ||
      context.traceLoading ||
      (context.trace?.id !== pendingQuery.lotId && !context.traceError)
    ) {
      return;
    }

    pendingTraceQueryRef.current = null;
    runAssistantCommand(pendingQuery.input, context).then((reply) => {
      setMessages((current) => [
        ...current,
        createMessage('assistant', reply.text),
      ]);
      reply.actions.forEach(onAction);
      speak(reply.text);
    });
  }, [context, onAction, visible]);

  useSpeechRecognitionEvent('start', () => {
    if (!visibleRef.current) return;
    setSpeechNotice(null);
    setIsStartingListening(false);
    setIsListening(true);
  });

  useSpeechRecognitionEvent('end', () => {
    setIsStartingListening(false);
    setIsListening(false);
  });

  useSpeechRecognitionEvent('result', (event) => {
    if (!visibleRef.current) return;
    const transcript = event.results[0]?.transcript?.trim() ?? '';
    if (!transcript) return;
    setInput(transcript);
    if (!event.isFinal || transcript === finalTranscriptRef.current) return;
    finalTranscriptRef.current = transcript;
    setInput('');
    void processInput(transcript);
  });

  useSpeechRecognitionEvent('error', (event) => {
    if (!visibleRef.current || event.error === 'aborted') return;
    setIsStartingListening(false);
    setIsListening(false);
    setSpeechNotice(recognitionErrorMessage(event.error));
  });

  function createMessage(role: AssistantMessage['role'], text: string): AssistantMessage {
    messageSequenceRef.current += 1;
    return {
      id: `${role}-${Date.now()}-${messageSequenceRef.current}`,
      role,
      text,
    };
  }

  function speak(text: string, profile = voiceProfile, force = false) {
    if (!voiceEnabled && !force) return;
    const speechId = ++speechSequenceRef.current;
    const selectedVoice = selectVoice(availableVoices, profile);
    void Speech.stop().catch(() => undefined).then(() => {
      if (speechId !== speechSequenceRef.current) return;
      Speech.speak(text, {
        language: selectedVoice?.language ?? 'es-EC',
        voice: selectedVoice?.identifier,
        rate: 0.92,
        pitch: profile === 'female' ? 1.07 : 0.84,
        volume: 1,
        onStart: () => {
          if (speechId === speechSequenceRef.current) setIsSpeaking(true);
        },
        onDone: () => {
          if (speechId === speechSequenceRef.current) setIsSpeaking(false);
        },
        onStopped: () => {
          if (speechId === speechSequenceRef.current) setIsSpeaking(false);
        },
        onError: () => {
          if (speechId !== speechSequenceRef.current) return;
          setIsSpeaking(false);
          if (visibleRef.current) {
            setSpeechNotice('No fue posible reproducir la voz. El mensaje permanece disponible en pantalla.');
          }
        },
      });
    });
  }

  async function processInput(text: string) {
    const trimmed = text.trim();
    if (!trimmed || isProcessing) return;
    setIsProcessing(true);
    try {
      const reply = await runAssistantCommand(trimmed, context);
      pendingTraceQueryRef.current = reply.retryAfterTrace ?? null;
      setMessages((current) => [
        ...current,
        createMessage('user', trimmed),
        createMessage('assistant', reply.text),
      ]);
      reply.actions.forEach(onAction);
      setSpeechNotice(null);
      speak(reply.text);
    } finally {
      setIsProcessing(false);
    }
  }

  function handleSend() {
    if (isListening) ExpoSpeechRecognitionModule.abort();
    const currentInput = input;
    setInput('');
    finalTranscriptRef.current = '';
    void processInput(currentInput);
  }

  async function handleMicrophone() {
    if (isStartingListening) return;
    if (isListening) {
      ExpoSpeechRecognitionModule.stop();
      return;
    }

    setSpeechNotice(null);
    finalTranscriptRef.current = '';
    setIsStartingListening(true);
    await Speech.stop();

    try {
      if (!speechRecognitionAvailable) {
        setIsStartingListening(false);
        setSpeechNotice('El dictado está disponible en el APK de Pristino. Puedes seguir usando el chat escrito y las respuestas habladas.');
        return;
      }
      if (
        Platform.OS === 'android' &&
        ExpoSpeechRecognitionModule.getSpeechRecognitionServices().length === 0
      ) {
        setIsStartingListening(false);
        setSpeechNotice('Este teléfono no tiene un servicio de reconocimiento de voz activo. Puedes seguir usando el chat escrito.');
        return;
      }
      if (!ExpoSpeechRecognitionModule.isRecognitionAvailable()) {
        setIsStartingListening(false);
        setSpeechNotice('El reconocimiento de voz no está disponible en este dispositivo. Puedes seguir usando el chat escrito.');
        return;
      }

      const permissions = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!permissions.granted) {
        setIsStartingListening(false);
        setSpeechNotice('Activa el permiso de micrófono para dictar. El chat escrito sigue disponible.');
        return;
      }

      ExpoSpeechRecognitionModule.start({
        lang: 'es-EC',
        interimResults: true,
        continuous: false,
        maxAlternatives: 1,
        contextualStrings: [
          'Pristino',
          'WSSV',
          'metabisulfito',
          'semáforo',
          'inspección',
          'sanidad',
          ...context.lots.map((lot) => lot.batchCode),
        ],
        requiresOnDeviceRecognition: false,
        addsPunctuation: true,
      });
    } catch {
      setIsStartingListening(false);
      setIsListening(false);
      setSpeechNotice('No fue posible iniciar el micrófono. Puedes continuar escribiendo tu consulta.');
    }
  }

  function handleVoiceProfile(profile: AssistantVoiceProfile) {
    setVoiceProfile(profile);
    void SecureStore.setItemAsync(voicePreferenceKey, profile).catch(() => undefined);
    if (voiceEnabled) {
      speak(profile === 'female' ? 'Voz femenina seleccionada.' : 'Voz masculina seleccionada.', profile);
    }
  }

  function handleVoiceToggle() {
    const nextValue = !voiceEnabled;
    setVoiceEnabled(nextValue);
    void SecureStore.setItemAsync(
      voiceEnabledPreferenceKey,
      nextValue ? 'true' : 'false',
    ).catch(() => undefined);
    if (!nextValue) {
      speechSequenceRef.current += 1;
      setIsSpeaking(false);
      void Speech.stop();
    } else {
      speak('Respuestas por voz activadas.', voiceProfile, true);
    }
  }

  function handleClose() {
    speechSequenceRef.current += 1;
    ExpoSpeechRecognitionModule.abort();
    Keyboard.dismiss();
    setIsStartingListening(false);
    setIsSpeaking(false);
    void Speech.stop();
    onClose();
  }

  function handleClearConversation() {
    pendingTraceQueryRef.current = null;
    finalTranscriptRef.current = '';
    speechSequenceRef.current += 1;
    setInput('');
    setMessages([]);
    setSpeechNotice(null);
    setIsSpeaking(false);
    void Speech.stop();
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={handleClose}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        style={[assistantStyles.screen, { backgroundColor: colors.harborDeep }]}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={0}
      >
        <View
          style={[
            assistantStyles.header,
            {
              paddingTop: Math.max(insets.top, 12),
              backgroundColor: colors.petrol,
              borderBottomColor: colors.line,
            },
          ]}
        >
          <View style={[assistantStyles.assistantMark, { backgroundColor: colors.salt }]}>
            <Ionicons name="compass-outline" size={22} color={colors.ink} />
          </View>
          <View style={assistantStyles.headerCopy}>
            <Text style={[assistantStyles.title, { color: colors.salt }]}>Copiloto Pristino</Text>
            <View style={assistantStyles.presenceRow}>
              <View style={[assistantStyles.presenceDot, { backgroundColor: '#2E8B57' }]} />
              <Text style={[assistantStyles.subtitle, { color: colors.kelp }]}>
                Asistente de operación
              </Text>
            </View>
          </View>
          <View style={assistantStyles.headerActions}>
            <Pressable
              style={({ pressed }) => [
                assistantStyles.iconButton,
                {
                  borderColor: colors.line,
                  backgroundColor: pressed ? colors.petrolPressed : colors.harbor,
                },
              ]}
              onPress={handleClearConversation}
              accessibilityRole="button"
              accessibilityLabel="Iniciar una conversación nueva"
            >
              <Ionicons name="refresh" size={21} color={colors.saltMuted} />
            </Pressable>
            <Pressable
              style={({ pressed }) => [
                assistantStyles.iconButton,
                {
                  borderColor: colors.line,
                  backgroundColor: pressed ? colors.petrolPressed : colors.harbor,
                },
              ]}
              onPress={handleClose}
              accessibilityRole="button"
              accessibilityLabel="Cerrar asistente"
            >
              <Ionicons name="close" size={24} color={colors.salt} />
            </Pressable>
          </View>
        </View>

        <View
          style={[
            assistantStyles.contextBar,
            { backgroundColor: colors.harbor, borderBottomColor: colors.line },
          ]}
        >
          <Ionicons name="cube-outline" size={17} color={colors.coral} />
          <Text style={[assistantStyles.contextText, { color: colors.saltMuted }]} numberOfLines={1}>
            {context.selectedLot
              ? `Lote activo: ${context.selectedLot.batchCode}`
              : 'Selecciona un lote para operar'}
          </Text>
        </View>

        {!keyboardVisible ? (
          <View style={[assistantStyles.voicePanel, { borderBottomColor: colors.line }]}>
            <Text style={[assistantStyles.voiceLabel, { color: colors.kelp }]}>Voz de respuesta</Text>
            <View style={assistantStyles.voiceActions}>
              <VoiceChoice
                label="Femenina"
                icon="woman-outline"
                selected={voiceProfile === 'female'}
                colors={colors}
                onPress={() => handleVoiceProfile('female')}
              />
              <VoiceChoice
                label="Masculina"
                icon="man-outline"
                selected={voiceProfile === 'male'}
                colors={colors}
                onPress={() => handleVoiceProfile('male')}
              />
              <Pressable
                style={({ pressed }) => [
                  assistantStyles.soundToggle,
                  {
                    borderColor: colors.lineStrong,
                    backgroundColor: pressed ? colors.petrolPressed : colors.petrol,
                  },
                ]}
                onPress={handleVoiceToggle}
                accessibilityRole="switch"
                accessibilityLabel="Respuestas habladas"
                accessibilityState={{ checked: voiceEnabled }}
              >
                <Ionicons
                  name={voiceEnabled ? 'volume-high-outline' : 'volume-mute-outline'}
                  size={20}
                  color={voiceEnabled ? colors.coral : colors.kelp}
                />
              </Pressable>
            </View>
          </View>
        ) : null}

        <ScrollView
          ref={scrollRef}
          style={assistantStyles.messages}
          contentContainerStyle={assistantStyles.messagesContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          showsVerticalScrollIndicator={false}
        >
          {messages.map((message) => {
            const isUser = message.role === 'user';
            return (
              <View
                key={message.id}
                style={[
                  assistantStyles.messageRow,
                  isUser ? assistantStyles.userMessageRow : null,
                ]}
              >
                {!isUser ? (
                  <View style={[assistantStyles.messageAvatar, { backgroundColor: colors.petrolRaised }]}>
                    <Ionicons name="compass-outline" size={15} color={colors.kelp} />
                  </View>
                ) : null}
                <View
                  style={[
                    assistantStyles.messageBubble,
                    isUser
                      ? { backgroundColor: colors.salt }
                      : {
                          backgroundColor: colors.petrol,
                          borderColor: colors.line,
                          borderWidth: 1,
                        },
                  ]}
                >
                  <Text
                    style={[
                      assistantStyles.messageText,
                      { color: isUser ? colors.ink : colors.salt },
                    ]}
                    selectable
                  >
                    {message.text}
                  </Text>
                  {!isUser ? (
                    <Pressable
                      style={assistantStyles.replayButton}
                      onPress={() => speak(message.text)}
                      accessibilityRole="button"
                      accessibilityLabel="Escuchar esta respuesta"
                    >
                      <Ionicons
                        name={isSpeaking ? 'volume-high' : 'volume-medium-outline'}
                        size={16}
                        color={colors.kelp}
                      />
                      <Text style={[assistantStyles.replayText, { color: colors.kelp }]}>
                        Escuchar
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            );
          })}
            {isListening ? (
            <View style={assistantStyles.listeningRow}>
              <ActivityIndicator size="small" color={colors.coral} />
              <Text style={[assistantStyles.listeningText, { color: colors.coral }]}>
                Escuchando...
              </Text>
            </View>
          ) : isProcessing ? (
            <View style={assistantStyles.listeningRow}>
              <ActivityIndicator size="small" color={colors.coral} />
              <Text style={[assistantStyles.listeningText, { color: colors.coral }]}>
                Pensando...
              </Text>
            </View>
          ) : null}
        </ScrollView>

        <View
          style={[
            assistantStyles.composerPanel,
            {
              paddingBottom: keyboardVisible ? 8 : Math.max(insets.bottom, 12),
              backgroundColor: colors.petrol,
              borderTopColor: colors.line,
            },
          ]}
        >
          {speechNotice ? (
            <View
              style={[
                assistantStyles.notice,
                { backgroundColor: colors.harbor, borderColor: colors.lineStrong },
              ]}
              accessibilityRole="alert"
            >
              <Ionicons name="information-circle-outline" size={18} color={colors.trafficRed} />
              <Text style={[assistantStyles.noticeText, { color: colors.saltMuted }]}>
                {speechNotice}
              </Text>
            </View>
          ) : null}

          {!keyboardVisible ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={assistantStyles.suggestions}
              keyboardShouldPersistTaps="handled"
            >
              {suggestionPrompts.map((prompt) => (
                <Pressable
                  key={prompt}
                  style={({ pressed }) => [
                    assistantStyles.suggestion,
                    {
                      borderColor: colors.lineStrong,
                      backgroundColor: pressed ? colors.petrolPressed : colors.harborDeep,
                    },
                  ]}
                  onPress={() => void processInput(prompt)}
                  accessibilityRole="button"
                >
                  <Text style={[assistantStyles.suggestionText, { color: colors.saltMuted }]}>
                    {prompt}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}

          <View style={assistantStyles.composerRow}>
            <Pressable
              style={({ pressed }) => [
                assistantStyles.micButton,
                {
                  borderColor: isListening ? colors.coral : colors.lineStrong,
                  backgroundColor: isListening
                    ? colors.petrolRaised
                    : pressed
                      ? colors.petrolPressed
                      : colors.harbor,
                },
              ]}
              onPress={() => void handleMicrophone()}
              disabled={isStartingListening || isProcessing}
              accessibilityRole="button"
              accessibilityLabel={
                isStartingListening
                  ? 'Preparando micrófono'
                  : isListening
                    ? 'Detener dictado'
                    : 'Dictar mensaje'
              }
              accessibilityState={{ disabled: isStartingListening }}
            >
              {isStartingListening ? (
                <ActivityIndicator size="small" color={colors.coral} />
              ) : (
                <Ionicons
                  name={isListening ? 'stop' : 'mic-outline'}
                  size={23}
                  color={colors.coral}
                />
              )}
            </Pressable>
            <TextInput
              style={[
                assistantStyles.input,
                {
                  color: colors.salt,
                  backgroundColor: colors.harborDeep,
                  borderColor: colors.lineStrong,
                },
              ]}
              value={input}
              onChangeText={setInput}
              placeholder={isListening ? 'Estoy escuchando...' : isProcessing ? 'Pensando...' : 'Pregunta o da una instrucción'}
              placeholderTextColor={colors.kelpDeep}
              multiline
              maxLength={500}
              returnKeyType="send"
              blurOnSubmit
              onSubmitEditing={handleSend}
              onFocus={() => {
                setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
              }}
              accessibilityLabel="Mensaje para el asistente"
            />
            <Pressable
              style={({ pressed }) => [
                assistantStyles.sendButton,
                {
                  backgroundColor: input.trim()
                    ? pressed
                      ? colors.petrolPressed
                      : colors.salt
                    : colors.line,
                },
              ]}
              onPress={handleSend}
              disabled={!input.trim() || isProcessing}
              accessibilityRole="button"
              accessibilityLabel="Enviar mensaje"
              accessibilityState={{ disabled: !input.trim() || isProcessing }}
            >
              <Ionicons name="arrow-up" size={22} color={input.trim() ? colors.ink : colors.kelp} />
            </Pressable>
          </View>
          {!keyboardVisible ? (
            <Text style={[assistantStyles.safetyText, { color: colors.kelp }]}>
              Los borradores siempre requieren tu revisión y confirmación.
            </Text>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function AssistantLauncher({
  colors,
  bottomInset,
  onPress,
}: {
  colors: AssistantColors;
  bottomInset: number;
  onPress: () => void;
}) {
  return (
    <View
      style={[
        assistantStyles.launcherLayer,
        { bottom: 72 + bottomInset, pointerEvents: 'box-none' },
      ]}
    >
      <Pressable
        style={({ pressed }) => [
          assistantStyles.launcher,
          {
            backgroundColor: pressed ? colors.petrolPressed : colors.salt,
            borderColor: colors.petrol,
          },
        ]}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel="Abrir Copiloto Pristino"
      >
        <Ionicons name="compass-outline" size={18} color={colors.ink} />
        <Text style={[assistantStyles.launcherText, { color: colors.ink }]}>Copiloto</Text>
      </Pressable>
    </View>
  );
}

function VoiceChoice({
  label,
  icon,
  selected,
  colors,
  onPress,
}: {
  label: string;
  icon: IoniconName;
  selected: boolean;
  colors: AssistantColors;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={({ pressed }) => [
        assistantStyles.voiceChoice,
        {
          borderColor: selected ? colors.coral : colors.lineStrong,
          backgroundColor: selected
            ? colors.petrolRaised
            : pressed
              ? colors.petrolPressed
              : colors.petrol,
        },
      ]}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`Voz ${label.toLowerCase()}`}
    >
      <Ionicons name={icon} size={18} color={selected ? colors.coral : colors.kelp} />
      <Text
        style={[
          assistantStyles.voiceChoiceText,
          { color: selected ? colors.salt : colors.saltMuted },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function selectVoice(voices: Speech.Voice[], profile: AssistantVoiceProfile) {
  const spanishVoices = voices
    .filter((voice) => voice.language.toLowerCase().startsWith('es'))
    .sort((left, right) => voiceLocalePriority(left) - voiceLocalePriority(right));
  const hints = profile === 'female' ? femaleVoiceHints : maleVoiceHints;
  return spanishVoices.find((voice) => {
    const descriptor = `${voice.name} ${voice.identifier}`.toLowerCase();
    return hints.some((hint) => descriptor.includes(hint));
  }) ?? spanishVoices[profile === 'male' && spanishVoices.length > 1 ? 1 : 0];
}

function voiceLocalePriority(voice: Speech.Voice) {
  const language = voice.language.toLowerCase();
  if (language === 'es-ec') return 0;
  if (language.startsWith('es-us') || language.startsWith('es-mx')) return 1;
  if (language.startsWith('es-')) return 2;
  return 3;
}

function recognitionErrorMessage(error: string) {
  if (error === 'not-allowed' || error === 'service-not-allowed') {
    return 'El permiso de micrófono o reconocimiento está desactivado. Puedes habilitarlo en Ajustes o usar el chat escrito.';
  }
  if (error === 'no-speech' || error === 'speech-timeout') {
    return 'No alcancé a escuchar una instrucción. Toca el micrófono e inténtalo de nuevo.';
  }
  if (error === 'network') {
    return 'El reconocimiento de este teléfono necesita conexión. El chat escrito sigue disponible.';
  }
  if (error === 'busy') {
    return 'El micrófono está ocupado. Espera un momento e inténtalo de nuevo.';
  }
  if (error === 'language-not-supported') {
    return 'El reconocimiento en español no está instalado en este teléfono. Usa el teclado o instala el idioma.';
  }
  return 'El reconocimiento de voz no está disponible ahora. Puedes continuar escribiendo.';
}

const assistantStyles = StyleSheet.create(
  applyPlexTypography({
  screen: { flex: 1 },
  header: {
    minHeight: 70,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingBottom: 10,
    borderBottomWidth: 1,
  },
  assistantMark: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCopy: { flex: 1, minWidth: 0, gap: 2 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 18, lineHeight: 23, fontWeight: '600', letterSpacing: -0.15 },
  presenceRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  presenceDot: { width: 7, height: 7, borderRadius: 4 },
  subtitle: { fontSize: 11.5, lineHeight: 16, fontWeight: '500' },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contextBar: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
  },
  contextText: { flex: 1, fontSize: 12.5, lineHeight: 17, fontWeight: '500' },
  voicePanel: {
    paddingHorizontal: 16,
    paddingVertical: 11,
    gap: 8,
    borderBottomWidth: 1,
  },
  voiceLabel: { fontSize: 11, lineHeight: 15, fontWeight: '500' },
  voiceActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  voiceChoice: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 11,
  },
  voiceChoiceText: { fontSize: 12.5, lineHeight: 17, fontWeight: '500' },
  soundToggle: {
    width: 44,
    height: 44,
    marginLeft: 'auto',
    borderWidth: 1,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  messages: { flex: 1 },
  messagesContent: { paddingHorizontal: 14, paddingVertical: 18, gap: 13 },
  messageRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingRight: 36,
  },
  userMessageRow: { justifyContent: 'flex-end', paddingRight: 0, paddingLeft: 44 },
  messageAvatar: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  messageBubble: {
    maxWidth: '90%',
    borderRadius: 14,
    borderBottomLeftRadius: 4,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  messageText: { fontSize: 15, lineHeight: 22 },
  replayButton: {
    minHeight: 30,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingTop: 7,
    paddingRight: 6,
  },
  replayText: { fontSize: 11.5, lineHeight: 15, fontWeight: '500' },
  listeningRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 8,
    paddingLeft: 39,
    paddingVertical: 4,
  },
  listeningText: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
  composerPanel: {
    gap: 9,
    paddingHorizontal: 12,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  notice: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  noticeText: { flex: 1, fontSize: 12, lineHeight: 17 },
  suggestions: { gap: 7, paddingRight: 8 },
  suggestion: {
    minHeight: 36,
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 9,
    paddingHorizontal: 11,
  },
  suggestionText: { fontSize: 12.5, lineHeight: 17, fontWeight: '500' },
  composerRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  micButton: {
    width: 48,
    height: 48,
    borderWidth: 1,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    minHeight: 48,
    maxHeight: 108,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingTop: 12,
    paddingBottom: 10,
    fontSize: 15,
    lineHeight: 21,
  },
  sendButton: {
    width: 48,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  safetyText: { fontSize: 11, lineHeight: 15, textAlign: 'center', fontWeight: '400' },
  launcherLayer: {
    position: 'absolute',
    right: 14,
    zIndex: 700,
    alignItems: 'flex-end',
  },
  launcher: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    boxShadow: '0 4px 12px rgba(7, 16, 13, 0.18)',
    elevation: 6,
  },
  launcherText: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
}),
);
