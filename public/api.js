(function () {
  const meta = document.querySelector('meta[name="deepkamal-api"]');
  const fromMeta = meta && meta.content ? meta.content.replace(/\/$/, '') : '';
  const fromWindow = typeof window.__DK_API_BASE__ === 'string' ? window.__DK_API_BASE__.replace(/\/$/, '') : '';
  // Same-origin /api when UI is served by Express (localhost / Render / Railway)
  const API_BASE = fromWindow || fromMeta || '';

  const API = {
    base: API_BASE,
    token: localStorage.getItem('deepkamal.token') || null,
    user: JSON.parse(localStorage.getItem('deepkamal.user') || 'null'),

    url(path) {
      const p = path.startsWith('/') ? path : `/${path}`;
      return `${this.base}/api${p}`;
    },

    setSession(token, user) {
      this.token = token;
      this.user = user;
      localStorage.setItem('deepkamal.token', token);
      localStorage.setItem('deepkamal.user', JSON.stringify(user));
    },

    clearSession() {
      this.token = null;
      this.user = null;
      localStorage.removeItem('deepkamal.token');
      localStorage.removeItem('deepkamal.user');
    },

    async request(path, options = {}) {
      const headers = { ...(options.headers || {}) };
      const isForm = typeof FormData !== 'undefined' && options.body instanceof FormData;
      if (!isForm && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
      if (this.token) headers.Authorization = `Bearer ${this.token}`;
      let res;
      try {
        res = await fetch(this.url(path), { ...options, headers });
      } catch (err) {
        const e = new Error(
          'Cannot reach DeepKamal API. Use the deployed app URL (Vercel with DATABASE_URL) or npm start locally.'
        );
        e.cause = err;
        e.status = 0;
        throw e;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = new Error(data.error || `Request failed (${res.status})`);
        err.status = res.status;
        err.data = data;
        throw err;
      }
      return data;
    },

    get(path) {
      return this.request(path);
    },

    post(path, body) {
      return this.request(path, { method: 'POST', body: JSON.stringify(body) });
    },

    postForm(path, formData) {
      return this.request(path, { method: 'POST', body: formData });
    },

    patch(path, body) {
      return this.request(path, { method: 'PATCH', body: JSON.stringify(body) });
    },

    put(path, body) {
      return this.request(path, { method: 'PUT', body: JSON.stringify(body) });
    },

    del(path) {
      return this.request(path, { method: 'DELETE' });
    }
  };

  window.API = API;

  function padDatePart(n) {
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
      return `${y}-${padDatePart(dmy[2])}-${padDatePart(dmy[1])}`;
    }
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) {
      return `${d.getFullYear()}-${padDatePart(d.getMonth() + 1)}-${padDatePart(d.getDate())}`;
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
    d = padDatePart(d);
    mo = padDatePart(mo);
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

  window.fmtDate = fmtDate;
  window.fmtDateTime = fmtDateTime;
  window.parseDmyToIso = parseDmyToIso;
  window.fmtMonth = fmtMonth;
})();
