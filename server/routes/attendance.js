const express = require('express');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { ensureAttendanceClientCol, resolveClientLink } = require('../lib/attendance-visits');
const {
  dayUnits,
  roundMoney,
  isoDate,
  monthKey,
  todayIso,
  validMonth,
  partnerPayLedgers,
  recalcWageBalance,
  setMonthWage,
  recordWagePayment,
  deleteWagePayment
} = require('../lib/payroll');

const router = express.Router();

function roundHajiri(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function parseHajiri(raw) {
  if (raw == null || raw === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return roundHajiri(n);
}

function daysInMonth(ym) {
  const [y, m] = String(ym).split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

async function findAttendanceRow(userId, day) {
  const exact = await db.prepare(`SELECT * FROM attendance WHERE user_id = ? AND date = ?`).get(userId, day);
  if (exact) return exact;
  const rows = await db
    .prepare(
      `SELECT * FROM attendance WHERE user_id = ? AND CAST(date AS TEXT) LIKE ? ORDER BY id DESC`
    )
    .all(userId, `${day}%`);
  return (rows && rows[0]) || null;
}

async function upsertAttendance(
  userId,
  status,
  day,
  {
    siteId = null,
    latitude = null,
    longitude = null,
    accuracy = null,
    workType = null,
    hajiri = null,
    crewCount = null,
    workDone = null,
    siteLabel = null,
    advanceAmount = null,
    taFlag = null,
    clientId = null
  } = {}
) {
  const user = await db.prepare('SELECT id, daily_wage, engagement_type FROM users WHERE id = ?').get(userId);
  if (!user) return;

  await ensureAttendanceClientCol();
  const linked = await resolveClientLink({ clientId, siteId, siteLabel });
  const resolvedSiteId = linked.siteId || siteId || null;
  const resolvedClientId = linked.clientId || null;

  const checkIn = latitude != null && longitude != null ? new Date().toISOString() : null;
  const wt = workType || user.engagement_type || 'daily_wage';
  const units = dayUnits(status, hajiri);
  const taVal = taFlag == null ? null : taFlag ? 1 : 0;
  const advVal = advanceAmount != null && Number.isFinite(Number(advanceAmount)) ? Number(advanceAmount) : null;
  const existing = await findAttendanceRow(userId, day);

  if (existing) {
    await db
      .prepare(
        `UPDATE attendance SET
           date = ?,
           status = ?,
           site_id = COALESCE(?, site_id),
           latitude = COALESCE(?, latitude),
           longitude = COALESCE(?, longitude),
           check_in_at = COALESCE(?, check_in_at),
           geo_accuracy = COALESCE(?, geo_accuracy),
           work_type = COALESCE(?, work_type),
           hajiri = ?,
           crew_count = COALESCE(?, crew_count),
           work_done = COALESCE(?, work_done),
           site_label = COALESCE(?, site_label),
           advance_amount = COALESCE(?, advance_amount),
           notes = COALESCE(?, notes),
           ta_flag = COALESCE(?, ta_flag),
           client_id = COALESCE(?, client_id)
         WHERE id = ?`
      )
      .run(
        day,
        status,
        resolvedSiteId,
        latitude,
        longitude,
        checkIn,
        accuracy,
        wt,
        units,
        crewCount != null ? Number(crewCount) : null,
        workDone || null,
        siteLabel || null,
        advVal,
        workDone || siteLabel || null,
        taVal,
        resolvedClientId,
        existing.id
      );
  } else {
    await db
      .prepare(
        `
    INSERT INTO attendance (
      user_id, date, status, site_id, latitude, longitude, check_in_at, geo_accuracy, work_type,
      hajiri, crew_count, work_done, site_label, advance_amount, notes, ta_flag, client_id
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, date) DO UPDATE SET
      status = excluded.status,
      site_id = COALESCE(excluded.site_id, attendance.site_id),
      latitude = COALESCE(excluded.latitude, attendance.latitude),
      longitude = COALESCE(excluded.longitude, attendance.longitude),
      check_in_at = COALESCE(excluded.check_in_at, attendance.check_in_at),
      geo_accuracy = COALESCE(excluded.geo_accuracy, attendance.geo_accuracy),
      work_type = COALESCE(excluded.work_type, attendance.work_type),
      hajiri = excluded.hajiri,
      crew_count = COALESCE(excluded.crew_count, attendance.crew_count),
      work_done = COALESCE(excluded.work_done, attendance.work_done),
      site_label = COALESCE(excluded.site_label, attendance.site_label),
      advance_amount = COALESCE(excluded.advance_amount, attendance.advance_amount),
      ta_flag = COALESCE(excluded.ta_flag, attendance.ta_flag),
      client_id = COALESCE(excluded.client_id, attendance.client_id)
  `
      )
      .run(
        userId,
        day,
        status,
        resolvedSiteId,
        latitude,
        longitude,
        checkIn,
        accuracy,
        wt,
        units,
        crewCount != null ? Number(crewCount) : 1,
        workDone || null,
        siteLabel || null,
        advVal != null ? advVal : 0,
        workDone || siteLabel || null,
        taVal,
        resolvedClientId
      );
  }

  if (latitude != null && longitude != null) {
    await db.prepare(`UPDATE users SET home_lat = ?, home_lng = ? WHERE id = ?`).run(latitude, longitude, userId);
  }

  await recalcWageBalance(userId, monthKey(day));

  if (status === 'Present' || status === 'Half day') {
    await db.prepare(`UPDATE users SET availability = 'On site' WHERE id = ?`).run(userId);
  } else if (status === 'Absent') {
    await db
      .prepare(`UPDATE users SET availability = 'Available' WHERE id = ? AND availability = 'On site'`)
      .run(userId);
  }
}

router.get('/', requireAuth, requireRole('admin', 'manager', 'resource'), async (req, res) => {
  const month = isoDate(req.query.month ? `${req.query.month}-01` : null)?.slice(0, 7) || todayIso().slice(0, 7);
  const day = isoDate(req.query.date) || todayIso();
  let resources = await db
    .prepare(
      `SELECT id, name, initials, avatar_color, job_title, department, team, daily_wage, ta_rate, wage_balance, claims_this_month,
              COALESCE(hidden_in_attendance, 0) AS hidden_in_attendance
       FROM users WHERE role = 'resource' ORDER BY name`
    )
    .all();
  if (req.user.role === 'resource') {
    resources = resources.filter((r) => r.id === req.user.id);
  }

  const dim = daysInMonth(month);
  const dateCols = Array.from({ length: dim }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);

  // Load attendance and payroll data in batches. The previous per-resource
  // queries made this endpoint issue dozens of sequential database roundtrips.
  const resourceIds = resources.map((r) => Number(r.id));
  const attendanceByUser = new Map();
  let ledgers = new Map();
  if (resourceIds.length) {
    const marks = resourceIds.map(() => '?').join(', ');
    const [attendanceRows, payrollLedgers] = await Promise.all([
      db
        .prepare(
          `SELECT user_id, date, status, hajiri, crew_count, work_done, site_label, advance_amount, work_type, ta_flag
           FROM attendance WHERE user_id IN (${marks}) AND CAST(date AS TEXT) LIKE ?`
        )
        .all(...resourceIds, `${month}-%`),
      partnerPayLedgers(resources, month)
    ]);
    for (const row of attendanceRows) {
      const id = Number(row.user_id);
      if (!attendanceByUser.has(id)) attendanceByUser.set(id, []);
      attendanceByUser.get(id).push(row);
    }
    ledgers = payrollLedgers;
  }

  const rows = await Promise.all(
    resources.map((r) => {
      const days = attendanceByUser.get(Number(r.id)) || [];
      let presentDays = 0;
      let advances = 0;
      let taDays = 0;
      const byDate = {};
      const advanceBreakdown = [];
      for (const d of days) {
        const key = isoDate(d.date);
        if (!key || key.slice(0, 7) !== month) continue;
        const units = dayUnits(d.status, d.hajiri);
        presentDays = roundHajiri(presentDays + units);
        const adv = Number(d.advance_amount || 0);
        advances += adv;
        const ta = Boolean(Number(d.ta_flag || 0)) && d.status !== 'Absent';
        if (ta) taDays += 1;
        if (adv > 0) {
          advanceBreakdown.push({
            date: key,
            amount: roundMoney(adv),
            siteLabel: d.site_label || null
          });
        }
        const prev = byDate[key];
        byDate[key] = {
          status: d.status,
          hajiri: units,
          crewCount: Number(d.crew_count || 1),
          workDone: d.work_done || null,
          siteLabel: d.site_label || null,
          advanceAmount: roundMoney(adv),
          workType: d.work_type || null,
          taFlag: ta
        };
        if (prev && Number(prev.advanceAmount || 0) > 0 && adv <= 0) {
          byDate[key].advanceAmount = prev.advanceAmount;
        }
      }
      advanceBreakdown.sort((a, b) => String(a.date).localeCompare(String(b.date)));

      const fallbackWage = Number(r.daily_wage || 0);
      const fallbackTa = Number(r.ta_rate || 0);
      const ledger = ledgers.get(Number(r.id)) || {
        earnedMonth: 0,
        earnedPrior: 0,
        paidMonth: 0,
        paidPrior: 0,
        paidAll: 0,
        carryForward: 0,
        due: 0,
        paidBreakdown: [],
        payments: [],
        rate: fallbackWage,
        taRate: fallbackTa
      };
      const wage = Number(ledger.rate != null ? ledger.rate : fallbackWage);
      const taRate = Number(ledger.taRate != null ? ledger.taRate : fallbackTa);
      const gross = roundMoney(ledger.earnedMonth != null ? ledger.earnedMonth : presentDays * wage + taDays * taRate);
      const advTotal = roundMoney(advances);
      const netPay = ledger.due;
      const monthPayments = (ledger.payments || []).filter((p) => String(p.date).slice(0, 7) === month);

      const dayRow = byDate[day] || null;
      return {
        id: r.id,
        name: r.name,
        initials: r.initials,
        color: r.avatar_color,
        role: r.job_title,
        department: r.department || r.team || '',
        rate: wage,
        taRate,
        days: roundHajiri(presentDays),
        taDays,
        payable: gross,
        netPay,
        paidAll: ledger.paidAll,
        paidMonth: ledger.paidMonth,
        carryForward: ledger.carryForward,
        due: ledger.due,
        advances: advTotal,
        advanceBreakdown,
        paidBreakdown: ledger.paidBreakdown,
        payments: monthPayments,
        balance: netPay,
        wageBalance: ledger.due,
        claimsThisMonth: r.claims_this_month || 0,
        today: dayRow ? dayRow.status : null,
        selectedDate: day,
        dayDetail: dayRow,
        register: byDate,
        hiddenInAttendance:
          Number(r.hidden_in_attendance) === 1 || r.hidden_in_attendance === true || r.hidden_in_attendance === '1',
        geo: null
      };
    })
  );

  const payrollTotal = rows.reduce((sum, r) => sum + Number(r.netPay != null ? r.netPay : r.payable), 0);
  const wagePool = rows.reduce((sum, r) => sum + Number(r.wageBalance || 0), 0);
  const presentOnDay = rows.filter((r) => r.today === 'Present' || r.today === 'Half day').length;

  res.json({
    month,
    date: day,
    dateColumns: dateCols,
    attendance: rows,
    payrollTotal,
    wagePool,
    presentToday: presentOnDay,
    totalResources: rows.length
  });
});

router.post('/', requireAuth, requireRole('admin'), async (req, res) => {
  const {
    userId,
    status,
    siteId,
    date,
    markAll,
    latitude,
    longitude,
    accuracy,
    workType,
    hajiri,
    crewCount,
    workDone,
    siteLabel,
    advanceAmount,
    taFlag,
    clientId
  } = req.body || {};
  const day = isoDate(date) || todayIso();

  if (!status || !['Present', 'Half day', 'Absent'].includes(status)) {
    return res.status(400).json({ error: 'Valid status is required (Present, Half day, Absent)' });
  }

  const extras = {
    siteId: siteId || null,
    workType: workType || null,
    hajiri: parseHajiri(hajiri),
    crewCount: crewCount != null ? Number(crewCount) : null,
    workDone: workDone || null,
    siteLabel: siteLabel || null,
    advanceAmount: advanceAmount != null ? Number(advanceAmount) : null,
    taFlag: taFlag == null ? null : Boolean(taFlag),
    clientId: clientId || null
  };

  if (markAll && ['admin', 'manager'].includes(req.user.role)) {
    const team = await db
      .prepare(`SELECT id FROM users WHERE role = 'resource' AND COALESCE(hidden_in_attendance, 0) = 0`)
      .all();
    await db.transaction(async () => {
      for (const u of team) await upsertAttendance(u.id, status, day, extras);
    });
    return res.status(201).json({ ok: true, date: day, marked: team.length, status, markAll: true });
  }

  const targetId = Number(userId);
  if (!targetId) return res.status(400).json({ error: 'userId is required' });

  await upsertAttendance(targetId, status, day, {
    ...extras,
    latitude: latitude != null ? Number(latitude) : null,
    longitude: longitude != null ? Number(longitude) : null,
    accuracy: accuracy != null ? Number(accuracy) : null
  });
  const wageBalance = await recalcWageBalance(targetId, monthKey(day));
  const row = await findAttendanceRow(targetId, day);
  res.status(201).json({
    ok: true,
    date: day,
    userId: targetId,
    status,
    wageBalance,
    dayDetail: row
      ? {
          status: row.status,
          hajiri: dayUnits(row.status, row.hajiri),
          crewCount: Number(row.crew_count || 1),
          workDone: row.work_done,
          siteLabel: row.site_label,
          advanceAmount: Number(row.advance_amount || 0)
        }
      : null
  });
});

router.post('/distribute', requireAuth, requireRole('admin'), async (req, res) => {
  const { date, totalHajiri, userIds, taFlag, siteLabel, workDone, workType, clientId, siteId } = req.body || {};
  const day = isoDate(date) || todayIso();
  const ids = [...new Set((userIds || []).map((id) => Number(id)).filter(Boolean))];
  const total = parseHajiri(totalHajiri);
  if (!ids.length) return res.status(400).json({ error: 'Select at least one partner' });
  if (!(total > 0)) return res.status(400).json({ error: 'Total hajari / work-days must be greater than 0' });
  const n = ids.length;
  const base = roundHajiri(Math.floor((total / n) * 100) / 100);
  const shares = ids.map((_, i) => (i === n - 1 ? roundHajiri(total - base * (n - 1)) : base));
  await db.transaction(async () => {
    for (let i = 0; i < ids.length; i++) {
      await upsertAttendance(ids[i], 'Present', day, {
        hajiri: shares[i],
        crewCount: n,
        siteLabel: siteLabel || null,
        workDone: workDone || `Distributed ${total} hajari across ${n} partner${n === 1 ? '' : 's'}`,
        workType: workType || null,
        taFlag: taFlag == null ? true : Boolean(taFlag),
        clientId: clientId || null,
        siteId: siteId || null
      });
    }
  });
  res.status(201).json({
    ok: true,
    date: day,
    totalHajiri: total,
    partners: ids.length,
    shares: ids.map((id, i) => ({ userId: id, hajiri: shares[i] }))
  });
});

router.post('/visibility', requireAuth, requireRole('admin'), async (req, res) => {
  const { userId, hidden } = req.body || {};
  const id = Number(userId);
  if (!id) return res.status(400).json({ error: 'userId is required' });
  const user = await db.prepare(`SELECT id FROM users WHERE id = ? AND role = 'resource'`).get(id);
  if (!user) return res.status(404).json({ error: 'Partner not found' });
  const flag =
    hidden === true || hidden === 1 || hidden === '1' || String(hidden).toLowerCase() === 'true' ? 1 : 0;
  await db.prepare(`UPDATE users SET hidden_in_attendance = ? WHERE id = ?`).run(flag, id);
  const row = await db
    .prepare(`SELECT id, COALESCE(hidden_in_attendance, 0) AS hidden_in_attendance FROM users WHERE id = ?`)
    .get(id);
  res.json({
    ok: true,
    userId: id,
    hidden: Number(row?.hidden_in_attendance) === 1
  });
});

router.post('/wage-rate', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  const { userId, month, dailyWage, taRate } = req.body || {};
  const id = Number(userId);
  if (!id) return res.status(400).json({ error: 'userId is required' });
  const user = await db.prepare(`SELECT id FROM users WHERE id = ? AND role = 'resource'`).get(id);
  if (!user) return res.status(404).json({ error: 'Partner not found' });
  try {
    const saved = await setMonthWage(id, month || validMonth(req.body?.month) || todayIso().slice(0, 7), {
      dailyWage,
      taRate
    });
    res.json({ ok: true, ...saved });
  } catch (err) {
    res.status(err.code === 'PAYROLL_SCHEMA_MISSING' ? 503 : 400).json({ error: err.message || 'Could not save month wage' });
  }
});

router.post('/payment', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  const { userId, date, amount, details } = req.body || {};
  const id = Number(userId);
  if (!id) return res.status(400).json({ error: 'userId is required' });
  const user = await db.prepare(`SELECT id FROM users WHERE id = ? AND role = 'resource'`).get(id);
  if (!user) return res.status(404).json({ error: 'Partner not found' });
  try {
    const payment = await recordWagePayment(id, {
      date,
      amount,
      details,
      createdBy: req.user.id
    });
    const wageBalance = await recalcWageBalance(id, monthKey(payment.date));
    res.status(201).json({ ok: true, payment, wageBalance });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Could not record payment' });
  }
});

router.delete('/payment/:id', requireAuth, requireRole('admin'), async (req, res) => {
  const payId = Number(req.params.id);
  if (!payId) return res.status(400).json({ error: 'Payment id is required' });
  const removed = await deleteWagePayment(payId);
  if (!removed) return res.status(404).json({ error: 'Payment not found' });
  res.json({ ok: true });
});

router.post('/claim', requireAuth, requireRole('resource'), async (req, res) => {
  const { weekKey } = require('../lib/otp');
  const user = await db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  if (user.payment_locked) {
    return res.status(403).json({ error: 'Payments are locked by admin. Contact DeepKamal office.' });
  }

  const wageBalance = await recalcWageBalance(user.id);
  if (!wageBalance || wageBalance <= 0) {
    return res.status(400).json({ error: 'No wage balance yet.' });
  }

  const wk = weekKey();
  const already = await db
    .prepare(
      `SELECT id FROM salary_claims
       WHERE user_id = ? AND week_key = ? AND status IN ('Pending','Approved','Paid')
       LIMIT 1`
    )
    .get(user.id, wk);
  if (already) {
    return res.status(400).json({ error: 'You can claim only once per week. Try again next week.' });
  }

  const gross = Math.round(Number(wageBalance) * 100) / 100;
  const retained = Math.round(gross * 0.2 * 100) / 100;
  const net = Math.round((gross - retained) * 100) / 100;

  await db
    .prepare(
      `INSERT INTO salary_claims (user_id, amount, status, gross_amount, retained_amount, net_amount, week_key)
       VALUES (?, ?, 'Pending', ?, ?, ?, ?)`
    )
    .run(user.id, net, gross, retained, net, wk);

  await db
    .prepare(
      `UPDATE users SET
         claims_this_month = claims_this_month + 1,
         wage_balance = 0,
         retained_balance = COALESCE(retained_balance, 0) + ?
       WHERE id = ?`
    )
    .run(retained, user.id);

  res.status(201).json({
    ok: true,
    weekKey: wk,
    gross,
    retained,
    amount: net,
    note: '20% retained · claim once per week'
  });
});

module.exports = router;
