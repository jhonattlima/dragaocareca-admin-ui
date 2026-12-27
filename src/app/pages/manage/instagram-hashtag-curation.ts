import type { SuggestedTagsSnapshot } from '../../core/api.service';

export const MAX_INSTAGRAM_HASHTAGS = 5;

export const normalizeInstagramHashtags = (values: string[]): string[] =>
  [...new Set(values
    .map((value) => value.trim().replace(/^#+/u, '').toLowerCase())
    .filter((value) => /^[\p{L}\p{N}_-]{1,100}$/u.test(value))
    .map((value) => `#${value}`))]
    .slice(0, MAX_INSTAGRAM_HASHTAGS);

export const getInstagramHashtagCandidates = (snapshot?: SuggestedTagsSnapshot): string[] => {
  if (!snapshot || snapshot.status !== 'done') return [];
  const candidates = [
    ...(snapshot.candidates ?? []).map((candidate) => candidate.displayTag),
    ...snapshot.suggestions.map((suggestion) => suggestion.displayTag),
  ];
  return [...new Set(candidates.flatMap((candidate) => normalizeInstagramHashtags([candidate])))];
};

export const seedInstagramHashtags = (candidates: string[], current: string[], manuallyEdited: boolean): string[] => {
  if (manuallyEdited) return normalizeInstagramHashtags(current);
  return normalizeInstagramHashtags(candidates.length > 0 ? candidates : current);
};

export const toggleInstagramHashtagCandidate = (selectedValues: string[], tag: string): string[] => {
  const normalized = normalizeInstagramHashtags([tag])[0];
  if (!normalized) return normalizeInstagramHashtags(selectedValues);
  const selected = normalizeInstagramHashtags(selectedValues);
  const existingIndex = selected.indexOf(normalized);
  if (existingIndex >= 0) {
    selected.splice(existingIndex, 1);
  } else if (selected.length < MAX_INSTAGRAM_HASHTAGS) {
    selected.push(normalized);
  }
  return selected;
};
