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
  return /^\d{4}-\d{2}$/.test(s) ? s : null;
}

function roundMoney(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

let payrollTablesTried = false;
async function ensurePayrollTables() {
  if (payrollTablesTried) return;
  payrollTablesTried = true;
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
  return db
    .prepare(`SELECT month, daily_wage, ta_rate FROM partner_wage_rates WHERE user_id = ? ORDER BY month`)
    .all(userId);
}

function pickRate(rows, month, fallbackWage, fallbackTa) {
  let dailyWage = Number(fallbackWage) || 0;
  let taRate = Number(fallbackTa) || 0;
  const list = rows || [];
  if (!list.length) return { dailyWage, taRate };
  const ym = String(month || '');
  if (ym && ym < String(list[0].month)) {
    return {
      dailyWage: Number(list[0].daily_wage) || 0,
      taRate: Number(list[0].ta_rate) || 0
    };
  }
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
  return db
    .prepare(`SELECT user_id, month, daily_wage, ta_rate FROM partner_wage_rates ORDER BY user_id, month`)
    .all();
}

async function setMonthWage(userId, month, { dailyWage, taRate } = {}) {
  await ensurePayrollTables();
  const ym = validMonth(month) || todayIso().slice(0, 7);
  const user = await db.prepare('SELECT id, daily_wage, ta_rate, created_at FROM users WHERE id = ?').get(userId);
  if (!user) return null;

  const oldWage = Number(user.daily_wage || 0);
  const oldTa = Number(user.ta_rate || 0);
  const nextWage = dailyWage != null && dailyWage !== '' ? Number(dailyWage) : oldWage;
  const nextTa = taRate != null && taRate !== '' ? Number(taRate) : oldTa;
  if (!Number.isFinite(nextWage) || nextWage < 0) throw new Error('Daily wage must be a number');
  if (!Number.isFinite(nextTa) || nextTa < 0) throw new Error('TA rate must be a number');

  const currentYm = todayIso().slice(0, 7);
  const appliesAsCurrent = ym >= currentYm;
  const wageChanged = nextWage !== oldWage || nextTa !== oldTa;
  if (appliesAsCurrent && wageChanged) {
    const existing = await db.prepare(`SELECT month FROM partner_wage_rates WHERE user_id = ?`).all(userId);
    const hasPrior = (existing || []).some((r) => String(r.month) < ym);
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
  await ensurePayrollTables();
  const ym = validMonth(month) || todayIso().slice(0, 7);
  const rateRows = await loadRateRows(userId);
  const monthRate = pickRate(rateRows, ym, fallbackWage, fallbackTa);

  const days = await db
    .prepare(`SELECT date, status, hajiri, ta_flag, advance_amount FROM attendance WHERE user_id = ?`)
    .all(userId);
  const claims = await db
    .prepare(
      `SELECT amount, status, created_at FROM salary_claims
       WHERE user_id = ? AND status IN ('Paid','Approved')`
    )
    .all(userId);
  const payments = await db
    .prepare(
      `SELECT id, pay_date, amount, details FROM partner_wage_payments WHERE user_id = ? ORDER BY pay_date, id`
    )
    .all(userId);

  let earnedMonth = 0;
  let earnedPrior = 0;
  let paidMonth = 0;
  let paidPrior = 0;
  const paidBreakdown = [];

  for (const d of days) {
    const key = isoDate(d.date);
    if (!key) continue;
    const dayMonth = key.slice(0, 7);
    const r = pickRate(rateRows, dayMonth, fallbackWage, fallbackTa);
    const earned = creditFor(d.status, r.dailyWage, d.hajiri, d.ta_flag, r.taRate);
    const paid = Number(d.advance_amount || 0);
    if (dayMonth === ym) {
      earnedMonth += earned;
      paidMonth += paid;
    } else if (dayMonth < ym) {
      earnedPrior += earned;
      paidPrior += paid;
    }
    if (paid > 0) {
      paidBreakdown.push({ date: key, amount: roundMoney(paid), kind: 'advance' });
    }
  }

  for (const c of claims) {
    const key = isoDate(c.created_at) || String(c.created_at || '').slice(0, 10);
    const cMonth = key.slice(0, 7);
    const amt = Number(c.amount || 0);
    if (!(amt > 0)) continue;
    if (cMonth === ym) paidMonth += amt;
    else if (cMonth && cMonth < ym) paidPrior += amt;
    paidBreakdown.push({ date: key, amount: roundMoney(amt), kind: 'claim' });
  }

  const paymentRows = [];
  for (const p of payments || []) {
    const key = isoDate(p.pay_date);
    if (!key) continue;
    const pMonth = key.slice(0, 7);
    const amt = Number(p.amount || 0);
    if (!(amt > 0)) continue;
    if (pMonth === ym) paidMonth += amt;
    else if (pMonth < ym) paidPrior += amt;
    const row = {
      id: p.id,
      date: key,
      amount: roundMoney(amt),
      kind: 'payment',
      details: p.details || ''
    };
    paidBreakdown.push(row);
    paymentRows.push(row);
  }

  paidBreakdown.sort((a, b) => String(a.date).localeCompare(String(b.date)) || Number(a.id || 0) - Number(b.id || 0));
  const carryForward = roundMoney(earnedPrior - paidPrior);
  const paidAll = roundMoney(paidPrior + paidMonth);
  const due = roundMoney(earnedPrior + earnedMonth - paidAll);
  return {
    earnedMonth: roundMoney(earnedMonth),
    earnedPrior: roundMoney(earnedPrior),
    paidMonth: roundMoney(paidMonth),
    paidPrior: roundMoney(paidPrior),
    paidAll,
    carryForward,
    due,
    paidBreakdown,
    payments: paymentRows,
    rate: monthRate.dailyWage,
    taRate: monthRate.taRate
  };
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
  recalcWageBalance,
  recordWagePayment,
  deleteWagePayment
};
