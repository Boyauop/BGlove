import { createHash, randomUUID } from 'node:crypto';
import env from '../config/env.js';

export function isCloudinaryConfigured() {
  return Boolean(env.cloudinaryCloudName && env.cloudinaryApiKey && env.cloudinaryApiSecret);
}

function sign(parameters) {
  const serialized = Object.entries(parameters)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join('&');

  return createHash('sha1')
    .update(`${serialized}${env.cloudinaryApiSecret}`)
    .digest('hex');
}

async function parseProviderResponse(response) {
  const body = await response.text();
  if (!body.trim()) throw new Error('Cloudinary returned an empty response.');

  let payload;
  try {
    payload = JSON.parse(body);
  } catch {
    throw new Error('Cloudinary returned an invalid response.');
  }
  if (!response.ok) throw new Error(payload.error?.message || 'Cloudinary request failed.');
  return payload;
}

export async function uploadProfileImage(userId, buffer, contentType) {
  if (!isCloudinaryConfigured()) {
    const error = new Error('Profile photo uploads are not configured. Add Cloudinary credentials to the server environment.');
    error.status = 503;
    throw error;
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const publicId = randomUUID();
  const parameters = {
    folder: `bglove/profiles/${userId}`,
    public_id: publicId,
    timestamp
  };
  const form = new FormData();
  form.set('file', new Blob([buffer], { type: contentType }), `profile.${contentType.split('/')[1]}`);
  form.set('api_key', env.cloudinaryApiKey);
  for (const [key, value] of Object.entries(parameters)) form.set(key, String(value));
  form.set('signature', sign(parameters));

  const response = await fetch(`https://api.cloudinary.com/v1_1/${env.cloudinaryCloudName}/image/upload`, {
    method: 'POST',
    body: form
  });
  const payload = await parseProviderResponse(response);
  if (typeof payload.secure_url !== 'string' || typeof payload.public_id !== 'string') {
    throw new Error('Cloudinary upload response is missing the image reference.');
  }

  return {
    url: payload.secure_url,
    publicId: payload.public_id,
    bytes: payload.bytes
  };
}

export async function deleteProfileImage(publicId) {
  if (!isCloudinaryConfigured()) {
    const error = new Error('Profile photo storage is not configured.');
    error.status = 503;
    throw error;
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const parameters = { public_id: publicId, timestamp };
  const form = new FormData();
  form.set('public_id', publicId);
  form.set('api_key', env.cloudinaryApiKey);
  form.set('timestamp', String(timestamp));
  form.set('signature', sign(parameters));

  const response = await fetch(`https://api.cloudinary.com/v1_1/${env.cloudinaryCloudName}/image/destroy`, {
    method: 'POST',
    body: form
  });
  const payload = await parseProviderResponse(response);
  if (!['ok', 'not found'].includes(payload.result)) {
    throw new Error('Cloudinary did not confirm photo deletion.');
  }
}
