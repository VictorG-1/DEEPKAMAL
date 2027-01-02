const db = require('../server/db');
const { auditSchema } = require('../server/lib/schema-audit');

(async () => {
  try {
    const report = await auditSchema(db);
    console.log(JSON.stringify(report, null, 2));
    if (!report.ok) process.exitCode = 1;
  } catch (error) {
    console.error(JSON.stringify({ ok: false, error: error.message }, null, 2));
    process.exitCode = 1;
  } finally {
    await db.close();
  }
})();
