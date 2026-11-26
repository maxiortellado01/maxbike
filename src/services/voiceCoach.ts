export function isSpeechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

function selectSpanishVoice(): SpeechSynthesisVoice | null {
  if (!isSpeechSupported()) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) return null;
  return (
    voices.find((v) => v.lang.toLowerCase() === 'es-ar') ||
    voices.find((v) => v.lang.toLowerCase().startsWith('es-419')) ||
    voices.find((v) => v.lang.toLowerCase().startsWith('es')) ||
    null
  );
}

export function speakText(text: string): boolean {
  if (!isSpeechSupported()) return false;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'es-AR';
    utterance.rate = 1.02;
    utterance.pitch = 1.0;
    utterance.volume = 1.0;
    const voice = selectSpanishVoice();
    if (voice) utterance.voice = voice;
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export function announceKmMilestone(
  kmReached: number,
  avgSpeedKmh: number,
  movingSeconds: number
): void {
  const mins = Math.floor(movingSeconds / 60);
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;

  const timeSpoken =
    hrs > 0
      ? `${hrs} ${hrs === 1 ? 'hora' : 'horas'} y ${remMins} minutos`
      : `${Math.max(1, mins)} ${mins === 1 ? 'minuto' : 'minutos'}`;

  const avgRounded = avgSpeedKmh.toFixed(1).replace('.', ' coma ');
  const text = `Completaste ${kmReached} ${kmReached === 1 ? 'kilómetro' : 'kilómetros'}. Velocidad promedio ${avgRounded} kilómetros por hora. Tiempo en movimiento: ${timeSpoken}.`;
  speakText(text);
}

export function announceOffRoute(offRouteMeters: number): void {
  const rounded = Math.max(50, Math.round(offRouteMeters / 10) * 10);
  speakText(`Atención, te desviaste ${rounded} metros de la ruta guía.`);
}

export function announceTurnCue(instruction: string, distanceMeters: number): void {
  if (distanceMeters <= 45) {
    speakText(`Ahora, ${instruction}.`);
    return;
  }
  const rounded = Math.round(distanceMeters / 10) * 10;
  speakText(`En ${rounded} metros, ${instruction}.`);
}

export function announceHydrationReminder(movingMinutes: number): void {
  speakText(`Llevás ${movingMinutes} minutos pedaleando. Recordá tomar agua para mantenerte hidratado.`);
}

export function announceNutritionReminder(movingMinutes: number): void {
  speakText(`Llevás ${movingMinutes} minutos en ruta. Buen momento para comer algo y recuperar energía.`);
}

export function speakTestSample(): boolean {
  return speakText(
    'MaxBike listo. Avisos por voz activados. Completaste 5 kilómetros a 24 coma 5 kilómetros por hora.'
  );
}
