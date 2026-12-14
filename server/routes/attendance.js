const express = require('express');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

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

/** Count every decimal hajiri (2.1, 0.5, 3.33…). 0 on Present/Half is treated as missing. */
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

function monthKey(day) {
  return String(day).slice(0, 7);
}

function daysInMonth(ym) {
  const [y, m] = String(ym).split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

function todayIso() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

async function recalcWageBalance(userId, month = monthKey(new Date().toISOString().slice(0, 10))) {
  const user = await db.prepare('SELECT id, daily_wage, ta_rate FROM users WHERE id = ?').get(userId);
  if (!user) return 0;
  const days = await db
    .prepare(`SELECT status, hajiri, ta_flag FROM attendance WHERE user_id = ? AND substr(CAST(date AS TEXT), 1, 7) = ?`)
    .all(userId, month);
  let earned = 0;
  for (const d of days) earned += creditFor(d.status, user.daily_wage, d.hajiri, d.ta_flag, user.ta_rate);
  const claimed = (
    await db
      .prepare(
        `SELECT COALESCE(SUM(amount), 0) AS s FROM salary_claims
       WHERE user_id = ? AND status IN ('Pending','Approved','Paid')
         AND substr(CAST(created_at AS TEXT), 1, 7) = ?`
      )
      .get(userId, month)
  ).s;
  const advances = (
    await db
      .prepare(
        `SELECT COALESCE(SUM(advance_amount), 0) AS s FROM attendance
         WHERE user_id = ? AND substr(CAST(date AS TEXT), 1, 7) = ?`
      )
      .get(userId, month)
  ).s;
  const balance = Math.max(
    0,
    Math.round((earned - Number(claimed || 0) - Number(advances || 0)) * 100) / 100
  );
  await db.prepare(`UPDATE users SET wage_balance = ? WHERE id = ?`).run(balance, userId);
  return balance;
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
    taFlag = null
  } = {}
) {
  const user = await db.prepare('SELECT id, daily_wage, engagement_type FROM users WHERE id = ?').get(userId);
  if (!user) return;

  const checkIn = latitude != null && longitude != null ? new Date().toISOString() : null;
  const wt = workType || user.engagement_type || 'daily_wage';
  const units = dayUnits(status, hajiri);

  await db
    .prepare(
      `
    INSERT INTO attendance (
      user_id, date, status, site_id, latitude, longitude, check_in_at, geo_accuracy, work_type,
      hajiri, crew_count, work_done, site_label, advance_amount, notes, ta_flag
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
      ta_flag = COALESCE(excluded.ta_flag, attendance.ta_flag)
  `
    )
    .run(
      userId,
      day,
      status,
      siteId,
      latitude,
      longitude,
      checkIn,
      accuracy,
      wt,
      units,
      crewCount != null ? Number(crewCount) : 1,
      workDone || null,
      siteLabel || null,
      advanceAmount != null ? Number(advanceAmount) : 0,
      workDone || siteLabel || null,
      taFlag == null ? null : taFlag ? 1 : 0
    );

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
  const month = req.query.month || todayIso().slice(0, 7);
  const day = req.query.date || todayIso();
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

  const rows = await Promise.all(
    resources.map(async (r) => {
      const days = await db
        .prepare(
          `SELECT date, status, hajiri, crew_count, work_done, site_label, advance_amount, work_type, ta_flag
           FROM attendance WHERE user_id = ? AND substr(CAST(date AS TEXT), 1, 7) = ?`
        )
        .all(r.id, month);

      let presentDays = 0;
      let advances = 0;
      let taDays = 0;
      const byDate = {};
      for (const d of days) {
        const units = dayUnits(d.status, d.hajiri);
        presentDays = roundHajiri(presentDays + units);
        advances += Number(d.advance_amount || 0);
        const ta = Boolean(Number(d.ta_flag || 0)) && d.status !== 'Absent';
        if (ta) taDays += 1;
        byDate[String(d.date).slice(0, 10)] = {
          status: d.status,
          hajiri: units,
          crewCount: Number(d.crew_count || 1),
          workDone: d.work_done || null,
          siteLabel: d.site_label || null,
          advanceAmount: Number(d.advance_amount || 0),
          workType: d.work_type || null,
          taFlag: ta
        };
      }

      const dayRow = byDate[day] || null;
      return {
        id: r.id,
        name: r.name,
        initials: r.initials,
        color: r.avatar_color,
        role: r.job_title,
        department: r.department || r.team || '',
        rate: r.daily_wage,
        taRate: Number(r.ta_rate || 0),
        days: roundHajiri(presentDays),
        taDays,
        payable: Math.round((presentDays * r.daily_wage + taDays * Number(r.ta_rate || 0)) * 100) / 100,
        advances: Math.round(advances * 100) / 100,
        balance:
          Math.round((presentDays * r.daily_wage - advances - Number(r.claims_this_month || 0)) * 100) /
          100,
        wageBalance: r.wage_balance || 0,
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

  const payrollTotal = rows.reduce((sum, r) => sum + r.payable, 0);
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
    taFlag
  } = req.body || {};
  const day = date && /^\d{4}-\d{2}-\d{2}$/.test(String(date).slice(0, 10)) ? String(date).slice(0, 10) : todayIso();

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
    taFlag: taFlag == null ? null : Boolean(taFlag)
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
  const row = await db.prepare('SELECT * FROM attendance WHERE user_id = ? AND date = ?').get(targetId, day);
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
  const { date, totalHajiri, userIds, taFlag, siteLabel, workDone, workType } = req.body || {};
  const day = date && /^\d{4}-\d{2}-\d{2}$/.test(String(date).slice(0, 10)) ? String(date).slice(0, 10) : todayIso();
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
        taFlag: taFlag == null ? true : Boolean(taFlag)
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
