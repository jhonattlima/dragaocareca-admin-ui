import { getInstagramHashtagCandidates, normalizeInstagramHashtags, seedInstagramHashtags, toggleInstagramHashtagCandidate } from './instagram-hashtag-curation';
import type { SuggestedTagsSnapshot } from '../../core/api.service';

const snapshot = (tags: string[]): SuggestedTagsSnapshot => ({
  status: 'done',
  version: 1,
  updatedAt: '2026-12-27T00:00:00.000Z',
  startedAt: null,
  finishedAt: '2026-12-27T00:00:01.000Z',
  retryAt: null,
  errorCategory: null,
  promptVersion: 'fixture',
  provider: 'gemini',
  candidates: tags.map((tag) => ({ displayTag: tag, normalizedTag: tag.toLowerCase() })),
  suggestions: [],
});

describe('Instagram hashtag curation', () => {
  it('offers the full candidate pool and preselects the first five in provider order', () => {
    const candidates = getInstagramHashtagCandidates(snapshot(Array.from({ length: 30 }, (_, index) => `#topic${index + 1}`)));
    expect(candidates).toHaveSize(30);
    expect(seedInstagramHashtags(candidates, [], false)).toEqual(['#topic1', '#topic2', '#topic3', '#topic4', '#topic5']);
  });

  it('lets an operator swap candidates and never selects more than five', () => {
    const candidates = getInstagramHashtagCandidates(snapshot(Array.from({ length: 7 }, (_, index) => `#topic${index + 1}`)));
    let selected = seedInstagramHashtags(candidates, [], false);
    selected = toggleInstagramHashtagCandidate(selected, '#topic6');
    expect(selected).toHaveSize(5);
    selected = toggleInstagramHashtagCandidate(selected, '#topic2');
    selected = toggleInstagramHashtagCandidate(selected, '#topic6');
    expect(selected).toEqual(['#topic1', '#topic3', '#topic4', '#topic5', '#topic6']);
  });

  it('normalizes manual input and preserves operator choices when candidate polling completes', () => {
    const manual = normalizeInstagramHashtags(['#One', '#two', '#THREE', '#four', '#five', '#six', '#two', 'invalid!']);
    expect(manual).toEqual(['#one', '#two', '#three', '#four', '#five']);
    expect(seedInstagramHashtags(['#generated1', '#generated2'], manual, true)).toEqual(manual);
  });

  it('allows fewer than five when the transcript yields fewer grounded candidates', () => {
    const candidates = getInstagramHashtagCandidates(snapshot(['#tema1', '#tema2']));
    expect(seedInstagramHashtags(candidates, [], false)).toEqual(['#tema1', '#tema2']);
  });

  it('does not copy YouTube hashtags into Instagram when there are no candidates', () => {
    expect(seedInstagramHashtags([], ['#youtube-topic'], false)).toEqual([]);
    expect(seedInstagramHashtags([], ['#manual-instagram'], true)).toEqual(['#manual-instagram']);
  });
});
