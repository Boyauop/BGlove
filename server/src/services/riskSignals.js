const riskTerms = [
  ['money', 'Requests or mentions money'],
  ['gift card', 'Mentions gift cards'],
  ['crypto', 'Mentions cryptocurrency'],
  ['bank transfer', 'Mentions bank transfers'],
  ['verification code', 'Requests verification codes'],
  ['whatsapp', 'Moves communication to WhatsApp very early'],
  ['telegram', 'Moves communication to Telegram very early'],
  ['urgent', 'Uses urgent pressure language'],
  ['investment', 'Mentions investments']
];

export function analyzeScamRisk(profile = {}, messages = []) {
  const text = [profile.bio, profile.idealPartner, ...messages.map((message) => message.body)]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  const matches = riskTerms.filter(([term]) => text.includes(term)).map(([, reason]) => reason);
  if (!profile.photos?.length) matches.push('No profile photos');
  if (!profile.languages?.length) matches.push('No stated conversation languages');
  const score = Math.min(100, matches.length * 15);
  return { score, risk: score >= 45 ? 'high' : score >= 15 ? 'medium' : 'low', reasons: [...new Set(matches)], notAutomatedModerationDecision: true };
}
