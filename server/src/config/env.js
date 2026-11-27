import 'dotenv/config';

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 4000),
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  jwtSecret: process.env.JWT_SECRET || 'development-only-change-me',
  demoMode: process.env.DEMO_MODE === 'true',
  trialDays: Number(process.env.TRIAL_DAYS || 7),
  subscriptionPrice: Number(process.env.SUBSCRIPTION_PRICE_USD || 1),
  supportPhone: process.env.SUPPORT_PHONE || '+2519340166865',
  translationProviderUrl: process.env.TRANSLATION_PROVIDER_URL || '',
  translationApiKey: process.env.TRANSLATION_API_KEY || '',
  paypalClientId: process.env.PAYPAL_CLIENT_ID || '',
  paypalClientSecret: process.env.PAYPAL_CLIENT_SECRET || '',
  telebirrAppId: process.env.TELEBIRR_APP_ID || '',
  telebirrAppKey: process.env.TELEBIRR_APP_KEY || '',
  cardGatewaySecret: process.env.CARD_GATEWAY_SECRET || '',
  cardGatewayWebhookSecret: process.env.CARD_GATEWAY_WEBHOOK_SECRET || '',
  cloudinaryCloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
  cloudinaryApiKey: process.env.CLOUDINARY_API_KEY || '',
  cloudinaryApiSecret: process.env.CLOUDINARY_API_SECRET || ''
};

if (env.nodeEnv === 'production' && env.jwtSecret === 'development-only-change-me') {
  throw new Error('JWT_SECRET must be configured in production');
}

if (env.nodeEnv === 'production') {
  throw new Error('Production startup is disabled: the API currently uses in-memory storage. Configure and verify the PostgreSQL persistence adapter before deploying.');
}

export default env;