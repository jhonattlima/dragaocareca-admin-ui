export function getTranscriptionRetryStatus(value: string, now = Date.now()): string | null {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  if (date.getTime() <= now) {
    return 'Groq quota cooldown has passed. The worker will resume automatically with saved transcript progress.';
  }
  const retryTime = date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return `Groq is waiting for audio quota. Automatic retry is expected at ${retryTime}; saved transcript progress will resume.`;
}
