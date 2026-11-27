const clip = (value, length) => String(value || '').replace(/\s+/g, ' ').trim().slice(0, length);

export function profileSuggestions(profile = {}) {
  const suggestions = [];
  if (!clip(profile.bio, 600)) suggestions.push('Add a short bio that describes what you value and what you enjoy.');
  else if (clip(profile.bio, 600).length < 80) suggestions.push('Add one concrete hobby or life experience to make your bio more specific.');
  if (!profile.interests?.length) suggestions.push('Choose at least three interests to improve discovery.');
  if (!profile.languages?.length) suggestions.push('Add the languages you use for conversation.');
  if (!profile.idealPartner) suggestions.push('Describe the qualities you seek in a partner, without excluding protected characteristics.');
  if (!profile.photos?.length) suggestions.push('Add a clear, recent profile photo.');
  return suggestions;
}

export function introductionSuggestions(viewer = {}, candidate = {}) {
  const sharedInterests = (viewer.interests || []).filter((item) =>
    (candidate.interests || []).some((other) => String(other).toLowerCase() === String(item).toLowerCase())
  );
  const sharedLanguages = (viewer.languages || []).filter((item) =>
    (candidate.languages || []).some((other) => String(other).toLowerCase() === String(item).toLowerCase())
  );
  const suggestions = [];
  if (sharedInterests.length) suggestions.push(`Ask about ${sharedInterests[0]} or share a favorite experience.`);
  if (sharedLanguages.length) suggestions.push(`Start in ${sharedLanguages[0]} or mention that you would be happy to learn together.`);
  if (candidate.relationshipGoal && normalizedEqual(viewer.relationshipGoal, candidate.relationshipGoal)) suggestions.push(`Mention that you both value ${candidate.relationshipGoal.toLowerCase()}.`);
  if (!suggestions.length) suggestions.push('Start with a genuine question about something in their profile.');
  return suggestions;
}

const normalizedEqual = (left, right) => String(left || '').toLowerCase() === String(right || '').toLowerCase();
