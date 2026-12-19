/**
 * Wipe operational data. Keep: team users, materials (products), services catalog, KYC docs.
 * Usage: node scripts/keep-products-team.js
 */
try {
  require('dotenv').config();
} catch (_) {
  /* optional */
}
const db = require('../server/db');

async function del(sql, params = []) {
  try {
    const r = await db.prepare(sql).run(...params);
    console.log('ok', sql.slice(0, 72).replace(/\s+/g, ' '), '→', r.changes || r.rowCount || '');
  } catch (err) {
    console.warn('skip:', sql.slice(0, 60), '-', err.message);
  }
}

async function main() {
  const tables = [
    'ticket_crew',
    'ticket_messages',
    'work_evidence',
    'job_costs',
    'asset_service_log',
    'amc_visits',
    'site_assets',
    'purchase_order_items',
    'purchase_orders',
    'invoice_items',
    'invoices',
    'payments',
    'inventory_movements',
    'quotation_revision_items',
    'quotation_files',
    'quotation_rooms',
    'quotation_items',
    'quotations',
    'feedback',
    'complaints',
    'salary_claims',
    'orders',
    'tickets',
    'site_works',
    'attendance',
    'activity_log',
    'notifications',
    'otp_codes',
    'offline_queue',
    'print_tokens',
    'vendors',
    'account_notes'
  ];
  for (const table of tables) {
    await del(`DELETE FROM ${table}`);
  }

  await del(`DELETE FROM sites`);
  await del(`DELETE FROM clients`);
  await del(`DELETE FROM users WHERE role = 'customer'`);
  await del(
    `UPDATE users SET
       client_id = NULL,
       hidden_in_attendance = 0,
       wage_balance = 0,
       claims_this_month = 0,
       retained_balance = 0,
       availability = 'Available'`
  );

  const counts = {
    users: Number((await db.prepare('SELECT COUNT(*) AS c FROM users').get())?.c || 0),
    materials: Number((await db.prepare('SELECT COUNT(*) AS c FROM materials').get())?.c || 0),
    attendance: Number((await db.prepare('SELECT COUNT(*) AS c FROM attendance').get())?.c || 0),
    clients: Number((await db.prepare('SELECT COUNT(*) AS c FROM clients').get())?.c || 0),
    quotations: Number((await db.prepare('SELECT COUNT(*) AS c FROM quotations').get())?.c || 0),
    tickets: Number((await db.prepare('SELECT COUNT(*) AS c FROM tickets').get())?.c || 0)
  };
  console.log('Kept products + team. Cleared ops including attendance.');
  console.log(counts);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
