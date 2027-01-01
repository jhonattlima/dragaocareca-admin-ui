import { of, throwError } from 'rxjs';
import { ApiService, Episode, EpisodeArtifactJobSnapshot } from '../../core/api.service';
import { ManageComponent } from './manage.component';

describe('ManageComponent full episode artifact download', () => {
  const episode: Episode = {
    episodeId: 373,
    title: 'Podcast episode with video',
    summary: 'Episode summary',
    pubDate: '2026-12-20T12:00:00.000Z',
    explicit: 'no',
    fileName: 'episodes/373/audio.mp3',
    trailerVideoFileName: 'episodes/373/trailer.mp4',
    episodeVideoFileName: 'episodes/373/final-cut.mp4',
  };

  const failedSnapshot: EpisodeArtifactJobSnapshot = {
    jobId: 'artifact-job-373',
    episodeId: 373,
    requested: ['episode-video'],
    available: ['episode-video'],
    missing: [],
    state: 'failed',
    progress: 0,
    stateText: 'Preparation failed',
    queuePosition: null,
    downloadUrl: null,
    expiresAt: null,
    error: 'fixture terminal state',
    createdAt: '2026-12-20T12:00:00.000Z',
    updatedAt: '2026-12-20T12:00:00.000Z',
  };

  it('shows the option only when a saved episode-video filename is present', () => {
    const api = jasmine.createSpyObj<ApiService>('ApiService', ['startEpisodeArtifactJob', 'getEpisodeArtifactJobStatus']);
    const component = new ManageComponent(api);
    const options = (value: Episode) => (component as unknown as { buildArtifactOptions: (episode: Episode) => Array<{ selector: string; available: boolean; checked: boolean }> }).buildArtifactOptions(value);

    expect(options(episode).find((option) => option.selector === 'episode-video')).toEqual(jasmine.objectContaining({
      selector: 'episode-video', available: true, checked: true,
    }));
    for (const episodeVideoFileName of [undefined, null, '']) {
      const option = options({ ...episode, episodeVideoFileName }).find((entry) => entry.selector === 'episode-video');
      expect(option?.available).toBeFalse();
      expect(option?.checked).toBeFalse();
    }
  });

  it('submits only the canonical episode-video selector to the artifact job API', () => {
    const api = jasmine.createSpyObj<ApiService>('ApiService', ['startEpisodeArtifactJob', 'getEpisodeArtifactJobStatus']);
    api.startEpisodeArtifactJob.and.returnValue(of(failedSnapshot));
    api.getEpisodeArtifactJobStatus.and.returnValue(of(failedSnapshot));
    const component = new ManageComponent(api);
    component.artifactModalEpisode = episode;
    component.artifactOptions = (component as unknown as { buildArtifactOptions: (episode: Episode) => typeof component.artifactOptions }).buildArtifactOptions(episode);
    component.artifactOptions.forEach((option) => option.checked = option.selector === 'episode-video');

    component.confirmArtifactJob();

    expect(api.startEpisodeArtifactJob).toHaveBeenCalledOnceWith(373, ['episode-video']);
  });

  it('marks the video unavailable when the API reports that the saved file is missing', () => {
    const api = jasmine.createSpyObj<ApiService>('ApiService', ['startEpisodeArtifactJob', 'getEpisodeArtifactJobStatus']);
    api.startEpisodeArtifactJob.and.returnValue(throwError(() => ({ status: 404 })));
    const component = new ManageComponent(api);
    component.artifactModalEpisode = episode;
    component.artifactOptions = (component as unknown as { buildArtifactOptions: (episode: Episode) => typeof component.artifactOptions }).buildArtifactOptions(episode);
    component.artifactOptions.forEach((option) => option.checked = option.selector === 'episode-video');

    component.confirmArtifactJob();

    const videoOption = component.artifactOptions.find((option) => option.selector === 'episode-video');
    expect(videoOption?.available).toBeFalse();
    expect(videoOption?.checked).toBeFalse();
    expect(component.artifactModalMessage).toContain('No selected files are currently available');
    expect(component.artifactJob?.downloadUrl).toBeUndefined();
  });
});
