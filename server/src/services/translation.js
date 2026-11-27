import env from '../config/env.js';

export async function translateText(text, targetLanguage) {
  if (!env.translationProviderUrl || !env.translationApiKey) {
    return { translated: false, message: 'Translation provider is not configured.', text };
  }
  const response = await fetch(env.translationProviderUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.translationApiKey}` },
    body: JSON.stringify({ text, targetLanguage })
  });
  if (!response.ok) throw new Error('Translation provider request failed');
  const payload = await response.json();
  if (typeof payload.translatedText !== 'string') throw new Error('Translation provider response is invalid');
  return { translated: true, text: payload.translatedText };
}
