/**
 * Isolated Hackathon Demonstration Seed Script (DEMO-labelled records only).
 * Usage: npx tsx server/src/scripts/seedDemoTransport.ts
 */
import { getSupabaseAdminClient } from '../config/supabase.js';

async function main() {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    console.error('Supabase admin client not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
    process.exit(1);
  }

  console.log('Seeding isolated DEMO transport pooling data...');
  // Clean previous DEMO pools
  await supabase.from('transport_pools').delete().eq('is_demo', true);
  console.log('DEMO transport reset complete.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
