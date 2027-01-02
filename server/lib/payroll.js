const db = require('../db');

function roundHajiri(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function parseHajiri(raw) {
  if (raw == null || raw === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return roundHajiri(n);
}

function dayUnits(status, hajiri) {
  if (status === 'Absent') return 0;
  const n = parseHajiri(hajiri);
  if (n != null && n > 0) return n;
  if (status === 'Half day') return 0.5;
  if (status === 'Present') return 1;
  return 0;
}

function creditFor(status, dailyWage, hajiri, taFlag, taRate) {
  if (status === 'Absent') return 0;
  const w = Number(dailyWage) || 0;
  const units = dayUnits(status, hajiri);
  let pay = Math.round(units * w * 100) / 100;
  if (taFlag) pay = Math.round((pay + (Number(taRate) || 0)) * 100) / 100;
  return pay;
}

function todayIso() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function monthKey(day) {
  return String(day).slice(0, 7);
}

function shiftMonth(ym, delta) {
  const [y, m] = String(ym || todayIso().slice(0, 7)).split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function isoDate(v) {
  if (v == null || v === '') return null;
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    return v.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  }
  const s = String(v).trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) {
    return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  }
  return null;
}

function validMonth(ym) {
  const s = String(ym || '').trim().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(s)) return null;
  const month = Number(s.slice(5, 7));
  return month >= 1 && month <= 12 ? s : null;
}

