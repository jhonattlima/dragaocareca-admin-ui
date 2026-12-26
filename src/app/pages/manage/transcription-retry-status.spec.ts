import { getTranscriptionRetryStatus } from './transcription-retry-status';
import { ApiService } from '../../core/api.service';
import { ManageComponent } from './manage.component';

describe('getTranscriptionRetryStatus', () => {
  it('shows the scheduled automatic retry and checkpoint message for a future retry', () => {
    const status = getTranscriptionRetryStatus('2026-12-26T18:30:00.000Z', Date.parse('2026-12-26T18:00:00.000Z'));

    expect(status).toContain('Groq is waiting for audio quota.');
    expect(status).toContain('Automatic retry is expected at');
    expect(status).toContain('saved transcript progress will resume.');
  });

  it('explains that the worker resumes when the quota cooldown has passed', () => {
    const status = getTranscriptionRetryStatus('2026-12-26T17:59:00.000Z', Date.parse('2026-12-26T18:00:00.000Z'));

    expect(status).toBe('Groq quota cooldown has passed. The worker will resume automatically with saved transcript progress.');
  });

  it('ignores invalid retry timestamps', () => {
    expect(getTranscriptionRetryStatus('not-a-date', Date.parse('2026-12-26T18:00:00.000Z'))).toBeNull();
  });

  it('connects a pending episode retry timestamp to the visible component status', () => {
    const component = new ManageComponent({} as ApiService);
    const status = component.getTranscriptionStatus({
      formModel: {
        transcriptStatus: 'pending',
        transcriptRetryAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
        transcriptError: '',
      },
    } as any);

    expect(status).toContain('Groq is waiting for audio quota.');
    expect(status).toContain('Automatic retry is expected at');
    expect(status).toContain('saved transcript progress will resume.');
  });
});
