const db = require('../server/db');
const { status, loadEnv } = require('../server/lib/supabase');

(async () => {
  const env = loadEnv();
  const supabase = status();
  const report = {
    databaseDriver: db.driver,
    databaseUrlConfigured: Boolean(env.DATABASE_URL || env.SUPABASE_DB_URL),
    supabaseUrlConfigured: Boolean(supabase.url),
    supabaseSdkInstalled: Boolean(require('../package.json').dependencies?.['@supabase/supabase-js']),
    supabaseUrl: supabase.url || null,
    connection: 'not checked'
  };
  try {
    if (db.driver === 'none') throw new Error('DATABASE_URL is not configured');
    await db.prepare('SELECT 1 AS connected').get();
    report.connection = 'connected';
    report.ok = true;
  } catch (error) {
    report.connection = error.message;
    report.ok = false;
  }
  console.log(JSON.stringify(report, null, 2));
  await db.close();
  if (!report.ok) process.exitCode = 1;
})();
