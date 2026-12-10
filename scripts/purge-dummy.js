/**
 * Removes sample / demo operational data from Postgres or SQLite.
 * Keeps: owner, real staff, real clients (non-sample), services, materials.
 *
 * Usage: node scripts/purge-dummy.js
 */
const db = require('../server/db');

async function del(sql, params = []) {
  try {
    await db.prepare(sql).run(...params);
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
    'vendors'
  ];

  for (const table of tables) {
    await del(`DELETE FROM ${table}`);
  }

  await del(
    `UPDATE users SET client_id = NULL WHERE email IN ('customer@deepkamal.in','manager@deepkamal.in','partner@deepkamal.in')`
  );
  await del(
    `DELETE FROM users WHERE email IN ('manager@deepkamal.in','partner@deepkamal.in','customer@deepkamal.in') OR email LIKE '%@deepkamal.demo'`
  );
  await del(
    `DELETE FROM sites WHERE client_id IN (SELECT id FROM clients WHERE email IN ('customer@deepkamal.in','facilities@horizonlog.in','admin@greenleaf.in','ops@orbitmall.in','sample@deepkamal.in') OR name IN ('Walk-in Customer Account','Horizon Logistics Pvt Ltd','GreenLeaf Residency','Orbit Mall Management','Sample Client'))`
  );
  await del(
    `DELETE FROM clients WHERE email IN ('customer@deepkamal.in','facilities@horizonlog.in','admin@greenleaf.in','ops@orbitmall.in','sample@deepkamal.in') OR name IN ('Walk-in Customer Account','Horizon Logistics Pvt Ltd','GreenLeaf Residency','Orbit Mall Management','Sample Client')`
  );
  await del(`UPDATE users SET phone = NULL WHERE phone LIKE '982000000%'`);

  const counts = {
    users: Number((await db.prepare('SELECT COUNT(*) AS c FROM users').get())?.c || 0),
    clients: Number((await db.prepare('SELECT COUNT(*) AS c FROM clients').get())?.c || 0),
    tickets: Number((await db.prepare('SELECT COUNT(*) AS c FROM tickets').get())?.c || 0),
    orders: Number((await db.prepare('SELECT COUNT(*) AS c FROM orders').get())?.c || 0),
    quotations: Number((await db.prepare('SELECT COUNT(*) AS c FROM quotations').get())?.c || 0)
  };
  console.log('Sample data purged.');
  console.log('Remaining counts:', counts);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