function roundMoney(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

let payrollTablesTried = false;
async function ensurePayrollTables() {
  if (payrollTablesTried) return;
  payrollTablesTried = true;
  // PostgreSQL production schemas are managed by Supabase migrations. The
  // runtime DB role may not have CREATE privileges, so do not hide migration
  // failures behind best-effort DDL here.
  if (db.driver === 'postgres') return;
  const pg = db.driver === 'postgres';
  const rateSql = pg
    ? `CREATE TABLE IF NOT EXISTS partner_wage_rates (
         id BIGSERIAL PRIMARY KEY,
         user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
         month TEXT NOT NULL,
         daily_wage DOUBLE PRECISION NOT NULL DEFAULT 0,
         ta_rate DOUBLE PRECISION NOT NULL DEFAULT 0,
         created_at TIMESTAMPTZ DEFAULT NOW(),
         UNIQUE (user_id, month)
       )`
    : `CREATE TABLE IF NOT EXISTS partner_wage_rates (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
         month TEXT NOT NULL,
         daily_wage REAL NOT NULL DEFAULT 0,
         ta_rate REAL NOT NULL DEFAULT 0,
         created_at TEXT DEFAULT (datetime('now')),
         UNIQUE (user_id, month)
       )`;
  const paySql = pg
    ? `CREATE TABLE IF NOT EXISTS partner_wage_payments (
         id BIGSERIAL PRIMARY KEY,
         user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
         pay_date TEXT NOT NULL,
         amount DOUBLE PRECISION NOT NULL,
         details TEXT,
         created_by BIGINT REFERENCES users(id),
         created_at TIMESTAMPTZ DEFAULT NOW()
       )`
    : `CREATE TABLE IF NOT EXISTS partner_wage_payments (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
         pay_date TEXT NOT NULL,
         amount REAL NOT NULL,
         details TEXT,
         created_by INTEGER REFERENCES users(id),
         created_at TEXT DEFAULT (datetime('now'))
       )`;
  try {
    await db.exec(rateSql);
  } catch (_) {
    /* already exists */
  }
  try {
    await db.exec(paySql);
  } catch (_) {
    /* already exists */
  }
}

async function loadRateRows(userId) {
  await ensurePayrollTables();
  try {
    return await db
      .prepare(`SELECT month, daily_wage, ta_rate FROM partner_wage_rates WHERE user_id = ? ORDER BY month`)
      .all(userId);
  } catch (error) {
    throw payrollSchemaError(error);
  }
}

function pickRate(rows, month, fallbackWage, fallbackTa) {
  let dailyWage = Number(fallbackWage) || 0;
  let taRate = Number(fallbackTa) || 0;
  const list = rows || [];
  if (!list.length) return { dailyWage, taRate };
  const ym = String(month || '');
  for (const r of list) {
    if (String(r.month) <= ym) {
      dailyWage = Number(r.daily_wage) || 0;
      taRate = Number(r.ta_rate) || 0;
    } else {
      break;
    }
  }
  return { dailyWage, taRate };
}

async function loadAllRateRows() {
  await ensurePayrollTables();
  try {
    return await db
      .prepare(`SELECT user_id, month, daily_wage, ta_rate FROM partner_wage_rates ORDER BY user_id, month`)
      .all();
  } catch (error) {
    throw payrollSchemaError(error);
  }
}

function payrollSchemaError(error) {
  const message = String(error?.message || '');
  if (error?.code === '42P01' || /no such table|relation .* does not exist/i.test(message)) {
    const missing = new Error('Monthly wage history is not installed. Apply Supabase migration 014_month_wage_payments.sql, then retry.');
    missing.code = 'PAYROLL_SCHEMA_MISSING';
    missing.cause = error;
    return missing;
  }
  return error;
}

async function setMonthWage(userId, month, { dailyWage, taRate } = {}) {
  await ensurePayrollTables();
  const ym = validMonth(month);
  if (!ym) throw new Error('Choose a valid wage month.');
  const user = await db.prepare('SELECT id, daily_wage, ta_rate, created_at FROM users WHERE id = ?').get(userId);
  if (!user) return null;

  const oldWage = Number(user.daily_wage || 0);
  const oldTa = Number(user.ta_rate || 0);
  const existingRates = await loadRateRows(userId);
  // If only wage (or TA) is changed, retain the other value effective for this
  // exact month instead of borrowing the user's current/global default. This is
  // important when entering past months after a later increment was saved.
  const effective = pickRate(existingRates, ym, oldWage, oldTa);
  const nextWage = dailyWage != null && dailyWage !== '' ? Number(dailyWage) : effective.dailyWage;
  const nextTa = taRate != null && taRate !== '' ? Number(taRate) : effective.taRate;
  if (!Number.isFinite(nextWage) || nextWage < 0) throw new Error('Daily wage must be a number');
  if (!Number.isFinite(nextTa) || nextTa < 0) throw new Error('TA rate must be a number');

  const currentYm = todayIso().slice(0, 7);
  const appliesAsCurrent = ym >= currentYm;
  const wageChanged = nextWage !== oldWage || nextTa !== oldTa;
  if (appliesAsCurrent && wageChanged) {
    const hasPrior = (existingRates || []).some((r) => String(r.month) < ym);
    if (!hasPrior) {
      const firstAtt = await db
        .prepare(`SELECT MIN(CAST(date AS TEXT)) AS d FROM attendance WHERE user_id = ?`)
        .get(userId);
      const attMonth = firstAtt?.d ? isoDate(firstAtt.d)?.slice(0, 7) : null;
      const createdMonth = isoDate(user.created_at)?.slice(0, 7) || null;
      const prev = shiftMonth(ym, -1);
      const start = [attMonth, createdMonth, prev].filter((m) => m && /^\d{4}-\d{2}$/.test(m) && m < ym).sort()[0];
      if (start) {
        await db
          .prepare(
            `INSERT INTO partner_wage_rates (user_id, month, daily_wage, ta_rate)
             VALUES (?, ?, ?, ?)
             ON CONFLICT(user_id, month) DO NOTHING`
          )
          .run(userId, start, oldWage, oldTa);
      }
    }
  }

  await db
    .prepare(
      `INSERT INTO partner_wage_rates (user_id, month, daily_wage, ta_rate)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, month) DO UPDATE SET
         daily_wage = excluded.daily_wage,
         ta_rate = excluded.ta_rate`
    )
    .run(userId, ym, nextWage, nextTa);

  if (appliesAsCurrent) {
    await db.prepare(`UPDATE users SET daily_wage = ?, ta_rate = ? WHERE id = ?`).run(nextWage, nextTa, userId);
  }
  const balance = await recalcWageBalance(userId, ym);
  return { month: ym, dailyWage: nextWage, taRate: nextTa, wageBalance: balance };
}

async function partnerPayLedger(userId, month, fallbackWage, fallbackTa) {
  const rows = await partnerPayLedgers([{ id: userId, daily_wage: fallbackWage, ta_rate: fallbackTa }], month);
  return rows.get(Number(userId));
}

async function partnerPayLedgers(users, month) {
  const ym = validMonth(month) || todayIso().slice(0, 7);
  const list = (users || []).filter((user) => Number(user?.id) > 0);
  if (!list.length) return new Map();

  const ids = list.map((user) => Number(user.id));
  const marks = ids.map(() => '?').join(', ');
  const [days, claims] = await Promise.all([
    db.prepare(`SELECT user_id, date, status, hajiri, ta_flag, advance_amount FROM attendance WHERE user_id IN (${marks})`).all(...ids),
    db.prepare(`SELECT user_id, amount, status, created_at FROM salary_claims WHERE user_id IN (${marks}) AND status IN ('Paid','Approved')`).all(...ids)
  ]);

  let rateRows = [];
  let payments = [];
  try {
    [rateRows, payments] = await Promise.all([
      db.prepare(`SELECT user_id, month, daily_wage, ta_rate FROM partner_wage_rates WHERE user_id IN (${marks}) ORDER BY user_id, month`).all(...ids),
      db.prepare(`SELECT id, user_id, pay_date, amount, details FROM partner_wage_payments WHERE user_id IN (${marks}) ORDER BY user_id, pay_date, id`).all(...ids)
    ]);
  } catch (error) {
    // Never silently calculate every historical day at one flat user wage.
    // That makes month-specific increases appear to save while payroll is wrong.
    throw payrollSchemaError(error);
  }

  const group = (rows) => {
    const byUser = new Map();
    for (const row of rows || []) {
      const id = Number(row.user_id);
      if (!byUser.has(id)) byUser.set(id, []);
      byUser.get(id).push(row);
    }
    return byUser;
  };
  const ratesByUser = group(rateRows);
  const daysByUser = group(days);
  const claimsByUser = group(claims);
  const paymentsByUser = group(payments);
  const ledgers = new Map();

  for (const user of list) {
    const id = Number(user.id);
    const rates = ratesByUser.get(id) || [];
    const monthRate = pickRate(rates, ym, user.daily_wage, user.ta_rate);
    let earnedMonth = 0;
    let earnedPrior = 0;
    let paidMonth = 0;
    let paidPrior = 0;
    const paidBreakdown = [];

    for (const day of daysByUser.get(id) || []) {
      const key = isoDate(day.date);
      if (!key) continue;
      const dayMonth = key.slice(0, 7);
      const rate = pickRate(rates, dayMonth, user.daily_wage, user.ta_rate);
      const earned = creditFor(day.status, rate.dailyWage, day.hajiri, day.ta_flag, rate.taRate);
      const paid = Number(day.advance_amount || 0);
      if (dayMonth === ym) {
        earnedMonth += earned;
        paidMonth += paid;
      } else if (dayMonth < ym) {
        earnedPrior += earned;
        paidPrior += paid;
      }
      if (paid > 0) paidBreakdown.push({ date: key, amount: roundMoney(paid), kind: 'advance' });
    }

    for (const claim of claimsByUser.get(id) || []) {
      const key = isoDate(claim.created_at) || String(claim.created_at || '').slice(0, 10);
      const claimMonth = key.slice(0, 7);
      const amount = Number(claim.amount || 0);
      if (!(amount > 0)) continue;
      if (claimMonth === ym) paidMonth += amount;
      else if (claimMonth && claimMonth < ym) paidPrior += amount;
      paidBreakdown.push({ date: key, amount: roundMoney(amount), kind: 'claim' });
    }

    const paymentRows = [];
    for (const payment of paymentsByUser.get(id) || []) {
      const key = isoDate(payment.pay_date);
      if (!key) continue;
      const paymentMonth = key.slice(0, 7);
      const amount = Number(payment.amount || 0);
      if (!(amount > 0)) continue;
      if (paymentMonth === ym) paidMonth += amount;
      else if (paymentMonth < ym) paidPrior += amount;
      const row = { id: payment.id, date: key, amount: roundMoney(amount), kind: 'payment', details: payment.details || '' };
      paidBreakdown.push(row);
      paymentRows.push(row);
    }

    paidBreakdown.sort((a, b) => String(a.date).localeCompare(String(b.date)) || Number(a.id || 0) - Number(b.id || 0));
    const carryForward = roundMoney(earnedPrior - paidPrior);
    const paidAll = roundMoney(paidPrior + paidMonth);
    ledgers.set(id, {
      earnedMonth: roundMoney(earnedMonth),
      earnedPrior: roundMoney(earnedPrior),
      paidMonth: roundMoney(paidMonth),
      paidPrior: roundMoney(paidPrior),
      paidAll,
      carryForward,
      due: roundMoney(earnedPrior + earnedMonth - paidAll),
      paidBreakdown,
      payments: paymentRows,
      rate: monthRate.dailyWage,
      taRate: monthRate.taRate
    });
  }
  return ledgers;
}

async function recalcWageBalance(userId) {
  const user = await db.prepare('SELECT id, daily_wage, ta_rate FROM users WHERE id = ?').get(userId);
  if (!user) return 0;
  const ledger = await partnerPayLedger(userId, monthKey(todayIso()), user.daily_wage, user.ta_rate);
  const balance = Math.max(0, ledger.due);
  await db.prepare(`UPDATE users SET wage_balance = ? WHERE id = ?`).run(balance, userId);
  return balance;
}

async function recordWagePayment(userId, { date, amount, details, createdBy } = {}) {
  await ensurePayrollTables();
  const day = isoDate(date) || todayIso();
  const amt = roundMoney(amount);
  if (!(amt > 0)) throw new Error('Payment amount must be greater than 0');
  const note = details != null ? String(details).trim().slice(0, 500) : '';
  const result = await db
    .prepare(
      `INSERT INTO partner_wage_payments (user_id, pay_date, amount, details, created_by)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(userId, day, amt, note || null, createdBy || null);
  await recalcWageBalance(userId, monthKey(day));
  return {
    id: result.lastInsertRowid,
    userId,
    date: day,
    amount: amt,
    details: note
  };
}

async function deleteWagePayment(id, userId) {
  await ensurePayrollTables();
  const row = await db.prepare(`SELECT * FROM partner_wage_payments WHERE id = ?`).get(id);
  if (!row) return null;
  if (userId && Number(row.user_id) !== Number(userId)) return null;
  await db.prepare(`DELETE FROM partner_wage_payments WHERE id = ?`).run(id);
  await recalcWageBalance(row.user_id, monthKey(isoDate(row.pay_date) || todayIso()));
  return row;
}

module.exports = {
  dayUnits,
  creditFor,
  roundMoney,
  isoDate,
  monthKey,
  todayIso,
  validMonth,
  ensurePayrollTables,
  pickRate,
  loadRateRows,
  loadAllRateRows,
  setMonthWage,
  partnerPayLedger,
  partnerPayLedgers,
  recalcWageBalance,
  recordWagePayment,
  deleteWagePayment
};
