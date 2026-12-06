import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

// Resolve __dirname for ESM modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Always load .env from the root workspace (three levels up from server/src/config/)
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

export const config = {
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '3000', 10),
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  supabase: {
    url: process.env.SUPABASE_URL || '',
    anonKey: process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || '',
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || ''
  },
  openRouterApiKey: process.env.OPENROUTER_API_KEY || process.env.AI_PROVIDER_API_KEY || '',
  openRouterModel: process.env.OPENROUTER_MODEL || process.env.GEMINI_MODEL || 'google/gemini-2.5-flash',
  aiProviderApiKey: process.env.OPENROUTER_API_KEY || process.env.AI_PROVIDER_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'google/gemini-2.5-flash',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  weatherApiKey: process.env.WEATHER_API_KEY || '',
  dataGovInApiKey: process.env.DATA_GOV_IN_API_KEY || '',
  mandiSyncCronSecret: process.env.MANDI_SYNC_CRON_SECRET || '',
  routingProvider: (process.env.ROUTING_PROVIDER || 'ors') as 'ors' | 'osrm',
  orsApiKey: process.env.ORS_API_KEY || '',
  orsBaseUrl: process.env.ORS_BASE_URL || 'https://api.heigit.org/openrouteservice',
  orsGeocodeBaseUrl: process.env.ORS_GEOCODE_BASE_URL || 'https://api.heigit.org/pelias/v1',
  osrmBaseUrl: process.env.OSRM_BASE_URL || 'https://router.project-osrm.org',
  osrmTimeoutMs: parseInt(process.env.OSRM_TIMEOUT_MS || '10000', 10),
  optimizerBaseUrl: process.env.OPTIMIZER_BASE_URL || '',
  useMockData: process.env.USE_MOCK_DATA === 'true',
  jwt: {
    secret: process.env.JWT_SECRET || 'bharatfarm_jwt_secret_key_2026_super_secure',
    expiresIn: process.env.JWT_EXPIRES_IN || '7d'
  },
  whatsapp: {
    accessToken: process.env.WHATSAPP_ACCESS_TOKEN || '',
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID || '',
    businessAccountId: process.env.WHATSAPP_BUSINESS_ACCOUNT_ID || '',
    verifyToken: process.env.WHATSAPP_VERIFY_TOKEN || 'bharatfarm_verify_token_secure',
    apiVersion: process.env.WHATSAPP_API_VERSION || 'v19.0'
  },
  vapid: {
    publicKey: process.env.VAPID_PUBLIC_KEY || '',
    privateKey: process.env.VAPID_PRIVATE_KEY || '',
    subject: process.env.VAPID_SUBJECT || 'mailto:pwa@bharatfarm.org'
  }
};

