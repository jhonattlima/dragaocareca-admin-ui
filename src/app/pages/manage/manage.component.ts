import { Component, OnDestroy, OnInit } from '@angular/core';
import { HttpEventType, HttpResponse } from '@angular/common/http';
import { finalize, Subscription } from 'rxjs';
import {
  ApiService,
  Episode,
  EpisodeArtifactJobSnapshot,
  EpisodeArtifactSelector,
  EpisodeWriteInput,
  EpisodeTrailerVideoDraftReservation,
  EpisodeTrailerVideoUploadResponse,
  TrailerCandidateReviewStatus,
  TrailerCandidatePreviewGrant,
  TrailerReplacementStatus,
  YoutubeTrailerJobSnapshot,
  StructuredEntryCatalogResponse,
  HashtagLookupResponse,
  SuggestedTagsSnapshot,
} from '../../core/api.service';
import { getTranscriptionRetryStatus } from './transcription-retry-status';
import { environment } from '../../../environments/environment';

type EpisodeListField = 'coverCredits' | 'tags';
type UploadKind = 'audio' | 'trailer' | 'trailerVideo' | 'episodeVideo' | 'cover' | 'coverLow';
type TrailerVideoLifecycle = 'selected' | 'uploading' | 'canceled' | 'failed' | 'staged' | 'promoting' | 'finalized';
type ManageTab = 'add' | 'episodes';

interface MemberOption {
  name: string;
  character: string;
}

interface LinkItem {
  label: string;
  url: string;
}

interface StructuredEntrySuggestion {
  name: string;
  links: LinkItem[];
}

interface StructuredEntry {
  name: string;
  links: LinkItem[];
  draftLabel: string;
  draftUrl: string;
  suggestions: StructuredEntrySuggestion[];
  suggestionsOpen: boolean;
}

interface UploadState {
  busy: boolean;
  deleting: boolean;
  dragOver: boolean;
  progress: number;
}

interface TrailerVideoState {
  file: File | null;
  status: TrailerVideoLifecycle;
  progress: number;
  error: string;
  subscription: Subscription | null;
  generation: number;
  episodeId: number | null;
  draftId: string | null;
  priorFinalFileName: string;
}

interface YoutubeTrailerJobState {
  snapshot: YoutubeTrailerJobSnapshot | null;
  episodeId: number | null;
  jobId: string | null;
  sourceGeneration: number;
  sourceFileName: string;
  pollingTimer: number | null;
  pollingSubscription: Subscription | null;
  startInFlight: symbol | null;
  error: string;
}

interface TrailerCandidateReviewState {
  candidate: TrailerCandidateReviewStatus | null;
  transcriptText: string;
  transcriptDirty: boolean;
  transcriptEditVersion: number;
  includeTimedCaptions: boolean;
  captionEligible: boolean;
  captionPreferenceTouched: boolean;
  generationInFlight: boolean;
  episodeId: number | null;
  generation: number;
  sourceFingerprint: string | null;
  loading: boolean;
  error: string;
  timer: number | null;
  subscription: Subscription | null;
  previewUrl: string | null;
  previewCandidateId: string | null;
  previewSourceFingerprint: string | null;
  previewExpiresAt: number | null;
  previewLoading: boolean;
  previewError: string;
  previewExpiryTimer: number | null;
  previewSubscription: Subscription | null;
  decisionLoading: boolean;
  decisionMessage: string;
  decisionError: string;
  decisionMade: boolean;
  replacementStatus: TrailerReplacementStatus | null;
  replacementLoading: boolean;
  replacementError: string;
  retirementLoading: string | null;
  replacementTimer: number | null;
  replacementSubscription: Subscription | null;
  replacementPollCount: number;
}

type SaveTransactionPhase = 'saving' | 'committing' | 'success' | 'error';

interface SaveTransactionState {
  phase: SaveTransactionPhase;
  episodeId: number;
  jobId: string | null;
  sourceGeneration: number;
  title: string;
  hashtags: string[];
  message: string;
}

interface HashtagLookupState {
  timer: number | null;
  subscription: Subscription | null;
  token: number;
  response: HashtagLookupResponse | null;
  dismissed: boolean;
}

interface UploadDefinition {
  kind: UploadKind;
  label: string;
  description: string;
  accept: string;
  displayName: (episodeId: number) => string;
  fileField: 'fileName' | 'coverFileName' | 'coverLowFileName' | 'trailerFileName' | 'trailerVideoFileName' | 'episodeVideoFileName';
}

export interface EpisodeArtifactOption {
  selector: EpisodeArtifactSelector;
  label: string;
  formatHint: string;
  fileName: string;
  available: boolean;
  checked: boolean;
  tooltip: string;
}

interface ArtifactDefinition {
  selector: EpisodeArtifactSelector;
  label: string;
  formatHint: string;
  fileField: 'fileName' | 'trailerFileName' | 'trailerVideoFileName' | 'coverFileName' | 'coverLowFileName' | 'transcriptFileName';
}

interface EpisodeFormState extends Omit<EpisodeWriteInput, 'guests' | 'musicCredits' | 'citations'> {
  episodeVideoBytes?: number | null;
  episodeVideoStaged?: boolean;
  episodeVideoPendingFileName?: string;
  episodeVideoPendingBytes?: number | null;
  guests: StructuredEntry[];
  musicCredits: StructuredEntry[];
  citations: StructuredEntry[];
  transcriptFileName?: string;
  transcriptStatus?: 'idle' | 'pending' | 'processing' | 'done' | 'error';
  transcriptUpdatedAt?: string;
  transcriptStartedAt?: string | null;
  transcriptError?: string;
  transcriptRetryAt?: string | null;
  transcriptProgress?: number | null;
  transcriptProvider?: string | null;
  summaryStatus?: 'idle' | 'pending' | 'processing' | 'done' | 'error';
  summaryUpdatedAt?: string | null;
  summaryStartedAt?: string | null;
  summaryError?: string | null;
  summaryProgress?: number | null;
  summaryProvider?: string | null;
  summaryManuallyEdited?: boolean;
  hashtags: string;
  instagramCaptionMentions: string[];
  instagramHashtags: string[];
  suggestedTags?: SuggestedTagsSnapshot;
}

export interface EpisodeEditorState {
  formModel: EpisodeFormState;
  selectedMembers: string[];
  listDrafts: Record<EpisodeListField, string>;
  editingEpisodeId: number | null;
  trailerVideoDraftId?: string | null;
  instagramHashtagsManuallyEdited?: boolean;
}

@Component({
  selector: 'app-manage',
  templateUrl: './manage.component.html',
  styleUrls: ['./manage.component.scss']
})
export class ManageComponent implements OnInit, OnDestroy {
  readonly self = this;
  activeTab: ManageTab = 'add';
  readonly episodeTypes = [
    'Leitura de pergaminhos',
    'Rapidinhas do Careca',
    'Terras Distantes',
    'Especial',
    'Especial de RPG',
    'Montando a Ficha',
    'Quest',
    'Torre do Mago',
    'Contos de Taverna',
    'Nenhum',
  ];

  readonly memberOptions: MemberOption[] = [
    { name: 'Jhonatt Lima', character: 'Tiamat' },
    { name: 'Diego Broniszak', character: 'Troah' },
    { name: 'Eric Farias', character: 'Bron' },
    { name: 'Diogo Truylio', character: 'Aurin' },
    { name: 'Gabriel Moraes', character: 'Galdrim' },
  ];
  readonly configuredParticipantNames: string[] = [...environment.defaultParticipants];

  episodes: Episode[] = [];
  errorMessage = '';
  successMessage = '';
  successPopupOpen = false;
  successPopupMessage = '';
  duplicateEpisodeIdModalOpen = false;
  duplicateEpisodeIdModalMessage = '';
  duplicateEpisodeNumberModalOpen = false;
  duplicateEpisodeNumberModalMessage = '';
  resetConfirmModalOpen = false;
  resetConfirmModalEditor: EpisodeEditorState | null = null;
  episodePendingDelete: Episode | null = null;
  deletingEpisode = false;
  episodeSearchText = '';
  episodeGuestSearchText = '';
  pageSize = 10;
  currentPage = 1;
  private readonly structuredEntrySuggestionDelayMs = 500;
  private readonly structuredEntrySuggestionTimers = new WeakMap<StructuredEntry, number>();
  private readonly episodeNumberValidationDelayMs = 2000;
  private episodeNumberValidationTimer: number | null = null;
  private transcriptionStatusPollTimer: number | null = null;
  private transcriptionStatusPollEpisodeId: number | null = null;
  private readonly transcriptionTerminalFailures = new Set<number>();
  private readonly groqTranscriptionInFlight = new Set<number>();
  private readonly youtubeTrailerHashtagsByEpisode = new Map<number, string[]>();
  private summaryStatusPollTimer: number | null = null;
  private summaryStatusPollEpisodeId: number | null = null;
  private artifactJobPollTimer: number | null = null;
  private artifactJobPollEpisodeId: number | null = null;
  private artifactJobPollId: string | null = null;
  private readonly artifactJobStartInFlight = new Map<number, symbol>();
  private readonly artifactDeliveryAttempts = new Set<string>();
  private readonly artifactDeliveryStatus = new Map<number, 'idle' | 'downloading' | 'delivered' | 'error'>();
  private readonly artifactDeliveryErrors = new Map<number, string>();
  private readonly artifactObjectUrls = new Set<string>();
  private transcriptionClockTimer: number | null = null;
  private formDraftCacheTimer: number | null = null;
  private addDraftRestored = false;
  addDraftExpired = false;
  transcriptionClockTick = Date.now();
  private readonly structuredEntrySuggestionCache: Record<'guests' | 'musicCredits', StructuredEntrySuggestion[]> = {
    guests: [],
    musicCredits: [],
  };
  private suggestedNextPubDate = new Date().toISOString();
  private suggestedNextEpisodeId = 1;
  private suggestedNextEpisodeNumber = 1;
  readonly addEditorState: EpisodeEditorState = this.buildEditorState();
  readonly episodesEditorState: EpisodeEditorState = this.buildEditorState();
  private readonly trailerVideoStates = new WeakMap<EpisodeEditorState, TrailerVideoState>();
  private readonly retryableUploadFiles = new WeakMap<EpisodeEditorState, Partial<Record<UploadKind, File>>>();
  private readonly trailerVideoReservations = new WeakMap<EpisodeEditorState, Subscription>();
  private readonly episodeVideoPreviewUrls = new WeakMap<EpisodeEditorState, string>();
  private readonly episodeVideoUploadSubscriptions = new WeakMap<EpisodeEditorState, Subscription>();
  private readonly episodeVideoUploadGenerations = new WeakMap<EpisodeEditorState, number>();
  private readonly youtubeTrailerJobStates = new WeakMap<EpisodeEditorState, YoutubeTrailerJobState>();
  private readonly trailerCandidateReviewStates = new WeakMap<EpisodeEditorState, TrailerCandidateReviewState>();
  private readonly trailerCandidateReviewGenerations = new WeakMap<EpisodeEditorState, number>();
  private readonly saveTransactionStates = new WeakMap<EpisodeEditorState, SaveTransactionState>();
  private readonly hashtagLookupStates = new WeakMap<EpisodeEditorState, HashtagLookupState>();
  private readonly generationVersions = new WeakMap<EpisodeEditorState, number>();
  readonly youtubeTrailerJobSourceGeneration = new WeakMap<EpisodeEditorState, number>();
  readonly artifactDefinitions: ArtifactDefinition[] = [
    { selector: 'episode', label: 'Episode audio', formatHint: '.mp3', fileField: 'fileName' },
    { selector: 'trailer', label: 'Trailer', formatHint: '.mp3', fileField: 'trailerFileName' },
    { selector: 'trailer-video', label: 'Trailer video', formatHint: '.mp4', fileField: 'trailerVideoFileName' },
    { selector: 'image', label: 'Cover art', formatHint: '.jpg/.jpeg', fileField: 'coverFileName' },
    { selector: 'image-low', label: 'Low cover art', formatHint: '.webp', fileField: 'coverLowFileName' },
    { selector: 'transcript', label: 'Transcript', formatHint: '.txt', fileField: 'transcriptFileName' },
  ];
  artifactModalOpen = false;
  artifactModalEpisode: Episode | null = null;
  artifactOptions: EpisodeArtifactOption[] = [];
  artifactJob: EpisodeArtifactJobSnapshot | null = null;
  artifactJobs: Record<number, EpisodeArtifactJobSnapshot> = {};
  artifactModalMessage = '';
  artifactPollingError = '';
  private artifactModalInvoker: HTMLButtonElement | null = null;
  uploadStates: Record<UploadKind, UploadState> = {
    audio: { busy: false, deleting: false, dragOver: false, progress: 0 },
    trailer: { busy: false, deleting: false, dragOver: false, progress: 0 },
    trailerVideo: { busy: false, deleting: false, dragOver: false, progress: 0 },
    episodeVideo: { busy: false, deleting: false, dragOver: false, progress: 0 },
    cover: { busy: false, deleting: false, dragOver: false, progress: 0 },
    coverLow: { busy: false, deleting: false, dragOver: false, progress: 0 },
  };
  readonly uploadDefinitions: UploadDefinition[] = [
    {
      kind: 'audio',
      label: 'Episode audio',
      description: 'Drop or choose the .mp3 episode file.',
      accept: '.mp3,audio/mpeg',
      displayName: (episodeId) => `episode_${episodeId}.mp3`,
      fileField: 'fileName',
    },
    {
      kind: 'trailer',
      label: 'Trailer audio',
      description: 'Drop or choose the .mp3 trailer file.',
      accept: '.mp3,audio/mpeg',
      displayName: (episodeId) => `trailer_${episodeId}.mp3`,
      fileField: 'trailerFileName',
    },
    {
      kind: 'trailerVideo',
      label: 'Trailer video',
      description: 'Drop or choose the .mp4 trailer video.',
      accept: '.mp4,video/mp4',
      displayName: (episodeId) => `trailer_${episodeId}.mp4`,
      fileField: 'trailerVideoFileName',
    },
    {
      kind: 'episodeVideo',
      label: 'Podcast video',
      description: 'Drop or choose the optional full-episode .mp4 video. It enters the feed only after saving the episode.',
      accept: '.mp4,video/mp4',
      displayName: (episodeId) => `episode_${episodeId}.mp4`,
      fileField: 'episodeVideoFileName',
    },
    {
      kind: 'cover',
      label: 'Cover image',
      description: 'Drop or choose the .jpg/.jpeg cover image.',
      accept: '.jpg,.jpeg,image/jpeg',
      displayName: (episodeId) => `episode_${episodeId}.jpeg`,
      fileField: 'coverFileName',
    },
    {
      kind: 'coverLow',
      label: 'Cover webp',
      description: 'Drop or choose the .webp cover image.',
      accept: '.webp,image/webp',
      displayName: (episodeId) => `episode_${episodeId}.webp`,
      fileField: 'coverLowFileName',
    },
  ];

  get fileManagementUploadDefinitions(): UploadDefinition[] {
    return this.uploadDefinitions.filter((upload) => upload.kind !== 'trailerVideo');
  }

  constructor(private readonly apiService: ApiService) {}

  getEditorState(tab: ManageTab): EpisodeEditorState {
    return tab === 'add' ? this.addEditorState : this.episodesEditorState;
  }

  get currentEditorState(): EpisodeEditorState {
    return this.getEditorState(this.activeTab);
  }

  get formModel(): EpisodeFormState {
    return this.currentEditorState.formModel;
  }

  get selectedMembers(): string[] {
    return this.currentEditorState.selectedMembers;
  }

  get listDrafts(): Record<EpisodeListField, string> {
    return this.currentEditorState.listDrafts;
  }

  get editingEpisodeId(): number | null {
    return this.currentEditorState.editingEpisodeId;
  }

  get filteredEpisodes(): Episode[] {
    const titleQuery = this.episodeSearchText.trim().toLowerCase();
    const guestQuery = this.episodeGuestSearchText.trim().toLowerCase();

    return this.episodes.filter((episode) => {
      const matchesTitle = !titleQuery || episode.title.toLowerCase().includes(titleQuery);
      const matchesGuests = !guestQuery || this.matchesGuestQuery(episode, guestQuery);
      return matchesTitle && matchesGuests;
    });
  }

  get pagedEpisodes(): Episode[] {
    const start = (this.currentPage - 1) * this.pageSize;
    return this.filteredEpisodes.slice(start, start + this.pageSize);
  }

  get totalPages(): number {
    return Math.max(1, Math.ceil(this.filteredEpisodes.length / this.pageSize));
  }

  get hasPreviousPage(): boolean {
    return this.currentPage > 1;
  }

  get hasNextPage(): boolean {
    return this.currentPage < this.totalPages;
  }

  get displayedRangeStart(): number {
    if (this.filteredEpisodes.length === 0) {
      return 0;
    }

    return ((this.currentPage - 1) * this.pageSize) + 1;
  }

  get displayedRangeEnd(): number {
    return Math.min(this.currentPage * this.pageSize, this.filteredEpisodes.length);
  }

  get episodesTabActive(): boolean {
    return this.activeTab === 'episodes';
  }

  get addTabActive(): boolean {
    return this.activeTab === 'add';
  }

  ngOnInit(): void {
    this.restoreFormDrafts();
    this.restoreEpisodeGenerationPolling(
      this.addEditorState.formModel.episodeId,
      this.addEditorState,
    );
    this.transcriptionClockTimer = window.setInterval(() => {
      this.transcriptionClockTick = Date.now();
    }, 1000);
    this.formDraftCacheTimer = window.setInterval(() => this.persistFormDrafts(), 500);
    this.loadEpisodes();
  }

  ngOnDestroy(): void {
    if (this.transcriptionClockTimer !== null) {
      clearInterval(this.transcriptionClockTimer);
      this.transcriptionClockTimer = null;
    }
    this.persistFormDrafts();
    if (this.formDraftCacheTimer !== null) {
      clearInterval(this.formDraftCacheTimer);
      this.formDraftCacheTimer = null;
    }

    if (this.episodeNumberValidationTimer !== null) {
      clearTimeout(this.episodeNumberValidationTimer);
      this.episodeNumberValidationTimer = null;
    }

    this.clearEpisodeGenerationPolling();
    this.clearArtifactJobPolling();
    this.clearYoutubeTrailerJobPolling(this.addEditorState);
    this.clearYoutubeTrailerJobPolling(this.episodesEditorState);
    this.clearHashtagLookup(this.addEditorState);
    this.clearHashtagLookup(this.episodesEditorState);
    this.episodeVideoUploadSubscriptions.get(this.addEditorState)?.unsubscribe();
    this.episodeVideoUploadSubscriptions.get(this.episodesEditorState)?.unsubscribe();
    for (const editor of [this.addEditorState, this.episodesEditorState]) {
      const objectUrl = this.episodeVideoPreviewUrls.get(editor);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    }
    this.cancelTrailerVideoWork(this.addEditorState, 'canceled');
    this.cancelTrailerVideoWork(this.episodesEditorState, 'canceled');
    this.clearTrailerCandidateReview(this.addEditorState);
    this.clearTrailerCandidateReview(this.episodesEditorState);
    this.artifactObjectUrls.forEach((objectUrl) => URL.revokeObjectURL(objectUrl));
    this.artifactObjectUrls.clear();
  }

  openArtifactModal(episode: Episode, invoker?: HTMLButtonElement): void {
    this.artifactModalEpisode = episode;
    this.artifactModalOpen = true;
    this.artifactModalInvoker = invoker ?? null;
    this.artifactModalMessage = this.artifactDeliveryErrors.get(episode.episodeId) ?? '';
    this.artifactPollingError = '';

    const existingJob = this.artifactJobs[episode.episodeId];
    const activeJob = existingJob && this.isArtifactJobActive(existingJob) ? existingJob : null;
    this.artifactJob = existingJob ?? null;
    this.artifactOptions = this.buildArtifactOptions(episode, activeJob?.requested);

    if (activeJob) {
      this.ensureArtifactJobPolling(episode.episodeId, activeJob.jobId);
    }

    window.setTimeout(() => this.focusArtifactModal(), 0);
  }

  closeArtifactModal(): void {
    if (!this.artifactModalOpen) {
      return;
    }

    this.artifactModalOpen = false;
    this.artifactModalEpisode = null;
    this.artifactOptions = [];
    this.artifactModalMessage = '';
    this.artifactPollingError = '';
    const invoker = this.artifactModalInvoker;
    window.setTimeout(() => invoker?.focus(), 0);
    this.artifactModalInvoker = null;
  }

  isArtifactOptionAvailable(option: EpisodeArtifactOption): boolean {
    return option.available;
  }

  hasAvailableArtifacts(): boolean {
    return this.artifactOptions.some((option) => option.available);
  }

  hasSelectedArtifacts(): boolean {
    return this.artifactOptions.some((option) => option.available && option.checked);
  }

  isArtifactConfirmDisabled(): boolean {
    return !this.hasSelectedArtifacts()
      || this.isArtifactJobActive(this.artifactJob)
      || this.artifactJob?.state === 'completed'
      || this.artifactJob?.state === 'failed';
  }

  isArtifactRetryAvailable(): boolean {
    return this.artifactJob?.state === 'failed' && !this.isArtifactJobActive(this.artifactJob);
  }

  isArtifactDeliveryRetryAvailable(): boolean {
    return this.artifactJob?.state === 'completed'
      && Boolean(this.artifactJob.downloadUrl)
      && this.artifactDeliveryStatus.get(this.artifactJob.episodeId) === 'error';
  }

  getArtifactDeliveryStatus(): string {
    const status = this.artifactJob ? this.artifactDeliveryStatus.get(this.artifactJob.episodeId) : undefined;
    if (status === 'downloading') {
      return 'Downloading archive…';
    }
    if (status === 'delivered') {
      return 'Download started.';
    }
    return '';
  }

  getArtifactStage(): string {
    if (!this.artifactJob) {
      return '';
    }
    if (this.artifactJob.state === 'completed') {
      return 'Archive ready';
    }
    if (this.artifactJob.state === 'failed') {
      return 'Archive preparation failed';
    }
    if (this.artifactJob.state === 'pending') {
      return 'Preparing files';
    }
    const progress = this.getArtifactProgress();
    if (progress === null || progress < 25) {
      return 'Preparing files';
    }
    if (progress < 90) {
      return 'Creating ZIP';
    }
    return 'Finalizing ZIP';
  }

  getArtifactStatusLabel(): string {
    const stage = this.getArtifactStage();
    const progress = this.getArtifactProgress();
    return stage && progress !== null && this.artifactJob?.state !== 'failed'
      ? `${stage} — ${progress}%`
      : stage;
  }

  getArtifactProgress(): number | null {
    const progress = this.artifactJob?.progress;
    return typeof progress === 'number' && Number.isFinite(progress) && progress >= 0 && progress <= 100
      ? Math.round(progress)
      : null;
  }

  isArtifactProgressDeterminate(): boolean {
    return this.getArtifactProgress() !== null;
  }

  getArtifactMissingLabels(): string[] {
    return (this.artifactJob?.missing ?? []).map((selector) =>
      this.artifactDefinitions.find((definition) => definition.selector === selector)?.label ?? 'Requested artifact'
    );
  }

  toggleArtifactOption(option: EpisodeArtifactOption): void {
    if (option.available && !this.isArtifactJobActive(this.artifactJob)) {
      option.checked = !option.checked;
    }
  }

  confirmArtifactJob(): void {
    if (!this.artifactModalEpisode || this.isArtifactConfirmDisabled()) {
      if (!this.hasSelectedArtifacts()) {
        this.artifactModalMessage = 'Select at least one available artifact.';
      }
      return;
    }

    const episodeId = this.artifactModalEpisode.episodeId;
    if (this.artifactJobStartInFlight.has(episodeId)) {
      return;
    }

    const artifacts = this.artifactOptions
      .filter((option) => option.available && option.checked)
      .map((option) => option.selector);
    if (artifacts.length === 0) {
      this.artifactModalMessage = 'Select at least one available artifact.';
      return;
    }

    this.artifactModalMessage = '';
    this.artifactPollingError = '';
    const startToken = Symbol(`artifact-job-start-${episodeId}`);
    this.artifactJobStartInFlight.set(episodeId, startToken);
    this.apiService.startEpisodeArtifactJob(episodeId, artifacts).subscribe({
      next: (snapshot) => {
        if (this.artifactJobStartInFlight.get(episodeId) === startToken) {
          this.artifactJobStartInFlight.delete(episodeId);
        }
        this.storeArtifactJob(snapshot);
        this.ensureArtifactJobPolling(episodeId, snapshot.jobId);
      },
      error: (error) => {
        if (this.artifactJobStartInFlight.get(episodeId) === startToken) {
          this.artifactJobStartInFlight.delete(episodeId);
        }
        if (this.isArtifactUnavailableResponse(error)) {
          this.markArtifactOptionsUnavailable();
          this.artifactModalMessage = 'No selected files are currently available. Review the options and retry.';
          return;
        }
        this.artifactModalMessage = this.getArtifactErrorMessage(error, 'Could not prepare the selected artifacts.');
      },
    });
  }

