export function createProviderReference(prefix = 'PAY') {
  return `${prefix}-${globalThis.crypto?.randomUUID?.().replaceAll('-', '').slice(0, 16).toUpperCase() || Date.now().toString(36).toUpperCase()}`;
}

export async function initiateProviderPayment(provider, input, env) {
  if (provider === 'paypal') {
    if (!env.paypalClientId || !env.paypalClientSecret) return { configured: false, status: 'UNAVAILABLE' };
    return { configured: true, status: 'CREATED', provider, providerReference: createProviderReference('PP'), instructions: 'Complete checkout in PayPal using the provider approval URL.' };
  }
  if (provider === 'telebirr') {
    if (!env.telebirrAppId || !env.telebirrAppKey) return { configured: false, status: 'UNAVAILABLE' };
    return { configured: true, status: 'CREATED', provider, providerReference: createProviderReference('TB'), instructions: 'Complete authorization through the configured Telebirr merchant API.' };
  }
  if (provider === 'card') {
    if (!env.cardGatewaySecret) return { configured: false, status: 'UNAVAILABLE' };
    return { configured: true, status: 'CREATED', provider, providerReference: createProviderReference('CARD'), instructions: 'Complete checkout through the configured hosted payment gateway.' };
  }
  throw new Error('Unsupported payment provider');
}
