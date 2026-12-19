function pad(n) {
  return String(n).padStart(2, '0');
}

function isoDatePart(v) {
  if (v == null || v === '') return null;
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    return v.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  }
  const s = String(v).trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = s.match(/^(\d{1,2})[\/\-\.\s]+(\d{1,2})[\/\-\.\s]+(\d{2,4})$/);
  if (dmy && Number(dmy[1]) <= 31 && Number(dmy[2]) <= 12) {
    let y = dmy[3];
    if (y.length === 2) y = `${Number(y) >= 70 ? '19' : '20'}${y}`;
    return `${y}-${pad(dmy[2])}-${pad(dmy[1])}`;
  }
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  return null;
}

function fmtDate(v, opts) {
  const empty = opts && Object.prototype.hasOwnProperty.call(opts, 'empty') ? opts.empty : '—';
  const iso = isoDatePart(v);
  if (!iso) return v == null || v === '' ? empty : String(v);
  const [y, m, d] = iso.split('-');
  return `${d}-${m}-${y.slice(-2)}`;
}

function fmtDateTime(v, opts) {
  const empty = opts && Object.prototype.hasOwnProperty.call(opts, 'empty') ? opts.empty : '—';
  if (v == null || v === '') return empty;
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    const time = v.toLocaleTimeString('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
    return `${fmtDate(v)} ${time}`;
  }
  const s = String(v);
  const iso = isoDatePart(s);
  if (!iso) return String(v);
  const time = s.match(/T(\d{2}:\d{2})/) || s.match(/\s(\d{2}:\d{2})/);
  return time ? `${fmtDate(iso)} ${time[1]}` : fmtDate(iso);
}

function parseDmyToIso(raw) {
  if (raw == null) return '';
  const s = String(raw).trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const digits = s.replace(/\D/g, '');
  let d;
  let mo;
  let y;
  if (digits.length === 6) {
    d = digits.slice(0, 2);
    mo = digits.slice(2, 4);
    y = digits.slice(4, 6);
  } else if (digits.length === 8) {
    d = digits.slice(0, 2);
    mo = digits.slice(2, 4);
    y = digits.slice(4, 8);
  } else {
    const m = s.match(/^(\d{1,2})[\/\-\.\s]+(\d{1,2})[\/\-\.\s]+(\d{2,4})$/);
    if (!m) return '';
    d = m[1];
    mo = m[2];
    y = m[3];
  }
  if (String(y).length === 2) y = `${Number(y) >= 70 ? '19' : '20'}${y}`;
  d = pad(d);
  mo = pad(mo);
  const di = Number(d);
  const mi = Number(mo);
  const yi = Number(y);
  if (mi < 1 || mi > 12 || di < 1 || di > 31 || yi < 1970) return '';
  const dt = new Date(yi, mi - 1, di);
  if (dt.getFullYear() !== yi || dt.getMonth() !== mi - 1 || dt.getDate() !== di) return '';
  return `${y}-${mo}-${d}`;
}

function fmtMonth(ym) {
  const s = String(ym || '');
  const m = s.match(/^(\d{4})-(\d{2})/);
  if (!m) return s || '—';
  return `${m[2]}-${m[1].slice(-2)}`;
}

module.exports = { isoDatePart, fmtDate, fmtDateTime, parseDmyToIso, fmtMonth };
