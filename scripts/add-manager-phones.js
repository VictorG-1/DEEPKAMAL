try {
  require('dotenv').config();
} catch (_) {
  /* optional */
}
const bcrypt = require('bcryptjs');
const db = require('../server/db');

const PASSWORD = 'DeepKamal@1';

const managers = [
  ['Pankaj Kapre', 'pankaj.kapre@deepkamal.in', '9320581276', 'PK'],
  ['Jiten Jadav', 'jiten.jadav@deepkamal.in', '9769581276', 'JJ']
];

(async () => {
  for (const [name, email, phone, initials] of managers) {
    let u = await db.prepare('SELECT id, role, phone FROM users WHERE email = ? COLLATE NOCASE').get(email);
    if (!u) u = await db.prepare('SELECT id, role, phone FROM users WHERE phone = ?').get(phone);
    if (u) {
      await db
        .prepare(`UPDATE users SET phone = ?, role = 'manager', name = ?, email = ? WHERE id = ?`)
        .run(phone, name, email, u.id);
      console.log('updated', { id: u.id, name, phone, prevRole: u.role, prevPhone: u.phone });
    } else {
      const hash = bcrypt.hashSync(PASSWORD, 10);
      const r = await db
        .prepare(
          `INSERT INTO users (
            email, password_hash, name, role, initials, avatar_color, job_title, team,
            daily_wage, availability, kyc_identity, kyc_bank, kyc_consent, kyc_status, must_change_password, phone
          ) VALUES (?, ?, ?, 'manager', ?, 'blue', 'Operations Manager', 'Operations', 0, 'Available',
            'Aadhaar & PAN verified', 'Bank on file', 'Granted', 'Verified', 0, ?)`
        )
        .run(email, hash, name, initials, phone);
      console.log('created', { id: r.lastInsertRowid, name, phone });
    }
  }
  const rows = await db
    .prepare(`SELECT id, name, email, phone, role FROM users WHERE role = 'manager' ORDER BY id`)
    .all();
  console.log('managers:', rows);
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
