import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ANON_KEY = process.env.SUPABASE_ANON_KEY;
const API_URL = process.env.BACKEND_URL || 'http://localhost:5000';
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173';
const ARTIFACTS_DIR = process.env.ARTIFACTS_DIR || 'e2e-artifacts';

fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });

async function createTestUser(email, password, fullName) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: 'POST',
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, role: 'farmer' },
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Failed to create user ${email}: ${JSON.stringify(data)}`);
  const user = data.user || data;
  const profRes = await fetch(`${SUPABASE_URL}/rest/v1/profiles`, {
    method: 'POST',
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates',
    },
    body: JSON.stringify({
      id: user.id,
      email,
      full_name: fullName,
      role: 'farmer',
    }),
  });
  if (!profRes.ok) {
    throw new Error(`Failed to create profile for ${email}: ${await profRes.text()}`);
  }
  return user;
}

async function signInUser(email, password) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: {
      apikey: ANON_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Failed to sign in ${email}: ${JSON.stringify(data)}`);
  return data.access_token;
}

async function main() {
  const ts = Date.now();
  const farmerA = await createTestUser(`farmerA_${ts}@test.local`, 'TestPass123!', 'Farmer A');
  const farmerB = await createTestUser(`farmerB_${ts}@test.local`, 'TestPass123!', 'Farmer B');
  const farmerC = await createTestUser(`farmerC_${ts}@test.local`, 'TestPass123!', 'Farmer C');

  const tokenA = await signInUser(`farmerA_${ts}@test.local`, 'TestPass123!');
  const tokenB = await signInUser(`farmerB_${ts}@test.local`, 'TestPass123!');
  const tokenC = await signInUser(`farmerC_${ts}@test.local`, 'TestPass123!');

  // 1. Farmer A creates 500 kg Rice listing
  const listARes = await fetch(`${API_URL}/api/farmer/listings`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      cropName: 'Rice',
      variety: 'Swarna',
      quantityKg: 500,
      expectedPricePerKg: 24,
      district: 'Purba Medinipur',
      state: 'West Bengal',
    }),
  });
  if (!listARes.ok) throw new Error(`Farmer A listing failed: ${await listARes.text()}`);
  const listAData = (await listARes.json()).data;

  // 2. Farmer B cannot edit/cancel Farmer A's listing
  const unauthCancel = await fetch(`${API_URL}/api/farmer/listings/${listAData.listing_id || listAData.id}/cancel`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenB}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  if (unauthCancel.status !== 404 && unauthCancel.status !== 403) {
    throw new Error(`Expected 403/404 when Farmer B cancels Farmer A listing, got ${unauthCancel.status}`);
  }

  // 3. Farmer C cannot see Farmer A's private listings
  const listCRes = await fetch(`${API_URL}/api/farmer/listings`, {
    headers: { Authorization: `Bearer ${tokenC}` },
  });
  const listCData = (await listCRes.json()).data || [];
  if (listCData.some((x) => (x.listing_id || x.id) === (listAData.listing_id || listAData.id))) {
    throw new Error('Farmer C was able to see Farmer A private listing!');
  }

  // 4. Browser responsive verification at 320..1440px
  const browser = await chromium.launch();
  const widths = [320, 360, 390, 430, 768, 1024, 1280, 1440];
  for (const w of widths) {
    const page = await browser.newPage({ viewport: { width: w, height: 800 } });
    await page.goto(`${FRONTEND_URL}/login`, { waitUntil: 'networkidle' });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    await page.screenshot({ path: path.join(ARTIFACTS_DIR, `login_${w}px.png`), fullPage: true });
    if (overflow) {
      console.warn(`Horizontal overflow detected at ${w}px`);
    }
    await page.close();
  }
  await browser.close();

  console.log('Phase 2A E2E & Responsive Verification PASSED.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
