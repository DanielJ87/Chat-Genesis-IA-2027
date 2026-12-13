
import { SpeechRecognition } from '@capacitor-community/speech-recognition';
import { TextToSpeech } from '@capacitor-community/text-to-speech';

let listening = false;

async function listen() {
  if (listening) {
    throw new Error('El reconocimiento ya está activo.');
  }

  listening = true;

  try {
    let permission = await SpeechRecognition.checkPermissions();

    if (permission?.speechRecognition !== 'granted') {
      permission = await SpeechRecognition.requestPermissions();
    }

    if (permission?.speechRecognition !== 'granted') {
      throw new Error('No se concedió el permiso de reconocimiento de voz.');
    }

    const availability = await SpeechRecognition.available();

    if (!availability?.available) {
      throw new Error('El reconocimiento de voz no está disponible en este dispositivo.');
    }

    const result = await SpeechRecognition.start({
      language: 'es-AR',
      maxResults: 1,
      prompt: 'Hablá con GENESIS IA',
      partialResults: false,
      popup: true
    });

    const transcript = Array.isArray(result?.matches)
      ? (result.matches[0] || '').trim()
      : '';

    if (!transcript) {
      throw new Error('No se reconoció ninguna frase. Intentá nuevamente.');
    }

    return transcript;

  } finally {
    listening = false;
  }
}

async function stopListening() {
  if (!listening) return;

  try {
    await SpeechRecognition.stop();
  } catch (_) {}
}

async function speak(text) {
  const cleanText = String(text || '').trim();
  if (!cleanText) return;

  await TextToSpeech.stop();

  await TextToSpeech.speak({
    text: cleanText,
    lang: 'es-AR',
    rate: 1.0,
    pitch: 1.0,
    volume: 1.0
  });
}

async function stopSpeaking() {
  try {
    await TextToSpeech.stop();
  } catch (_) {}
}

window.GenesisNativeVoice = Object.freeze({
  listen,
  stopListening,
  speak,
  stopSpeaking
});