  retryArtifactJob(): void {
    if (!this.isArtifactRetryAvailable()) {
      return;
    }
    this.artifactJob = null;
    if (this.artifactModalEpisode) {
      delete this.artifactJobs[this.artifactModalEpisode.episodeId];
    }
    this.confirmArtifactJob();
  }

  retryArtifactDelivery(): void {
    if (!this.artifactJob?.downloadUrl || !this.isArtifactDeliveryRetryAvailable()) {
      return;
    }
    this.artifactDeliveryAttempts.delete(this.getArtifactDeliveryKey(this.artifactJob));
    this.artifactDeliveryErrors.delete(this.artifactJob.episodeId);
    this.artifactModalMessage = '';
    this.deliverCompletedArtifact(this.artifactJob);
  }

  resetArtifactFlow(): void {
    if (!this.artifactModalEpisode) {
      return;
    }
    const episodeId = this.artifactModalEpisode.episodeId;
    if (this.artifactJob?.downloadUrl) {
      this.artifactDeliveryAttempts.delete(this.getArtifactDeliveryKey(this.artifactJob));
    }
    delete this.artifactJobs[episodeId];
    this.artifactJob = null;
    this.artifactDeliveryStatus.set(episodeId, 'idle');
    this.artifactDeliveryErrors.delete(episodeId);
    this.artifactModalMessage = '';
    this.artifactPollingError = '';
    this.artifactOptions = this.buildArtifactOptions(this.artifactModalEpisode);
  }

  onArtifactModalKeydown(event: KeyboardEvent): void {
    if (!this.artifactModalOpen) {
      return;
    }
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      this.closeArtifactModal();
      return;
    }
    if (event.key !== 'Tab') {
      return;
    }

