import { SpeechRecognition } from '@capacitor-community/speech-recognition';
import { TextToSpeech } from '@capacitor-community/text-to-speech';

const APP_ORIGIN = 'capacitor://localhost';
const REMOTE_ORIGIN = 'https://chat-g-nesis-ia-5.onrender.com';
const frame = document.getElementById('genesis-frame');
const errorBox = document.getElementById('voice-shell-error');
let listening = false;

function sendToGenesis(type, payload = {}) {
  if (!frame?.contentWindow) return;
  frame.contentWindow.postMessage({ source: 'GENESIS_VOICE_NATIVE', type, ...payload }, REMOTE_ORIGIN);
}

async function startRecognition() {
  if (listening) return;
  listening = true;
  try {
    const permission = await SpeechRecognition.requestPermissions();
    if (permission?.speechRecognition && permission.speechRecognition !== 'granted') {
      throw new Error('Permiso de micrófono/reconocimiento denegado. Revisá los permisos de Android.');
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
    const transcript = Array.isArray(result?.matches) ? (result.matches[0] || '') : '';
    if (!transcript.trim()) throw new Error('No se reconoció ninguna frase. Intentá nuevamente.');
    sendToGenesis('VOICE_RESULT', { text: transcript });
  } catch (error) {
    sendToGenesis('VOICE_ERROR', { message: error?.message || 'No se pudo reconocer la voz.' });
  } finally {
    listening = false;
  }
}

async function stopRecognition() {
  try { if (listening) await SpeechRecognition.stop(); } catch (_) {}
  listening = false;
}

async function speak(text) {
  const cleanText = String(text || '').trim();
  if (!cleanText) return;
  try {
    await TextToSpeech.stop();
    await TextToSpeech.speak({ text: cleanText, lang: 'es-AR', rate: 1.0, pitch: 1.0, volume: 1.0 });
    sendToGenesis('TTS_FINISHED');
  } catch (error) {
    sendToGenesis('VOICE_ERROR', { message: error?.message || 'No se pudo iniciar la lectura en voz alta.' });
  }
}

window.addEventListener('message', (event) => {
  // Solo aceptar órdenes de la página oficial cargada dentro del iframe.
  if (event.origin !== REMOTE_ORIGIN || event.source !== frame?.contentWindow) return;
  const data = event.data;
  if (!data || data.source !== 'GENESIS_IA_WEB') return;
  if (data.type === 'VOICE_START') void startRecognition();
  if (data.type === 'VOICE_STOP') void stopRecognition();
  if (data.type === 'TTS_SPEAK') void speak(data.text);
  if (data.type === 'TTS_STOP') void TextToSpeech.stop().catch(() => {});
});

window.addEventListener('error', () => { if (errorBox) errorBox.style.display = 'block'; });