    const dialog = event.currentTarget instanceof HTMLElement
      ? event.currentTarget
      : document.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]');
    const focusable = dialog
      ? Array.from(dialog.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'))
        .filter((element) => !element.hasAttribute('hidden') && element.getAttribute('aria-hidden') !== 'true')
      : [];
    if (focusable.length === 0) {
      event.preventDefault();
      return;
    }
    const currentIndex = focusable.indexOf(document.activeElement as HTMLElement);
    const nextIndex = event.shiftKey
      ? (currentIndex <= 0 ? focusable.length - 1 : currentIndex - 1)
      : (currentIndex === focusable.length - 1 ? 0 : currentIndex + 1);
    event.preventDefault();
    focusable[nextIndex].focus();
  }

  startEdit(episode: Episode): void {
    this.activeTab = 'episodes';
    const editor = this.episodesEditorState;
    this.clearTrailerCandidateReview(editor);
    this.clearYoutubeTrailerJobPolling(editor);
    this.clearHashtagLookup(editor);
    editor.editingEpisodeId = episode.episodeId;
    editor.formModel = {
      episodeId: episode.episodeId,
      title: episode.title,
      hashtags: this.getPersistedYoutubeHashtags(episode).join(' '),
      instagramCaptionMentions: [...(episode.instagramCaptionMentions ?? [])],
      instagramHashtags: this.normalizeInstagramHashtags(episode.instagramHashtags ?? []),
      summary: episode.summary,
      pubDate: this.toDateTimeLocalValue(episode.pubDate),
      duration: episode.duration,
      explicit: episode.explicit,
      bytes: episode.bytes,
      episodeNumber: episode.episodeNumber ?? episode.episodeId,
      episodeType: episode.episodeType ?? 'Nenhum',
      authors: [...(episode.authors ?? [])],
      guests: this.parseStructuredEntries(episode.guests ?? []),
      tags: [...(episode.tags ?? ['podcast', 'rpg', 'dragaocareca', 'humor'])],
      citations: this.parseStructuredEntries(episode.citations ?? []),
      youtube: episode.youtube,
      spotifyId: episode.spotifyId,
      musicCredits: this.parseStructuredEntries(episode.musicCredits ?? []),
      coverCredits: [...(episode.coverCredits ?? [])],
      fileName: episode.fileName,
      coverFileName: episode.coverFileName,
      coverLowFileName: episode.coverLowFileName,
      trailerFileName: episode.trailerFileName,
      trailerVideoFileName: episode.trailerVideoFileName,
      episodeVideoFileName: episode.episodeVideoFileName,
      episodeVideoBytes: episode.episodeVideoBytes,
      episodeVideoStaged: false,
      episodeVideoPendingFileName: '',
      episodeVideoPendingBytes: null,
      transcriptFileName: episode.transcriptFileName,
      transcriptStatus: episode.transcriptStatus,
      transcriptUpdatedAt: episode.transcriptUpdatedAt,
      transcriptStartedAt: episode.transcriptStartedAt,
      transcriptError: episode.transcriptError,
      transcriptProgress: episode.transcriptProgress ?? (episode.transcriptStatus === 'done' ? 100 : null),
      summaryStatus: episode.summaryStatus ?? 'idle',
      summaryUpdatedAt: episode.summaryUpdatedAt ?? '',
      summaryStartedAt: episode.summaryStartedAt ?? null,
      summaryError: episode.summaryError ?? '',
      summaryProgress: episode.summaryProgress ?? null,
      suggestedTags: (episode as Episode & { suggestedTags?: SuggestedTagsSnapshot }).suggestedTags,
      summaryManuallyEdited: false,
    };
    editor.instagramHashtagsManuallyEdited = (episode.instagramHashtags ?? []).length > 0;
    if (editor.formModel.suggestedTags?.status === 'done') {
      this.seedInstagramHashtags(editor, [
        ...(editor.formModel.suggestedTags.candidates ?? []).map((candidate) => candidate.displayTag),
        ...editor.formModel.suggestedTags.suggestions.map((suggestion) => suggestion.displayTag),
      ]);
    }
    editor.selectedMembers = [...(episode.authors ?? [])];
    editor.formModel.episodeNumber = episode.episodeNumber ?? episode.episodeId;
    this.restoreFormDraft(editor, episode.episodeId);
    this.setTrailerVideoState(editor, {
      priorFinalFileName: episode.trailerVideoFileName ?? '',
      status: episode.trailerVideoFileName ? 'finalized' : 'selected',
      episodeId: episode.episodeId,
    });
    this.restoreEpisodeGenerationPolling(episode.episodeId, editor);
    this.restoreCurrentYoutubeTrailerJob(editor);
    this.loadCurrentTrailerCandidate(editor);
  }

  private restoreEpisodeGenerationPolling(episodeId: number, editor: EpisodeEditorState): void {
    this.clearEpisodeGenerationPolling();

    const transcriptPending = editor.formModel.transcriptStatus === 'pending'
      || editor.formModel.transcriptStatus === 'processing';
    if (transcriptPending) {
      this.transcriptionTerminalFailures.delete(episodeId);
      this.syncTranscriptionStatusPolling(episodeId, editor);
      return;
    }

    const summaryPending = editor.formModel.summaryStatus === 'pending'
      || editor.formModel.summaryStatus === 'processing';
    const suggestedTagsPending = editor.formModel.suggestedTags?.status === 'pending'
      || editor.formModel.suggestedTags?.status === 'processing';
    if (summaryPending || suggestedTagsPending) {
      this.syncSummaryStatusPolling(episodeId, editor);
    }
  }

  getYoutubeTrailerJob(editor: EpisodeEditorState): YoutubeTrailerJobSnapshot | null {
    return this.getYoutubeTrailerJobState(editor).snapshot;
  }

  getTrailerCandidate(editor: EpisodeEditorState): TrailerCandidateReviewStatus | null {
    return this.getTrailerCandidateReviewState(editor).candidate;
  }

  canDecideTrailerCandidate(editor: EpisodeEditorState): boolean {
    const candidate = this.getTrailerCandidate(editor);
    const state = this.getTrailerCandidateReviewState(editor);
    return Boolean(candidate?.isCurrent && candidate.status === 'ready' && candidate.outputValid
      && !state.transcriptDirty && !state.decisionLoading && !state.decisionMade && !state.generationInFlight && !this.isSaveTransactionInFlight(editor));
  }

  decideTrailerCandidate(editor: EpisodeEditorState, decision: 'approve' | 'reject'): void {
    const candidate = this.getTrailerCandidate(editor);
    const state = this.getTrailerCandidateReviewState(editor);
    if (!candidate || !this.canDecideTrailerCandidate(editor)) return;
    const confirmation = decision === 'approve'
      ? 'Approve this exact candidate? It will replace the local trailer only. Upload to YouTube remains a separate private action; Save Episode creates the final promotion.'
      : 'Reject this candidate? It will not replace the current trailer or be sent to any destination.';
    if (!window.confirm(confirmation)) return;

    state.decisionLoading = true;
    state.decisionError = '';
    state.decisionMessage = '';
    state.replacementError = '';
    const generation = state.generation;
    this.apiService.decideTrailerCandidate(candidate.episodeId, candidate.candidateId, decision, candidate.version, candidate.sourceFingerprint).subscribe({
      next: (result) => {
        if (!this.isActiveTrailerCandidateRequest(editor, candidate.episodeId, generation)
          || result.candidateId !== candidate.candidateId
          || result.version !== candidate.version
          || result.sourceFingerprint !== candidate.sourceFingerprint) return;
        state.decisionLoading = false;
        state.decisionMade = true;
        if (result.status === 'conflict') {
          state.candidate = { ...candidate, isCurrent: false, status: 'stale' };
          state.decisionError = 'This candidate changed or is no longer eligible. Refresh its status before deciding.';
          return;
        }
        if (decision === 'reject') {
          state.candidate = { ...candidate, isCurrent: false, status: 'superseded' };
          state.decisionMessage = 'Candidate rejected. The current trailer was not replaced.';
          return;
        }
        state.decisionMessage = 'Candidate approved and replaced locally. Upload to YouTube remains a separate private action; Save Episode creates the final promotion.';
      },
      error: () => {
        if (!this.isActiveTrailerCandidateRequest(editor, candidate.episodeId, generation)) return;
        state.decisionLoading = false;
        state.decisionError = 'The decision was not confirmed. Refresh the candidate status and try again.';
      },
    });
  }

  getTrailerDecisionLoading(editor: EpisodeEditorState): boolean {
    return this.getTrailerCandidateReviewState(editor).decisionLoading;
  }

  getTrailerDecisionMessage(editor: EpisodeEditorState): string {
    return this.getTrailerCandidateReviewState(editor).decisionMessage;
  }

  getTrailerDecisionError(editor: EpisodeEditorState): string {
    return this.getTrailerCandidateReviewState(editor).decisionError;
  }

  getTrailerReplacementStatus(editor: EpisodeEditorState): TrailerReplacementStatus | null {
    return this.getTrailerCandidateReviewState(editor).replacementStatus;
  }

  getTrailerReplacementLoading(editor: EpisodeEditorState): boolean {
    return this.getTrailerCandidateReviewState(editor).replacementLoading;
  }

  getTrailerReplacementError(editor: EpisodeEditorState): string {
    return this.getTrailerCandidateReviewState(editor).replacementError;
  }

  getMetaReplacementEntries(editor: EpisodeEditorState): Array<{ key: 'instagram_reel' | 'facebook_native_video'; label: string; status: NonNullable<TrailerReplacementStatus['destinations']['instagram_reel']> }> {
    const destinations = this.getTrailerReplacementStatus(editor)?.destinations;
    return (['instagram_reel', 'facebook_native_video'] as const).flatMap((key) => destinations?.[key]
      ? [{ key, label: key === 'instagram_reel' ? 'Instagram Reel' : 'Facebook video', status: destinations[key]! }]
      : []);
  }

  getTrailerReplacementSummary(editor: EpisodeEditorState): string {
    const status = this.getTrailerReplacementStatus(editor);
    if (!status) return 'Replacement status is not available; completion is unconfirmed.';
    if (status.replacementComplete) return 'Trailer replacement is confirmed complete across all configured destinations.';
    switch (status.status) {
      case 'waiting_for_operator_retirement': return 'Successors are live, but a linked Meta predecessor still needs manual retirement confirmation.';
      case 'waiting_for_youtube_action': return 'Waiting for the separate Upload to YouTube action.';
      case 'waiting_for_youtube_public_success': return 'Waiting for YouTube public-success confirmation.';
      case 'waiting_for_youtube_retirement': return 'YouTube predecessor retirement is not confirmed.';
      case 'waiting_for_telegram': return 'Telegram trailer/access replacement is still pending or unconfirmed.';
      case 'waiting_for_successor': return 'One or more configured destinations have not confirmed the replacement yet.';
      default: return 'Destination replacement remains incomplete.';
    }
  }

  getTelegramReplacementLabel(editor: EpisodeEditorState): string {
    const telegram = this.getTrailerReplacementStatus(editor)?.telegram;
    if (!telegram?.configured || telegram.status === 'not_applicable') return 'Telegram replacement: not configured for this workflow.';
    if (telegram.status === 'complete' || telegram.status === 'replayed') return 'Telegram trailer and advance-access posts replaced in place.';
    if (telegram.status === 'in_progress') return 'Telegram is replacing the existing trailer and advance-access posts in place.';
    if (telegram.status === 'temporary_failure' || telegram.status === 'unknown' || telegram.status === 'permanent_failure') return `Telegram replacement: ${telegram.status.replaceAll('_', ' ')}; completion is unconfirmed.`;
    return 'Telegram trailer and advance-access replacement is pending.';
  }

  canConfirmTrailerPredecessorRetirement(editor: EpisodeEditorState, destination: 'instagram_reel' | 'facebook_native_video'): boolean {
    const item = this.getTrailerReplacementStatus(editor)?.destinations[destination];
    return Boolean(item?.predecessor && item.retirementStatus === 'manual_retirement_required'
      && !this.getTrailerCandidateReviewState(editor).retirementLoading);
  }

  isTrailerPredecessorRetirementLoading(editor: EpisodeEditorState, destination: 'instagram_reel' | 'facebook_native_video'): boolean {
    return this.getTrailerCandidateReviewState(editor).retirementLoading === destination;
  }

  refreshTrailerReplacementStatus(editor: EpisodeEditorState): void {
    const state = this.getTrailerCandidateReviewState(editor);
    if (state.replacementStatus) {
      state.replacementPollCount = 0;
      this.loadTrailerReplacementStatus(editor, state.replacementStatus.episodeId, state.replacementStatus.sourceRevision, state.generation);
    }
  }

  confirmTrailerPredecessorRetirement(editor: EpisodeEditorState, destination: 'instagram_reel' | 'facebook_native_video'): void {
    const state = this.getTrailerCandidateReviewState(editor);
    const replacement = state.replacementStatus;
    const item = replacement?.destinations[destination];
    if (!replacement || !item?.predecessor || item.retirementStatus !== 'manual_retirement_required' || state.retirementLoading) return;
    if (!window.confirm(`Confirm only after you remove the linked old post in Meta. This confirmation applies to predecessor ${item.predecessor.remoteId} for revision ${replacement.sourceRevision}.`)) return;
    state.retirementLoading = destination;
    state.replacementError = '';
    this.apiService.confirmTrailerPredecessorRetirement(replacement.episodeId, replacement.sourceRevision, destination, item.predecessor.remoteId).subscribe({
      next: (response) => {
        if (state.replacementStatus?.sourceRevision !== response.sourceRevision
          || response.destination !== destination
          || response.predecessor?.remoteId !== item.predecessor?.remoteId) return;
        state.retirementLoading = null;
        this.loadTrailerReplacementStatus(editor, replacement.episodeId, replacement.sourceRevision, state.generation);
      },
      error: () => {
        state.retirementLoading = null;
        state.replacementError = 'Meta retirement confirmation was not accepted. The exact predecessor remains incomplete.';
      },
    });
  }

  private loadTrailerReplacementStatus(editor: EpisodeEditorState, episodeId: number, sourceRevision: string, generation: number, polling = false): void {
    const state = this.getTrailerCandidateReviewState(editor);
    if (state.replacementTimer !== null) window.clearTimeout(state.replacementTimer);
    state.replacementTimer = null;
    state.replacementSubscription?.unsubscribe();
    state.replacementSubscription = null;
    if (!polling) state.replacementPollCount = 0;
    state.replacementLoading = true;
    state.replacementError = '';
    state.replacementSubscription = this.apiService.getTrailerReplacementStatus(episodeId, sourceRevision).subscribe({
      next: (status) => {
        if (!this.isActiveTrailerCandidateRequest(editor, episodeId, generation) || status.episodeId !== episodeId || status.sourceRevision !== sourceRevision) return;
        state.replacementLoading = false;
        state.replacementSubscription = null;
        state.replacementStatus = status;
        if (!status.replacementComplete && state.replacementPollCount < 20) {
          state.replacementTimer = window.setTimeout(() => {
            state.replacementTimer = null;
            state.replacementPollCount += 1;
            this.loadTrailerReplacementStatus(editor, episodeId, sourceRevision, generation, true);
          }, 5000);
        }
      },
      error: () => {
        if (!this.isActiveTrailerCandidateRequest(editor, episodeId, generation)) return;
        state.replacementLoading = false;
        state.replacementSubscription = null;
        state.replacementError = 'Replacement status could not be loaded. Its completion remains unconfirmed.';
      },
    });
  }

  getTrailerTranscript(editor: EpisodeEditorState): string {
    return this.getTrailerCandidateReviewState(editor).transcriptText;
  }

  private normalizeTrailerTranscriptText(value: string): string {
    return value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .join('\n');
  }

  onTrailerTranscriptChange(editor: EpisodeEditorState, value: string): void {
    const state = this.getTrailerCandidateReviewState(editor);
    state.transcriptText = value;
    state.transcriptDirty = true;
    state.transcriptEditVersion += 1;
    state.includeTimedCaptions = Boolean(this.normalizeTrailerTranscriptText(value));
    state.captionEligible = state.includeTimedCaptions;
    state.captionPreferenceTouched = false;
  }

  isTimedCaptionsEligible(editor: EpisodeEditorState): boolean {
    const state = this.getTrailerCandidateReviewState(editor);
    return Boolean(!state.transcriptDirty && state.candidate && state.captionEligible);
  }

  includeTimedCaptions(editor: EpisodeEditorState): boolean {
    const state = this.getTrailerCandidateReviewState(editor);
    return state.includeTimedCaptions && this.isTimedCaptionsEligible(editor);
  }

  setIncludeTimedCaptions(editor: EpisodeEditorState, include: boolean): void {
    const state = this.getTrailerCandidateReviewState(editor);
    if (!this.isTimedCaptionsEligible(editor) || state.generationInFlight) return;
    state.includeTimedCaptions = include;
    state.captionPreferenceTouched = true;
  }

  getTrailerCaptionStatusLabel(editor: EpisodeEditorState, candidate: TrailerCandidateReviewStatus): string {
    if (this.hasTrailerTranscriptChanged(editor)) {
      return 'Transcript changed since this candidate was generated. Generate again to refresh the preview.';
    }
    switch (candidate.captionStatus) {
      case 'checking': return 'Checking caption availability…';
      case 'eligible': return 'Timed captions are available for this trailer.';
      case 'aligning':
      case 'rendering': return 'Generating trailer with timed captions…';
      case 'included': return 'Timed captions included in this trailer preview.';
      case 'unavailable': return this.isTrailerCaptionFailure(candidate) ? 'Timed captions could not be generated. The waveform-only trailer preview remains available.' : 'Timed captions are unavailable for this trailer. You can still generate and preview the waveform-only version.';
      case 'waveform_only':
        return candidate.captionReasonCode === 'captions_disabled'
          ? 'Waveform-only trailer. Captions are not included.'
          : ['transcription_unavailable', 'transcript_unavailable'].includes(candidate.captionReasonCode ?? '')
            ? 'Trailer transcript could not be processed. The waveform-only preview remains available; retry generation when ready.'
          : this.isTrailerCaptionFailure(candidate)
            ? 'Timed captions could not be generated. The waveform-only trailer preview remains available.'
            : 'Timed captions are unavailable for this trailer. You can still generate and preview the waveform-only version.';
      default: return 'Timed captions are unavailable for this trailer. You can still generate and preview the waveform-only version.';
    }
  }

  getTrailerCaptionHelper(editor: EpisodeEditorState, candidate: TrailerCandidateReviewStatus): string {
    if (this.hasTrailerTranscriptChanged(editor)) return '';
    if (['eligible', 'included'].includes(candidate.captionStatus)) return 'Turn this off to generate a waveform-only trailer.';
    if (!this.getTrailerTranscript(editor).trim()) return 'Add or edit the trailer transcript to include timed captions. Captions remain optional.';
    return '';
  }

  hasTrailerTranscriptChanged(editor: EpisodeEditorState): boolean {
    return this.getTrailerCandidateReviewState(editor).transcriptDirty;
  }

  private isTrailerCaptionFailure(candidate: TrailerCandidateReviewStatus): boolean {
    return [
      'alignment_failed', 'alignment_provenance_stale', 'alignment_coverage_insufficient',
      'alignment_timing_invalid', 'quality_below_calibration', 'caption_render_failed',
      'transcription_unavailable', 'transcript_unavailable', 'capacity_unavailable',
      'quality_calibration_unavailable', 'model_unavailable', 'aligner_unavailable',
    ].includes(candidate.captionReasonCode ?? '');
  }

  getTrailerTranscriptStatusLabel(candidate: TrailerCandidateReviewStatus): string {
    switch (candidate.transcriptStatus) {
      case 'pending': return 'Trailer transcript queued';
      case 'processing': return `Transcribing trailer audio… ${candidate.transcriptProgress}%`;
      case 'done': return 'Trailer transcript ready to edit';
      case 'error': return candidate.transcriptErrorMessage || 'Trailer transcription failed; you can edit the transcript or generate a waveform-only trailer.';
      default: return 'Waiting for trailer audio and cover';
    }
  }

  canGenerateTrailer(editor: EpisodeEditorState): boolean {
    const state = this.getTrailerCandidateReviewState(editor);
    const candidate = state.candidate;
    return Boolean(candidate?.isCurrent && candidate.sourceFingerprint)
      && !state.loading && !state.generationInFlight
      && !this.isSaveTransactionInFlight(editor);
  }

  isTrailerCandidateGenerationInFlight(editor: EpisodeEditorState): boolean {
    return this.getTrailerCandidateReviewState(editor).generationInFlight;
  }

  generateTrailer(editor: EpisodeEditorState): void {
    const state = this.getTrailerCandidateReviewState(editor);
    const candidate = state.candidate;
    const episodeId = editor.formModel.episodeId;
    if (!this.canGenerateTrailer(editor) || !candidate || !episodeId) return;
    const generation = state.generation;
    const sourceFingerprint = candidate.sourceFingerprint;
    const transcriptText = state.transcriptText;
    const transcriptEditVersion = state.transcriptEditVersion;
    const captionsEligibleAtRequest = this.isTimedCaptionsEligible(editor);
    const includeTimedCaptions = captionsEligibleAtRequest ? state.includeTimedCaptions : undefined;
    if (state.timer !== null) window.clearTimeout(state.timer);
    state.timer = null;
    state.subscription?.unsubscribe();
    state.subscription = null;
    state.generationInFlight = true;
    state.error = '';
    state.subscription = this.apiService.generateTrailerCandidate(episodeId, transcriptText, sourceFingerprint, includeTimedCaptions).subscribe({
      next: (created) => {
        if (!this.isActiveTrailerCandidateRequest(editor, episodeId, generation)
          || created.sourceFingerprint !== sourceFingerprint) return;
        state.subscription = null;
        state.generationInFlight = false;
        if (state.transcriptEditVersion !== transcriptEditVersion) return;
        state.candidate = created;
        state.sourceFingerprint = created.sourceFingerprint;
        state.transcriptText = typeof created.transcriptText === 'string'
          ? this.normalizeTrailerTranscriptText(created.transcriptText)
          : this.normalizeTrailerTranscriptText(transcriptText);
        state.transcriptDirty = false;
        this.syncTrailerCaptionPreference(state, created);
        if (includeTimedCaptions === false && captionsEligibleAtRequest) {
          state.captionEligible = true;
          state.includeTimedCaptions = false;
          state.captionPreferenceTouched = true;
        }
        this.syncTrailerCandidatePreview(editor, created, generation);
        this.scheduleTrailerCandidatePoll(editor, created, generation);
      },
      error: () => {
        if (!this.isActiveTrailerCandidateRequest(editor, episodeId, generation)) return;
        state.subscription = null;
        state.generationInFlight = false;
        state.error = 'Trailer generation could not be queued. Refresh the current trailer inputs and try again.';
      },
    });
  }

  canRetryTrailerGeneration(editor: EpisodeEditorState): boolean {
    const candidate = this.getTrailerCandidate(editor);
    return Boolean(candidate?.isCurrent && candidate.status === 'retryable' && !this.getTrailerCandidateReviewState(editor).generationInFlight);
  }

  getTrailerVideoGenerationLabel(editor: EpisodeEditorState): string {
    return this.getTrailerCandidateReviewState(editor).generationInFlight ? 'Generating trailer…' : 'Generate trailer';
  }

  retryTrailerGeneration(editor: EpisodeEditorState): void {
    const state = this.getTrailerCandidateReviewState(editor);
    const candidate = state.candidate;
    if (!this.canRetryTrailerGeneration(editor) || !candidate) return;
    const generation = state.generation;
    if (state.timer !== null) window.clearTimeout(state.timer);
    state.timer = null;
    state.subscription?.unsubscribe();
    state.subscription = null;
    state.generationInFlight = true;
    state.error = '';
    state.subscription = this.apiService.retryTrailerCandidate(candidate.episodeId, candidate.candidateId, candidate.sourceFingerprint).subscribe({
      next: (retried) => {
        if (!this.isActiveTrailerCandidateRequest(editor, candidate.episodeId, generation)
          || retried.candidateId !== candidate.candidateId || retried.sourceFingerprint !== candidate.sourceFingerprint) return;
        state.subscription = null;
        state.generationInFlight = false;
        state.candidate = retried;
        this.scheduleTrailerCandidatePoll(editor, retried, generation);
      },
      error: () => {
        if (!this.isActiveTrailerCandidateRequest(editor, candidate.episodeId, generation)) return;
        state.subscription = null;
        state.generationInFlight = false;
        state.error = 'Trailer generation retry was rejected. Refresh the candidate status and try again.';
      },
    });
  }

  isTrailerCandidateLoading(editor: EpisodeEditorState): boolean {
    return this.getTrailerCandidateReviewState(editor).loading;
  }

  getTrailerCandidateError(editor: EpisodeEditorState): string {
    return this.getTrailerCandidateReviewState(editor).error;
  }

  getTrailerCandidatePreviewUrl(editor: EpisodeEditorState): string | null {
    const state = this.getTrailerCandidateReviewState(editor);
    const candidate = state.candidate;
    return candidate?.isCurrent && candidate.status === 'ready' && candidate.outputValid
      && state.previewCandidateId === candidate.candidateId
      && state.previewSourceFingerprint === candidate.sourceFingerprint
      ? state.previewUrl
      : null;
  }

  isTrailerCandidatePreviewLoading(editor: EpisodeEditorState): boolean {
    return this.getTrailerCandidateReviewState(editor).previewLoading;
  }

  getTrailerCandidatePreviewError(editor: EpisodeEditorState): string {
    return this.getTrailerCandidateReviewState(editor).previewError;
  }

  getTrailerCandidateStatusLabel(candidate: TrailerCandidateReviewStatus): string {
    if (!candidate.isCurrent) return 'This trailer candidate is out of date';
    switch (candidate.status) {
      case 'pending': return 'Trailer queued for generation';
      case 'processing': return `Generating trailer… ${candidate.progress}%`;
      case 'waiting_capacity': return 'Waiting for available trailer-generation capacity';
      case 'retryable': return 'Trailer generation needs attention';
      case 'ready': return candidate.outputValid ? 'Trailer preview is ready' : 'Trailer output is unavailable';
      case 'stale': return 'Trailer source changed; generate a new version';
      case 'superseded': return 'A newer trailer version replaced this candidate';
    }
  }

  formatTrailerCandidateDuration(durationSeconds: number | null): string {
    if (durationSeconds === null || !Number.isFinite(durationSeconds) || durationSeconds < 0) return 'Unknown';
    const totalSeconds = Math.round(durationSeconds);
    const minutes = Math.floor(totalSeconds / 60);
    return `${minutes}:${String(totalSeconds % 60).padStart(2, '0')}`;
  }

  private getTrailerCandidateReviewState(editor: EpisodeEditorState): TrailerCandidateReviewState {
    let state = this.trailerCandidateReviewStates.get(editor);
    if (!state) {
      state = {
        candidate: null,
        transcriptText: '',
        transcriptDirty: false,
        transcriptEditVersion: 0,
        includeTimedCaptions: false,
        captionEligible: false,
        captionPreferenceTouched: false,
        generationInFlight: false,
        episodeId: null,
        generation: 0,
        sourceFingerprint: null,
        loading: false,
        error: '',
        timer: null,
        subscription: null,
        previewUrl: null,
        previewCandidateId: null,
        previewSourceFingerprint: null,
        previewExpiresAt: null,
        previewLoading: false,
        previewError: '',
        previewExpiryTimer: null,
        previewSubscription: null,
        decisionLoading: false,
        decisionMessage: '',
        decisionError: '',
        decisionMade: false,
        replacementStatus: null,
        replacementLoading: false,
        replacementError: '',
        retirementLoading: null,
        replacementTimer: null,
        replacementSubscription: null,
        replacementPollCount: 0,
      };
      this.trailerCandidateReviewStates.set(editor, state);
    }
    return state;
  }

  private clearTrailerCandidateReview(editor: EpisodeEditorState): void {
    const generation = (this.trailerCandidateReviewGenerations.get(editor) ?? 0) + 1;
    this.trailerCandidateReviewGenerations.set(editor, generation);
    const state = this.getTrailerCandidateReviewState(editor);
    if (state.timer !== null) window.clearTimeout(state.timer);
    state.subscription?.unsubscribe();
    if (state.replacementTimer !== null) window.clearTimeout(state.replacementTimer);
    state.replacementTimer = null;
    state.replacementSubscription?.unsubscribe();
    state.replacementSubscription = null;
    this.clearTrailerCandidatePreview(state);
    Object.assign(state, {
      candidate: null,
      transcriptText: '',
      transcriptDirty: false,
      transcriptEditVersion: state.transcriptEditVersion + 1,
      includeTimedCaptions: false,
      captionEligible: false,
      captionPreferenceTouched: false,
      generationInFlight: false,
      episodeId: null,
      generation,
      sourceFingerprint: null,
      loading: false,
      error: '',
      timer: null,
      subscription: null,
      decisionLoading: false,
      decisionMessage: '',
      decisionError: '',
      decisionMade: false,
      replacementStatus: null,
      replacementLoading: false,
      replacementError: '',
      retirementLoading: null,
      replacementTimer: null,
      replacementSubscription: null,
      replacementPollCount: 0,
    });
  }

  private clearTrailerCandidatePreview(state: TrailerCandidateReviewState): void {
    if (state.previewExpiryTimer !== null) window.clearTimeout(state.previewExpiryTimer);
    state.previewSubscription?.unsubscribe();
    Object.assign(state, {
      previewUrl: null,
      previewCandidateId: null,
      previewSourceFingerprint: null,
      previewExpiresAt: null,
      previewLoading: false,
      previewError: '',
      previewExpiryTimer: null,
      previewSubscription: null,
    });
  }

  private loadCurrentTrailerCandidate(editor: EpisodeEditorState): void {
    const episodeId = editor.formModel.episodeId;
    if (!this.apiService.getCurrentTrailerCandidate
      || !Number.isInteger(episodeId) || (episodeId ?? 0) <= 0 || !this.isTrailerCandidateEditorActive(editor, episodeId!)) return;
    const state = this.getTrailerCandidateReviewState(editor);
    if (state.replacementTimer !== null) window.clearTimeout(state.replacementTimer);
    state.replacementTimer = null;
    state.replacementSubscription?.unsubscribe();
    state.replacementSubscription = null;
    this.clearTrailerCandidatePreview(state);
    const generation = (this.trailerCandidateReviewGenerations.get(editor) ?? 0) + 1;
    this.trailerCandidateReviewGenerations.set(editor, generation);
    Object.assign(state, { candidate: null, episodeId, generation, sourceFingerprint: null, loading: true, error: '', timer: null, subscription: null, generationInFlight: false, decisionLoading: false, decisionMessage: '', decisionError: '', decisionMade: false, replacementStatus: null, replacementLoading: false, replacementError: '', retirementLoading: null, replacementPollCount: 0, includeTimedCaptions: false, captionEligible: false, captionPreferenceTouched: false });
    state.subscription = this.apiService.getCurrentTrailerCandidate(episodeId).subscribe({
      next: (candidate) => {
        if (!this.isActiveTrailerCandidateRequest(editor, episodeId, generation)) return;
        state.subscription = null;
        state.loading = false;
        state.candidate = candidate;
        state.sourceFingerprint = candidate.sourceFingerprint;
        if (!state.transcriptDirty && typeof candidate.transcriptText === 'string') {
          state.transcriptText = this.normalizeTrailerTranscriptText(candidate.transcriptText);
        }
        this.syncTrailerCaptionPreference(state, candidate);
        this.syncTrailerCandidatePreview(editor, candidate, generation);
        this.scheduleTrailerCandidatePoll(editor, candidate, generation);
      },
      error: (error) => {
        if (!this.isActiveTrailerCandidateRequest(editor, episodeId, generation)) return;
        state.subscription = null;
        state.loading = false;
        if (error?.status === 404) {
          state.candidate = null;
          state.error = '';
        } else {
          state.error = 'Trailer review status could not be loaded. Reopen the episode to try again.';
        }
      },
    });
  }

  private isActiveTrailerCandidateRequest(editor: EpisodeEditorState, episodeId: number, generation: number): boolean {
    const state = this.getTrailerCandidateReviewState(editor);
    return this.isTrailerCandidateEditorActive(editor, episodeId)
      && editor.formModel.episodeId === episodeId
      && state.episodeId === episodeId
      && state.generation === generation
      && this.trailerCandidateReviewGenerations.get(editor) === generation;
  }

  private isTrailerCandidateEditorActive(editor: EpisodeEditorState, episodeId: number): boolean {
    return (editor === this.addEditorState && editor.editingEpisodeId === null)
      || (editor === this.episodesEditorState && editor.editingEpisodeId === episodeId);
  }

  private scheduleTrailerCandidatePoll(editor: EpisodeEditorState, candidate: TrailerCandidateReviewStatus, generation: number): void {
    const state = this.getTrailerCandidateReviewState(editor);
    if (!candidate.isCurrent || !['pending', 'processing', 'waiting_capacity'].includes(candidate.status)) return;
    state.timer = window.setTimeout(() => {
      state.timer = null;
      if (!this.isActiveTrailerCandidateRequest(editor, candidate.episodeId, generation)
        || state.candidate?.candidateId !== candidate.candidateId
        || state.sourceFingerprint !== candidate.sourceFingerprint) return;
      state.subscription = this.apiService.getTrailerCandidate(candidate.episodeId, candidate.candidateId).subscribe({
        next: (updated) => {
          if (!this.isActiveTrailerCandidateRequest(editor, candidate.episodeId, generation)
            || updated.candidateId !== candidate.candidateId
            || updated.sourceFingerprint !== candidate.sourceFingerprint) return;
          state.subscription = null;
          state.candidate = updated;
          if (!state.transcriptDirty && typeof updated.transcriptText === 'string') {
            state.transcriptText = this.normalizeTrailerTranscriptText(updated.transcriptText);
          }
          this.syncTrailerCaptionPreference(state, updated);
          this.syncTrailerCandidatePreview(editor, updated, generation);
          this.scheduleTrailerCandidatePoll(editor, updated, generation);
        },
        error: () => {
          if (!this.isActiveTrailerCandidateRequest(editor, candidate.episodeId, generation)) return;
          state.subscription = null;
          state.error = 'Trailer review status could not be refreshed. Reopen the episode to retry.';
        },
      });
    }, 2500);
  }

  private syncTrailerCandidatePreview(editor: EpisodeEditorState, candidate: TrailerCandidateReviewStatus, generation: number): void {
    const state = this.getTrailerCandidateReviewState(editor);
    if (!candidate.isCurrent || candidate.status !== 'ready' || !candidate.outputValid) {
      this.clearTrailerCandidatePreview(state);
      return;
    }
    if (state.previewCandidateId === candidate.candidateId
      && state.previewSourceFingerprint === candidate.sourceFingerprint
      && state.previewUrl
      && state.previewExpiresAt !== null
      && state.previewExpiresAt > Date.now()) return;
    if (state.previewLoading
      && state.previewCandidateId === candidate.candidateId
      && state.previewSourceFingerprint === candidate.sourceFingerprint) return;

    this.clearTrailerCandidatePreview(state);
    state.previewCandidateId = candidate.candidateId;
    state.previewSourceFingerprint = candidate.sourceFingerprint;
    state.previewLoading = true;
    const request = this.apiService.createTrailerCandidatePreviewGrant(candidate.episodeId, candidate.candidateId).subscribe({
      next: (grant) => {
        if (!this.isActiveTrailerCandidateRequest(editor, candidate.episodeId, generation)
          || state.candidate?.candidateId !== candidate.candidateId
          || state.candidate.sourceFingerprint !== candidate.sourceFingerprint
          || !state.candidate.isCurrent || state.candidate.status !== 'ready' || !state.candidate.outputValid) return;
        state.previewSubscription = null;
        state.previewLoading = false;
        const previewUrl = this.validateTrailerCandidatePreviewGrant(grant, candidate);
        if (!previewUrl) {
          state.previewError = 'The private trailer preview could not be opened. Refresh the episode to try again.';
          return;
        }
        const expiresAt = Date.parse(grant.expiresAt);
        state.previewUrl = previewUrl;
        state.previewExpiresAt = expiresAt;
        const refreshIn = Math.max(1000, expiresAt - Date.now() - 15000);
        state.previewExpiryTimer = window.setTimeout(() => {
          if (!this.isActiveTrailerCandidateRequest(editor, candidate.episodeId, generation)
            || state.candidate?.candidateId !== candidate.candidateId
            || state.candidate?.sourceFingerprint !== candidate.sourceFingerprint) return;
          state.previewUrl = null;
          state.previewExpiresAt = null;
          state.previewExpiryTimer = null;
          const currentCandidate = state.candidate;
          if (currentCandidate) this.syncTrailerCandidatePreview(editor, currentCandidate, generation);
        }, refreshIn);
      },
      error: () => {
        if (!this.isActiveTrailerCandidateRequest(editor, candidate.episodeId, generation)
          || state.candidate?.candidateId !== candidate.candidateId
          || state.candidate.sourceFingerprint !== candidate.sourceFingerprint) return;
        state.previewSubscription = null;
        state.previewLoading = false;
        state.previewError = 'The private trailer preview could not be opened. Refresh the episode to try again.';
      },
    });
    state.previewSubscription = request.closed ? null : request;
  }

  private syncTrailerCaptionPreference(state: TrailerCandidateReviewState, candidate: TrailerCandidateReviewStatus): void {
    const transcriptAvailable = candidate.transcriptStatus === 'done'
      && Boolean(this.normalizeTrailerTranscriptText(state.transcriptText));
    state.captionEligible = transcriptAvailable;
    if (state.captionPreferenceTouched) return;
    // Captions are the normal generation path whenever a transcript exists.
    // An explicit opt-out remains respected for the active editor session, but
    // a prior waveform-only candidate must not permanently disable regeneration.
    state.includeTimedCaptions = transcriptAvailable;
  }

  private validateTrailerCandidatePreviewGrant(grant: TrailerCandidatePreviewGrant, candidate: TrailerCandidateReviewStatus): string | null {
    if (grant.episodeId !== candidate.episodeId || grant.candidateId !== candidate.candidateId
      || typeof grant.previewUrl !== 'string' || !grant.previewUrl
      || !Number.isFinite(Date.parse(grant.expiresAt)) || Date.parse(grant.expiresAt) <= Date.now()) return null;
    try {
      const apiBase = new URL(environment.apiBaseUrl);
      const preview = new URL(grant.previewUrl, apiBase);
      const expectedPath = `/v1/episodes/${candidate.episodeId}/trailer-candidates/${encodeURIComponent(candidate.candidateId)}/preview`;
      const grants = preview.searchParams.getAll('grant');
      if (preview.origin !== apiBase.origin || preview.pathname !== expectedPath
        || grants.length !== 1 || !/^[A-Za-z0-9_-]{43}$/u.test(grants[0])
        || Array.from(preview.searchParams.keys()).some((key) => key !== 'grant')) return null;
      return preview.toString();
    } catch {
      return null;
    }
  }

  private invalidateTrailerCandidateForSourceChange(editor: EpisodeEditorState): void {
    const state = this.getTrailerCandidateReviewState(editor);
    this.clearTrailerCandidatePreview(state);
    if (state.timer !== null) window.clearTimeout(state.timer);
    state.subscription?.unsubscribe();
    if (state.replacementTimer !== null) window.clearTimeout(state.replacementTimer);
    state.replacementTimer = null;
    state.replacementSubscription?.unsubscribe();
    state.replacementSubscription = null;
    const generation = (this.trailerCandidateReviewGenerations.get(editor) ?? state.generation) + 1;
    this.trailerCandidateReviewGenerations.set(editor, generation);
    Object.assign(state, {
      candidate: null,
      transcriptText: '',
      transcriptDirty: false,
      transcriptEditVersion: state.transcriptEditVersion + 1,
      includeTimedCaptions: false,
      captionEligible: false,
      captionPreferenceTouched: false,
      generationInFlight: false,
      sourceFingerprint: null,
      generation,
      loading: false,
      error: '',
      timer: null,
      subscription: null,
    });
  }

  private getYoutubeSourceIdentity(editor: EpisodeEditorState): string {
    const videoState = this.getTrailerVideoState(editor);
    const candidate = this.getTrailerCandidate(editor);
    if (!videoState.file && videoState.status !== 'staged'
      && candidate?.isCurrent && candidate.status === 'ready' && candidate.outputValid
      && !this.getTrailerCandidateReviewState(editor).decisionMade) {
      return `candidate:${candidate.candidateId}`;
    }
    return editor.formModel.trailerVideoFileName?.trim()
      || (editor.trailerVideoDraftId ? `draft:${editor.trailerVideoDraftId}` : '');
  }

  canStartYoutubeTrailerJob(editor: EpisodeEditorState): boolean {
    const state = this.getYoutubeTrailerJobState(editor);
    const snapshot = state.snapshot;
    const videoState = this.getTrailerVideoState(editor);
    const candidateCanBeApproved = !videoState.file && videoState.status !== 'staged'
      && this.canDecideTrailerCandidate(editor);
    const stagedVideoIsReady = Boolean(this.getYoutubeSourceIdentity(editor))
      && ['staged', 'finalized'].includes(videoState.status);
    const youtubeJobBlocksStart = snapshot && (candidateCanBeApproved
      ? ['queued', 'claimed', 'transferring', 'processing', 'cancel_requested'].includes(snapshot.status)
      : !['failed', 'cancelled', 'obsolete'].includes(snapshot.status));
    return Number.isInteger(editor.formModel.episodeId)
      && (editor.formModel.episodeId ?? 0) > 0
      && Boolean(this.getYoutubeSourceIdentity(editor))
      && (candidateCanBeApproved || stagedVideoIsReady)
      && !this.getTrailerTitleValidationError(editor)
      && state.startInFlight === null
      && !youtubeJobBlocksStart;
  }

  getYoutubeTrailerUploadNotice(editor: EpisodeEditorState): string {
    const videoState = this.getTrailerVideoState(editor);
    if (!videoState.file && videoState.status !== 'staged' && this.canDecideTrailerCandidate(editor)) {
      return 'Generated trailer: approve and replace connected destinations, then upload privately to YouTube.';
    }
    return 'This action starts a private YouTube upload. It does not publish the video on YouTube.';
  }

  isYoutubeTrailerJobActive(editor: EpisodeEditorState): boolean {
    const status = this.getYoutubeTrailerJob(editor)?.status;
    return status === 'queued' || status === 'claimed' || status === 'transferring'
      || status === 'processing' || status === 'cancel_requested';
  }

  getYoutubeTrailerJobStatusLabel(snapshot: Pick<YoutubeTrailerJobSnapshot, 'status' | 'cancellation'> | null): string {
    if (!snapshot) {
      return '';
    }
    switch (snapshot.status) {
      case 'queued':
      case 'claimed':
        return 'Queued for private YouTube transfer';
      case 'transferring':
        return 'Uploading to YouTube (private)';
      case 'processing':
        return 'Processing on YouTube (private)';
      case 'ready':
        return 'Private-ready — not published';
      case 'failed':
        return 'YouTube transfer failed';
      case 'cancel_requested':
        return 'Cancellation requested — provider work may still finish';
      case 'cancelled':
        return snapshot.cancellation.boundary === 'provider-video-retained'
          ? 'Reconciliation required — private provider video retained'
          : 'Canceled locally';
      case 'obsolete':
        return 'Trailer replaced — old job is stale';
    }
  }

  getYoutubeTrailerJobProgress(editor: EpisodeEditorState): number | null {
    const snapshot = this.getYoutubeTrailerJob(editor);
    if (!snapshot || snapshot.status !== 'transferring') {
      return null;
    }
    const { confirmedBytes, totalBytes } = snapshot.progress;
    return Number.isFinite(confirmedBytes) && Number.isFinite(totalBytes) && totalBytes > 0
      && confirmedBytes >= 0 && confirmedBytes <= totalBytes
      ? Math.round((confirmedBytes / totalBytes) * 100)
      : null;
  }

  isYoutubeTrailerJobProgressDeterminate(editor: EpisodeEditorState): boolean {
    return this.getYoutubeTrailerJobProgress(editor) !== null;
  }

  canRetryYoutubeTrailerJob(editor: EpisodeEditorState): boolean {
    const snapshot = this.getYoutubeTrailerJob(editor);
    if (!snapshot || snapshot.status !== 'failed') {
      return false;
    }
    return snapshot.retry.nextAttemptAt === null
      || new Date(snapshot.retry.nextAttemptAt).getTime() <= Date.now();
  }

  getYoutubeTrailerJobRetryMessage(editor: EpisodeEditorState): string {
    const snapshot = this.getYoutubeTrailerJob(editor);
    if (!snapshot?.retry.nextAttemptAt) {
      return snapshot?.error.category ? `Retry category: ${snapshot.error.category}.` : '';
    }
    const nextAttempt = new Date(snapshot.retry.nextAttemptAt);
    return Number.isNaN(nextAttempt.getTime())
      ? 'Retry will be available when the provider permits it.'
      : `Retry available after ${nextAttempt.toLocaleTimeString()}.`;
  }

  getYoutubeTrailerJobErrorMessage(editor: EpisodeEditorState): string {
    return this.getYoutubeTrailerJobState(editor).error;
  }

  canCancelYoutubeTrailerJob(editor: EpisodeEditorState): boolean {
    const status = this.getYoutubeTrailerJob(editor)?.status;
    return status === 'queued' || status === 'claimed' || status === 'transferring' || status === 'processing';
  }

  getYoutubeTrailerJobPrivateWatchUrl(editor: EpisodeEditorState): string | null {
    const snapshot = this.getYoutubeTrailerJob(editor);
    return snapshot && (snapshot.status === 'ready' || snapshot.cancellation.boundary === 'provider-video-retained')
      ? snapshot.privateWatchUrl
      : null;
  }

  startYoutubeTrailerJob(editor: EpisodeEditorState): void {
    if (!this.canStartYoutubeTrailerJob(editor)) {
      return;
    }
    const state = this.getYoutubeTrailerJobState(editor);
    const episodeId = editor.formModel.episodeId;
    const sourceFileName = this.getYoutubeSourceIdentity(editor);
    if (!episodeId || !sourceFileName) {
      return;
    }
    const sourceGeneration = state.sourceGeneration;
    const startToken = Symbol(`youtube-job-start-${episodeId}`);
    state.startInFlight = startToken;
    state.sourceFileName = sourceFileName;
    state.error = '';
    const candidate = this.getTrailerCandidate(editor);
    const videoState = this.getTrailerVideoState(editor);
    const candidateReview = this.getTrailerCandidateReviewState(editor);
    if (!videoState.file && videoState.status !== 'staged' && this.canDecideTrailerCandidate(editor) && candidate) {
      candidateReview.decisionLoading = true;
      candidateReview.decisionError = '';
      candidateReview.decisionMessage = '';
      const candidateGeneration = candidateReview.generation;
      this.apiService.decideTrailerCandidate(episodeId, candidate.candidateId, 'approve', candidate.version, candidate.sourceFingerprint).subscribe({
        next: (result) => {
          if (state.startInFlight !== startToken
            || editor.formModel.episodeId !== episodeId
            || candidateReview.generation !== candidateGeneration
            || candidateReview.candidate?.candidateId !== candidate.candidateId
            || candidateReview.candidate.sourceFingerprint !== candidate.sourceFingerprint) return;
          candidateReview.decisionLoading = false;
          candidateReview.decisionMade = true;
          if (result.status === 'conflict') {
            state.startInFlight = null;
            candidateReview.candidate = { ...candidate, isCurrent: false, status: 'stale' };
            candidateReview.decisionError = 'This trailer changed before approval. Refresh the episode and generate or review the current version again.';
            state.error = candidateReview.decisionError;
            return;
          }
          candidateReview.decisionMessage = 'Trailer approved. Starting the private YouTube upload… Save Episode to create the final Telegram promotion; social posts wait for release.';
          editor.formModel.trailerVideoFileName = `episodes/${episodeId}/trailer.mp4`;
          videoState.status = 'finalized';
          videoState.episodeId = episodeId;
          videoState.priorFinalFileName = editor.formModel.trailerVideoFileName;
          const promotedSourceName = this.getYoutubeSourceIdentity(editor);
          state.sourceFileName = promotedSourceName;
          this.requestYoutubeTrailerJob(editor, episodeId, promotedSourceName, sourceGeneration, startToken);
        },
        error: () => {
          if (state.startInFlight !== startToken || candidateReview.generation !== candidateGeneration) return;
          state.startInFlight = null;
          candidateReview.decisionLoading = false;
          candidateReview.decisionError = 'The trailer approval was not confirmed. Refresh its status before retrying.';
          state.error = candidateReview.decisionError;
        },
      });
      return;
    }
    this.requestYoutubeTrailerJob(editor, episodeId, sourceFileName, sourceGeneration, startToken);
  }

  private requestYoutubeTrailerJob(
    editor: EpisodeEditorState,
    episodeId: number,
    sourceFileName: string,
    sourceGeneration: number,
    startToken: symbol,
    refreshedDraftReservation = false,
  ): void {
    const state = this.getYoutubeTrailerJobState(editor);
    if (!editor.editingEpisodeId && !editor.trailerVideoDraftId) {
      this.apiService.reserveEpisodeDraft(episodeId).subscribe({
        next: (reservation) => {
          if (state.startInFlight !== startToken
            || !this.isCurrentYoutubeSource(editor, state, episodeId, sourceGeneration, sourceFileName)) return;
          editor.trailerVideoDraftId = reservation.draftId;
          this.getTrailerVideoState(editor).draftId = reservation.draftId;
          this.persistFormDraft(editor);
          this.requestYoutubeTrailerJob(editor, episodeId, sourceFileName, sourceGeneration, startToken);
        },
        error: (error) => {
          if (state.startInFlight !== startToken
            || !this.isCurrentYoutubeSource(editor, state, episodeId, sourceGeneration, sourceFileName)) return;
          state.startInFlight = null;
          state.error = error?.error?.message ?? 'Could not restore the episode draft reservation.';
          this.errorMessage = state.error;
        },
      });
      return;
    }
    const hashtags = this.serializeHashtags(editor.formModel.hashtags);
    const title = this.getTrailerTitlePrefix(editor);
    this.apiService.startYoutubeTrailerJob(episodeId, title, editor.formModel.summary.trim(), editor.trailerVideoDraftId, hashtags).subscribe({
      next: (snapshot) => {
        if (state.startInFlight !== startToken || !this.isCurrentYoutubeSource(editor, state, episodeId, sourceGeneration, sourceFileName)) {
          return;
        }
        state.startInFlight = null;
        this.storeYoutubeTrailerJob(editor, snapshot, sourceFileName);
        this.ensureYoutubeTrailerJobPolling(editor, snapshot.jobId);
      },
      error: (error) => {
        if (state.startInFlight !== startToken || !this.isCurrentYoutubeSource(editor, state, episodeId, sourceGeneration, sourceFileName)) {
          return;
        }
        // A restored browser form can retain a reservation that was consumed,
        // replaced, or expired while the page was open. Refresh it once and
        // retry transparently; a real server-side rejection is still shown.
        if (!editor.editingEpisodeId && error?.status === 409 && !refreshedDraftReservation) {
          editor.trailerVideoDraftId = null;
          this.getTrailerVideoState(editor).draftId = null;
          this.apiService.reserveEpisodeDraft(episodeId).subscribe({
            next: (reservation) => {
              if (state.startInFlight !== startToken
                || !this.isCurrentYoutubeSource(editor, state, episodeId, sourceGeneration, sourceFileName)) return;
              editor.trailerVideoDraftId = reservation.draftId;
              this.getTrailerVideoState(editor).draftId = reservation.draftId;
              this.persistFormDraft(editor);
              this.requestYoutubeTrailerJob(editor, episodeId, sourceFileName, sourceGeneration, startToken, true);
            },
            error: (reservationError) => {
              if (state.startInFlight !== startToken) return;
              state.startInFlight = null;
              state.error = reservationError?.error?.message ?? 'Could not refresh the episode draft reservation.';
              this.errorMessage = state.error;
            },
          });
          return;
        }
        state.startInFlight = null;
        state.error = this.getYoutubeTrailerJobError(error, 'Could not start the private YouTube transfer.');
        this.errorMessage = state.error;
      },
    });
  }

  restoreCurrentYoutubeTrailerJob(editor: EpisodeEditorState): void {
    const episodeId = editor.formModel.episodeId;
    const sourceFileName = this.getYoutubeSourceIdentity(editor);
    if (!episodeId || !sourceFileName || !this.apiService.getCurrentYoutubeTrailerJob) {
      return;
    }
    const state = this.getYoutubeTrailerJobState(editor);
    this.stopYoutubeTrailerJobPolling(editor);
    state.snapshot = null;
    state.episodeId = episodeId;
    state.jobId = null;
    state.sourceFileName = sourceFileName;
    const sourceGeneration = state.sourceGeneration;
    this.apiService.getCurrentYoutubeTrailerJob(episodeId).subscribe({
      next: (snapshot) => {
        if (!snapshot || !this.isCurrentYoutubeSource(editor, state, episodeId, sourceGeneration, sourceFileName)) {
          return;
        }
        this.storeYoutubeTrailerJob(editor, snapshot, sourceFileName);
        if (this.isYoutubeTrailerJobActive(editor)) {
          this.ensureYoutubeTrailerJobPolling(editor, snapshot.jobId);
        }
      },
      error: (error) => {
        if (this.isCurrentYoutubeSource(editor, state, episodeId, sourceGeneration, sourceFileName)) {
          state.error = this.getYoutubeTrailerJobError(error, 'Could not restore the YouTube transfer status.');
        }
      },
    });
  }

  retryYoutubeTrailerJob(editor: EpisodeEditorState): void {
    const snapshot = this.getYoutubeTrailerJob(editor);
    if (!snapshot || !this.canRetryYoutubeTrailerJob(editor) || !this.isCurrentYoutubeSource(editor, this.getYoutubeTrailerJobState(editor), editor.formModel.episodeId, this.getYoutubeTrailerJobState(editor).sourceGeneration, this.getYoutubeTrailerJobState(editor).sourceFileName)) {
      return;
    }
    const state = this.getYoutubeTrailerJobState(editor);
    const episodeId = editor.formModel.episodeId;
    const sourceGeneration = state.sourceGeneration;
    this.stopYoutubeTrailerJobPolling(editor);
    this.apiService.retryYoutubeTrailerJob(episodeId, snapshot.jobId).subscribe({
      next: (nextSnapshot) => {
        if (!this.isCurrentYoutubeSource(editor, state, episodeId, sourceGeneration, state.sourceFileName) || state.jobId !== snapshot.jobId) {
          return;
        }
        this.storeYoutubeTrailerJob(editor, nextSnapshot, state.sourceFileName);
        this.ensureYoutubeTrailerJobPolling(editor, nextSnapshot.jobId);
      },
      error: (error) => {
        if (this.isCurrentYoutubeSource(editor, state, episodeId, sourceGeneration, state.sourceFileName)) {
          state.error = this.getYoutubeTrailerJobError(error, 'Could not retry the YouTube transfer.');
        }
      },
    });
  }

  cancelYoutubeTrailerJob(editor: EpisodeEditorState): void {
    const snapshot = this.getYoutubeTrailerJob(editor);
    const state = this.getYoutubeTrailerJobState(editor);
    const episodeId = editor.formModel.episodeId;
    if (!snapshot || !this.canCancelYoutubeTrailerJob(editor) || !episodeId || state.jobId !== snapshot.jobId) {
      return;
    }
    const sourceGeneration = state.sourceGeneration;
    this.stopYoutubeTrailerJobPolling(editor);
    this.apiService.cancelYoutubeTrailerJob(episodeId, snapshot.jobId).subscribe({
      next: (nextSnapshot) => {
        if (this.isCurrentYoutubeSource(editor, state, episodeId, sourceGeneration, state.sourceFileName) && state.jobId === snapshot.jobId) {
          this.storeYoutubeTrailerJob(editor, nextSnapshot, state.sourceFileName);
        }
      },
      error: (error) => {
        if (this.isCurrentYoutubeSource(editor, state, episodeId, sourceGeneration, state.sourceFileName)) {
          state.error = this.getYoutubeTrailerJobError(error, 'Cancellation could not be confirmed.');
        }
      },
    });
  }

  clearYoutubeTrailerJobPolling(editor: EpisodeEditorState): void {
    const state = this.getYoutubeTrailerJobState(editor);
    this.stopYoutubeTrailerJobPolling(editor);
    state.sourceGeneration += 1;
    this.youtubeTrailerJobSourceGeneration.set(editor, state.sourceGeneration);
    state.snapshot = null;
    state.episodeId = null;
    state.jobId = null;
    state.sourceFileName = '';
    state.startInFlight = null;
    state.error = '';
  }

  private getYoutubeTrailerJobState(editor: EpisodeEditorState): YoutubeTrailerJobState {
    let state = this.youtubeTrailerJobStates.get(editor);
    if (!state) {
      state = {
        snapshot: null,
        episodeId: null,
        jobId: null,
        sourceGeneration: 0,
        sourceFileName: '',
        pollingTimer: null,
        pollingSubscription: null,
        startInFlight: null,
        error: '',
      };
      this.youtubeTrailerJobStates.set(editor, state);
      this.youtubeTrailerJobSourceGeneration.set(editor, state.sourceGeneration);
    }
    return state;
  }

  private storeYoutubeTrailerJob(editor: EpisodeEditorState, snapshot: YoutubeTrailerJobSnapshot, sourceFileName: string): void {
    const state = this.getYoutubeTrailerJobState(editor);
    if (snapshot.episodeId !== editor.formModel.episodeId || (state.jobId && state.jobId !== snapshot.jobId)) {
      return;
    }
    state.snapshot = snapshot;
    state.episodeId = snapshot.episodeId;
    state.jobId = snapshot.jobId;
    state.sourceFileName = sourceFileName;
    state.error = '';
    const persistedHashtags = this.serializeHashtags(snapshot.metadata?.hashtags?.join(' '));
    if (persistedHashtags.length > 0) {
      editor.formModel.hashtags = persistedHashtags.join(' ');
      this.rememberYoutubeTrailerHashtags(snapshot.episodeId, persistedHashtags);
    }
    if (snapshot.privateWatchUrl) {
      editor.formModel.youtube = snapshot.privateWatchUrl;
    }
    if (snapshot.status === 'ready') {
      this.successMessage = 'Trailer uploaded privately to YouTube.';
    } else if (snapshot.publicationStatus === 'public_confirmed') {
      this.successMessage = 'Trailer published publicly on YouTube.';
    }
    if (['ready', 'failed', 'cancelled', 'obsolete'].includes(snapshot.status)) {
      this.stopYoutubeTrailerJobPolling(editor);
    }
  }

  private ensureYoutubeTrailerJobPolling(editor: EpisodeEditorState, jobId: string): void {
    const state = this.getYoutubeTrailerJobState(editor);
    if (state.pollingTimer !== null && state.jobId === jobId) {
      return;
    }
    this.stopYoutubeTrailerJobPolling(editor);
    const episodeId = editor.formModel.episodeId;
    const sourceGeneration = state.sourceGeneration;
    const sourceFileName = state.sourceFileName;
    const refresh = (): void => {
      if (!episodeId || state.jobId !== jobId || !this.isCurrentYoutubeSource(editor, state, episodeId, sourceGeneration, sourceFileName)) {
        return;
      }
      state.pollingSubscription?.unsubscribe();
      state.pollingSubscription = this.apiService.getYoutubeTrailerJobStatus(episodeId, jobId).subscribe({
        next: (snapshot) => {
          if (!this.isCurrentYoutubeSource(editor, state, episodeId, sourceGeneration, sourceFileName) || state.jobId !== jobId) {
            return;
          }
          this.storeYoutubeTrailerJob(editor, snapshot, sourceFileName);
        },
        error: (error) => {
          if (this.isCurrentYoutubeSource(editor, state, episodeId, sourceGeneration, sourceFileName) && state.jobId === jobId) {
            state.error = this.getYoutubeTrailerJobError(error, 'Could not refresh the YouTube transfer status. Retrying…');
          }
        },
      });
    };
    state.pollingTimer = window.setInterval(refresh, 2000);
    refresh();
  }

  private stopYoutubeTrailerJobPolling(editor: EpisodeEditorState): void {
    const state = this.getYoutubeTrailerJobState(editor);
    if (state.pollingTimer !== null) {
      clearInterval(state.pollingTimer);
      state.pollingTimer = null;
    }
    state.pollingSubscription?.unsubscribe();
    state.pollingSubscription = null;
  }

  private isCurrentYoutubeSource(editor: EpisodeEditorState, state: YoutubeTrailerJobState, episodeId: number | null, sourceGeneration: number, sourceFileName: string): boolean {
    return episodeId !== null
      && editor.formModel.episodeId === episodeId
      && state.sourceGeneration === sourceGeneration
      && state.sourceFileName === sourceFileName
      && this.getYoutubeSourceIdentity(editor) === sourceFileName;
  }

  private getYoutubeTrailerJobError(error: any, fallback: string): string {
    const category = error?.error?.category;
    return typeof category === 'string' ? `YouTube transfer error: ${category}.` : fallback;
  }

  private getPersistedYoutubeHashtags(episode: Episode): string[] {
    const episodeData = episode as Episode & {
      youtubeHashtags?: string[];
      youtubeJob?: { metadata?: { hashtags?: string[] } | null; hashtags?: string[] } | null;
    };
    const fromEpisode = episodeData.youtubeHashtags
      ?? episodeData.youtubeJob?.metadata?.hashtags
      ?? episodeData.youtubeJob?.hashtags
      ?? [];
    const remembered = this.youtubeTrailerHashtagsByEpisode.get(episode.episodeId) ?? [];
    return this.serializeHashtags([...fromEpisode, ...remembered].join(' '));
  }

  private rememberYoutubeTrailerHashtags(episodeId: number, hashtags: string[] | string): void {
    const normalized = this.serializeHashtags(Array.isArray(hashtags) ? hashtags.join(' ') : hashtags);
    if (normalized.length > 0) {
      this.youtubeTrailerHashtagsByEpisode.set(episodeId, normalized);
    }
  }

  resetForm(): void {
    const editor = this.currentEditorState;
      this.clearYoutubeTrailerJobPolling(editor);
      this.clearHashtagLookup(editor);
      editor.editingEpisodeId = null;
      editor.formModel = this.buildEmptyFormModel();
      editor.selectedMembers = [];
      editor.listDrafts = this.buildEmptyListDrafts();
      this.clearFormDraft(editor);
      if (editor === this.addEditorState) {
        this.addDraftRestored = false;
      }
    }

  saveEpisode(editor: EpisodeEditorState): void {
    this.errorMessage = '';
    this.successMessage = '';
    this.dismissSuccessPopup();

    if (!editor.formModel.episodeId || !editor.formModel.title || !editor.formModel.pubDate) {
      this.errorMessage = 'Episode ID, title and pubDate are required.';
      return;
    }

    const titleValidationError = this.getTrailerTitleValidationError(editor);
    if (titleValidationError) {
      this.errorMessage = titleValidationError;
      return;
    }

    if (editor === this.addEditorState && this.episodes.some((episode) => episode.episodeId === editor.formModel.episodeId)) {
      this.openDuplicateEpisodeIdModal();
      return;
    }

    if (editor === this.addEditorState && this.isDuplicateEpisodeNumber(editor.formModel.episodeNumber, null)) {
      this.openDuplicateEpisodeNumberModal();
      return;
    }

    const videoState = this.getTrailerVideoState(editor);
    const currentYoutubeJob = this.getYoutubeTrailerJob(editor);
    if (!editor.formModel.youtube && currentYoutubeJob?.privateWatchUrl) {
      editor.formModel.youtube = currentYoutubeJob.privateWatchUrl;
    }
    if (editor === this.addEditorState && !editor.editingEpisodeId && !editor.formModel.youtube?.trim()) {
      this.errorMessage = 'Send the trailer to YouTube before saving the episode.';
      return;
    }
    const payload = this.buildPayload(editor);
    const youtubeState = this.getYoutubeTrailerJobState(editor);
    const transaction: SaveTransactionState = {
      phase: 'saving',
      episodeId: editor.formModel.episodeId,
      jobId: currentYoutubeJob?.jobId ?? null,
      sourceGeneration: youtubeState.sourceGeneration,
      title: this.getTrailerTitlePrefix(editor),
      hashtags: this.serializeHashtags(editor.formModel.hashtags),
      message: 'Saving the episode…',
    };
    this.saveTransactionStates.set(editor, transaction);
    if (!editor.editingEpisodeId && editor.trailerVideoDraftId && videoState.file) {
      videoState.status = 'promoting';
    }
    const request = editor.editingEpisodeId
      ? this.apiService.updateEpisode(editor.editingEpisodeId, payload)
      : this.apiService.createEpisode(payload, editor.trailerVideoDraftId ?? undefined);

    request.subscribe({
      next: (episode) => {
        if (this.saveTransactionStates.get(editor) !== transaction) {
          return;
        }
        const callbackYoutubeJob = this.getYoutubeTrailerJob(editor);
        if (transaction.episodeId !== editor.formModel.episodeId
          || transaction.jobId !== (callbackYoutubeJob?.jobId ?? null)
          || transaction.sourceGeneration !== this.getYoutubeTrailerJobState(editor).sourceGeneration) {
          return;
        }
        const videoState = this.getTrailerVideoState(editor);
        if (episode.episodeVideoFileName) {
          editor.formModel.episodeVideoFileName = episode.episodeVideoFileName;
          editor.formModel.episodeVideoBytes = episode.episodeVideoBytes ?? null;
          editor.formModel.episodeVideoStaged = false;
          editor.formModel.episodeVideoPendingFileName = '';
          editor.formModel.episodeVideoPendingBytes = null;
        }
        if (videoState.file && editor.trailerVideoDraftId && videoState.episodeId === editor.formModel.episodeId) {
          videoState.status = episode.trailerVideoFileName ? 'finalized' : videoState.status;
          if (episode.trailerVideoFileName) {
            editor.formModel.trailerVideoFileName = episode.trailerVideoFileName;
            videoState.priorFinalFileName = episode.trailerVideoFileName;
          }
          videoState.error = '';
        }
        if (episode.episodeId && currentYoutubeJob) {
          if (transaction.episodeId !== editor.formModel.episodeId
            || transaction.jobId !== currentYoutubeJob.jobId
            || transaction.sourceGeneration !== this.getYoutubeTrailerJobState(editor).sourceGeneration) {
            return;
          }
          transaction.phase = 'committing';
          transaction.episodeId = episode.episodeId;
          transaction.message = 'Episode saved. Committing the private YouTube trailer…';
          this.apiService.commitYoutubeTrailerJob(
            episode.episodeId,
            currentYoutubeJob.jobId,
            transaction.title,
            transaction.hashtags,
          ).subscribe({
            next: (snapshot) => {
              if (this.saveTransactionStates.get(editor) !== transaction
                || transaction.episodeId !== editor.formModel.episodeId
                || transaction.jobId !== snapshot.jobId
                || transaction.sourceGeneration !== this.getYoutubeTrailerJobState(editor).sourceGeneration) {
                return;
              }
              this.storeYoutubeTrailerJob(editor, snapshot, this.getYoutubeTrailerJobState(editor).sourceFileName);
              this.rememberYoutubeTrailerHashtags(transaction.episodeId, transaction.hashtags);
              if (snapshot.privateWatchUrl) editor.formModel.youtube = snapshot.privateWatchUrl;
              transaction.phase = 'success';
              transaction.message = this.getPublicationOutcomeMessage(
                episode,
                snapshot.publicationStatus === 'public_confirmed',
              );
              this.successMessage = transaction.message;
              this.showSuccessPopup(transaction.message);
              this.saveTransactionStates.delete(editor);
              this.resetEditor(editor, true);
              this.loadEpisodes();
            },
            error: (error) => {
              if (this.saveTransactionStates.get(editor) !== transaction) {
                return;
              }
              transaction.phase = 'error';
              transaction.message = this.getYoutubeCommitError(error);
              this.errorMessage = transaction.message;
            },
          });
          return;
        }
        transaction.phase = 'success';
        transaction.message = this.getPublicationOutcomeMessage(episode, false);
        this.successMessage = transaction.message;
        this.showSuccessPopup(transaction.message);
        this.saveTransactionStates.delete(editor);
        if (editor === this.addEditorState) {
          this.resetEditor(this.addEditorState, true);
        } else {
          this.resetEditor(this.episodesEditorState, true);
        }
        this.loadEpisodes();
      },
      error: (error) => {
        if (this.saveTransactionStates.get(editor) !== transaction) {
          return;
        }
        this.saveTransactionStates.delete(editor);
        if (!editor.editingEpisodeId && videoState.file && editor.trailerVideoDraftId) {
          videoState.status = 'staged';
          videoState.error = error?.error?.message ?? 'Could not finalize the trailer video.';
        }
        this.errorMessage = error?.error?.message ?? 'Could not save episode.';
      },
    });
  }

  private getYoutubeCommitError(error: any): string {
    const category = error?.error?.category ?? error?.error?.publicationErrorCategory;
    const detail = typeof category === 'string' ? ` (${category})` : '';
    return `Episode saved, but the YouTube commit failed${detail}. Review the private trailer and retry Save.`;
  }

  private getPublicationOutcomeMessage(episode: Episode, youtubePublished: boolean): string {
    const publicationDate = new Date(episode.pubDate);
    const hasValidDate = !Number.isNaN(publicationDate.getTime());
    const isScheduled = hasValidDate && publicationDate.getTime() > Date.now();
    const dateLabel = hasValidDate
      ? publicationDate.toLocaleString()
      : 'the configured publication date';
    const youtubeNote = youtubePublished ? ' The trailer was published publicly on YouTube.' : '';

    if (isScheduled) {
      return `Episode saved and scheduled to launch on ${dateLabel}.${youtubeNote}`;
    }

    return `Episode saved and launched successfully.${youtubeNote}`;
  }

  showSuccessPopup(message: string): void {
    this.successPopupMessage = message;
    this.successPopupOpen = true;
  }

  dismissSuccessPopup(): void {
    this.successPopupOpen = false;
    this.successPopupMessage = '';
  }

  toggleMember(editor: EpisodeEditorState, member: MemberOption): void {
    const next = new Set(editor.selectedMembers);
    if (next.has(member.name)) {
      next.delete(member.name);
    } else {
      next.add(member.name);
    }
    editor.selectedMembers = [...next];
    editor.formModel.authors = [...editor.selectedMembers];
  }

  isMemberSelected(editor: EpisodeEditorState, member: MemberOption): boolean {
    return editor.selectedMembers.includes(member.name);
  }

  addStructuredEntry(editor: EpisodeEditorState, field: 'guests' | 'musicCredits' | 'citations'): void {
    const entries = editor.formModel[field];
    const lastEntry = entries[entries.length - 1];
    if (!lastEntry || (!lastEntry.name.trim() && !lastEntry.draftUrl.trim())) {
      return;
    }

    entries.push(this.buildEmptyEntry());
  }

  removeStructuredEntry(editor: EpisodeEditorState, field: 'guests' | 'musicCredits' | 'citations', index: number): void {
    if (field !== 'citations') {
      this.clearStructuredEntrySuggestionState(editor, field, index);
    }
    editor.formModel[field].splice(index, 1);
  }

  addCitationLink(editor: EpisodeEditorState, index: number): void {
    const entry = editor.formModel.citations[index];
    const label = entry.name.trim();
    const url = entry.draftUrl.trim();
    if (!label || !url) {
      return;
    }

    entry.links.push({ label, url });
    entry.draftUrl = '';
  }

  removeCitationLink(editor: EpisodeEditorState, entryIndex: number, linkIndex: number): void {
    editor.formModel.citations[entryIndex].links.splice(linkIndex, 1);
  }

  addStructuredLink(editor: EpisodeEditorState, field: 'guests' | 'musicCredits' | 'citations', index: number): void {
    const entry = editor.formModel[field][index];
    const label = entry.draftLabel.trim();
    const url = entry.draftUrl.trim();
    if (!label || !url) {
      return;
    }
    entry.links.push({ label, url });
    entry.draftLabel = '';
    entry.draftUrl = '';
  }

  removeStructuredLink(editor: EpisodeEditorState, field: 'guests' | 'musicCredits' | 'citations', entryIndex: number, linkIndex: number): void {
    editor.formModel[field][entryIndex].links.splice(linkIndex, 1);
  }

  onStructuredEntryNameFocus(editor: EpisodeEditorState, field: 'guests' | 'musicCredits', index: number): void {
    const entry = editor.formModel[field][index];
    if (!entry.name.trim()) {
      return;
    }

    this.scheduleStructuredEntrySuggestions(editor, field, index);
  }

  onStructuredEntryNameInput(editor: EpisodeEditorState, field: 'guests' | 'musicCredits', index: number): void {
    const entry = editor.formModel[field][index];
    this.clearStructuredEntrySuggestionTimer(editor, field, index);
    entry.suggestionsOpen = false;
    entry.suggestions = [];

    if (!entry.name.trim()) {
      return;
    }

    this.scheduleStructuredEntrySuggestions(editor, field, index);
  }

  onStructuredEntryNameBlur(editor: EpisodeEditorState, field: 'guests' | 'musicCredits', index: number): void {
    this.clearStructuredEntrySuggestionTimer(editor, field, index);
    window.setTimeout(() => {
      const entry = editor.formModel[field][index];
      if (entry) {
        entry.suggestionsOpen = false;
      }
    }, 150);
  }

  hasStructuredEntrySuggestions(editor: EpisodeEditorState, field: 'guests' | 'musicCredits', index: number): boolean {
    const entry = editor.formModel[field][index];
    return Boolean(entry?.suggestionsOpen && entry.suggestions.length > 0);
  }

  getStructuredEntrySuggestions(editor: EpisodeEditorState, field: 'guests' | 'musicCredits', index: number): StructuredEntrySuggestion[] {
    return editor.formModel[field][index]?.suggestions ?? [];
  }

  applyStructuredEntrySuggestion(
    editor: EpisodeEditorState,
    field: 'guests' | 'musicCredits',
    index: number,
    suggestion: StructuredEntrySuggestion,
    event?: MouseEvent
  ): void {
    event?.preventDefault();
    event?.stopPropagation();

    const entry = editor.formModel[field][index];
    if (!entry) {
      return;
    }

    entry.name = suggestion.name;
    entry.links = suggestion.links.map((link) => ({ ...link }));
    entry.draftLabel = suggestion.links[0]?.label ?? '';
    entry.draftUrl = suggestion.links[0]?.url ?? '';
    entry.suggestions = [];
    entry.suggestionsOpen = false;
    this.clearStructuredEntrySuggestionTimer(editor, field, index);
  }

  addListItem(editor: EpisodeEditorState, field: EpisodeListField): void {
    const value = editor.listDrafts[field].trim();
    if (!value) {
      return;
    }

    const current = [...(editor.formModel[field] ?? [])];
    current.push(value);
    editor.formModel[field] = current;
    editor.listDrafts[field] = '';
  }

  removeListItem(editor: EpisodeEditorState, field: EpisodeListField, index: number): void {
    const current = [...(editor.formModel[field] ?? [])];
    current.splice(index, 1);
    editor.formModel[field] = current;
  }

  onListDraftKeydown(editor: EpisodeEditorState, event: KeyboardEvent, field: EpisodeListField): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.addListItem(editor, field);
    }
  }

  onEpisodeFilterChange(): void {
    this.currentPage = 1;
  }

  onCurrentPageChange(value: number | string): void {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) {
      this.currentPage = 1;
      return;
    }

    const nextPage = Math.min(Math.max(Math.trunc(parsed), 1), this.totalPages);
    this.currentPage = nextPage;
  }

  switchTab(tab: ManageTab): void {
    this.activeTab = tab;
    if (tab === 'episodes') {
      this.clearTranscriptionStatusPolling();
      this.currentPage = 1;
      // Reload when opening the list so a transient API restart cannot leave the
      // already-open admin screen with an empty in-memory collection.
      this.loadEpisodes();
      return;
    }

    this.scheduleAddEditorDefaults();
    this.restoreEpisodeGenerationPolling(
      this.addEditorState.formModel.episodeId,
      this.addEditorState,
    );
  }

  openDeleteEpisode(episode: Episode): void {
    this.errorMessage = '';
    this.successMessage = '';

    if (this.isEpisodeLive(episode)) {
      this.errorMessage = 'Live episodes cannot be deleted.';
      return;
    }

    this.episodePendingDelete = episode;
  }

  cancelDeleteEpisode(): void {
    if (this.deletingEpisode) {
      return;
    }

    this.episodePendingDelete = null;
  }

  confirmDeleteEpisode(): void {
    if (!this.episodePendingDelete || this.deletingEpisode) {
      return;
    }

    if (this.isEpisodeLive(this.episodePendingDelete)) {
      this.errorMessage = 'Live episodes cannot be deleted.';
      this.episodePendingDelete = null;
      return;
    }

    this.deletingEpisode = true;
    this.errorMessage = '';
    this.successMessage = '';

    const episodeId = this.episodePendingDelete.episodeId;
    this.apiService.deleteEpisode(episodeId)
      .pipe(finalize(() => {
        this.deletingEpisode = false;
      }))
      .subscribe({
        next: () => {
          this.successMessage = `Episode ${episodeId} deleted and backed up.`;
          if (this.currentEditorState.editingEpisodeId === episodeId) {
            this.resetForm();
          }
          this.episodePendingDelete = null;
          this.loadEpisodes();
        },
        error: (error) => {
          this.errorMessage = error?.error?.message ?? 'Could not delete episode.';
        },
      });
  }

  get pendingDeleteTitle(): string {
    return this.episodePendingDelete ? `${this.episodePendingDelete.episodeId} — ${this.episodePendingDelete.title}` : '';
  }

  get tableEmptyMessage(): string {
    return this.filteredEpisodes.length === 0
      ? 'No episodes match the current filters.'
      : '';
  }

  isEpisodeLive(episode: Episode): boolean {
    const pubDate = new Date(episode.pubDate);
    if (Number.isNaN(pubDate.getTime())) {
      return false;
    }

    return pubDate.getTime() <= Date.now();
  }

  getEpisodeLiveLabel(episode: Episode): string {
    return this.isEpisodeLive(episode) ? 'Live' : 'Scheduled';
  }

  getEpisodeDeleteDisabledReason(episode: Episode): string {
    return this.isEpisodeLive(episode) ? 'Live episodes cannot be deleted.' : '';
  }

  getUploadFilename(editor: EpisodeEditorState, kind: UploadKind): string {
    const definition = this.uploadDefinitions.find((item) => item.kind === kind);
    if (!definition) {
      return '';
    }

    if (kind === 'trailerVideo') {
      const videoState = this.getTrailerVideoState(editor);
      return editor.formModel.trailerVideoFileName
        || videoState.file?.name
        || definition.displayName(editor.formModel.episodeId || this.suggestedNextEpisodeId);
    }

    if (kind === 'episodeVideo') {
      return editor.formModel.episodeVideoFileName
        || this.retryableUploadFiles.get(editor)?.episodeVideo?.name
        || editor.formModel.episodeVideoPendingFileName
        || definition.displayName(editor.formModel.episodeId || this.suggestedNextEpisodeId);
    }

    const currentFileName = editor.formModel[definition.fileField];
    if (currentFileName) {
      return currentFileName;
    }

    return definition.displayName(editor.formModel.episodeId || this.suggestedNextEpisodeId);
  }

  getUploadPreviewUrl(editor: EpisodeEditorState, kind: UploadKind): string | null {
    if (!editor.editingEpisodeId || (kind !== 'cover' && kind !== 'coverLow')) return null;
    const fileName = kind === 'cover' ? editor.formModel.coverFileName : editor.formModel.coverLowFileName;
    if (!fileName?.trim()) return null;

    const relativePath = fileName.replace(/\\/g, '/').replace(/^\/+/, '');
    const segments = relativePath.split('/');
    if (segments.some((segment) => !segment || segment === '.' || segment === '..')) return null;

    const apiOrigin = new URL(environment.apiBaseUrl, window.location.origin).origin;
    return `${apiOrigin}/media/${segments.map((segment) => encodeURIComponent(segment)).join('/')}`;
  }

  getEpisodeVideoPreviewUrl(editor: EpisodeEditorState): string | null {
    const fileName = editor.formModel.episodeVideoFileName?.trim();
    if (!fileName) return null;
    const relativePath = fileName.replace(/\\/g, '/').replace(/^\/+/, '');
    const segments = relativePath.split('/');
    if (segments.some((segment) => !segment || segment === '.' || segment === '..')) return null;
    const apiOrigin = new URL(environment.apiBaseUrl, window.location.origin).origin;
    return `${apiOrigin}/media/${segments.map((segment) => encodeURIComponent(segment)).join('/')}`;
  }

  getPendingEpisodeVideoPreviewUrl(editor: EpisodeEditorState): string | null {
    return this.episodeVideoPreviewUrls.get(editor) ?? null;
  }

  getPendingEpisodeVideoFilename(editor: EpisodeEditorState): string {
    return this.retryableUploadFiles.get(editor)?.episodeVideo?.name
      ?? editor.formModel.episodeVideoPendingFileName
      ?? '';
  }

  getEpisodeVideoSizeLabel(editor: EpisodeEditorState): string {
    const bytes = editor.formModel.episodeVideoBytes;
    return typeof bytes === 'number' && Number.isFinite(bytes) && bytes >= 0
      ? `${(bytes / 1_000_000).toFixed(2)} MB`
      : '';
  }

  getPendingEpisodeVideoSizeLabel(editor: EpisodeEditorState): string {
    const bytes = this.retryableUploadFiles.get(editor)?.episodeVideo?.size
      ?? editor.formModel.episodeVideoPendingBytes;
    return typeof bytes === 'number' && Number.isFinite(bytes) && bytes >= 0
      ? `${(bytes / 1_000_000).toFixed(2)} MB`
      : '';
  }

  canUpload(editor: EpisodeEditorState): boolean {
    return Number.isInteger(editor.formModel.episodeId) && editor.formModel.episodeId > 0;
  }

  isEpisodeSaveDisabled(editor: EpisodeEditorState): boolean {
    return this.isSaveTransactionInFlight(editor)
      || editor.formModel.transcriptStatus === 'pending'
      || editor.formModel.transcriptStatus === 'processing'
      || Boolean(this.getTrailerTitleValidationError(editor))
      || !this.hasCompleteMusicCredit(editor)
      || (editor === this.addEditorState && !editor.editingEpisodeId && !editor.formModel.youtube?.trim());
  }

  getSaveTransaction(editor: EpisodeEditorState): SaveTransactionState | null {
    return this.saveTransactionStates.get(editor) ?? null;
  }

  isSaveTransactionInFlight(editor: EpisodeEditorState): boolean {
    const phase = this.getSaveTransaction(editor)?.phase;
    return phase === 'saving' || phase === 'committing';
  }

  getSaveTransactionMessage(editor: EpisodeEditorState): string {
    return this.getSaveTransaction(editor)?.message ?? '';
  }

  isCompleteMusicCredit(entry: Pick<StructuredEntry, 'name' | 'links'>): boolean {
    return entry.name.trim().length > 0 && entry.links.some((link) => link.url.trim().length > 0);
  }

  hasCompleteMusicCredit(editor: EpisodeEditorState): boolean {
    return editor.formModel.musicCredits.some((entry) => this.isCompleteMusicCredit(entry));
  }

  serializeHashtags(value: string | null | undefined): string[] {
    const seen = new Set<string>();
    const result: string[] = [];
    for (const rawToken of String(value ?? '').trim().split(/\s+/u)) {
      const body = rawToken.replace(/^#+/u, '').trim();
      if (!body) {
        continue;
      }
      const canonical = `#${body.toLocaleLowerCase()}`;
      const identity = canonical.normalize('NFC');
      if (!seen.has(identity)) {
        seen.add(identity);
        result.push(canonical);
      }
      if (result.length === 3) {
        break;
      }
    }
    return result;
  }

  getTrailerTitle(editor: EpisodeEditorState): string {
    const prefix = this.getTrailerTitlePrefix(editor);
    const hashtags = this.serializeHashtags(editor.formModel.hashtags);
    return hashtags.length > 0 ? `${prefix} ${hashtags.join(' ')}` : prefix;
  }

  getTrailerTitlePrefix(editor: EpisodeEditorState): string {
    return `Trailer - DC ${editor.formModel.episodeNumber} - ${this.getTrailerTitleSource(editor)}`;
  }

  private getTrailerTitleSource(editor: EpisodeEditorState): string {
    let title = (editor.formModel.title ?? '').trim().replace(/\s*\|\s*DC\s+\d+\s*$/iu, '');
    const episodeType = (editor.formModel.episodeType ?? '').trim();
    if (episodeType && episodeType.toLocaleLowerCase() !== 'nenhum') {
      const prefix = `${episodeType} - `;
      if (title.toLocaleLowerCase().startsWith(prefix.toLocaleLowerCase())) {
        title = title.slice(prefix.length).trim();
      }
    }
    return title;
  }

  getTrailerTitleCodePointLength(editor: EpisodeEditorState): number {
    return [...this.getTrailerTitle(editor)].length;
  }

  getTrailerTitleValidationError(editor: EpisodeEditorState): string {
    return this.getTrailerTitleCodePointLength(editor) > 100
      ? 'Trailer title must be at most 100 Unicode characters.'
      : '';
  }

  onHashtagInput(editor: EpisodeEditorState): void {
    this.scheduleHashtagLookup(editor, this.getCurrentHashtagToken(editor));
  }

  onHashtagChange(editor: EpisodeEditorState): void {
    this.onHashtagInput(editor);
  }

  onHashtagFocus(editor: EpisodeEditorState, tag?: string): void {
    this.scheduleHashtagLookup(editor, tag ?? this.getCurrentHashtagToken(editor));
  }

  onHashtagHover(editor: EpisodeEditorState, tag: string): void {
    this.scheduleHashtagLookup(editor, tag);
  }

  onHashtagOutsideClick(editor: EpisodeEditorState): void {
    this.dismissHashtagLookup(editor);
  }

  onHashtagBlur(editor: EpisodeEditorState): void {
    this.dismissHashtagLookup(editor);
  }

  dismissHashtagLookup(editor: EpisodeEditorState): void {
    const state = this.getHashtagLookupState(editor);
    state.dismissed = true;
    state.token += 1;
    if (state.timer !== null) {
      clearTimeout(state.timer);
      state.timer = null;
    }
    state.subscription?.unsubscribe();
    state.subscription = null;
    state.response = null;
  }

  getHashtagLookup(editor: EpisodeEditorState): HashtagLookupResponse | null {
    const state = this.getHashtagLookupState(editor);
    return state.dismissed ? null : state.response;
  }

  hasHashtagLookup(editor: EpisodeEditorState, tag: string): boolean {
    const lookup = this.getHashtagLookup(editor);
    return lookup?.normalizedTag === tag.normalize('NFKC').toLocaleLowerCase('en-US');
  }

  private getCurrentHashtagToken(editor: EpisodeEditorState): string {
    const tokens = String(editor.formModel.hashtags ?? '').trim().split(/\s+/u).filter(Boolean);
    return tokens[tokens.length - 1] ?? '';
  }

  private scheduleHashtagLookup(editor: EpisodeEditorState, rawTag: string): void {
    const state = this.getHashtagLookupState(editor);
    const tag = this.serializeHashtags(rawTag)[0] ?? '';
    state.dismissed = false;
    state.response = null;
    state.token += 1;
    const lookupToken = state.token;
    if (state.timer !== null) {
      clearTimeout(state.timer);
    }
    state.subscription?.unsubscribe();
    state.subscription = null;
    if (!tag || !(editor.formModel.episodeId > 0)) {
      state.timer = null;
      return;
    }
    state.timer = window.setTimeout(() => {
      state.timer = null;
      if (state.token !== lookupToken || state.dismissed) {
        return;
      }
      state.subscription = this.apiService.lookupHashtag(editor.formModel.episodeId, tag).subscribe({
        next: (response) => {
          if (state.token === lookupToken && !state.dismissed) {
            state.response = response;
          }
        },
        error: (error) => {
          if (state.token === lookupToken && !state.dismissed && error?.error?.state) {
            state.response = error.error as HashtagLookupResponse;
          }
        },
      });
    }, 1000);
  }

  private getHashtagLookupState(editor: EpisodeEditorState): HashtagLookupState {
    let state = this.hashtagLookupStates.get(editor);
    if (!state) {
      state = { timer: null, subscription: null, token: 0, response: null, dismissed: true };
      this.hashtagLookupStates.set(editor, state);
    }
    return state;
  }

  private clearHashtagLookup(editor: EpisodeEditorState): void {
    const state = this.getHashtagLookupState(editor);
    state.token += 1;
    if (state.timer !== null) {
      clearTimeout(state.timer);
      state.timer = null;
    }
    state.subscription?.unsubscribe();
    state.subscription = null;
    state.response = null;
    state.dismissed = true;
  }

  getTranscriptionStatus(editor: EpisodeEditorState): string {
    const status = editor.formModel.transcriptStatus;
    if (!status || status === 'idle') {
      return editor.formModel.transcriptFileName ? 'Transcription available.' : '';
    }

    switch (status) {
      case 'pending':
        if (editor.formModel.transcriptRetryAt) {
          const retryStatus = getTranscriptionRetryStatus(editor.formModel.transcriptRetryAt);
          if (retryStatus) return retryStatus;
        }
        if (editor.formModel.transcriptError) {
          return `Transcription is still running, but its status could not be checked: ${editor.formModel.transcriptError} Retrying automatically…`;
        }
        return `Transcription queued in the background using ${this.formatProvider(editor.formModel.transcriptProvider)}.`;
      case 'processing':
        if (editor.formModel.transcriptError) {
          return `Transcription is still running, but its status could not be checked: ${editor.formModel.transcriptError} Retrying automatically…`;
        }
        return `Transcribing the episode audio using ${this.formatProvider(editor.formModel.transcriptProvider)}... ${this.getTranscriptionProgress(editor)}%${this.getTranscriptionTimingSuffix(editor)}`;
      case 'done':
        return `Transcript saved and ready. Generated using ${this.formatProvider(editor.formModel.transcriptProvider)}.`;
      case 'error':
        return editor.formModel.transcriptError
          ? `Transcription failed: ${editor.formModel.transcriptError}`
          : 'Transcription failed.';
      default:
        return '';
    }
  }

  getSummaryStatus(editor: EpisodeEditorState): string {
    const status = editor.formModel.summaryStatus;
    if (!status || status === 'idle') {
      return editor.formModel.transcriptStatus === 'done'
        ? `Generating the episode summary using ${this.formatProvider(editor.formModel.summaryProvider)}... ${this.getSummaryProgress(editor)}%`
        : '';
    }

    switch (status) {
      case 'pending':
        return `Summary generation queued in the background using ${this.formatProvider(editor.formModel.summaryProvider)}.`;
      case 'processing':
        return `Generating the episode summary using ${this.formatProvider(editor.formModel.summaryProvider)}... ${this.getSummaryProgress(editor)}%`;
      case 'done':
        return `Summary saved and ready. Generated using ${this.formatProvider(editor.formModel.summaryProvider)}.`;
      case 'error':
        return editor.formModel.summaryError
          ? `Summary generation failed: ${editor.formModel.summaryError}`
          : 'Summary generation failed.';
      default:
        return '';
    }
  }

  formatProvider(provider: string | null | undefined): string {
    if (!provider) return 'the configured provider';
    return provider === 'faster-whisper' ? 'Faster-Whisper' : `${provider.charAt(0).toUpperCase()}${provider.slice(1)}`;
  }

  getSummaryProgress(editor: EpisodeEditorState): number {
    const status = editor.formModel.summaryStatus;
    if (!status || status === 'idle' || status === 'error') {
      return 0;
    }

    const progress = editor.formModel.summaryProgress;
    if (typeof progress === 'number' && Number.isFinite(progress)) {
      return Math.max(0, Math.min(100, Math.round(progress)));
    }

    return status === 'done' ? 100 : 0;
  }

  onSummaryChange(editor: EpisodeEditorState): void {
    editor.formModel.summaryManuallyEdited = true;
  }

  autoResizeTextarea(event: Event): void {
    const textarea = event.target as HTMLTextAreaElement | null;
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = `${textarea.scrollHeight}px`;
  }

  hasSummaryProgress(editor: EpisodeEditorState): boolean {
    const status = editor.formModel.summaryStatus;
    return status === 'pending' || status === 'processing';
  }

  isSummaryGenerationStage(editor: EpisodeEditorState): boolean {
    return editor.formModel.transcriptStatus === 'done' && !editor.formModel.summaryStatus;
  }

  hasGenerationProgress(editor: EpisodeEditorState): boolean {
    return this.hasTranscriptionProgress(editor)
      || this.isSummaryGenerationStage(editor)
      || this.hasSummaryProgress(editor)
      || editor.formModel.summaryStatus === 'done';
  }

  getGenerationProgress(editor: EpisodeEditorState): number {
    if (this.hasTranscriptionProgress(editor)) {
      return this.getTranscriptionProgress(editor);
    }

    if (this.isSummaryGenerationStage(editor) || this.hasSummaryProgress(editor)) {
      return this.getSummaryProgress(editor);
    }

    if (editor.formModel.summaryStatus === 'done') {
      return 100;
    }

    return this.getTranscriptionProgress(editor);
  }

  getGenerationStatus(editor: EpisodeEditorState): string {
    if (editor.formModel.transcriptStatus === 'error') {
      return this.getTranscriptionStatus(editor);
    }

    if (this.hasTranscriptionProgress(editor)) {
      return this.getTranscriptionStatus(editor);
    }

    if (
      this.isSummaryGenerationStage(editor)
      || this.hasSummaryProgress(editor)
      || editor.formModel.summaryStatus === 'done'
      || editor.formModel.summaryStatus === 'error'
    ) {
      return this.getSummaryStatus(editor);
    }

    return this.getTranscriptionStatus(editor);
  }

  isGenerationError(editor: EpisodeEditorState): boolean {
    return editor.formModel.transcriptStatus === 'error' || editor.formModel.summaryStatus === 'error';
  }

  getTranscriptionProgress(editor: EpisodeEditorState): number {
    const status = editor.formModel.transcriptStatus;
    if (!status || status === 'idle' || status === 'error') {
      return 0;
    }

    const progress = editor.formModel.transcriptProgress;
    if (typeof progress === 'number' && Number.isFinite(progress)) {
      return Math.max(0, Math.min(100, Math.round(progress)));
    }

    return status === 'done' ? 100 : 0;
  }

  hasTranscriptionProgress(editor: EpisodeEditorState): boolean {
    const status = editor.formModel.transcriptStatus;
    return status === 'pending' || status === 'processing';
  }

  getTranscriptionTimingSuffix(editor: EpisodeEditorState): string {
    const text = this.getTranscriptionTimingText(editor);
    return text ? ` · ${text}` : '';
  }

  getTranscriptionTimingText(editor: EpisodeEditorState): string {
    const elapsed = this.getTranscriptionElapsedSeconds(editor);
    const remaining = this.getTranscriptionRemainingSeconds(editor);

    if (elapsed === null && remaining === null) {
      return '';
    }

    const parts: string[] = [];
    if (elapsed !== null) {
      parts.push(`elapsed ${this.formatDuration(elapsed)}`);
    }
    if (remaining !== null) {
      parts.push(`~${this.formatDuration(remaining)} left`);
    }

    return parts.join(' · ');
  }

  getTranscriptionElapsedSeconds(editor: EpisodeEditorState): number | null {
    if (editor.formModel.transcriptStatus !== 'processing') {
      return null;
    }

    const startedAt = editor.formModel.transcriptStartedAt ? new Date(editor.formModel.transcriptStartedAt) : null;
    if (!startedAt || Number.isNaN(startedAt.getTime())) {
      return null;
    }

    return Math.max(0, Math.floor((this.transcriptionClockTick - startedAt.getTime()) / 1000));
  }

  getTranscriptionRemainingSeconds(editor: EpisodeEditorState): number | null {
    if (editor.formModel.transcriptStatus !== 'processing') {
      return null;
    }

    const startedAt = editor.formModel.transcriptStartedAt ? new Date(editor.formModel.transcriptStartedAt) : null;
    if (!startedAt || Number.isNaN(startedAt.getTime())) {
      return null;
    }

    const progress = this.getTranscriptionProgress(editor);
    if (progress <= 0) {
      return null;
    }

    const elapsedSeconds = this.getTranscriptionElapsedSeconds(editor);
    if (elapsedSeconds === null) {
      return null;
    }

    const estimatedTotalSeconds = Math.max(elapsedSeconds, Math.ceil((elapsedSeconds * 100) / progress));
    return Math.max(0, estimatedTotalSeconds - elapsedSeconds);
  }

  formatDuration(totalSeconds: number): string {
    const safeSeconds = Math.max(0, Math.round(totalSeconds));
    const hours = Math.floor(safeSeconds / 3600);
    const minutes = Math.floor((safeSeconds % 3600) / 60);
    const seconds = safeSeconds % 60;

    if (hours > 0) {
      return `${hours}h ${String(minutes).padStart(2, '0')}m`;
    }

    return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
  }

  isUploadBusy(kind: UploadKind): boolean {
    return this.uploadStates[kind].busy || this.uploadStates[kind].deleting;
  }

  canRetryUpload(editor: EpisodeEditorState, kind: UploadKind): boolean {
    return kind === 'audio'
      && Boolean(this.retryableUploadFiles.get(editor)?.[kind])
      && this.isGenerationError(editor)
      && !this.isUploadBusy(kind);
  }

  retryUpload(editor: EpisodeEditorState, kind: UploadKind): void {
    const file = this.retryableUploadFiles.get(editor)?.[kind];
    if (file && this.canRetryUpload(editor, kind)) {
      this.uploadMedia(editor, kind, file);
    }
  }

  canTranscribeWithGroq(editor: EpisodeEditorState): boolean {
    const episodeId = editor.formModel.episodeId;
    return editor.formModel.transcriptStatus === 'error'
      && episodeId > 0
      && !this.groqTranscriptionInFlight.has(episodeId)
      && !this.isUploadBusy('audio');
  }

  isGroqTranscriptionInFlight(editor: EpisodeEditorState): boolean {
    return this.groqTranscriptionInFlight.has(editor.formModel.episodeId);
  }

  transcribeWithGroq(editor: EpisodeEditorState): void {
    const episodeId = editor.formModel.episodeId;
    if (!this.canTranscribeWithGroq(editor)) {
      return;
    }

    this.groqTranscriptionInFlight.add(episodeId);
    this.transcriptionTerminalFailures.delete(episodeId);
    editor.formModel.transcriptStatus = 'pending';
    editor.formModel.transcriptError = '';
    editor.formModel.transcriptProgress = 0;

    this.apiService.transcribeEpisodeWithGroq(episodeId).subscribe({
      next: (response) => {
        if (editor.formModel.episodeId !== episodeId) {
          return;
        }
        editor.formModel.transcriptStatus = response.status;
        editor.formModel.transcriptError = response.transcriptError ?? '';
        editor.formModel.transcriptProgress = response.progress ?? (response.status === 'done' ? 100 : 0);
        if (response.status === 'error') {
          this.transcriptionTerminalFailures.add(episodeId);
          this.clearTranscriptionStatusPolling();
          return;
        }
        this.syncTranscriptionStatusPolling(episodeId, editor);
      },
      error: (error) => {
        if (editor.formModel.episodeId === episodeId) {
          editor.formModel.transcriptStatus = 'error';
          editor.formModel.transcriptError = error?.error?.message ?? error?.message ?? 'Could not start Groq transcription.';
          editor.formModel.transcriptProgress = null;
          this.transcriptionTerminalFailures.add(episodeId);
          this.clearTranscriptionStatusPolling();
        }
      },
      complete: () => this.groqTranscriptionInFlight.delete(episodeId),
    });
  }

  getTrailerVideoStatus(editor: EpisodeEditorState): TrailerVideoLifecycle {
    return this.getTrailerVideoState(editor).status;
  }

  getTrailerVideoStatusLabel(editor: EpisodeEditorState): string {
    const state = this.getTrailerVideoState(editor);
    switch (state.status) {
      case 'selected': return state.file ? 'Selected — ready to upload.' : '';
      case 'uploading': return `Uploading trailer video… ${state.progress}%`;
      case 'staged': return 'Trailer video staged; save the episode to finalize it.';
      case 'promoting': return 'Finalizing trailer video…';
      case 'finalized': return 'Trailer video finalized.';
      case 'canceled': return 'Upload canceled. Retry or choose a replacement.';
      case 'failed': return state.error ? `Upload failed: ${state.error}` : 'Upload failed. Retry or choose a replacement.';
    }
  }

  getTrailerVideoProgress(editor: EpisodeEditorState): number {
    return this.getTrailerVideoState(editor).progress;
  }

  canCancelTrailerVideo(editor: EpisodeEditorState): boolean {
    return this.getTrailerVideoState(editor).status === 'uploading';
  }

  isTrailerVideoBusy(editor: EpisodeEditorState): boolean {
    const status = this.getTrailerVideoState(editor).status;
    return status === 'uploading' || status === 'promoting';
  }

  canRetryTrailerVideo(editor: EpisodeEditorState): boolean {
    const status = this.getTrailerVideoState(editor).status;
    return Boolean(this.getTrailerVideoState(editor).file) && (status === 'canceled' || status === 'failed');
  }

  cancelTrailerVideo(editor: EpisodeEditorState): void {
    this.cancelTrailerVideoWork(editor, 'canceled');
  }

  retryTrailerVideo(editor: EpisodeEditorState): void {
    const file = this.getTrailerVideoState(editor).file;
    if (file) {
      this.uploadMedia(editor, 'trailerVideo', file);
    }
  }

  hasUploadedFile(editor: EpisodeEditorState, kind: UploadKind): boolean {
    const definition = this.uploadDefinitions.find((item) => item.kind === kind);
    if (!definition) {
      return false;
    }

    return Boolean(editor.formModel[definition.fileField])
      || (kind === 'episodeVideo' && Boolean(this.retryableUploadFiles.get(editor)?.episodeVideo));
  }

  hasCurrentUpload(editor: EpisodeEditorState, kind: UploadKind): boolean {
    const definition = this.uploadDefinitions.find((item) => item.kind === kind);
    return Boolean(definition && editor.formModel[definition.fileField]);
  }

  canDeleteUpload(editor: EpisodeEditorState, kind: UploadKind): boolean {
    if (kind === 'trailerVideo' || kind === 'episodeVideo') {
      return false;
    }
    return this.hasUploadedFile(editor, kind) && !this.isEpisodeEditorLive(editor);
  }

  isEpisodeEditorLive(editor: EpisodeEditorState): boolean {
    const pubDate = new Date(editor.formModel.pubDate);
    if (Number.isNaN(pubDate.getTime())) {
      return false;
    }

    return pubDate.getTime() <= Date.now();
  }

  getUploadProgress(kind: UploadKind): number {
    return this.uploadStates[kind].progress;
  }

  isUploadDragOver(kind: UploadKind): boolean {
    return this.uploadStates[kind].dragOver;
  }

  onUploadDragOver(event: DragEvent, kind: UploadKind): void {
    event.preventDefault();
    event.stopPropagation();
    this.uploadStates[kind] = { ...this.uploadStates[kind], dragOver: true };
  }

  onUploadDragLeave(event: DragEvent, kind: UploadKind): void {
    event.preventDefault();
    event.stopPropagation();
    this.uploadStates[kind] = { ...this.uploadStates[kind], dragOver: false };
  }

  onUploadDrop(editor: EpisodeEditorState, event: DragEvent, kind: UploadKind): void {
    event.preventDefault();
    event.stopPropagation();
    this.uploadStates[kind] = { ...this.uploadStates[kind], dragOver: false };

    const file = event.dataTransfer?.files?.[0];
    if (file) {
      this.uploadMedia(editor, kind, file);
    }
  }

  onUploadInputChange(editor: EpisodeEditorState, event: Event, kind: UploadKind): void {
    const input = event.target as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (file) {
      this.uploadMedia(editor, kind, file);
    }

    if (input) {
      input.value = '';
    }
  }

  previousPage(): void {
    if (this.hasPreviousPage) {
      this.currentPage -= 1;
    }
  }

  nextPage(): void {
    if (this.hasNextPage) {
      this.currentPage += 1;
    }
  }

  private loadEpisodes(): void {
    this.apiService.listEpisodes().subscribe({
      next: (episodes) => {
        this.episodes = episodes;
        this.rebuildStructuredEntrySuggestionCache(episodes);
        this.loadStructuredEntryCatalog();
        this.suggestedNextPubDate = this.computeSuggestedNextPubDate(episodes);
        this.suggestedNextEpisodeId = this.computeSuggestedNextEpisodeId(episodes);
        this.suggestedNextEpisodeNumber = this.computeSuggestedNextEpisodeNumber(episodes);
        this.rebaseRestoredAddDraftIfEpisodeIdWasConsumed();
        this.scheduleAddEditorDefaults();
        this.currentPage = 1;
      },
      error: (error) => {
        this.errorMessage = error?.error?.message ?? 'Could not load episodes.';
      },
    });
  }

  selectedMemberCards(editor: EpisodeEditorState): MemberOption[] {
    return this.memberOptions.filter((member) => editor.selectedMembers.includes(member.name));
  }

  private buildEditorState(): EpisodeEditorState {
    return {
      formModel: this.buildEmptyFormModel(),
      selectedMembers: [],
      listDrafts: this.buildEmptyListDrafts(),
      editingEpisodeId: null,
      trailerVideoDraftId: null,
    };
  }

  private readonly formDraftStoragePrefix = 'dragaocareca.admin.form-draft.v1';
  private readonly addFormDraftMaxAgeMs = 3 * 24 * 60 * 60 * 1000;

  private formDraftStorageKey(editor: EpisodeEditorState): string {
    return `${this.formDraftStoragePrefix}.${editor === this.addEditorState ? 'add' : 'episodes'}`;
  }

  private persistFormDrafts(): void {
    this.persistFormDraft(this.addEditorState);
    this.persistFormDraft(this.episodesEditorState);
  }

  private persistFormDraft(editor: EpisodeEditorState): void {
    try {
      const storageKey = this.formDraftStorageKey(editor);
      if (!this.hasMeaningfulDraft(editor)) {
        window.localStorage.removeItem(storageKey);
        return;
      }
      const previousSnapshot = JSON.parse(window.localStorage.getItem(storageKey) ?? '{}') as { createdAt?: number; savedAt?: number };
      const createdAt = Number(previousSnapshot.createdAt ?? previousSnapshot.savedAt);
      const snapshot = {
        formModel: editor.formModel,
        selectedMembers: editor.selectedMembers,
        listDrafts: editor.listDrafts,
        editingEpisodeId: editor.editingEpisodeId,
        trailerVideoDraftId: editor.trailerVideoDraftId ?? null,
        instagramHashtagsManuallyEdited: editor.instagramHashtagsManuallyEdited ?? false,
        createdAt: Number.isFinite(createdAt) ? createdAt : Date.now(),
        savedAt: Date.now(),
      };
      window.localStorage.setItem(storageKey, JSON.stringify(snapshot));
    } catch {
      // Storage may be unavailable or full; the in-memory form remains usable.
    }
  }

  private hasMeaningfulDraft(editor: EpisodeEditorState): boolean {
    const model = editor.formModel;
    return editor.editingEpisodeId !== null
      || Boolean(model.title?.trim() || model.summary?.trim() || model.hashtags?.trim()
        || model.spotifyId?.trim() || model.youtube?.trim() || model.fileName?.trim()
        || model.coverFileName?.trim() || model.coverLowFileName?.trim()
        || model.trailerFileName?.trim() || model.trailerVideoFileName?.trim()
        || model.transcriptFileName?.trim() || model.transcriptStatus !== 'idle'
        || model.transcriptError?.trim() || model.summaryStatus !== 'idle'
        || model.summaryError?.trim() || model.suggestedTags?.status !== undefined
        || model.instagramCaptionMentions?.length || model.instagramHashtags?.length
        || model.coverCredits?.length || model.tags?.some((tag) => !['podcast', 'rpg', 'dragaocareca', 'humor'].includes(tag))
        || editor.selectedMembers.some((member) => !this.configuredParticipantNames.includes(member))
        || Object.values(editor.listDrafts).some((value) => value.trim().length > 0)
        || Boolean(editor.trailerVideoDraftId));
  }

  private restoreFormDrafts(): void {
    this.restoreFormDraft(this.addEditorState);
    this.addDraftRestored = this.hasStoredDraft(this.addEditorState);
    this.restoreFormDraft(this.episodesEditorState);
  }

  private hasStoredDraft(editor: EpisodeEditorState): boolean {
    try {
      return Boolean(window.localStorage.getItem(this.formDraftStorageKey(editor)));
    } catch {
      return false;
    }
  }

  private restoreFormDraft(editor: EpisodeEditorState, expectedEpisodeId?: number): void {
    try {
      const storageKey = this.formDraftStorageKey(editor);
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) return;
      const snapshot = JSON.parse(raw) as Partial<EpisodeEditorState> & { createdAt?: number; savedAt?: number };
      if (editor === this.addEditorState) {
        const createdAt = Number(snapshot.createdAt ?? snapshot.savedAt);
        if (!Number.isFinite(createdAt) || Date.now() - createdAt > this.addFormDraftMaxAgeMs) {
          window.localStorage.removeItem(storageKey);
          this.addDraftExpired = true;
          return;
        }
      }
      if (!snapshot.formModel || (expectedEpisodeId !== undefined && snapshot.editingEpisodeId !== expectedEpisodeId)) return;
      editor.formModel = { ...editor.formModel, ...snapshot.formModel };
      editor.selectedMembers = Array.isArray(snapshot.selectedMembers) ? snapshot.selectedMembers : editor.selectedMembers;
      editor.listDrafts = { ...editor.listDrafts, ...(snapshot.listDrafts ?? {}) };
      editor.editingEpisodeId = snapshot.editingEpisodeId ?? editor.editingEpisodeId;
      editor.trailerVideoDraftId = snapshot.trailerVideoDraftId ?? editor.trailerVideoDraftId;
      editor.instagramHashtagsManuallyEdited = snapshot.instagramHashtagsManuallyEdited ?? editor.instagramHashtagsManuallyEdited;
    } catch {
      if (editor === this.addEditorState) {
        try {
          window.localStorage.removeItem(this.formDraftStorageKey(editor));
        } catch {
          // Ignore storage failures.
        }
        this.addDraftExpired = true;
      }
      // Ignore malformed or unavailable drafts and keep the server/default state.
    }
  }

  private clearFormDraft(editor: EpisodeEditorState): void {
    try {
      window.localStorage.removeItem(this.formDraftStorageKey(editor));
    } catch {
      // Ignore storage failures.
    }
  }

  private buildEmptyListDrafts(): Record<EpisodeListField, string> {
    return {
      coverCredits: '',
      tags: '',
    };
  }

  resetEditor(editor: EpisodeEditorState, afterSuccessfulSave = false): void {
    const episodeVideoGeneration = (this.episodeVideoUploadGenerations.get(editor) ?? 0) + 1;
    this.episodeVideoUploadGenerations.set(editor, episodeVideoGeneration);
    this.episodeVideoUploadSubscriptions.get(editor)?.unsubscribe();
    this.episodeVideoUploadSubscriptions.delete(editor);
    const episodeVideoFile = this.retryableUploadFiles.get(editor)?.episodeVideo;
    const episodeVideoPreviewUrl = this.episodeVideoPreviewUrls.get(editor);
    if (!afterSuccessfulSave && editor.formModel.episodeId > 0
      && (episodeVideoFile || editor.formModel.episodeVideoStaged || this.uploadStates.episodeVideo.busy)) {
      this.apiService.deleteStagedEpisodeVideo(editor.formModel.episodeId, editor.trailerVideoDraftId)
        .subscribe({ error: () => undefined });
    }
    const retryableFiles = this.retryableUploadFiles.get(editor);
    if (retryableFiles?.episodeVideo) delete retryableFiles.episodeVideo;
    this.uploadStates.episodeVideo = { busy: false, deleting: false, dragOver: false, progress: 0 };
    if (episodeVideoPreviewUrl) URL.revokeObjectURL(episodeVideoPreviewUrl);
    this.episodeVideoPreviewUrls.delete(editor);
    this.saveTransactionStates.delete(editor);
    this.cancelTrailerVideoWork(editor, afterSuccessfulSave ? 'selected' : 'canceled');
    this.clearYoutubeTrailerJobPolling(editor);
    this.clearHashtagLookup(editor);
    if (afterSuccessfulSave) {
      this.trailerVideoReservations.get(editor)?.unsubscribe();
      this.trailerVideoReservations.delete(editor);
      this.retryableUploadFiles.delete(editor);
      this.youtubeTrailerJobStates.delete(editor);
      this.setTrailerVideoState(editor, {
        file: null,
        status: 'selected',
        progress: 0,
        error: '',
        episodeId: null,
        draftId: null,
        priorFinalFileName: '',
      });
      this.resetUploadStates();
    }
    this.generationVersions.set(editor, (this.generationVersions.get(editor) ?? 0) + 1);
    editor.trailerVideoDraftId = null;
    if (editor === this.addEditorState) {
      this.clearEpisodeGenerationPolling();
    }
    editor.formModel = this.buildEmptyFormModel();
    editor.selectedMembers = [];
    editor.listDrafts = this.buildEmptyListDrafts();
    editor.editingEpisodeId = null;
    this.clearFormDraft(editor);
    if (editor === this.addEditorState) {
      this.addDraftRestored = false;
    }
    if (editor === this.addEditorState) {
      this.scheduleAddEditorDefaults();
    }
  }

  private resetUploadStates(): void {
    this.uploadStates = {
      audio: { busy: false, deleting: false, dragOver: false, progress: 0 },
      trailer: { busy: false, deleting: false, dragOver: false, progress: 0 },
      trailerVideo: { busy: false, deleting: false, dragOver: false, progress: 0 },
      episodeVideo: { busy: false, deleting: false, dragOver: false, progress: 0 },
      cover: { busy: false, deleting: false, dragOver: false, progress: 0 },
      coverLow: { busy: false, deleting: false, dragOver: false, progress: 0 },
    };
  }

  requestResetEditor(editor: EpisodeEditorState): void {
    this.resetConfirmModalEditor = editor;
    this.resetConfirmModalOpen = true;
  }

  cancelResetEditor(): void {
    this.resetConfirmModalOpen = false;
    this.resetConfirmModalEditor = null;
  }

  confirmResetEditor(): void {
    if (!this.resetConfirmModalEditor) {
      this.cancelResetEditor();
      return;
    }

    const editor = this.resetConfirmModalEditor;
    this.cancelResetEditor();
    this.resetEditor(editor);
  }

  private buildEmptyFormModel(): EpisodeFormState {
    return {
      episodeId: this.suggestedNextEpisodeId,
      title: '',
      hashtags: '',
      instagramCaptionMentions: [],
      instagramHashtags: [],
      summary: '',
      pubDate: this.suggestedNextPubDate,
      explicit: 'no',
      duration: '',
      bytes: undefined,
      episodeNumber: this.suggestedNextEpisodeNumber,
      episodeType: 'Nenhum',
      authors: [],
      guests: [this.buildEmptyEntry()],
      tags: ['podcast', 'rpg', 'dragaocareca', 'humor'],
      citations: [this.buildEmptyEntry()],
      youtube: '',
      spotifyId: '',
      musicCredits: [this.buildEmptyEntry()],
      coverCredits: [],
      fileName: '',
      coverFileName: '',
      coverLowFileName: '',
      trailerFileName: '',
      episodeVideoFileName: '',
      episodeVideoBytes: null,
      episodeVideoStaged: false,
      episodeVideoPendingFileName: '',
      episodeVideoPendingBytes: null,
      transcriptFileName: '',
      transcriptStatus: 'idle',
      transcriptUpdatedAt: '',
      transcriptStartedAt: null,
      transcriptError: '',
      transcriptProgress: null,
      summaryStatus: 'idle',
      summaryUpdatedAt: '',
      summaryStartedAt: null,
      summaryError: '',
      summaryProgress: null,
      summaryManuallyEdited: false,
    };
  }

  private buildEmptyEntry(): StructuredEntry {
    return {
      name: '',
      links: [],
      draftLabel: '',
      draftUrl: '',
      suggestions: [],
      suggestionsOpen: false,
    };
  }

  private ensureAddEditorDefaults(): void {
    if (this.addDraftRestored) {
      return;
    }
    if (this.addEditorState.editingEpisodeId !== null) {
      return;
    }

    this.syncAddEditorId();
    this.syncAddEditorEpisodeNumber();
    this.addEditorState.formModel.pubDate = this.suggestedNextPubDate;
    this.applyConfiguredParticipantDefaults(this.addEditorState);
  }

  private applyConfiguredParticipantDefaults(editor: EpisodeEditorState): void {
    if (editor.editingEpisodeId !== null) {
      return;
    }

    const availableNames = new Set(this.memberOptions.map((member) => member.name));
    editor.selectedMembers = this.configuredParticipantNames.filter((name) => availableNames.has(name));
  }

  private scheduleAddEditorDefaults(): void {
    window.setTimeout(() => {
      this.ensureAddEditorDefaults();
    }, 0);
  }

  private openDuplicateEpisodeIdModal(): void {
    this.duplicateEpisodeIdModalMessage =
      'This ID is already being used by an episode. Please select a new Id or go to edit tab if you want to update it';
    this.duplicateEpisodeIdModalOpen = true;
    window.setTimeout(() => {
      this.syncAddEditorId();
    }, 0);
    this.errorMessage = '';
    this.successMessage = '';
  }

  private openDuplicateEpisodeNumberModal(): void {
    this.duplicateEpisodeNumberModalMessage =
      'This episode number is already being used by an episode. Please select a new number or go to edit tab if you want to update it';
    this.duplicateEpisodeNumberModalOpen = true;
    window.setTimeout(() => {
      this.syncAddEditorEpisodeNumber();
    }, 0);
    this.errorMessage = '';
    this.successMessage = '';
  }

  buildPayload(editor: EpisodeEditorState): EpisodeWriteInput {
    return {
      episodeId: editor.formModel.episodeId,
      title: editor.formModel.title,
      summary: editor.formModel.summary,
      pubDate: this.toIsoDateTime(editor.formModel.pubDate),
      duration: editor.formModel.duration,
      explicit: editor.formModel.explicit,
      bytes: editor.formModel.bytes,
      episodeNumber: editor.formModel.episodeNumber,
      episodeType: editor.formModel.episodeType,
      authors: [...editor.selectedMembers],
      guests: this.serializeStructuredEntries(editor.formModel.guests),
      tags: editor.formModel.tags ?? [],
      citations: this.serializeStructuredEntries(editor.formModel.citations),
      fileName: editor.formModel.fileName,
      coverFileName: editor.formModel.coverFileName,
      coverLowFileName: editor.formModel.coverLowFileName,
      trailerFileName: editor.formModel.trailerFileName,
      episodeVideoFileName: editor.formModel.episodeVideoFileName,
      youtube: editor.formModel.youtube,
      spotifyId: editor.formModel.spotifyId,
      musicCredits: this.serializeStructuredEntries(
        editor.formModel.musicCredits.filter((entry) => this.isCompleteMusicCredit(entry))
      ),
      coverCredits: editor.formModel.coverCredits ?? [],
      instagramCaptionMentions: this.normalizeInstagramMentions(editor.formModel.instagramCaptionMentions),
      instagramHashtags: this.normalizeInstagramHashtags(editor.formModel.instagramHashtags),
    };
  }

  normalizeInstagramMentions(values: string[]): string[] {
    return [...new Set(values.map((value) => value.trim().replace(/^@+/, '').toLowerCase()).filter((value) => /^[a-z0-9._]{1,30}$/i.test(value)).map((value) => `@${value}`))];
  }

  normalizeInstagramHashtags(values: string[]): string[] {
    return [...new Set(values.map((value) => value.trim().replace(/^#+/, '').toLowerCase()).filter((value) => /^[\p{L}\p{N}_-]{1,100}$/u.test(value)).map((value) => `#${value}`))].slice(0, 5);
  }

  getInstagramHashtagCandidates(editor: EpisodeEditorState): string[] {
    const snapshot = editor.formModel.suggestedTags;
    if (!snapshot || snapshot.status !== 'done') return [];
    const candidates = [
      ...(snapshot.candidates ?? []).map((candidate) => candidate.displayTag),
      ...snapshot.suggestions.map((suggestion) => suggestion.displayTag),
    ];
    return [...new Set(candidates.flatMap((candidate) => this.normalizeInstagramHashtags([candidate])))];
  }

  isInstagramHashtagSelected(editor: EpisodeEditorState, tag: string): boolean {
    const normalized = this.normalizeInstagramHashtags([tag])[0];
    return Boolean(normalized && editor.formModel.instagramHashtags.includes(normalized));
  }

  toggleInstagramHashtagCandidate(editor: EpisodeEditorState, tag: string): void {
    const normalized = this.normalizeInstagramHashtags([tag])[0];
    if (!normalized) return;
    editor.instagramHashtagsManuallyEdited = true;
    const selected = this.normalizeInstagramHashtags(editor.formModel.instagramHashtags);
    const existingIndex = selected.indexOf(normalized);
    if (existingIndex >= 0) {
      selected.splice(existingIndex, 1);
    } else if (selected.length < 5) {
      selected.push(normalized);
    }
    editor.formModel.instagramHashtags = selected;
  }

  addInstagramMention(editor: EpisodeEditorState): void { editor.formModel.instagramCaptionMentions.push('@'); }
  removeInstagramMention(editor: EpisodeEditorState, index: number): void { editor.formModel.instagramCaptionMentions.splice(index, 1); }
  addInstagramHashtag(editor: EpisodeEditorState): void {
    editor.instagramHashtagsManuallyEdited = true;
    editor.formModel.instagramHashtags.push('#');
  }
  removeInstagramHashtag(editor: EpisodeEditorState, index: number): void {
    editor.instagramHashtagsManuallyEdited = true;
    editor.formModel.instagramHashtags.splice(index, 1);
  }
  moveInstagramHashtag(editor: EpisodeEditorState, index: number, delta: number): void {
    const target = index + delta;
    if (target < 0 || target >= editor.formModel.instagramHashtags.length) return;
    editor.instagramHashtagsManuallyEdited = true;
    const values = editor.formModel.instagramHashtags;
    [values[index], values[target]] = [values[target], values[index]];
  }

  getInstagramCaptionPreview(editor: EpisodeEditorState): string {
    const mentions = this.normalizeInstagramMentions(editor.formModel.instagramCaptionMentions).join(' ');
    const hashtags = this.normalizeInstagramHashtags(editor.formModel.instagramHashtags).join(' ');
    return [editor.formModel.title.trim(), editor.formModel.summary.trim(), mentions, hashtags].filter(Boolean).join('\n\n').slice(0, 2200);
  }

  onEpisodeIdChange(editor: EpisodeEditorState, value: number | string): void {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) {
      return;
    }

    editor.formModel.episodeId = Math.trunc(parsed);

    if (editor !== this.addEditorState) {
      return;
    }

    if (!Number.isInteger(editor.formModel.episodeId) || editor.formModel.episodeId <= 0) {
      return;
    }

    if (this.episodes.some((episode) => episode.episodeId === editor.formModel.episodeId)) {
      this.openDuplicateEpisodeIdModal();
      return;
    }

    editor.formModel.episodeNumber = editor.formModel.episodeId;
  }

  onEpisodeNumberChange(editor: EpisodeEditorState, value: number | string): void {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) {
      return;
    }

    editor.formModel.episodeNumber = Math.trunc(parsed);

    if (editor !== this.addEditorState) {
      return;
    }

    if (this.episodeNumberValidationTimer !== null) {
      clearTimeout(this.episodeNumberValidationTimer);
      this.episodeNumberValidationTimer = null;
    }

    if (!Number.isInteger(editor.formModel.episodeNumber) || editor.formModel.episodeNumber <= 0) {
      return;
    }

    const currentValue = editor.formModel.episodeNumber;
    this.episodeNumberValidationTimer = window.setTimeout(() => {
      this.episodeNumberValidationTimer = null;
      if (editor !== this.addEditorState) {
        return;
      }

      if (this.isDuplicateEpisodeNumber(currentValue, null) && this.addTabActive) {
        this.openDuplicateEpisodeNumberModal();
      }
    }, this.episodeNumberValidationDelayMs);
  }

  closeDuplicateEpisodeIdModal(): void {
    this.duplicateEpisodeIdModalOpen = false;
    this.duplicateEpisodeIdModalMessage = '';
    this.syncAddEditorId();
  }

  closeDuplicateEpisodeNumberModal(): void {
    this.duplicateEpisodeNumberModalOpen = false;
    this.duplicateEpisodeNumberModalMessage = '';
    this.syncAddEditorEpisodeNumber();
  }

  private syncAddEditorId(): void {
    this.addEditorState.formModel = {
      ...this.addEditorState.formModel,
      episodeId: this.suggestedNextEpisodeId,
    };
  }

  private rebaseRestoredAddDraftIfEpisodeIdWasConsumed(): void {
    const editor = this.addEditorState;
    if (editor.editingEpisodeId !== null
      || !this.episodes.some((episode) => episode.episodeId === editor.formModel.episodeId)) {
      return;
    }

    editor.formModel = {
      ...editor.formModel,
      episodeId: this.suggestedNextEpisodeId,
    };
    editor.trailerVideoDraftId = null;
    this.addDraftRestored = true;
    this.persistFormDraft(editor);
    this.successMessage = `The saved draft was moved to the available internal ID ${this.suggestedNextEpisodeId}.`;
    this.apiService.reserveEpisodeDraft(this.suggestedNextEpisodeId).subscribe({
      next: (reservation) => {
        if (editor.formModel.episodeId !== reservation.episodeId) return;
        editor.trailerVideoDraftId = reservation.draftId;
        this.getTrailerVideoState(editor).draftId = reservation.draftId;
        this.persistFormDraft(editor);
        this.restoreEpisodeGenerationPolling(reservation.episodeId, editor);
        this.restoreCurrentYoutubeTrailerJob(editor);
      },
      error: (error) => {
        this.errorMessage = error?.error?.message ?? 'Could not reserve the corrected episode draft.';
      },
    });
  }

  private syncAddEditorEpisodeNumber(): void {
    this.addEditorState.formModel = {
      ...this.addEditorState.formModel,
      episodeNumber: this.suggestedNextEpisodeNumber,
    };
  }

  private syncTranscriptionStatusPolling(episodeId: number, editor: EpisodeEditorState): void {
    if (this.transcriptionTerminalFailures.has(episodeId)) {
      return;
    }

    if (this.transcriptionStatusPollEpisodeId === episodeId && this.transcriptionStatusPollTimer !== null) {
      return;
    }

    this.clearTranscriptionStatusPolling();
    this.transcriptionStatusPollEpisodeId = episodeId;

    const refresh = (): void => {
      this.apiService.getEpisodeTranscriptionStatus(episodeId).subscribe({
        next: (status) => {
          if (editor.formModel.episodeId !== episodeId) {
            this.clearEpisodeGenerationPolling();
            return;
          }

          editor.formModel.transcriptStatus = status.status;
          editor.formModel.transcriptUpdatedAt = status.transcriptUpdatedAt ?? editor.formModel.transcriptUpdatedAt;
          editor.formModel.transcriptStartedAt = status.transcriptStartedAt ?? editor.formModel.transcriptStartedAt ?? null;
          editor.formModel.transcriptError = status.transcriptError ?? '';
          editor.formModel.transcriptRetryAt = status.transcriptRetryAt ?? null;
          editor.formModel.transcriptProgress = status.progress ?? (status.status === 'done' ? 100 : null);
          editor.formModel.transcriptProvider = status.provider;

          if (status.status === 'error') {
            this.transcriptionTerminalFailures.add(episodeId);
            editor.formModel.summaryStatus = 'idle';
            editor.formModel.summaryProgress = null;
            editor.formModel.summaryError = '';
            this.clearEpisodeGenerationPolling();
            return;
          }

          if (status.status === 'done') {
            editor.formModel.transcriptFileName = status.transcriptFileName ?? editor.formModel.transcriptFileName;
            this.clearTranscriptionStatusPolling();
            this.syncSummaryStatusPolling(episodeId, editor);
            return;
          }
        },
        error: (error) => {
          // A failed status request does not mean the background provider job
          // failed. Keep polling and tell the operator that recovery is active.
          editor.formModel.transcriptError = error?.error?.message
            ?? error?.message
            ?? 'Could not check transcription status.';
        },
      });
    };

    this.transcriptionStatusPollTimer = window.setInterval(refresh, 2000);
    refresh();
  }

  private clearTranscriptionStatusPolling(): void {
    if (this.transcriptionStatusPollTimer !== null) {
      clearInterval(this.transcriptionStatusPollTimer);
      this.transcriptionStatusPollTimer = null;
    }
    this.transcriptionStatusPollEpisodeId = null;
  }

  private syncSummaryStatusPolling(episodeId: number, editor: EpisodeEditorState): void {
    if (this.summaryStatusPollEpisodeId === episodeId && this.summaryStatusPollTimer !== null) {
      return;
    }

    this.clearSummaryStatusPolling();
    this.summaryStatusPollEpisodeId = episodeId;
    const generation = (this.generationVersions.get(editor) ?? 0) + 1;
    this.generationVersions.set(editor, generation);

    const refresh = (): void => {
      this.apiService.getEpisodeGeneratedSummaryStatus(episodeId).subscribe({
        next: (status) => {
          if (editor.formModel.episodeId !== episodeId || this.generationVersions.get(editor) !== generation) {
            this.clearEpisodeGenerationPolling();
            return;
          }

          editor.formModel.summaryStatus = status.status;
          editor.formModel.summaryUpdatedAt = status.summaryUpdatedAt ?? editor.formModel.summaryUpdatedAt ?? '';
          editor.formModel.summaryStartedAt = status.summaryStartedAt ?? editor.formModel.summaryStartedAt ?? null;
          editor.formModel.summaryError = status.error ?? '';
          editor.formModel.summaryProgress = status.progress ?? (status.status === 'done' ? 100 : null);
          editor.formModel.summaryProvider = status.provider;
          editor.formModel.suggestedTags = status.suggestedTags;
          this.mergeSuggestedTags(editor, status.suggestedTags);

          if (typeof status.summaryText === 'string' && status.summaryText.trim().length > 0 && !editor.formModel.summaryManuallyEdited) {
            editor.formModel.summary = status.summaryText.trim();
          }

          const suggestedTagsPending = status.suggestedTags?.status === 'pending'
            || status.suggestedTags?.status === 'processing';
          if ((status.status === 'done' || status.status === 'error') && !suggestedTagsPending) {
            this.clearSummaryStatusPolling();
          }
        },
        error: (error) => {
          editor.formModel.summaryStatus = 'error';
          editor.formModel.summaryError = error?.error?.message ?? error?.message ?? 'Could not check summary generation status.';
          this.clearSummaryStatusPolling();
        },
      });
    };

    this.summaryStatusPollTimer = window.setInterval(refresh, 2000);
    refresh();
  }

  private clearSummaryStatusPolling(): void {
    if (this.summaryStatusPollTimer !== null) {
      clearInterval(this.summaryStatusPollTimer);
      this.summaryStatusPollTimer = null;
    }
    this.summaryStatusPollEpisodeId = null;
  }

  private mergeSuggestedTags(editor: EpisodeEditorState, snapshot: SuggestedTagsSnapshot | undefined): void {
    if (!snapshot || snapshot.status !== 'done') {
      return;
    }
    this.seedInstagramHashtags(editor, [
      ...(snapshot.candidates ?? []).map((candidate) => candidate.displayTag),
      ...snapshot.suggestions.map((suggestion) => suggestion.displayTag),
    ]);
    const seen = new Set<string>();
    const merged: string[] = [];
    for (const token of String(editor.formModel.hashtags ?? '').trim().split(/\s+/u).filter(Boolean)) {
      const canonical = this.serializeHashtags(token)[0];
      if (!canonical || seen.has(canonical)) {
        continue;
      }
      seen.add(canonical);
      merged.push(token);
      if (merged.length === 3) {
        break;
      }
    }
    if (merged.length < 3) {
      for (const suggestion of snapshot.suggestions) {
        const canonical = this.serializeHashtags(suggestion.displayTag)[0];
        if (!canonical || seen.has(canonical)) {
          continue;
        }
        seen.add(canonical);
        merged.push(canonical);
        if (merged.length === 3) {
          break;
        }
      }
    }
    editor.formModel.hashtags = merged.join(' ');
  }

  private seedInstagramHashtags(editor: EpisodeEditorState, candidates: string[]): void {
    if (editor.instagramHashtagsManuallyEdited) {
      return;
    }
    const source = candidates.length > 0
      ? candidates
      : this.serializeHashtags(editor.formModel.hashtags);
    editor.formModel.instagramHashtags = this.normalizeInstagramHashtags(source);
  }

  onInstagramHashtagsChange(editor: EpisodeEditorState): void {
    editor.instagramHashtagsManuallyEdited = true;
  }

  onInstagramHashtagsTextChange(editor: EpisodeEditorState, value: string): void {
    editor.instagramHashtagsManuallyEdited = true;
    editor.formModel.instagramHashtags = this.normalizeInstagramHashtags(String(value ?? '').trim().split(/\s+/u).filter(Boolean));
  }

  onInstagramCaptionMentionsTextChange(editor: EpisodeEditorState, value: string): void {
    editor.formModel.instagramCaptionMentions = String(value ?? '').trim().split(/\s+/u).filter(Boolean);
  }

  private clearEpisodeGenerationPolling(): void {
    this.clearTranscriptionStatusPolling();
    this.clearSummaryStatusPolling();
  }

  private buildArtifactOptions(episode: Episode, activeSelection?: EpisodeArtifactSelector[]): EpisodeArtifactOption[] {
    const selected = new Set(activeSelection ?? []);
    return this.artifactDefinitions.map((definition) => {
      const fileName = String(episode[definition.fileField] ?? '').trim();
      const available = fileName.length > 0;
      return {
        selector: definition.selector,
        label: definition.label,
        formatHint: definition.formatHint,
        fileName,
        available,
        checked: available && (activeSelection ? selected.has(definition.selector) : true),
        tooltip: available ? fileName : 'Unavailable — file not uploaded.',
      };
    });
  }

  private storeArtifactJob(snapshot: EpisodeArtifactJobSnapshot): void {
    this.artifactJobs[snapshot.episodeId] = snapshot;
    if (this.artifactModalEpisode?.episodeId === snapshot.episodeId) {
      this.artifactJob = snapshot;
      this.artifactPollingError = '';
      if (snapshot.requested.length > 0 && snapshot.available.length === 0 && snapshot.missing.length >= snapshot.requested.length) {
        this.markArtifactOptionsUnavailable();
        this.artifactModalMessage = 'No selected files are currently available. Review the options and retry.';
      }
    }
    if (snapshot.state === 'completed' || snapshot.state === 'failed') {
      this.clearArtifactJobPolling(snapshot.episodeId, snapshot.jobId);
    }
    if (snapshot.state === 'completed') {
      this.deliverCompletedArtifact(snapshot);
    }
  }

  isArtifactJobActive(snapshot: EpisodeArtifactJobSnapshot | null | undefined): boolean {
    return snapshot?.state === 'pending' || snapshot?.state === 'processing';
  }

  private ensureArtifactJobPolling(episodeId: number, jobId: string): void {
    if (this.artifactJobPollEpisodeId === episodeId && this.artifactJobPollId === jobId && this.artifactJobPollTimer !== null) {
      return;
    }

    this.clearArtifactJobPolling();
    this.artifactJobPollEpisodeId = episodeId;
    this.artifactJobPollId = jobId;
    const refresh = (): void => {
      this.apiService.getEpisodeArtifactJobStatus(episodeId, jobId).subscribe({
        next: (snapshot) => {
          if (this.artifactJobs[episodeId]?.jobId !== jobId) {
            return;
          }
          this.storeArtifactJob(snapshot);
        },
        error: (error) => {
          if (this.artifactJobs[episodeId]?.jobId === jobId) {
            this.artifactPollingError = this.getArtifactErrorMessage(error, 'Could not refresh archive progress. Retrying…');
          }
        },
      });
    };

    this.artifactJobPollTimer = window.setInterval(refresh, 2000);
    refresh();
  }

  private clearArtifactJobPolling(episodeId?: number, jobId?: string): void {
    if (episodeId !== undefined && this.artifactJobPollEpisodeId !== episodeId) {
      return;
    }
    if (jobId !== undefined && this.artifactJobPollId !== jobId) {
      return;
    }
    if (this.artifactJobPollTimer !== null) {
      clearInterval(this.artifactJobPollTimer);
      this.artifactJobPollTimer = null;
    }
    this.artifactJobPollEpisodeId = null;
    this.artifactJobPollId = null;
  }

  private markArtifactOptionsUnavailable(): void {
    this.artifactOptions = this.artifactOptions.map((option) => ({
      ...option,
      available: false,
      checked: false,
      tooltip: 'Unavailable — file not uploaded.',
    }));
  }

  private isArtifactUnavailableResponse(error: unknown): boolean {
    const candidate = error as { status?: number; error?: { status?: number } } | null;
    return candidate?.status === 404 || candidate?.error?.status === 404;
  }

  private getArtifactErrorMessage(error: unknown, fallback: string): string {
    const candidate = error as { message?: string; error?: { message?: string } } | null;
    return candidate?.error?.message ?? candidate?.message ?? fallback;
  }

  private deliverCompletedArtifact(snapshot: EpisodeArtifactJobSnapshot): void {
    if (snapshot.state !== 'completed' || !snapshot.downloadUrl) {
      if (snapshot.state === 'completed' && this.artifactModalEpisode?.episodeId === snapshot.episodeId) {
        this.setArtifactDeliveryError(snapshot.episodeId, 'The completed archive does not include a download URL.');
      }
      return;
    }

    const deliveryKey = this.getArtifactDeliveryKey(snapshot);
    if (this.artifactDeliveryAttempts.has(deliveryKey)) {
      return;
    }
    this.artifactDeliveryAttempts.add(deliveryKey);
    this.artifactDeliveryErrors.delete(snapshot.episodeId);
    this.artifactDeliveryStatus.set(snapshot.episodeId, 'downloading');

    this.apiService.downloadEpisodeArtifact(snapshot.downloadUrl).subscribe({
      next: (response) => this.activateArtifactDownload(snapshot, response),
      error: (error) => this.setArtifactDeliveryError(snapshot.episodeId, this.getArtifactDeliveryErrorMessage(error)),
    });
  }

  private activateArtifactDownload(snapshot: EpisodeArtifactJobSnapshot, response: HttpResponse<Blob>): void {
    let objectUrl: string | null = null;
    let anchor: HTMLAnchorElement | null = null;
    try {
      const filename = this.getArtifactFilename(response.headers.get('Content-Disposition'));
      if (!response.body) {
        throw new Error('The archive response was empty.');
      }
      objectUrl = URL.createObjectURL(response.body);
      this.artifactObjectUrls.add(objectUrl);
      anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = filename;
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      this.artifactDeliveryStatus.set(snapshot.episodeId, 'delivered');
      this.artifactDeliveryErrors.delete(snapshot.episodeId);
    } catch (error) {
      this.setArtifactDeliveryError(snapshot.episodeId, error instanceof Error ? error.message : 'Could not start the archive download.');
    } finally {
      anchor?.remove();
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
        this.artifactObjectUrls.delete(objectUrl);
      }
    }
  }

  private getArtifactFilename(contentDisposition: string | null): string {
    if (!contentDisposition) {
      throw new Error('The server did not provide a safe archive filename.');
    }

    const filenameStarMatch = contentDisposition.match(/(?:^|;)\s*filename\*\s*=\s*([^;]+)/i);
    if (filenameStarMatch) {
      const encoded = filenameStarMatch[1].trim();
      const extendedValue = encoded.match(/^([^']*)'[^']*'(.*)$/);
      if (extendedValue && extendedValue[1].toLowerCase() !== 'utf-8') {
        throw new Error('The server provided an invalid archive filename.');
      }
      const value = extendedValue?.[2] ?? encoded;
      try {
        return this.validateArtifactFilename(decodeURIComponent(value.replace(/^"|"$/g, '')));
      } catch {
        throw new Error('The server provided an invalid archive filename.');
      }
    }

    const filenameMatch = contentDisposition.match(/(?:^|;)\s*filename\s*=\s*("(?:[^"\\]|\\.)*"|[^;]+)/i);
    if (!filenameMatch) {
      throw new Error('The server did not provide a safe archive filename.');
    }
    const rawFilename = filenameMatch[1].trim();
    if (rawFilename.startsWith('"') && !rawFilename.endsWith('"')) {
      throw new Error('The server provided an invalid archive filename.');
    }
    if (!rawFilename.startsWith('"') && rawFilename.includes('"')) {
      throw new Error('The server provided an invalid archive filename.');
    }
    return this.validateArtifactFilename(rawFilename.replace(/^"|"$/g, '').replace(/\\"/g, '"'));
  }

  private validateArtifactFilename(filename: string): string {
    if (!filename || /[\u0000-\u001f\u007f]/.test(filename) || /[\\/]/.test(filename) || filename === '.' || filename === '..') {
      throw new Error('The server provided an invalid archive filename.');
    }
    return filename;
  }

  private getArtifactDeliveryKey(snapshot: EpisodeArtifactJobSnapshot): string {
    return `${snapshot.jobId}|${snapshot.downloadUrl}`;
  }

  private setArtifactDeliveryError(episodeId: number, message: string): void {
    this.artifactDeliveryStatus.set(episodeId, 'error');
    this.artifactDeliveryErrors.set(episodeId, message);
    if (this.artifactModalEpisode?.episodeId === episodeId) {
      this.artifactModalMessage = message;
    }
  }

  private getArtifactDeliveryErrorMessage(error: unknown): string {
    const candidate = error as { status?: number; error?: { status?: number; message?: string }; message?: string } | null;
    const status = candidate?.status ?? candidate?.error?.status;
    if (status === 401 || status === 403) {
      return 'Archive download requires an authenticated session. Retry after signing in again.';
    }
    if (status === 404 || status === 409) {
      return 'This archive has expired or is no longer available. Reset and prepare a new archive.';
    }
    return candidate?.error?.message ?? candidate?.message ?? 'The archive could not be downloaded. Retry this completed archive.';
  }

  private focusArtifactModal(): void {
    const heading = document.querySelector<HTMLElement>('[data-artifact-modal-heading]');
    if (heading) {
      heading.focus();
      return;
    }
    document.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"] input:not([disabled])')?.focus();
  }

  private getTrailerVideoState(editor: EpisodeEditorState): TrailerVideoState {
    let state = this.trailerVideoStates.get(editor);
    if (!state) {
      state = {
        file: null,
        status: 'selected',
        progress: 0,
        error: '',
        subscription: null,
        generation: 0,
        episodeId: editor.formModel.episodeId,
        draftId: editor.trailerVideoDraftId ?? null,
        priorFinalFileName: editor.formModel.trailerVideoFileName ?? '',
      };
      this.trailerVideoStates.set(editor, state);
    }
    return state;
  }

  private setTrailerVideoState(editor: EpisodeEditorState, updates: Partial<TrailerVideoState>): TrailerVideoState {
    const state = this.getTrailerVideoState(editor);
    Object.assign(state, updates);
    return state;
  }

  private cancelTrailerVideoWork(editor: EpisodeEditorState, status: TrailerVideoLifecycle): void {
    const state = this.getTrailerVideoState(editor);
    this.trailerVideoReservations.get(editor)?.unsubscribe();
    this.trailerVideoReservations.delete(editor);
    state.subscription?.unsubscribe();
    state.subscription = null;
    state.generation += 1;
    if (status === 'canceled') {
      state.status = state.file ? 'canceled' : 'selected';
    } else {
      state.status = status;
    }
    state.progress = 0;
  }

  private reserveTrailerVideoDraft(editor: EpisodeEditorState, generation: number, file: File): void {
    const state = this.getTrailerVideoState(editor);
    const episodeId = editor.formModel.episodeId;
    const existing = editor.trailerVideoDraftId;
    if (existing) {
      this.startTrailerVideoUpload(editor, episodeId, existing, file, generation);
      return;
    }
    this.trailerVideoReservations.get(editor)?.unsubscribe();
    const reservation = this.apiService.reserveEpisodeDraft(episodeId).subscribe({
      next: (value: EpisodeTrailerVideoDraftReservation) => {
        if (state.generation !== generation || state.file !== file || editor.formModel.episodeId !== episodeId) {
          return;
        }
        editor.trailerVideoDraftId = value.draftId;
        state.draftId = value.draftId;
        this.startTrailerVideoUpload(editor, episodeId, value.draftId, file, generation);
      },
      error: (error) => {
        if (state.generation !== generation || state.file !== file) {
          return;
        }
        state.status = 'failed';
        state.error = error?.error?.message ?? 'Could not reserve the trailer video draft.';
      },
    });
    this.trailerVideoReservations.set(editor, reservation);
  }

  private startTrailerVideoUpload(editor: EpisodeEditorState, episodeId: number, draftId: string | null, file: File, generation: number): void {
    const state = this.getTrailerVideoState(editor);
    state.subscription?.unsubscribe();
    state.subscription = null;
    state.status = 'uploading';
    state.progress = 0;
    state.error = '';
    state.episodeId = episodeId;
    state.draftId = draftId;
    state.subscription = this.apiService.uploadEpisodeTrailerVideo(
      episodeId,
      draftId,
      file,
      editor === this.addEditorState,
    ).pipe(
      finalize(() => {
        if (state.generation === generation) {
          state.subscription = null;
        }
      }),
    ).subscribe({
      next: (event) => {
        if (state.generation !== generation || state.file !== file || state.episodeId !== editor.formModel.episodeId) {
          return;
        }
        if (event.type === HttpEventType.UploadProgress) {
          const total = event.total ?? file.size;
          state.progress = total > 0 ? Math.round((100 * event.loaded) / total) : 0;
          return;
        }
        if (event.type !== HttpEventType.Response || !event.body) {
          return;
        }
        const response = event.body as EpisodeTrailerVideoUploadResponse;
        if (response.state === 'staged') {
          state.status = 'staged';
          state.progress = 100;
        } else {
          state.status = 'finalized';
          state.progress = 100;
          editor.formModel.trailerVideoFileName = response.trailerVideoFileName ?? editor.formModel.trailerVideoFileName;
          state.priorFinalFileName = editor.formModel.trailerVideoFileName ?? state.priorFinalFileName;
        }
        this.successMessage = response.message || 'Trailer video staged.';
      },
      error: (error) => {
        if (state.generation !== generation || state.file !== file) {
          return;
        }
        state.status = 'failed';
        state.progress = 0;
        state.error = error?.error?.message ?? 'Could not upload trailer video.';
        this.errorMessage = state.error;
      },
    });
  }

  uploadMedia(editor: EpisodeEditorState, kind: UploadKind, file: File): void {
    this.errorMessage = '';
    this.successMessage = '';

    if (!this.canUpload(editor)) {
      this.errorMessage = 'Enter a valid episode ID before uploading media files.';
      return;
    }

    if (editor === this.addEditorState
      && this.episodes.some((episode) => episode.episodeId === editor.formModel.episodeId)) {
      this.rebaseRestoredAddDraftIfEpisodeIdWasConsumed();
    }

    const episodeId = editor.formModel.episodeId;
    if (!Number.isInteger(episodeId) || episodeId <= 0) {
      this.errorMessage = 'Enter a valid episode ID before uploading media files.';
      return;
    }

    const definition = this.uploadDefinitions.find((item) => item.kind === kind);
    if (!definition) {
      this.errorMessage = 'Invalid upload type.';
      return;
    }

    if (kind === 'trailerVideo') {
      const state = this.getTrailerVideoState(editor);
      this.clearYoutubeTrailerJobPolling(editor);
      this.cancelTrailerVideoWork(editor, 'canceled');
      state.file = file;
      state.status = 'selected';
      state.error = '';
      state.episodeId = episodeId;
      state.priorFinalFileName = editor.formModel.trailerVideoFileName ?? state.priorFinalFileName;
      const generation = state.generation;
      if (editor.editingEpisodeId) {
        this.startTrailerVideoUpload(editor, episodeId, null, file, generation);
      } else {
        this.reserveTrailerVideoDraft(editor, generation, file);
      }
      return;
    }

    if (kind === 'episodeVideo') {
      const generation = (this.episodeVideoUploadGenerations.get(editor) ?? 0) + 1;
      this.episodeVideoUploadGenerations.set(editor, generation);
      this.episodeVideoUploadSubscriptions.get(editor)?.unsubscribe();
      this.episodeVideoUploadSubscriptions.delete(editor);
      const retryFiles = this.retryableUploadFiles.get(editor) ?? {};
      retryFiles.episodeVideo = file;
      this.retryableUploadFiles.set(editor, retryFiles);
      const oldPreview = this.episodeVideoPreviewUrls.get(editor);
      if (oldPreview) URL.revokeObjectURL(oldPreview);
      this.episodeVideoPreviewUrls.set(editor, URL.createObjectURL(file));
      if (editor.editingEpisodeId || editor.trailerVideoDraftId) {
        this.startEpisodeVideoUpload(editor, episodeId, editor.trailerVideoDraftId ?? null, file, generation);
      } else {
        this.uploadStates.episodeVideo = { busy: true, deleting: false, dragOver: false, progress: 0 };
        this.apiService.reserveEpisodeDraft(episodeId).subscribe({
          next: (reservation) => {
            if (this.episodeVideoUploadGenerations.get(editor) !== generation) return;
            editor.trailerVideoDraftId = reservation.draftId;
            this.startEpisodeVideoUpload(editor, episodeId, reservation.draftId, file, generation);
          },
          error: (error) => {
            if (this.episodeVideoUploadGenerations.get(editor) !== generation) return;
            this.uploadStates.episodeVideo = { busy: false, deleting: false, dragOver: false, progress: 0 };
            this.errorMessage = error?.error?.message ?? 'Could not reserve the new episode before staging its video.';
          },
        });
      }
      return;
    }

    const changesTrailerSource = kind === 'trailer' || kind === 'cover';
    if (changesTrailerSource) {
      this.invalidateTrailerCandidateForSourceChange(editor);
    }

    if (kind === 'audio') {
      const retryFiles = this.retryableUploadFiles.get(editor) ?? {};
      retryFiles[kind] = file;
      this.retryableUploadFiles.set(editor, retryFiles);
      this.transcriptionTerminalFailures.delete(episodeId);
      editor.formModel.transcriptStatus = 'pending';
      editor.formModel.transcriptUpdatedAt = new Date().toISOString();
      editor.formModel.transcriptStartedAt = null;
      editor.formModel.transcriptError = '';
      editor.formModel.transcriptRetryAt = null;
      editor.formModel.transcriptProgress = 0;
      // A new transcript starts a new suggestion cycle; do not keep stale summary state.
      editor.formModel.summaryStatus = 'pending';
      editor.formModel.summaryUpdatedAt = '';
      editor.formModel.summaryStartedAt = null;
      editor.formModel.summaryError = '';
      editor.formModel.summaryProgress = 0;
      editor.formModel.summaryManuallyEdited = false;
      editor.formModel.summary = '';
      this.successMessage = 'Audio upload started. Transcription will start as soon as the file is staged.';
    }

    this.uploadStates[kind] = { busy: true, deleting: false, dragOver: false, progress: 0 };

    this.getUploadRequest(editor, kind, episodeId, file)
      .pipe(finalize(() => {
        this.uploadStates[kind] = { ...this.uploadStates[kind], busy: false, dragOver: false };
      }))
      .subscribe({
        next: (event) => {
          if (event.type === HttpEventType.UploadProgress) {
            const total = event.total ?? file.size;
            const progress = total > 0 ? Math.round((100 * event.loaded) / total) : 0;
            this.uploadStates[kind] = { ...this.uploadStates[kind], progress };
            return;
          }

          if (event.type === HttpEventType.Response) {
            const episode = event.body as (Episode & { message?: string }) | null;
            if (!episode) {
              return;
            }
            if (kind === 'audio' && !this.hasConfirmedAudioMetadata(episode)) {
              this.errorMessage = 'Episode audio upload did not return confirmed duration and bytes metadata.';
              this.successMessage = '';
              this.uploadStates[kind] = { ...this.uploadStates[kind], progress: 0 };
              return;
            }
            const returnedFileName = episode[definition.fileField];
            if (typeof returnedFileName === 'string') {
              editor.formModel[definition.fileField] = returnedFileName;
            }
            if (typeof episode.transcriptStatus !== 'undefined') {
              editor.formModel.transcriptStatus = episode.transcriptStatus;
            }
            if (typeof episode.transcriptUpdatedAt !== 'undefined') {
              editor.formModel.transcriptUpdatedAt = episode.transcriptUpdatedAt;
            }
            if (typeof episode.transcriptStartedAt !== 'undefined') {
              editor.formModel.transcriptStartedAt = episode.transcriptStartedAt;
            }
            if (typeof episode.transcriptError !== 'undefined') {
              editor.formModel.transcriptError = episode.transcriptError;
            }
            if (typeof episode.transcriptRetryAt !== 'undefined') {
              editor.formModel.transcriptRetryAt = episode.transcriptRetryAt;
            }
            if (typeof episode.transcriptProgress !== 'undefined') {
              editor.formModel.transcriptProgress = episode.transcriptProgress;
            } else if (episode.transcriptStatus === 'done') {
              editor.formModel.transcriptProgress = 100;
            }
            if (kind === 'audio') {
              editor.formModel.duration = episode.duration as string;
              editor.formModel.bytes = episode.bytes as number;
              this.syncTranscriptionStatusPolling(episodeId, editor);
              if (episode.transcriptStatus === 'error') {
                this.clearEpisodeGenerationPolling();
              }
            }
            this.successMessage = `${definition.label} staged.`;
            if (episode.message) {
              this.successMessage = episode.message;
            }
            this.uploadStates[kind] = { ...this.uploadStates[kind], progress: 100 };
            if (changesTrailerSource) {
              this.loadCurrentTrailerCandidate(editor);
            }
          }
        },
        error: (error) => {
          this.errorMessage = error?.error?.message ?? `Could not upload ${definition.label.toLowerCase()}.`;
          this.uploadStates[kind] = { ...this.uploadStates[kind], progress: 0 };
          if (changesTrailerSource) {
            this.loadCurrentTrailerCandidate(editor);
          }
        },
      });
  }

  deleteUpload(editor: EpisodeEditorState, kind: UploadKind): void {
    if (!this.canUpload(editor)) {
      this.errorMessage = 'Enter a valid episode ID before deleting media files.';
      return;
    }

    const episodeId = editor.formModel.episodeId;
    if (!Number.isInteger(episodeId) || episodeId <= 0) {
      this.errorMessage = 'Enter a valid episode ID before deleting media files.';
      return;
    }

    const definition = this.uploadDefinitions.find((item) => item.kind === kind);
    if (!definition) {
      this.errorMessage = 'Invalid delete type.';
      return;
    }

    if (!this.hasUploadedFile(editor, kind)) {
      this.successMessage = `${definition.label} is already empty.`;
      return;
    }

    this.errorMessage = '';
    this.successMessage = '';

    const changesTrailerSource = kind === 'trailer' || kind === 'cover';
    if (changesTrailerSource && editor.editingEpisodeId === episodeId) {
      this.invalidateTrailerCandidateForSourceChange(editor);
    }

    if (kind === 'trailerVideo') {
      this.clearYoutubeTrailerJobPolling(editor);
      this.cancelTrailerVideoWork(editor, 'canceled');
      // Draft reservations create a hidden server-side episode identity, so
      // cleanup must go through the API even before the episode is saved.
      if (!editor.editingEpisodeId && !editor.trailerVideoDraftId) {
        editor.formModel.trailerVideoFileName = '';
        this.setTrailerVideoState(editor, { file: null, status: 'selected', priorFinalFileName: '' });
        this.successMessage = 'Trailer video removed from the draft.';
        return;
      }
      this.apiService.deleteYoutubeTrailerVideo(episodeId).subscribe({
        next: () => {
          editor.formModel.trailerVideoFileName = '';
          editor.trailerVideoDraftId = null;
          this.setTrailerVideoState(editor, { file: null, status: 'selected', priorFinalFileName: '' });
          this.successMessage = 'Trailer video and associated YouTube videos removed.';
        },
        error: (error) => {
          this.errorMessage = error?.error?.message ?? 'Could not remove the trailer video and YouTube video.';
        },
      });
      return;
    }

    this.uploadStates[kind] = { ...this.uploadStates[kind], deleting: true };

    this.getDeleteRequest(kind, episodeId)
      .pipe(finalize(() => {
        this.uploadStates[kind] = { ...this.uploadStates[kind], deleting: false, progress: 0 };
      }))
      .subscribe({
        next: (episode) => {
          editor.formModel[definition.fileField] = episode[definition.fileField] ?? '';
          this.successMessage = `${definition.label} removed.`;
          if (changesTrailerSource && editor.editingEpisodeId === episodeId) {
            this.loadCurrentTrailerCandidate(editor);
          }
        },
        error: (error) => {
          this.errorMessage = error?.error?.message ?? `Could not delete ${definition.label.toLowerCase()}.`;
          if (changesTrailerSource && editor.editingEpisodeId === episodeId) {
            this.loadCurrentTrailerCandidate(editor);
          }
        },
      });
  }

  private getUploadRequest(editor: EpisodeEditorState, kind: UploadKind, episodeId: number, file: File) {
    const createIntent = editor === this.addEditorState;
    switch (kind) {
      case 'audio':
        return this.apiService.uploadEpisodeAudio(episodeId, file, createIntent);
      case 'trailer':
        return this.apiService.uploadEpisodeTrailer(episodeId, file, createIntent);
      case 'trailerVideo':
        throw new Error('Trailer video uploads use the draft-aware upload flow.');
      case 'episodeVideo':
        throw new Error('Episode video uploads use the draft-aware upload flow.');
      case 'cover':
        return this.apiService.uploadEpisodeCover(episodeId, file, createIntent);
      case 'coverLow':
        return this.apiService.uploadEpisodeCoverWebp(episodeId, file, createIntent);
    }
  }

  private startEpisodeVideoUpload(editor: EpisodeEditorState, episodeId: number, draftId: string | null, file: File, generation: number): void {
    this.errorMessage = '';
    this.successMessage = '';
    this.uploadStates.episodeVideo = { busy: true, deleting: false, dragOver: false, progress: 0 };
    const subscription = this.apiService.uploadEpisodeVideo(episodeId, draftId, file, editor === this.addEditorState)
      .pipe(finalize(() => {
        if (this.episodeVideoUploadGenerations.get(editor) !== generation) return;
        this.uploadStates.episodeVideo = { ...this.uploadStates.episodeVideo, busy: false, dragOver: false };
        this.episodeVideoUploadSubscriptions.delete(editor);
      }))
      .subscribe({
        next: (event) => {
          if (this.episodeVideoUploadGenerations.get(editor) !== generation) return;
          if (event.type === HttpEventType.UploadProgress) {
            const total = event.total ?? file.size;
            this.uploadStates.episodeVideo = {
              ...this.uploadStates.episodeVideo,
              progress: total > 0 ? Math.round(100 * event.loaded / total) : 0,
            };
            return;
          }
          if (event.type === HttpEventType.Response) {
            const response = event.body;
            if (!response) return;
            editor.formModel.episodeVideoStaged = true;
            editor.formModel.episodeVideoPendingFileName = file.name;
            editor.formModel.episodeVideoPendingBytes = response.bytes;
            this.uploadStates.episodeVideo = { ...this.uploadStates.episodeVideo, progress: 100 };
            this.successMessage = response.message || 'Podcast video staged. Save the episode to publish it in the feed.';
            this.persistFormDrafts();
          }
        },
        error: (error) => {
          if (this.episodeVideoUploadGenerations.get(editor) !== generation) return;
          this.uploadStates.episodeVideo = { ...this.uploadStates.episodeVideo, progress: 0 };
          this.errorMessage = error?.error?.message ?? 'Could not stage the podcast video.';
        },
      });
    this.episodeVideoUploadSubscriptions.set(editor, subscription);
  }

  private getDeleteRequest(kind: UploadKind, episodeId: number) {
    if (kind === 'trailerVideo' || kind === 'episodeVideo') {
      throw new Error('Video replacement does not use the legacy delete flow.');
    }
    switch (kind) {
      case 'audio':
        return this.apiService.deleteEpisodeAudio(episodeId);
      case 'trailer':
        return this.apiService.deleteEpisodeTrailer(episodeId);
      case 'cover':
        return this.apiService.deleteEpisodeCover(episodeId);
      case 'coverLow':
        return this.apiService.deleteEpisodeCoverWebp(episodeId);
    }
  }

  private serializeStructuredEntries(entries: StructuredEntry[]): string[] {
    return entries
      .filter((entry) => entry.name.trim().length > 0 || entry.links.length > 0)
      .map((entry) =>
        JSON.stringify({
          name: entry.name.trim(),
          links: entry.links
            .map((link) => ({ label: link.label.trim(), url: link.url.trim() }))
            .filter((link) => link.label.length > 0 || link.url.length > 0),
        })
      );
  }

  private parseStructuredEntries(values: string[]): StructuredEntry[] {
    if (values.length === 0) {
      return [this.buildEmptyEntry()];
    }

    const parsed = values.map((value) => {
      try {
        const decoded = JSON.parse(value) as { name?: string; links?: LinkItem[] };
        const entry: StructuredEntry = {
          name: decoded.name ?? '',
          links: (decoded.links ?? []).map((link) => ({
            label: link.label ?? '',
            url: link.url ?? '',
          })),
          draftLabel: '',
          draftUrl: '',
          suggestions: [],
          suggestionsOpen: false,
        };
        return entry;
      } catch {
        const entry: StructuredEntry = {
          name: value,
          links: [],
          draftLabel: '',
          draftUrl: '',
          suggestions: [],
          suggestionsOpen: false,
        };
        return entry;
      }
    });

    return parsed.length > 0 ? parsed : [this.buildEmptyEntry()];
  }

  private computeSuggestedNextPubDate(episodes: Episode[]): string {
    const validEpisodes = episodes.filter((episode) => Number.isFinite(new Date(episode.pubDate).getTime()));
    if (validEpisodes.length === 0) {
      return this.toDateTimeLocalValue(new Date().toISOString());
    }

    const latest = validEpisodes.reduce((acc, current) => {
      return new Date(current.pubDate).getTime() > new Date(acc.pubDate).getTime() ? current : acc;
    });

    const next = new Date(latest.pubDate);
    next.setDate(next.getDate() + 7);
    return this.toDateTimeLocalValue(next.toISOString());
  }

  private hasConfirmedAudioMetadata(episode: Episode): boolean {
    return typeof episode.duration === 'string'
      && /^\d{2}:\d{2}:\d{2}$/.test(episode.duration)
      && typeof episode.bytes === 'number'
      && Number.isInteger(episode.bytes)
      && episode.bytes >= 0;
  }

  formatBytesAsMegabytes(bytes: number): string {
    const hundredths = Math.floor((bytes * 100 + 500000) / 1000000);
    return `${Math.floor(hundredths / 100)}.${String(hundredths % 100).padStart(2, '0')} MB`;
  }

  private computeSuggestedNextEpisodeId(episodes: Episode[]): number {
    if (episodes.length === 0) {
      return 1;
    }

    const highestEpisodeId = episodes.reduce((max, current) => {
      const currentEpisodeId = Number(current.episodeId);
      if (!Number.isFinite(currentEpisodeId)) {
        return max;
      }
      return Math.max(max, Math.trunc(currentEpisodeId));
    }, 0);

    return highestEpisodeId + 1;
  }

  private computeSuggestedNextEpisodeNumber(episodes: Episode[]): number {
    if (episodes.length === 0) {
      return 1;
    }

    const highestEpisodeNumber = episodes.reduce((max, current) => {
      const currentEpisodeNumber = Number(this.getEpisodeDisplayNumber(current));
      if (!Number.isFinite(currentEpisodeNumber)) {
        return max;
      }
      return Math.max(max, Math.trunc(currentEpisodeNumber));
    }, 0);

    return highestEpisodeNumber + 1;
  }

  getEpisodeDisplayNumber(episode: Episode): number {
    return episode.episodeNumber ?? episode.episodeId;
  }

  private isDuplicateEpisodeNumber(value: number | undefined, currentEpisodeId: number | null): boolean {
    if (value === undefined || !Number.isInteger(value) || value <= 0) {
      return false;
    }

    return this.episodes.some((episode) => {
      if (currentEpisodeId !== null && episode.episodeId === currentEpisodeId) {
        return false;
      }

      return this.getEpisodeDisplayNumber(episode) === value;
    });
  }

  private toDateTimeLocalValue(value: string | Date): string {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) {
      return '';
    }

    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    return `${year}-${month}-${day}T${hours}:${minutes}`;
  }

  private toIsoDateTime(value: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return value;
    }

    return date.toISOString();
  }

  private matchesGuestQuery(episode: Episode, guestQuery: string): boolean {
    return (episode.guests ?? []).some((guest) => {
      const name = this.extractGuestName(guest);
      return name.includes(guestQuery);
    });
  }

  private extractGuestName(guest: string): string {
    try {
      const parsed = JSON.parse(guest) as { name?: string };
      return (parsed.name ?? guest).toLowerCase();
    } catch {
      return guest.toLowerCase();
    }
  }

  private scheduleStructuredEntrySuggestions(editor: EpisodeEditorState, field: 'guests' | 'musicCredits', index: number): void {
    const entry = editor.formModel[field][index];
    const query = entry?.name.trim().toLowerCase() ?? '';
    if (!entry || !query) {
      return;
    }

    this.clearStructuredEntrySuggestionTimer(editor, field, index);
    const sourceEntry = entry;

    const timer = window.setTimeout(() => {
      if (sourceEntry.name.trim().toLowerCase() !== query) {
        return;
      }

      const suggestions = this.structuredEntrySuggestionCache[field]
        .filter((suggestion) => suggestion.name.toLowerCase().includes(query))
        .slice(0, 6)
        .map((suggestion) => ({
          name: suggestion.name,
          links: suggestion.links.map((link) => ({ ...link })),
        }));

      sourceEntry.suggestions = suggestions;
      sourceEntry.suggestionsOpen = suggestions.length > 0;
    }, this.structuredEntrySuggestionDelayMs);

    this.structuredEntrySuggestionTimers.set(entry, timer);
  }

  private clearStructuredEntrySuggestionTimer(editor: EpisodeEditorState, field: 'guests' | 'musicCredits', index: number): void {
    const entry = editor.formModel[field][index];
    if (!entry) {
      return;
    }

    const timer = this.structuredEntrySuggestionTimers.get(entry);
    if (timer !== undefined) {
      clearTimeout(timer);
      this.structuredEntrySuggestionTimers.delete(entry);
    }
  }

  private clearStructuredEntrySuggestionState(editor: EpisodeEditorState, field: 'guests' | 'musicCredits', index: number): void {
    this.clearStructuredEntrySuggestionTimer(editor, field, index);
    const entry = editor.formModel[field][index];
    if (entry) {
      entry.suggestions = [];
      entry.suggestionsOpen = false;
    }
  }

  private rebuildStructuredEntrySuggestionCache(episodes: Episode[]): void {
    this.structuredEntrySuggestionCache.guests = this.buildStructuredEntrySuggestionCache(episodes, 'guests');
    this.structuredEntrySuggestionCache.musicCredits = this.buildStructuredEntrySuggestionCache(episodes, 'musicCredits');
  }

  private buildStructuredEntrySuggestionCache(episodes: Episode[], field: 'guests' | 'musicCredits'): StructuredEntrySuggestion[] {
    const suggestions = new Map<string, StructuredEntrySuggestion>();

    for (const episode of episodes) {
      const values = episode[field] ?? [];
      for (const value of values) {
        const parsed = this.parseStructuredEntrySuggestionValue(value);
        if (!parsed?.name) {
          continue;
        }

        const key = parsed.name.toLowerCase();
        const existing = suggestions.get(key);
        if (!existing) {
          suggestions.set(key, {
            name: parsed.name,
            links: this.uniqueLinks(parsed.links),
          });
          continue;
        }

        existing.links = this.uniqueLinks([...existing.links, ...parsed.links]);
      }
    }

    return [...suggestions.values()].sort((left, right) => left.name.localeCompare(right.name));
  }

  private loadStructuredEntryCatalog(): void {
    this.apiService.listStructuredEntryCatalog().subscribe({
      next: (catalog) => {
        this.mergeStructuredEntryCatalogIntoCache(catalog);
      },
      error: () => {
        // Keep the episode-derived cache when the normalized catalog is unavailable.
      },
    });
  }

  private mergeStructuredEntryCatalogIntoCache(catalog: StructuredEntryCatalogResponse): void {
    this.structuredEntrySuggestionCache.guests = this.mergeSuggestionSources(
      this.structuredEntrySuggestionCache.guests,
      catalog.guests
    );
    this.structuredEntrySuggestionCache.musicCredits = this.mergeSuggestionSources(
      this.structuredEntrySuggestionCache.musicCredits,
      catalog.musicCredits
    );
  }

  private mergeSuggestionSources(
    primary: StructuredEntrySuggestion[],
    secondary: Array<{ name: string; links: Array<{ label: string; url: string }> }>
  ): StructuredEntrySuggestion[] {
    const merged = new Map<string, StructuredEntrySuggestion>();

    for (const source of [...primary, ...secondary]) {
      const name = source.name.trim();
      if (!name) {
        continue;
      }

      const key = name.toLowerCase();
      const existing = merged.get(key);
      if (!existing) {
        merged.set(key, {
          name,
          links: this.uniqueLinks(source.links),
        });
        continue;
      }

      existing.links = this.uniqueLinks([...existing.links, ...source.links]);
    }

    return [...merged.values()].sort((left, right) => left.name.localeCompare(right.name));
  }

  private uniqueLinks(links: Array<{ label: string; url: string }>): LinkItem[] {
    const unique = new Map<string, LinkItem>();

    for (const link of links) {
      const label = link.label.trim();
      const url = this.normalizeReferenceUrl(link.url);
      if (!label && !url) {
        continue;
      }

      const key = `${label.toLowerCase()}|${url.toLowerCase()}`;
      if (!unique.has(key)) {
        unique.set(key, { label, url });
      }
    }

    return [...unique.values()];
  }

  private normalizeReferenceUrl(value: string): string {
    const trimmed = value.trim();
    if (!trimmed) {
      return '';
    }

    const prepared = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed.replace(/^\/\//, '')}`;
    try {
      const parsed = new URL(prepared);
      parsed.hash = '';
      parsed.search = '';
      parsed.hostname = parsed.hostname.replace(/^www\./i, '').toLowerCase();
      parsed.pathname = parsed.pathname.replace(/\/+$/, '') || '/';
      return `${parsed.protocol}//${parsed.hostname}${parsed.pathname}`;
    } catch {
      return trimmed
        .replace(/^https?:\/\//i, '')
        .replace(/^www\./i, '')
        .replace(/\/+$/, '');
    }
  }

  private parseStructuredEntrySuggestionValue(value: string): StructuredEntrySuggestion | null {
    const fallbackName = value.trim();
    if (!fallbackName) {
      return null;
    }

    try {
      const decoded = JSON.parse(value) as { name?: string; links?: Array<Partial<LinkItem>> };
      const name = (decoded.name ?? fallbackName).trim();
      const links = (decoded.links ?? [])
        .map((link) => ({
          label: (link.label ?? '').trim(),
          url: (link.url ?? '').trim(),
        }))
        .filter((link) => link.label.length > 0 || link.url.length > 0);

      return name ? { name, links } : null;
    } catch {
      return { name: fallbackName, links: [] };
    }
  }
}
