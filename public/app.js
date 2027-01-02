const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');
function parseHajiri(raw) {
  if (raw == null || raw === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}
function fmtHajiri(n) {
  const x = parseHajiri(n);
  if (x == null) return '0';
  return String(x);
}

function paidKindLabel(x) {
  if (x.kind === 'payment') return x.details ? ` · ${x.details}` : ' · payment';
  if (x.kind === 'claim') return ' · claim';
  if (x.kind === 'advance') return ' · advance';
  return '';
}

function paidTipHtml(a) {
  const items = (a.paidBreakdown || a.advanceBreakdown || []).filter((x) => Number(x.amount) > 0);
  if (!items.length) {
    if (!a.paidAll) return '';
    return `<div class="att-tip-box">Paid all dates: ${money(a.paidAll)}</div>`;
  }
  const lines = items
    .slice(-12)
    .map(
      (x) =>
        `<div><strong>${esc(fmtDate(x.date))}</strong> · ${money(x.amount)}${esc(paidKindLabel(x))}</div>`
    )
    .join('');
  return `<div class="att-tip-box"><div class="muted">Paid (all dates)</div>${lines}<div>Total ${money(a.paidAll || a.advances)}</div></div>`;
}

function paymentLinesHtml(a) {
  const items = (a.payments || (a.paidBreakdown || []).filter((x) => x.kind === 'payment')).filter(
    (x) => Number(x.amount) > 0
  );
  if (!items.length) return '';
  return items
    .map(
      (x) =>
        `<div class="att-pay-line">${esc(fmtDate(x.date))} · ${money(x.amount)}${x.details ? ` · ${esc(x.details)}` : ''}</div>`
    )
    .join('');
}

function settlementHtml(a) {
  const due = a.due != null ? a.due : a.netPay;
  return `<div class="att-final">
    ${Number(a.carryForward) ? `<div class="muted">+ carry ${money(a.carryForward)}</div>` : ''}
    ${paymentLinesHtml(a)}
    <strong>Due ${money(due)}</strong>
  </div>`;
}

function advanceTipHtml(a) {
  const items = (a.advanceBreakdown || []).filter((x) => Number(x.amount) > 0);
  if (!items.length) {
    if (!a.advances) return '';
    return `<div class="att-tip-box">Advance this month: ${money(a.advances)}</div>`;
  }
  const lines = items
    .map(
      (x) =>
        `<div><strong>${esc(fmtDate(x.date))}</strong> · ${money(x.amount)}${x.siteLabel ? ` · ${esc(x.siteLabel)}` : ''}</div>`
    )
    .join('');
  const title = items.map((x) => `${fmtDate(x.date)}: ₹${x.amount}${x.siteLabel ? ' · ' + x.siteLabel : ''}`).join('\n');
  return `<div class="att-tip-box" title="${esc(title)}"><div class="muted">Advance dates</div>${lines}<div>Total ${money(a.advances)}</div></div>`;
}

function localYmd(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function shiftMonth(ym, delta) {
  const [y, m] = String(ym || localYmd().slice(0, 7)).split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function monthTitle(ym) {
  const [y, m] = String(ym).split('-').map(Number);
  return new Date(y, (m || 1) - 1, 1).toLocaleString('en-IN', { month: 'long', year: 'numeric' });
}

function attendanceCalendarHtml(month, selectedDay) {
  const ym = month || localYmd().slice(0, 7);
  const [y, m] = ym.split('-').map(Number);
  const dim = new Date(y, m, 0).getDate();
  const startDow = new Date(y, m - 1, 1).getDay();
  const today = localYmd();
  const blanks = Array.from({ length: startDow }, () => `<span class="att-cal-blank"></span>`).join('');
  const days = Array.from({ length: dim }, (_, i) => {
    const d = i + 1;
    const iso = `${ym}-${String(d).padStart(2, '0')}`;
    const cls = ['att-cal-day', iso === selectedDay ? 'sel' : '', iso === today ? 'today' : '']
      .filter(Boolean)
      .join(' ');
    return `<button type="button" class="${cls}" data-att-cal="${iso}">${d}</button>`;
  }).join('');
  return `<div class="att-cal">
    <div class="att-cal-nav">
      <button type="button" class="btn-secondary" id="attCalPrev" aria-label="Previous month">‹</button>
      <strong>${esc(monthTitle(ym))}</strong>
      <button type="button" class="btn-secondary" id="attCalNext" aria-label="Next month">›</button>
    </div>
    <div class="att-cal-week">${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((w) => `<span>${w}</span>`).join('')}</div>
    <div class="att-cal-grid">${blanks}${days}</div>
  </div>`;
}
const esc = (v) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function t(key, fallback) {
  if (window.DKI18n) return DKI18n.t(key, fallback);
  return fallback != null ? fallback : key;
}

function tf(key, vars = {}, fallback) {
  let s = t(key, fallback);
  Object.keys(vars).forEach((k) => {
    s = String(s).replace(new RegExp(`\\{${k}\\}`, 'g'), vars[k]);
  });
  return s;
}

function applyI18n(root = document) {
  if (!window.DKI18n) return;
  DKI18n.bindLangSwitchers(root);
  DKI18n.applyDom(root);
}

const state = {
  view: 'home',
  navHistory: [],
  categoryId: 'all',
  categories: [],
  services: [],
  orders: [],
  tickets: [],
  people: [],
  clients: [],
  attendance: [],
  works: [],
  approvals: [],
  dashboard: null,
  notifications: [],
  notifyOpen: false,
  payrollTotal: 0,
  dbInfo: null,
  dispatch: null,
  quotations: [],
  materials: [],
  materialCategories: [],
  materialColors: [],
  materialCategory: 'all',
  materialColor: 'all',
  materialQuery: '',
  quoteLines: [],
  quoteRooms: [],
  quoteLineSearch: '',
  quoteFilter: 'all',
  clientSearch: '',
  clientListQuery: '',
  quoteHitIndex: 0,
  attendanceDate: localYmd(),
  attendanceMonth: localYmd().slice(0, 7),
  attendanceDateColumns: [],
  accountNotes: [],
  quoteMeta: defaultQuoteMeta(),
  quoteViewId: null,
  quoteEditId: null,
  quoteDetail: null,
  inventory: [],
  movements: [],
  banks: [],
  feedback: [],
  feedbackAvg: null,
  complaints: []
};

function defaultQuoteMeta() {
  const d = new Date();
  const valid = new Date(d);
  valid.setDate(valid.getDate() + 30);
  return {
    clientId: '',
    title: '',
    scope: '',
    contactName: '',
    contactPhone: '',
    contactEmail: '',
    siteAddress: '',
    clientGstin: '',
    placeOfSupply: 'Maharashtra',
    quoteDate: d.toISOString().slice(0, 10),
    validUntil: valid.toISOString().slice(0, 10),
    discountPct: 0,
    defaultGstPct: 18,
    advanceMode: 'percent', // percent | amount | full
    firstPaymentPct: 40,
    firstPaymentAmount: 0,
    gstMode: 'exclusive',
    pricingMode: 'with_material', // with_material | without_material | point_wise
    drawingNotes: '',
    paymentTerms:
      '40% advance against PO / accepted quotation · 40% on material delivery at site · 20% on completion & handover',
    deliveryTerms:
      'Materials supplied as per site progress · Installation schedule agreed after kickoff · Lead time 7–14 working days for stocked items',
    warrantyTerms:
      '12 months on workmanship from handover · Manufacturer warranty on bought-out items · Free service call for defects attributable to installation',
    notes:
      'Rates are indicative and valid for the period stated · Quantities as per site survey / BOQ · GST extra as applicable unless stated inclusive',
    exclusions:
      'Civil cutting / chasing / scaffolding unless listed · Statutory fees & third-party inspection charges · Extra work beyond approved BOQ · Power / water at site by client',
    status: 'Sent'
  };
}

const NAV = {
  admin: [
    ['home', 'Overview'],
    ['attendance', 'Attendance'],
    ['quotations', 'Quotations'],
    ['complaints', 'Complaints'],
    ['invoices', 'Invoices'],
    ['dispatch', 'Dispatch'],
    ['tickets', 'Tickets'],
    ['assets', 'Assets'],
    ['amc', 'AMC'],
    ['inventory', 'Inventory'],
    ['procurement', 'Vendors / PO'],
    ['costing', 'Job costing'],
    ['works', 'Site works'],
    ['people', 'Team'],
    ['clients', 'Clients'],
    ['services', 'Services'],
    ['orders', 'Bookings'],
    ['approvals', 'Approvals'],
    ['banks', 'Banks'],
    ['feedback', 'Feedback'],
    ['charts', 'Charts'],
    ['database', 'Database'],
    ['account', 'Account']
  ],
  manager: [
    ['home', 'Overview'],
    ['attendance', 'Attendance'],
    ['quotations', 'Quotations'],
    ['complaints', 'Complaints'],
    ['invoices', 'Invoices'],
    ['dispatch', 'Dispatch'],
    ['tickets', 'Tickets'],
    ['assets', 'Assets'],
    ['amc', 'AMC'],
    ['inventory', 'Inventory'],
    ['procurement', 'Vendors / PO'],
    ['costing', 'Job costing'],
    ['works', 'Site works'],
    ['people', 'Team'],
    ['orders', 'Bookings'],
    ['charts', 'Charts'],
    ['account', 'Account']
  ],
  resource: [
    ['home', 'Jobs'],
    ['people', 'Team / KYC'],
    ['orders', 'Bookings'],
    ['account', 'Account']
  ],
  customer: [
    ['home', 'Home'],
    ['services', 'Services'],
    ['quotations', 'Quotes'],
    ['invoices', 'Invoices'],
    ['orders', 'My bookings'],
    ['complaints', 'Complaints'],
    ['account', 'Account']
  ]
};

function toast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (el.hidden = true), 2600);
}

function notifyRows() {
  return Array.isArray(state.notifications) ? state.notifications : [];
}

function paintNotifyDock() {
  const dock = document.getElementById('notifyDock');
  const panel = document.getElementById('notifyPanel');
  const list = document.getElementById('notifyList');
  const badgeEl = document.getElementById('notifyBadge');
  const bell = document.getElementById('notifyBell');
  const countLabel = document.getElementById('notifyCountLabel');
  const actions = document.getElementById('notifyActions');
  if (!dock || !panel || !list) return;
  dock.hidden = false;
  const rows = notifyRows();
  const n = rows.length;
  if (badgeEl) {
    badgeEl.hidden = n < 1;
    badgeEl.textContent = n > 99 ? '99+' : String(n);
  }
  if (countLabel) countLabel.textContent = n ? `${n}` : '';
  if (actions) actions.hidden = !['admin', 'manager'].includes(API.user?.role);
  list.innerHTML = n
    ? rows
        .map(
          (x) => `<article class="notify-item"${x.link ? ` data-notify-link="${esc(x.link)}"` : ''}>
            <div><strong>${esc(x.subject || x.channel || 'Alert')}</strong>
            <small>${esc(x.body || '')}</small>
            <small class="muted">${esc(x.channel || '')}${x.recipient ? ` · ${esc(x.recipient)}` : ''}${x.createdAt ? ` · ${esc(fmtDateTime(x.createdAt))}` : ''}</small></div>
            ${x.status ? badge(x.status) : ''}
          </article>`
        )
        .join('')
    : '<p class="muted" style="margin:0;padding:12px">No notifications yet</p>';
  const open = Boolean(state.notifyOpen);
  panel.hidden = !open;
  dock.classList.toggle('open', open);
  if (bell) bell.setAttribute('aria-expanded', open ? 'true' : 'false');
  list.querySelectorAll('[data-notify-link]').forEach((el) => {
    el.onclick = () => {
      const href = el.dataset.notifyLink;
      if (href) window.open(href, '_blank', 'noopener');
    };
  });
}

function setNotifyOpen(open) {
  state.notifyOpen = Boolean(open);
  paintNotifyDock();
}

function toggleNotifyDock() {
  setNotifyOpen(!state.notifyOpen);
  if (state.notifyOpen) refreshNotifyDock();
}

async function refreshNotifyDock() {
  try {
    const d = await API.get('/notifications');
    state.notifications = d.notifications || [];
  } catch (_) {
    /* keep existing */
  }
  paintNotifyDock();
}

function bindNotifyDock() {
  const bell = document.getElementById('notifyBell');
  if (!bell || bell.dataset.bound === '1') return;
  bell.dataset.bound = '1';
  bell.onclick = (e) => {
    e.stopPropagation();
    toggleNotifyDock();
  };
  document.getElementById('dockRemindPay')?.addEventListener('click', async () => {
    try {
      const data = await API.post('/notifications/reminders/payments');
      toast(`Queued ${data.notifications} payment reminder(s)`);
      await refreshNotifyDock();
    } catch (err) {
      toast(err.message);
    }
  });
  document.getElementById('dockRemindAmc')?.addEventListener('click', async () => {
    try {
      const data = await API.post('/notifications/reminders/amc');
      toast(`Queued ${data.notifications} AMC reminder(s)`);
      await refreshNotifyDock();
    } catch (err) {
      toast(err.message);
    }
  });
}

function setBusy(on, label) {
  document.body.classList.toggle('is-busy', !!on);
  let bar = document.getElementById('busyBar');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'busyBar';
    bar.className = 'busy-bar';
    bar.innerHTML = '<span></span><em id="busyLabel"></em>';
    document.body.appendChild(bar);
  }
  const lab = document.getElementById('busyLabel');
  if (lab) lab.textContent = label || 'Loading…';
  bar.hidden = !on;
}

async function ensureViewData(view) {
  const role = API.user?.role;
  const tasks = [];
  try {
    if (view === 'home' && (role === 'admin' || role === 'manager')) {
      tasks.push(API.get('/dashboard').then((d) => (state.dashboard = d)));
      tasks.push(API.get('/tickets').then((d) => (state.tickets = d.tickets || [])));
      tasks.push(
        API.get('/services/catalog').then((d) => {
          state.categories = d.categories || [];
          state.services = d.services || [];
        })
      );
      tasks.push(API.get('/services/orders').then((d) => (state.orders = d.orders || [])));
      tasks.push(API.get('/notifications').then((d) => (state.notifications = d.notifications || [])));
    }
    if (view === 'dispatch' && (role === 'admin' || role === 'manager')) {
      tasks.push(API.get('/tickets/dispatch').then((d) => (state.dispatch = d)));
      tasks.push(API.get('/tickets').then((d) => (state.tickets = d.tickets)).catch(() => {}));
    }
    if (view === 'tickets') {
      tasks.push(API.get('/tickets').then((d) => (state.tickets = d.tickets)));
    }
    if (view === 'attendance') {
      const q = new URLSearchParams({
        month: state.attendanceMonth || localYmd().slice(0, 7),
        date: state.attendanceDate || localYmd()
      });
      tasks.push(
        API.get(`/attendance?${q}`).then((d) => {
          state.attendance = d.attendance || [];
          state.payrollTotal = d.payrollTotal || 0;
          state.attendanceDateColumns = d.dateColumns || [];
          state.attendanceMonth = d.month || state.attendanceMonth;
          state.attendanceDate = d.date || state.attendanceDate;
        })
      );
      if (role === 'admin' || role === 'manager') {
        tasks.push(API.get('/people').then((d) => (state.people = d.people)).catch(() => {}));
      }
    }
    if (view === 'charts' && (role === 'admin' || role === 'manager')) {
      tasks.push(API.get('/analytics/charts').then((d) => (state.charts = d)).catch(() => (state.charts = null)));
    }
    if (view === 'people' && (role === 'admin' || role === 'manager')) {
      const payMonth = state.payMonth || localYmd().slice(0, 7);
      tasks.push(
        API.get(`/people?month=${encodeURIComponent(payMonth)}`)
          .then((d) => (state.people = d.people))
          .catch(() => {})
      );
    }
    if (view === 'quotations' || String(view).startsWith('quote')) {
      tasks.push(API.get('/quotations').then((d) => (state.quotations = d.quotations || [])).catch(() => {}));
      if (role === 'customer') {
        tasks.push(API.get('/razorpay/status').then((d) => (state.razorpay = d)).catch(() => (state.razorpay = { enabled: false })));
      }
      if ((role === 'admin' || role === 'manager') && !state.clients?.length) {
        tasks.push(API.get('/clients').then((d) => (state.clients = d.clients || [])).catch(() => {}));
      }
      if (!state.materials?.length) {
        tasks.push(
          API.get('/materials')
            .then((d) => {
              state.materials = d.materials || [];
              state.materialCategories = d.categories || [];
              state.materialColors = d.colors || [];
            })
            .catch(() => {})
        );
      }
    }
    if (view === 'inventory' || view === 'materials') {
      tasks.push(
        API.get('/materials')
          .then((d) => {
            state.materials = d.materials || [];
            state.materialCategories = d.categories || [];
            state.materialColors = d.colors || [];
          })
          .catch(() => {})
      );
      tasks.push(API.get('/inventory').then((d) => (state.inventory = d.stock || [])).catch(() => {}));
    }
    if (view === 'assets' || view === 'amc') {
      tasks.push(API.get('/assets').then((d) => (state.assets = d.assets || [])).catch(() => {}));
      tasks.push(API.get('/amc/visits').then((d) => (state.amcVisits = d.visits || [])).catch(() => {}));
    }
    if (view === 'invoices') {
      tasks.push(
        API.get('/invoices')
          .then((d) => {
            state.invoices = d.invoices || [];
            state.receivables = d.receivables || 0;
          })
          .catch(() => {})
      );
      tasks.push(
        API.get('/account-notes')
          .then((d) => (state.accountNotes = d.notes || []))
          .catch(() => (state.accountNotes = []))
      );
      if (!state.clients?.length) {
        tasks.push(API.get('/clients').then((d) => (state.clients = d.clients || [])).catch(() => {}));
      }
      if (!state.vendors?.length) {
        tasks.push(API.get('/vendors').then((d) => (state.vendors = d.vendors || [])).catch(() => {}));
      }
    }
    if (view === 'procurement') {
      tasks.push(API.get('/vendors').then((d) => (state.vendors = d.vendors || [])).catch(() => {}));
      tasks.push(API.get('/vendors/orders').then((d) => (state.purchaseOrders = d.orders || [])).catch(() => {}));
    }
    if (view === 'costing') {
      tasks.push(API.get('/costing').then((d) => (state.jobCosts = d.costs || [])).catch(() => (state.jobCosts = [])));
    }
    if (view === 'works') {
      tasks.push(API.get('/works').then((d) => (state.works = d.works || [])).catch(() => {}));
      if (!state.clients?.length && (role === 'admin' || role === 'manager')) {
        tasks.push(API.get('/clients').then((d) => (state.clients = d.clients || [])).catch(() => {}));
      }
    }
    if (view === 'clients' && role === 'admin') {
      tasks.push(API.get('/clients').then((d) => (state.clients = d.clients || [])).catch(() => {}));
    }
    if (view === 'approvals') {
      tasks.push(
        API.get('/approvals').then((d) => {
          state.approvals = d.approvals || [];
          state.approvedClaims = d.approvedClaims || [];
        })
      );
    }
    if (view === 'database') {
      tasks.push(checkDb(true));
    }
    if (view === 'complaints') {
      tasks.push(API.get('/complaints').then((d) => (state.complaints = d.complaints || [])).catch(() => {}));
      if ((role === 'admin' || role === 'manager') && !state.clients?.length) {
        tasks.push(API.get('/clients').then((d) => (state.clients = d.clients || [])).catch(() => {}));
      }
    }
    if (tasks.length) await Promise.all(tasks);
  } catch (err) {
    console.warn('ensureViewData', view, err);
    toast(err.message || 'Could not refresh this screen');
  }
}

function updateBackButton() {
  const btn = document.getElementById('backBtn');
  if (!btn) return;
  const canBack = state.navHistory.length > 0 || !document.getElementById('sheet')?.hidden;
  btn.hidden = !canBack;
  btn.disabled = !canBack;
}

function pushHistory(fromView) {
  if (!fromView) return;
  const last = state.navHistory[state.navHistory.length - 1];
  if (last === fromView) return;
  state.navHistory.push(fromView);
  if (state.navHistory.length > 40) state.navHistory.shift();
}

async function goView(view, opts = {}) {
  let next = view || 'home';
  if (API.user?.role === 'manager' && ['clients', 'approvals', 'feedback'].includes(next)) {
    next = 'home';
  }
  const { replace = false, skipHistory = false, silent = false } = opts;
  if (!skipHistory && !replace && state.view && state.view !== next) {
    pushHistory(state.view);
  }
  if (replace) {
    // keep stack as-is (e.g. after login landing on home)
  }
  state.view = next;
  document.getElementById('side')?.classList.remove('open');
  if (!silent) setBusy(true, 'Updating…');
  try {
    await ensureViewData(next);
  } finally {
    if (!silent) setBusy(false);
  }
  try {
    history.pushState({ view: next, dk: 1 }, '', `#${next}`);
  } catch (_) {
    /* ignore */
  }
  render();
}

async function goBack() {
  const sheet = document.getElementById('sheet');
  if (sheet && !sheet.hidden) {
    closeSheet();
    updateBackButton();
    return;
  }
  if (!state.navHistory.length) {
    if (state.view !== 'home') {
      await goView('home', { skipHistory: true });
    }
    return;
  }
  const prev = state.navHistory.pop();
  await goView(prev || 'home', { skipHistory: true });
}

function badge(status) {
  const s = String(status || '');
  const cls = /resolved|approved|verified|present|confirmed|paid|active/i.test(s)
    ? 'ok'
    : /critical|absent|reject|unassigned|action/i.test(s)
      ? 'danger'
      : /progress|pending|half|new|sent/i.test(s)
        ? 'warn'
        : 'neutral';
  return `<span class="badge ${cls}">${esc(s)}</span>`;
}

function openSheet(html) {
  document.getElementById('sheetBody').innerHTML = html;
  document.getElementById('sheet').hidden = false;
  updateBackButton();
}
function closeSheet() {
  document.getElementById('sheet').hidden = true;
  updateBackButton();
}
document.getElementById('sheetClose').onclick = closeSheet;
document.getElementById('opsPopupClose')?.addEventListener('click', dismissOpsPopup);
document.getElementById('opsPopupDismiss')?.addEventListener('click', dismissOpsPopup);
document.getElementById('opsPopupTickets')?.addEventListener('click', () => {
  dismissOpsPopup();
  goView('tickets');
});
document.getElementById('opsPopupComplaints')?.addEventListener('click', () => {
  dismissOpsPopup();
  goView('complaints');
});

function showLoginOnly() {
  const login = document.getElementById('loginScreen');
  const app = document.getElementById('app');
  if (login) {
    login.hidden = false;
    login.classList.add('login-active');
  }
  if (app) {
    app.hidden = true;
    app.setAttribute('aria-hidden', 'true');
  }
  document.body.classList.add('on-login');
  document.body.classList.remove('in-app');
  const dock = document.getElementById('notifyDock');
  if (dock) {
    dock.hidden = true;
    state.notifyOpen = false;
  }
  if (typeof showAuthStep !== 'function') return;
  const portalRole = portalRoleFromLocation();
  if (portalRole) openSignIn(portalRole);
  else if (authUi?.role && authUi.step && authUi.step !== 'choose-role' && authUi.step !== 'otp') {
    applyPortalChrome(authUi.role);
    showAuthStep(authUi.step);
  } else {
    applyPortalChrome(null);
    showAuthStep('choose-role');
  }
  applyI18n(document.getElementById('loginScreen') || document);
  if (authUi?.step === 'sign-in') syncSignInStep();
}

function showAppOnly() {
  const login = document.getElementById('loginScreen');
  const app = document.getElementById('app');
  if (login) {
    login.hidden = true;
    login.classList.remove('login-active');
  }
  if (app) {
    app.hidden = false;
    app.removeAttribute('aria-hidden');
  }
  document.body.classList.add('in-app');
  document.body.classList.remove('on-login');
}

function apiOfflineMessage() {
  const host = location.hostname;
  const isLocal = host === 'localhost' || host === '127.0.0.1';
  if (isLocal) {
    return 'API offline — run npm start and open http://localhost:3000 (not VS Code Live Server).';
  }
  if (/vercel\.app$/i.test(host) || host.includes('vercel.app')) {
    return 'API offline on Vercel — set DATABASE_URL (Supabase pooler :6543) + JWT_SECRET, then Redeploy. Check /api/health.';
  }
  return 'API offline — confirm the Node/API host is running and DATABASE_URL is set.';
}

async function checkDb(full = false) {
  const el = document.getElementById('dbStatus');
  try {
    // Fast path for boot: /health is one light query pair
    if (!full) {
      const health = await API.get('/health');
      if (!health.ok) throw new Error(health.error || 'API unhealthy');
      if (el) {
        const engine = health.driver === 'postgres' ? 'Supabase Postgres' : 'DB';
        el.textContent = `${engine} OK · ${health.users} users · ${health.services} services`;
        el.className = 'db-status ok';
      }
      // Refresh full status in background (Database screen)
      API.get('/db/status')
        .then((data) => {
          state.dbInfo = data;
        })
        .catch(() => {});
      return true;
    }
    const data = await API.get('/db/status');
    state.dbInfo = data;
    if (!el) return !!data.ok;
    if (data.ok) {
      const engine = data.engine === 'postgres' ? 'Supabase Postgres' : 'SQLite';
      const sizeBit =
        data.engine === 'postgres'
          ? 'online'
          : `${Math.round((data.sizeBytes || 0) / 1024)} KB`;
      el.textContent = `${engine} OK · ${data.counts.users} users · ${data.counts.services} services · ${sizeBit}`;
      el.className = 'db-status ok';
      el.title = data.path || '';
      return true;
    }
    el.textContent = data.error || 'Database error';
    el.className = 'db-status bad';
    return false;
  } catch (err) {
    if (el) {
      el.textContent = err?.message || apiOfflineMessage();
      el.className = 'db-status bad';
    }
    return false;
  }
}

function tenDigitPhone(raw) {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.startsWith('91') && d.length === 12) d = d.slice(2);
  if (d.startsWith('0') && d.length === 11) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

function bindPhoneInputs(root = document) {
  root.querySelectorAll('input[name="phone"], input[data-phone10]').forEach((input) => {
    input.addEventListener('input', () => {
      const digits = String(input.value || '').replace(/\D/g, '').slice(0, 10);
      if (input.value !== digits) input.value = digits;
    });
  });
}

async function doLogin(login, password) {
  setBusy(true, 'Signing in…');
  try {
    const loginValue = String(login || '').trim();
    const body = {
      password: String(password || ''),
      expectedRole: authUi.role || portalRoleFromLocation() || undefined
    };
    if (tenDigitPhone(loginValue)) body.phone = tenDigitPhone(loginValue);
    else body.email = loginValue;
    const data = await API.post('/auth/login', body);
    if (data.token && data.user) {
      assertPortalRole(data.user);
      API.setSession(data.token, data.user);
      const path = portalPathForRole(data.user.role);
      if (portalRoleFromLocation() !== data.user.role && path !== location.pathname) {
        history.replaceState({}, '', path);
      }
      await enterApp();
      return;
    }
    throw new Error('Login failed');
  } finally {
    setBusy(false);
  }
}

async function doLoginWithOtp(login) {
  setBusy(true, 'Sending OTP…');
  try {
    const loginValue = String(login || '').trim();
    const body = {
      expectedRole: authUi.role || portalRoleFromLocation() || undefined
    };
    if (tenDigitPhone(loginValue)) body.phone = tenDigitPhone(loginValue);
    else body.email = loginValue;
    const data = await API.post('/auth/request-login-otp', body);
    if (data.token && data.user) {
      API.setSession(data.token, data.user);
      await enterApp();
      return;
    }
    if (data.requiresOtp) {
      setBusy(false);
      await promptLoginOtp(loginValue, '', data);
      return;
    }
    throw new Error('Could not send OTP');
  } finally {
    setBusy(false);
  }
}

const AUTH_ROLES = {
  admin: {
    label: 'Owner',
    title: 'Owner sign in',
    sub: 'Sign in with <strong>password</strong> or <strong>SMS OTP</strong> (email or mobile).',
    canRegister: false,
    passwordLabel: 'Password'
  },
  manager: {
    label: 'Manager',
    title: 'Manager sign in',
    sub: 'Sign in with <strong>password</strong> or <strong>SMS OTP</strong>.',
    canRegister: false,
    passwordLabel: 'Password'
  },
  resource: {
    label: 'Partner',
    title: 'Partner sign in',
    sub: 'Sign in with <strong>password/PIN</strong> or <strong>SMS OTP</strong>.',
    canRegister: true,
    registerStep: 'register-partner',
    passwordLabel: 'Password / PIN'
  },
  customer: {
    label: 'Customer',
    title: 'Customer sign in',
    sub: 'Sign in with <strong>password</strong> or <strong>SMS OTP</strong>.',
    canRegister: true,
    registerStep: 'register-customer',
    passwordLabel: 'Password'
  }
};

const authUi = {
  step: 'choose-role',
  role: null,
  method: 'password',
  otpReturnStep: 'sign-in'
};

function showAuthStep(step) {
  authUi.step = step;
  if (step === 'choose-role') authUi.role = null;
  document.querySelectorAll('[data-login-step]').forEach((el) => {
    el.hidden = el.dataset.loginStep !== step;
  });
  if (step === 'sign-in') syncSignInStep();
}

function setAuthMethod(method) {
  authUi.method = method === 'otp' ? 'otp' : 'password';
  document.querySelectorAll('[data-auth-method]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.authMethod === authUi.method);
  });
  const passLabel = document.getElementById('loginPasswordLabel');
  const passInput = document.getElementById('loginPassword');
  const submitBtn = document.getElementById('loginSubmitBtn');
  const otpMode = authUi.method === 'otp';
  if (passLabel) passLabel.hidden = otpMode;
  if (passInput) {
    passInput.required = !otpMode;
    if (otpMode) passInput.value = '';
  }
  if (submitBtn) submitBtn.textContent = otpMode ? t('sendOtp', 'Send OTP') : t('signIn', 'Sign in');
}

function syncSignInStep() {
  const cfg = AUTH_ROLES[authUi.role] || AUTH_ROLES.admin;
  const title = document.getElementById('signInTitle');
  const sub = document.getElementById('signInSub');
  const passCaption = document.getElementById('loginPasswordCaption');
  const regSwitch = document.getElementById('registerSwitch');
  const email = document.getElementById('loginEmail');
  const password = document.getElementById('loginPassword');
  const err = document.getElementById('loginError');

  const titleKey =
    authUi.role === 'admin'
      ? 'ownerSignIn'
      : authUi.role === 'manager'
        ? 'managerSignIn'
        : authUi.role === 'resource'
          ? 'partnerSignIn'
          : 'customerSignIn';
  const subKey =
    authUi.role === 'admin'
      ? 'ownerSignInSub'
      : authUi.role === 'manager'
        ? 'managerSignInSub'
        : authUi.role === 'resource'
          ? 'partnerSignInSub'
          : 'customerSignInSub';
  if (title) title.textContent = t(titleKey, cfg.title);
  if (sub) sub.innerHTML = t(subKey, cfg.sub);
  if (passCaption) {
    passCaption.textContent =
      authUi.role === 'resource' ? t('passwordOrPin', cfg.passwordLabel) : t('password', cfg.passwordLabel);
  }
  if (regSwitch) regSwitch.hidden = !cfg.canRegister;
  if (email && !email.value) email.value = '';
  if (password && !password.value) password.value = '';
  if (err) err.textContent = '';
  setAuthMethod(authUi.method || 'password');
}

function openSignIn(role) {
  authUi.role = AUTH_ROLES[role] ? role : 'customer';
  const email = document.getElementById('loginEmail');
  const password = document.getElementById('loginPassword');
  const cfg = AUTH_ROLES[authUi.role];
  if (email) email.value = '';
  if (password) password.value = '';
  applyPortalChrome(authUi.role);
  showAuthStep('sign-in');
}

function openRegisterForRole() {
  const cfg = AUTH_ROLES[authUi.role];
  if (!cfg?.canRegister || !cfg.registerStep) return;
  showAuthStep(cfg.registerStep);
}

function portalPathForRole(role) {
  if (role === 'admin') return '/owner';
  if (role === 'manager') return '/manager';
  if (role === 'resource') return '/partner';
  if (role === 'customer') return '/customer';
  return '/';
}

function portalRoleFromLocation() {
  const path = String(location.pathname || '/')
    .replace(/\/+$/, '')
    .toLowerCase();
  const file = path.split('/').pop() || '';
  const fromPath =
    file === 'owner' || file === 'admin' || file === 'owner.html' || file === 'admin.html'
      ? 'admin'
      : file === 'manager' || file === 'manager.html'
        ? 'manager'
        : file === 'partner' ||
            file === 'labour' ||
            file === 'resource' ||
            file === 'partner.html' ||
            file === 'labour.html'
          ? 'resource'
          : file === 'customer' || file === 'customer.html'
            ? 'customer'
            : null;
  if (fromPath) return fromPath;
  const portal = new URLSearchParams(location.search).get('portal');
  if (!portal) return null;
  if (portal === 'admin' || portal === 'owner') return 'admin';
  if (portal === 'manager') return 'manager';
  if (portal === 'resource' || portal === 'partner' || portal === 'labour') return 'resource';
  if (portal === 'customer') return 'customer';
  return null;
}

/** @deprecated use portalRoleFromLocation */
function portalRoleFromQuery() {
  return portalRoleFromLocation();
}

function applyPortalChrome(role) {
  const cfg = AUTH_ROLES[role];
  const heroH = document.querySelector('#loginScreen .login-hero h1');
  const heroP = document.querySelector('#loginScreen .login-hero p:not(.login-brand)');
  const back = document.querySelector('[data-auth-back="choose-role"]');
  if (!role || !cfg) {
    if (heroH) heroH.setAttribute('data-i18n', 'heroTitle');
    if (heroP) heroP.setAttribute('data-i18n', 'heroSub');
    if (back) {
      back.hidden = false;
      back.textContent = t('roles', '← All portals');
      back.onclick = () => {
        location.href = '/';
      };
    }
    return;
  }
  const titles = {
    admin: 'Owner portal',
    manager: 'Manager portal',
    resource: 'Partner portal',
    customer: 'Customer portal'
  };
  const subs = {
    admin: 'Full ops · quotations · payroll · finance',
    manager: 'Dispatch · crew · site follow-up',
    resource: 'Jobs · attendance · wage claims',
    customer: 'Book · track · approve quotations'
  };
  if (heroH) {
    heroH.removeAttribute('data-i18n');
    heroH.textContent = titles[role] || cfg.title;
  }
  if (heroP) {
    heroP.removeAttribute('data-i18n');
    heroP.textContent = subs[role] || '';
  }
  if (back) {
    back.hidden = false;
    back.textContent = '← All portals';
    back.onclick = () => {
      location.href = '/';
    };
  }
  document.title = `DeepKamal · ${titles[role] || 'Login'}`;
}

function assertPortalRole(user) {
  const expected = portalRoleFromLocation() || authUi.role;
  if (!expected || !user?.role) return true;
  if (user.role === expected) return true;
  const wanted =
    expected === 'admin'
      ? 'Owner'
      : expected === 'manager'
        ? 'Manager'
        : expected === 'resource'
          ? 'Partner'
          : 'Customer';
  throw new Error(`This login is for the ${wanted} portal only. Use the correct link.`);
}

function bindPasswordToggles(root = document) {
  root.querySelectorAll('[data-toggle-password]').forEach((btn) => {
    if (btn.dataset.boundToggle === '1') return;
    btn.dataset.boundToggle = '1';
    btn.addEventListener('click', () => {
      const input = document.getElementById(btn.dataset.togglePassword);
      if (!input) return;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.textContent = show ? 'Hide' : 'Show';
      btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      btn.title = show ? 'Hide password' : 'Show password';
      input.focus();
    });
  });
}

function applyOtpChallengeUi(challenge) {
  const hint = document.getElementById('loginOtpHint');
  const errEl = document.getElementById('loginOtpError');
  const codeInput = document.getElementById('loginOtpCode');
  if (errEl) errEl.textContent = '';
  if (codeInput) codeInput.value = '';

  const bits = [`SMS sent to ${challenge.targetMasked || 'your phone'}`];
  if (challenge.smsStatus && challenge.smsStatus !== 'Sent') {
    bits.push(`Status: ${challenge.smsStatus}`);
  }
  if (hint) hint.textContent = bits.join(' · ');
  if (codeInput) codeInput.focus();
}

function promptLoginOtp(login, password, challenge, returnStep = 'sign-in') {
  return new Promise((resolve) => {
    const form = document.getElementById('loginOtpForm');
    const backBtn = document.getElementById('loginOtpBack');
    const resendBtn = document.getElementById('loginOtpResend');
    const errEl = document.getElementById('loginOtpError');
    const codeInput = document.getElementById('loginOtpCode');
    if (!form) {
      resolve({ cancelled: true });
      return;
    }

    let active = { ...challenge };
    authUi.otpReturnStep = returnStep;
    showAuthStep('otp');
    applyOtpChallengeUi(active);

    const cleanup = () => {
      form.onsubmit = null;
      if (backBtn) backBtn.onclick = null;
      if (resendBtn) resendBtn.onclick = null;
    };

    if (backBtn) {
      backBtn.onclick = () => {
        cleanup();
        showAuthStep(authUi.otpReturnStep || 'sign-in');
        resolve({ cancelled: true });
      };
    }

    if (resendBtn) {
      resendBtn.onclick = async () => {
        if (errEl) errEl.textContent = '';
        try {
          setBusy(true, 'Resending OTP…');
          const body = {};
          if (active.phone || tenDigitPhone(login)) body.phone = active.phone || tenDigitPhone(login);
          else body.email = active.email || login;
          const data = await API.post('/auth/resend-login-otp', body);
          if (data.token && data.user) {
            API.setSession(data.token, data.user);
            cleanup();
            await enterApp();
            resolve();
            return;
          }
          if (!data.requiresOtp) throw new Error('Could not resend OTP');
          active = { ...active, ...data };
          applyOtpChallengeUi(active);
          toast('OTP resent');
        } catch (err) {
          if (errEl) errEl.textContent = err.message;
          toast(err.message);
        } finally {
          setBusy(false);
        }
      };
    }

    form.onsubmit = async (e) => {
      e.preventDefault();
      if (errEl) errEl.textContent = '';
      const code = codeInput?.value || new FormData(form).get('code');
      try {
        setBusy(true, 'Verifying OTP…');
        const payload = {
          code,
          expectedRole: authUi.role || portalRoleFromLocation() || undefined
        };
        if (active.phone) payload.phone = active.phone;
        else if (active.email) payload.email = active.email;
        else if (tenDigitPhone(login)) payload.phone = tenDigitPhone(login);
        else payload.email = login;
        const data = await API.post('/auth/verify-login-otp', payload);
        assertPortalRole(data.user);
        API.setSession(data.token, data.user);
        cleanup();
        const path = portalPathForRole(data.user.role);
        if (portalRoleFromLocation() !== data.user.role) history.replaceState({}, '', path);
        await enterApp();
        resolve();
      } catch (err) {
        if (errEl) errEl.textContent = err.message;
        toast(err.message);
      } finally {
        setBusy(false);
      }
    };
  });
}

bindPasswordToggles(document.getElementById('loginScreen') || document);

async function handleRegisterResponse(data, loginHint, password) {
  if (data.token && data.user) {
    API.setSession(data.token, data.user);
    await enterApp();
    return;
  }
  if (data.requiresOtp) {
    const returnStep = AUTH_ROLES[authUi.role]?.registerStep || 'sign-in';
    await promptLoginOtp(loginHint, password, data, returnStep);
    return;
  }
  throw new Error('Registration succeeded but login failed');
}

document.querySelectorAll('[data-login-role]').forEach((btn) => {
  btn.onclick = () => {
    const role = btn.dataset.loginRole;
    const path = portalPathForRole(role);
    if (path && path !== '/' && location.pathname.replace(/\/+$/, '') !== path) {
      location.href = path;
      return;
    }
    openSignIn(role);
  };
});

document.querySelectorAll('[data-auth-back]').forEach((btn) => {
  btn.onclick = () => {
    if (btn.dataset.authBack === 'choose-role') {
      location.href = '/';
      return;
    }
    showAuthStep(btn.dataset.authBack);
  };
});

document.getElementById('goRegisterBtn')?.addEventListener('click', () => openRegisterForRole());

document.querySelectorAll('[data-auth-method]').forEach((btn) => {
  btn.onclick = () => setAuthMethod(btn.dataset.authMethod);
});

document.getElementById('loginForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const errorEl = document.getElementById('loginError');
  if (errorEl) errorEl.textContent = '';
  const login = document.getElementById('loginEmail')?.value || '';
  try {
    if (authUi.method === 'otp') {
      await doLoginWithOtp(login);
    } else {
      const password = document.getElementById('loginPassword')?.value || '';
      if (!password) throw new Error('Enter your password');
      await doLogin(login, password);
    }
  } catch (err) {
    if (errorEl) errorEl.textContent = err.message;
  }
});

bindPhoneInputs(document.getElementById('loginScreen') || document);

document.getElementById('registerCustomerForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = document.getElementById('regCustomerError');
  errEl.textContent = '';
  const fd = new FormData(e.target);
  const phone = tenDigitPhone(fd.get('phone'));
  if (!phone) {
    errEl.textContent = 'Enter a valid 10-digit mobile starting with 6–9';
    return;
  }
  try {
    setBusy(true, 'Creating customer…');
    authUi.role = 'customer';
    const data = await API.post('/auth/register/customer', {
      name: fd.get('name'),
      phone,
      email: fd.get('email') || undefined,
      address: fd.get('address') || undefined,
      password: fd.get('password')
    });
    toast('Customer profile created');
    await handleRegisterResponse(data, phone, fd.get('password'));
  } catch (err) {
    errEl.textContent = err.message;
  } finally {
    setBusy(false);
  }
});

document.getElementById('registerPartnerForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = document.getElementById('regPartnerError');
  errEl.textContent = '';
  const fd = new FormData(e.target);
  const phone = tenDigitPhone(fd.get('phone'));
  if (!phone) {
    errEl.textContent = 'Enter a valid 10-digit mobile starting with 6–9';
    return;
  }
  try {
    setBusy(true, 'Creating partner…');
    authUi.role = 'resource';
    const data = await API.post('/auth/register/partner', {
      name: fd.get('name'),
      phone,
      email: fd.get('email') || undefined,
      password: fd.get('password'),
      pin: fd.get('pin') || undefined,
      engagementType: fd.get('engagementType')
    });
    toast(data.starterPin ? `Partner created · PIN ${data.starterPin}` : 'Partner profile created');
    await handleRegisterResponse(data, phone, fd.get('password'));
  } catch (err) {
    errEl.textContent = err.message;
  } finally {
    setBusy(false);
  }
});

// Dedicated portal links: /owner /manager /partner /customer (+ .html aliases)
(() => {
  const portalRole = portalRoleFromLocation();
  if (portalRole) openSignIn(portalRole);
  else {
    applyPortalChrome(null);
    showAuthStep('choose-role');
  }
})();

function logout() {
  const role = API.user?.role || portalRoleFromLocation();
  const dest = portalPathForRole(role);
  API.clearSession();
  showLoginOnly();
  location.href = dest || '/';
}

  document.getElementById('logoutBtn').onclick = (e) => {
    e.stopPropagation();
    logout();
  };
  document.getElementById('refreshBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    refreshWorkspace({ silent: false });
  });
  document.getElementById('side')?.querySelector('.side-user')?.addEventListener('click', (e) => {
    if (e.target.closest('#logoutBtn')) return;
    if (!API.user) return;
    goView('account');
  });
  document.getElementById('menuBtn').onclick = () => document.getElementById('side').classList.toggle('open');
  document.getElementById('backBtn').onclick = () => goBack();
  window.addEventListener('popstate', (e) => {
    if (!document.body.classList.contains('in-app')) return;
    const sheet = document.getElementById('sheet');
    if (sheet && !sheet.hidden) {
      closeSheet();
      updateBackButton();
      return;
    }
    if (state.navHistory.length) {
      const prev = state.navHistory.pop();
      state.view = prev || 'home';
      ensureViewData(state.view).finally(() => render());
      return;
    }
    if (e.state?.view && e.state.view !== state.view) {
      goView(e.state.view, { skipHistory: true, silent: true });
    }
  });

async function loadAll(opts = {}) {
  const role = API.user.role;

  // Wave 1 — only what home screens need (keeps first paint fast on Vercel)
  const first = [
    API.get('/dashboard').then((d) => (state.dashboard = d)),
    API.get('/tickets').then((d) => (state.tickets = d.tickets)),
    API.get('/services/catalog')
      .then((d) => {
        state.categories = d.categories || [];
        state.services = d.services || [];
      })
      .catch(async () => {
        const d = await API.get('/services');
        state.services = d.services || [];
        state.categories = [];
      }),
    API.get('/services/orders').then((d) => (state.orders = d.orders)).catch(() => (state.orders = []))
  ];

  if (role === 'admin' || role === 'manager') {
    first.push(
      API.get('/people').then((d) => (state.people = d.people)),
      API.get('/clients').then((d) => (state.clients = d.clients)),
      API.get('/tickets/dispatch').then((d) => (state.dispatch = d)).catch(() => {})
    );
  }
  if (role === 'admin') {
    first.push(
      API.get('/approvals').then((d) => {
        state.approvals = d.approvals || [];
        state.approvedClaims = d.approvedClaims || [];
      })
    );
  }
  if (role === 'resource') {
    first.push(
      loadAttendanceData(),
      API.get('/people')
        .then((d) => (state.people = d.people || []))
        .catch(() => (state.people = []))
    );
  }
  if (role === 'customer') {
    first.push(
      API.get('/quotations')
        .then((d) => (state.quotations = d.quotations || []))
        .catch(() => (state.quotations = [])),
      API.get('/invoices')
        .then((d) => {
          state.invoices = d.invoices || [];
          state.receivables = d.receivables || 0;
        })
        .catch(() => {
          state.invoices = [];
          state.receivables = 0;
        }),
      API.get('/complaints')
        .then((d) => (state.complaints = d.complaints || []))
        .catch(() => (state.complaints = [])),
      API.get('/razorpay/status')
        .then((d) => (state.razorpay = d))
        .catch(() => (state.razorpay = { enabled: false }))
    );
  }

  first.push(
    API.get('/notifications')
      .then((d) => (state.notifications = d.notifications || []))
      .catch(() => (state.notifications = []))
  );
  await Promise.all(first);

  // Wave 2 — heavier lists after UI is usable
  if (role === 'admin' || role === 'manager') {
    const second = [
      loadAttendanceData(),
      API.get('/works')
        .then((d) => (state.works = d.works || []))
        .catch(() => (state.works = state.dashboard?.works || [])),
      API.get('/quotations').then((d) => (state.quotations = d.quotations || [])),
      API.get('/materials').then((d) => {
        state.materials = d.materials || [];
        state.materialCategories = d.categories || [];
        state.materialColors = d.colors || [];
      }),
      API.get('/inventory')
        .then((d) => (state.inventory = d.stock || []))
        .catch(() => (state.inventory = [])),
      API.get('/inventory/movements')
        .then((d) => (state.movements = d.movements || []))
        .catch(() => (state.movements = [])),
      API.get('/complaints')
        .then((d) => (state.complaints = d.complaints || []))
        .catch(() => (state.complaints = [])),
      API.get('/assets')
        .then((d) => (state.assets = d.assets || []))
        .catch(() => (state.assets = [])),
      API.get('/amc/visits')
        .then((d) => (state.amcVisits = d.visits || []))
        .catch(() => (state.amcVisits = [])),
      API.get('/invoices')
        .then((d) => {
          state.invoices = d.invoices || [];
          state.receivables = d.receivables || 0;
        })
        .catch(() => {
          state.invoices = [];
          state.receivables = 0;
        }),
      API.get('/vendors')
        .then((d) => (state.vendors = d.vendors || []))
        .catch(() => (state.vendors = [])),
      API.get('/vendors/orders')
        .then((d) => (state.purchaseOrders = d.orders || []))
        .catch(() => (state.purchaseOrders = [])),
      API.get('/vendors/reorder-suggestions')
        .then((d) => (state.reorderSuggestions = d.suggestions || []))
        .catch(() => (state.reorderSuggestions = [])),
      API.get('/account-notes')
        .then((d) => (state.accountNotes = d.notes || []))
        .catch(() => (state.accountNotes = [])),
      API.get('/notifications')
        .then((d) => (state.notifications = d.notifications || []))
        .catch(() => (state.notifications = [])),
      API.get('/costing')
        .then((d) => (state.jobCosts = d.costs || []))
        .catch(() => (state.jobCosts = [])),
      API.get('/razorpay/status')
        .then((d) => (state.razorpay = d))
        .catch(() => (state.razorpay = { mode: 'demo' }))
    ];
    if (role === 'admin') {
      second.push(API.get('/banks').then((d) => (state.banks = d.accounts || [])).catch(() => (state.banks = [])));
      second.push(
        API.get('/feedback')
          .then((d) => {
            state.feedback = d.feedback || [];
            state.feedbackAvg = d.average;
          })
          .catch(() => {})
      );
    }
    const secondDone = Promise.all(second)
      .then(() => {
        if (!opts.waitAll && document.body.classList.contains('in-app')) render();
      })
      .catch(() => {});
    if (opts.waitAll) await secondDone;
  }
}

function liveRefreshBlocked() {
  if (!document.body.classList.contains('in-app')) return true;
  if (document.hidden) return true;
  if (document.body.classList.contains('is-busy')) return true;
  const sheet = document.getElementById('sheet');
  if (sheet && !sheet.hidden) return true;
  const popup = document.getElementById('opsPopup');
  if (popup && !popup.hidden) return true;
  const ae = document.activeElement;
  if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && ae.type !== 'button' && ae.type !== 'submit') {
    return true;
  }
  return false;
}

async function refreshWorkspace({ silent = false } = {}) {
  if (!['admin', 'manager'].includes(API.user?.role)) return;
  if (state._refreshing) return;
  if (silent && liveRefreshBlocked()) return;
  state._refreshing = true;
  const btn = document.getElementById('refreshBtn');
  if (btn) {
    btn.classList.add('is-spinning');
    btn.disabled = true;
  }
  try {
    if (!silent) setBusy(true, 'Refreshing…');
    // Refresh only the active screen. Loading every module (and then loading
    // the active screen a second time) made manual and 20-second live syncs
    // needlessly wait on dozens of unrelated endpoints.
    await ensureViewData(state.view);
    if (!silent || !liveRefreshBlocked()) render();
    if (!silent) toast('Screen synced from database');
  } catch (err) {
    if (!silent) toast(err.message || 'Could not refresh');
  } finally {
    state._refreshing = false;
    if (btn) {
      btn.classList.remove('is-spinning');
      btn.disabled = false;
    }
    if (!silent) setBusy(false);
  }
}

function startLiveRefresh() {
  if (window.__dkLiveTimer) clearInterval(window.__dkLiveTimer);
  if (window.__dkAlertTimer) {
    clearInterval(window.__dkAlertTimer);
    window.__dkAlertTimer = null;
  }
  if (!['admin', 'manager'].includes(API.user?.role)) return;
  window.__dkLiveTimer = setInterval(() => {
    refreshWorkspace({ silent: true });
  }, 20000);
}

function setChrome() {
  const user = API.user;
  document.getElementById('whoName').textContent = user.name;
  document.getElementById('whoRole').textContent =
    user.role === 'admin'
      ? t('owner', 'Owner')
      : user.role === 'manager'
        ? t('manager', 'Manager')
        : user.role === 'resource'
          ? t('partner', 'Partner')
          : t('customer', 'Customer');
  const av = document.getElementById('avatar');
  av.textContent = user.initials || 'DK';
  const logoutBtn = document.getElementById('logoutBtn');
  if (logoutBtn) logoutBtn.textContent = t('logOut', 'Log out');

  const navLabel = (label) => (window.DKI18n ? DKI18n.navLabel(label) : label);
  const nav = document.getElementById('sideNav');
  const items = NAV[user.role] || NAV.admin;
  nav.innerHTML = items
    .map(([id, label]) => {
      const active =
        state.view === id || (id === 'quotations' && String(state.view).startsWith('quote'));
      return `<a href="#${id}" data-view="${id}" class="${active ? 'active' : ''}">${navLabel(label)}</a>`;
    })
    .join('');
  nav.querySelectorAll('[data-view]').forEach((a) => {
    a.onclick = (e) => {
      e.preventDefault();
      goView(a.dataset.view);
    };
  });

  const refreshBtn = document.getElementById('refreshBtn');
  if (refreshBtn) {
    const ops = user.role === 'admin' || user.role === 'manager';
    refreshBtn.hidden = !ops;
  }

  const mobile = user.role === 'customer' || user.role === 'resource';
  document.getElementById('app').classList.toggle('mobile-tabs', mobile);
  const tab = document.getElementById('tabBar');
  if (mobile) {
    tab.hidden = false;
    const tabs =
      user.role === 'customer'
        ? [
            ['home', '🏠', 'Home'],
            ['services', '▦', 'Services'],
            ['orders', '▤', 'Bookings'],
            ['complaints', '!', 'Complaints']
          ]
        : [
            ['home', '▦', 'Jobs'],
            ['people', '♙', 'KYC'],
            ['orders', '▤', 'Bookings'],
            ['account', '♙', 'Account']
          ];
    tab.innerHTML = tabs
      .map(
        ([id, ico, label]) =>
          `<button type="button" data-view="${id}" class="${state.view === id ? 'active' : ''}"><span>${ico}</span>${navLabel(label)}</button>`
      )
      .join('');
    tab.querySelectorAll('[data-view]').forEach((b) => {
      b.onclick = () => goView(b.dataset.view);
    });
  } else {
    tab.hidden = true;
  }
  applyI18n(document.getElementById('app') || document);
}

function bookService(service) {
  openSheet(`
    <h2>${esc(service.name)}</h2>
    <p class="meta">${esc(service.description || '')}<br><strong>${money(service.price)}</strong> · ~${service.durationMins || 60} mins</p>
    <form id="bookForm">
      <label>Service address<input name="address" required placeholder="Building, area, city" /></label>
      <label>Preferred slot
        <select name="slot">
          <option>Today · Morning</option>
          <option>Today · Afternoon</option>
          <option>Tomorrow · Morning</option>
          <option>Tomorrow · Afternoon</option>
        </select>
      </label>
      <p class="meta">Payment plan: <strong>50% advance</strong> (${money(Math.round(service.price * 0.5))}) · 50% on work completion. The advance is recorded only after gateway verification.</p>
      <button class="btn-primary" type="submit" style="width:100%">Place booking &amp; pay advance · ${money(Math.round(service.price * 0.5))}</button>
    </form>
  `);
  document.getElementById('bookForm').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const data = await API.post('/services/orders', {
        serviceId: service.id,
        address: fd.get('address'),
        slot: fd.get('slot'),
        payNow: false
      });
      closeSheet();
      await loadAll();
      goView('orders');
      if (state.razorpay?.enabled) {
        try {
          await DKExtras.payOnline({
            entityType: 'order',
            entityId: data.order.id,
            amount: data.order.advanceDue,
            description: `50% advance · ${data.order.code}`
          });
          toast(`Advance payment verified for ${data.order.code}`);
          await loadAll();
          render();
        } catch (err) {
          toast(`Booking ${data.order.code} saved; advance not recorded. ${err.message || 'Retry from My bookings.'}`);
        }
      } else {
        toast(`Booking ${data.order.code} saved; advance ${money(data.order.advanceDue)} is due. Online payment is unavailable.`);
      }
    } catch (err) {
      toast(err.message);
    }
  };
}

function renderCustomerHome() {
  document.getElementById('eyebrow').textContent = 'Customer app';
  document.getElementById('title').textContent = 'Home';
  document.getElementById('topCta').innerHTML = `<button class="btn-secondary" type="button" data-go="complaints">Complaints</button>`;
  const popular = state.services.slice(0, 6);
  const openComplaints = (state.complaints || []).filter((c) => c.status === 'Open' || c.status === 'In progress').length;
  return `
    <div class="hero-customer">
      <p class="eyebrow" style="color:#fdba74;margin-bottom:10px">DeepKamal</p>
      <h2>Home services for electrical & fire safety</h2>
      <p>Choose a service, pick a slot, and DeepKamal dispatches a verified partner.${
        openComplaints ? ` You have <strong>${openComplaints}</strong> open complaint(s).` : ''
      }</p>
    </div>
    <div class="chips">
      <button type="button" class="chip active" data-cat="all">All</button>
      ${state.categories.map((c) => `<button type="button" class="chip" data-cat="${c.id}">${esc(c.icon || '')} ${esc(c.name)}</button>`).join('')}
    </div>
    <div class="service-grid" id="svcGrid">
      ${
        popular.length
          ? popular
              .map(
                (s) => `<article class="service-card" data-sid="${s.id}">
            <div class="ico">${esc(s.icon || '◉')}</div>
            <h3>${esc(s.name)}</h3>
            <p>${esc(s.description || '')}</p>
            <footer><strong>${money(s.price)}</strong><button class="btn-secondary" type="button">Book</button></footer>
          </article>`
              )
              .join('')
          : '<div class="empty"><h3>No services yet</h3><p>Ask owner to publish the catalog.</p></div>'
      }
    </div>
  `;
}

function renderServices() {
  document.getElementById('eyebrow').textContent = 'Catalog';
  document.getElementById('title').textContent = 'Services';
  document.getElementById('topCta').innerHTML =
    API.user.role === 'admin' || API.user.role === 'manager'
      ? `<button class="btn-primary" type="button" id="addSvc">+ Add service</button>`
      : '';
  const filtered =
    state.categoryId === 'all'
      ? state.services
      : state.services.filter((s) => String(s.categoryId) === String(state.categoryId));
  return `
    <div class="chips">
      <button type="button" class="chip ${state.categoryId === 'all' ? 'active' : ''}" data-cat="all">All</button>
      ${state.categories
        .map(
          (c) =>
            `<button type="button" class="chip ${String(state.categoryId) === String(c.id) ? 'active' : ''}" data-cat="${c.id}">${esc(c.icon || '')} ${esc(c.name)}</button>`
        )
        .join('')}
    </div>
    <div class="service-grid">
      ${
        filtered.length
          ? filtered
              .map(
                (s) => `<article class="service-card" data-sid="${s.id}">
          <div class="ico">${esc(s.icon || '◉')}</div>
          <h3>${esc(s.name)}</h3>
          <p>${esc(s.description || '')}</p>
          <footer><strong>${money(s.price)}</strong>${
            API.user.role === 'customer'
              ? '<button class="btn-secondary" type="button">Book</button>'
              : `<span class="badge neutral">${esc(s.category || 'Service')}</span>`
          }</footer>
        </article>`
              )
              .join('')
          : '<div class="empty"><h3>No services in this category</h3></div>'
      }
    </div>
  `;
}

function renderOrders() {
  document.getElementById('eyebrow').textContent = 'Bookings';
  document.getElementById('title').textContent = API.user.role === 'customer' ? 'My bookings' : 'All bookings';
  document.getElementById('topCta').innerHTML = '';
  if (!state.orders.length) {
    return `<div class="panel empty"><h3>No bookings yet</h3><p>Book a service from the catalog. Orders save to the database instantly.</p></div>`;
  }
  return `<div class="panel"><div class="list">${state.orders
    .map(
      (o) => {
        const advanceDue = Number(o.advanceDue || 0);
        const amountPaid = Number(o.amountPaid || 0);
        const advancePending = amountPaid + 0.005 < advanceDue;
        const balanceDue = Math.max(0, Number(o.balanceDue != null ? o.balanceDue : Number(o.amount || 0) - amountPaid));
        const canPayAdvance = API.user.role === 'customer' && state.razorpay?.enabled && advancePending;
        const canPayBalance = API.user.role === 'customer' && state.razorpay?.enabled && !advancePending && String(o.status).toUpperCase() === 'COMPLETED' && balanceDue > 0.005;
        const canRecordPayment = ['admin', 'manager'].includes(API.user.role) && balanceDue > 0.005;
        const due = advancePending ? Math.max(0, advanceDue - amountPaid) : balanceDue;
        return `<div class="row"><div><strong>${esc(o.service)}</strong><small>${esc(o.code)} · ${esc(o.site)} · ${esc(o.slot || o.bookedAt)} · ${badge(o.paymentStatus || 'Payment due')}</small></div><div>${badge(o.status)} <strong>${money(o.amount)}</strong>${canPayAdvance || canPayBalance ? `<button class="btn-primary" type="button" data-order-pay="${o.id}" data-pay-amount="${due}" data-pay-kind="${advancePending ? 'advance' : 'balance'}">Pay ${advancePending ? 'advance' : 'balance'} · ${money(due)}</button>` : canRecordPayment ? `<button class="btn-secondary" type="button" data-order-record="${o.id}">Record payment</button>` : advancePending && API.user.role === 'customer' && !state.razorpay?.enabled ? `<small class="muted">Advance due: ${money(due)} · contact DeepKamal</small>` : ''}</div></div>`;
      }
    )
    .join('')}</div></div>`;
}

function renderOpsHome() {
  const d = state.dashboard || { stats: {} };
  document.getElementById('eyebrow').textContent = 'Operations';
  document.getElementById('title').textContent = 'Overview';
  document.getElementById('topCta').innerHTML = `
    <button class="btn-secondary" type="button" data-go="complaints">${esc(t('complaints', 'Complaints'))}</button>
    <button class="btn-secondary" type="button" id="goDispatch">Dispatch</button>
    <button class="btn-primary" type="button" id="newTicket">+ Ticket</button>`;
  const open = state.tickets.filter((t) => !['Resolved', 'Closed'].includes(t.status));
  const openComplaints = (state.complaints || []).filter((c) => c.status === 'Open' || c.status === 'In progress');
  const amc = d.amcDue || [];
  const online = `${d.stats.fieldOnline || 0}/${d.stats.fieldTotal || 0}`;
  return `
    <div class="welcome-strip">
      <div>
        <h2>DeepKamal field desk</h2>
        <p>Tickets, AMC, and live dispatch for Borivali Chikuwadi — assign partners before jobs stall.</p>
      </div>
      <div class="live-dot">${esc(online)} partners live</div>
    </div>
    <div class="metrics">
      <article class="metric" data-go="tickets"><span>Open tickets</span><strong>${d.stats.openTickets || 0}</strong></article>
      <article class="metric" data-go="dispatch"><span>Unassigned</span><strong>${d.stats.unassigned || 0}</strong></article>
      <article class="metric" data-go="complaints"><span>${esc(t('complaints', 'Complaints'))}</span><strong>${openComplaints.length}</strong></article>
      <article class="metric"><span>AMC due</span><strong>${d.stats.amcDue || 0}</strong></article>
      <article class="metric"><span>Low stock</span><strong>${d.stats.lowStock || 0}</strong></article>
      <article class="metric"><span>Claims</span><strong>${d.stats.pendingClaims || 0}</strong></article>
      <article class="metric"><span>Team online</span><strong>${esc(online)}</strong></article>
    </div>
    <div class="panel">
      <div class="panel-h"><div><h2>Needs attention</h2><p>Assign from Dispatch</p></div></div>
      ${
        open.length
          ? `<div class="list">${open
              .slice(0, 8)
              .map(
                (t) =>
                  `<div class="row"><div><strong>${esc(t.title)}</strong><small>${esc(t.code)} · ${esc(t.client)} · ${esc(t.person)}</small></div><div>${badge(t.priority)} ${badge(t.status)}</div></div>`
              )
              .join('')}</div>`
          : '<div class="empty"><h3>No open tickets</h3><p>Create a ticket or wait for a customer booking.</p></div>'
      }
    </div>
    <div class="panel">
      <div class="panel-h"><div><h2>${esc(t('complaints', 'Complaints'))}</h2>
        <p>${openComplaints.length ? `${openComplaints.length} open · update status & notes` : 'Customer-filed issues appear here'}</p></div>
        <button class="btn-secondary" type="button" data-go="complaints">${esc(t('complaints', 'Complaints'))}</button></div>
      ${
        openComplaints.length
          ? `<div class="list">${openComplaints
              .slice(0, 6)
              .map(
                (c) =>
                  `<div class="row" data-go="complaints"><div><strong>${esc(c.code)} · ${esc(c.subject)}</strong><small>${esc([c.category, c.customerName, c.priority].filter(Boolean).join(' · '))}</small></div>${badge(c.status)}</div>`
              )
              .join('')}</div>`
          : `<div class="empty"><h3>No open complaints</h3><p>When customers file issues, they show in Complaints for owner/manager action.</p></div>`
      }
    </div>
    ${
      amc.length
        ? `<div class="panel"><div class="panel-h"><div><h2>AMC renewals</h2><p>Expiring within 45 days</p></div></div>
        <div class="list">${amc
          .map(
            (c) =>
              `<div class="row"><div><strong>${esc(c.name)}</strong><small>${esc(c.location || '')}</small></div><span>${esc(fmtDate(c.expires))} ${badge(c.status)}</span></div>`
          )
          .join('')}</div></div>`
        : ''
    }
  `;
}

function renderDispatch() {
  document.getElementById('eyebrow').textContent = 'Field ops';
  document.getElementById('title').textContent = 'Dispatch';
  document.getElementById('topCta').innerHTML = `<button class="btn-primary" type="button" id="newTicket">+ Ticket</button>`;
  const board = state.dispatch || { unassigned: [], active: [], partners: [] };
  const partners = board.partners || state.people.filter((p) => p.role === 'resource');

  const assignControls = (ticketId) => `
    <div class="assign-stack" data-assign-box="${ticketId}">
      <div class="assign-row">
        <select data-partner-for="${ticketId}">
          <option value="">Lead partner</option>
          ${partners
            .map((p) => `<option value="${p.id}">${esc(p.name)}${p.activeJobs != null ? ` (${p.activeJobs} jobs)` : ''}</option>`)
            .join('')}
        </select>
      </div>
      <div class="assign-row">
        <label class="muted">People needed
          <select data-crew-for="${ticketId}">
            ${[1, 2, 3, 4, 5, 6].map((n) => `<option value="${n}">${n}</option>`).join('')}
          </select>
        </label>
        <label class="muted">Work type
          <select data-worktype-for="${ticketId}">
            <option value="daily_wage">Daily wage</option>
            <option value="contract">Contract</option>
          </select>
        </label>
      </div>
      <button class="btn-primary" type="button" data-assign="${ticketId}">Assign crew</button>
    </div>`;

  const mapJobs = board.mapJobs || [...(board.unassigned || []), ...(board.active || [])];
  return `
    <div class="metrics">
      <article class="metric"><span>Unassigned</span><strong>${board.unassigned?.length || 0}</strong></article>
      <article class="metric"><span>Active in field</span><strong>${board.active?.length || 0}</strong></article>
      <article class="metric"><span>Partners</span><strong>${partners.length}</strong></article>
    </div>
    <div class="panel">
      <div class="panel-h"><div><h2>Live map · Chikuwadi</h2><p>Partners + open jobs around Borivali West · orange = HQ · green = partner · blue/red = job</p></div></div>
      <div id="dispatchMap" class="dispatch-map"></div>
      <div class="list" style="margin-top:12px">${mapJobs
        .slice(0, 12)
        .map(
          (t) =>
            `<div class="row"><div><strong>${esc(t.code)}</strong><small>${esc(t.title)} · ${esc(t.client)}</small></div>
            <div>${t.map ? `<strong>${esc(t.map.etaLabel)}</strong> <span class="muted">${t.map.kmFromHq} km</span>` : '—'} ${badge(t.status)}</div></div>`
        )
        .join('') || '<div class="empty"><h3>No open jobs on map</h3></div>'}</div>
    </div>
    <div class="panel">
      <div class="panel-h"><div><h2>Unassigned queue</h2><p>Assign a partner to start the job</p></div></div>
      ${
        board.unassigned?.length
          ? `<div class="list">${board.unassigned
              .map(
                (t) => `<div class="job-card">
              <div class="row" style="border:0;padding:0 0 10px">
                <div><strong>${esc(t.title)}</strong><small>${esc(t.code)} · ${esc(t.client)} · ${badge(t.priority)}</small></div>
                ${badge(t.status)}
              </div>
              ${assignControls(t.id)}
            </div>`
              )
              .join('')}</div>`
          : '<div class="empty"><h3>Queue clear</h3><p>No unassigned tickets right now.</p></div>'
      }
    </div>
    <div class="panel">
      <div class="panel-h"><div><h2>Active jobs</h2><p>Assigned → On the way → In progress</p></div></div>
      ${
        board.active?.length
          ? `<div class="list">${board.active
              .map(
                (t) => `<div class="row"><div><strong>${esc(t.title)}</strong><small>${esc(t.code)} · ${esc(t.person)} · ${esc(t.client)}${t.map ? ` · ETA ${esc(t.map.etaLabel)}` : ''}</small></div>
                <div class="job-actions">${badge(t.status)}
                <button class="btn-secondary" type="button" data-ticket-chat="${t.id}">Notes</button></div></div>`
              )
              .join('')}</div>`
          : '<div class="empty"><h3>No active field jobs</h3></div>'
      }
    </div>
  `;
}

function renderPartnerHome() {
  document.getElementById('eyebrow').textContent = 'Partner app';
  document.getElementById('title').textContent = 'My jobs';
  document.getElementById('topCta').innerHTML = `
    <button class="btn-secondary" type="button" id="claimBtn">Claim wages</button>`;
  const d = state.dashboard?.resource || {};
  const mine = state.attendance?.find((a) => Number(a.id) === Number(API.user.id));
  const jobs =
    (d.activeJobs && d.activeJobs.length
      ? d.activeJobs
      : state.tickets.filter((t) => !['Resolved', 'Closed', 'Unassigned'].includes(t.status))) || [];

  return `
    <div class="partner-earn"><span>Wage balance</span><strong>${money(d.wageBalance || mine?.wageBalance || 0)}</strong></div>
    <div class="panel">
      <div class="panel-h"><div><h2>Assigned to you</h2><p>Start → On the way → Complete with GPS</p></div></div>
      ${
        jobs.length
          ? jobs
              .map((j) => {
                const status = j.status;
                let actions = '';
                if (status === 'Assigned') {
                  actions = `<button class="btn-primary" type="button" data-job-start-otp="${j.id}">Start with OTP</button>`;
                } else if (status === 'On the way') {
                  actions = `<button class="btn-primary" type="button" data-job-status="${j.id}" data-next="In progress">Arrived / Start work</button>`;
                } else if (status === 'In progress') {
                  actions = `<button class="btn-primary" type="button" data-job-complete="${j.id}">Complete (customer OTP)</button>`;
                }
                return `<article class="job-card">
                  <div class="row" style="border:0;padding:0 0 8px">
                    <div><strong>${esc(j.title)}</strong><small>${esc(j.code)} · ${esc(j.client || '')} ${j.site ? '· ' + esc(j.site) : ''}</small></div>
                    ${badge(status)}
                  </div>
                  ${j.description ? `<p class="job-desc">${esc(j.description)}</p>` : ''}
                  <div class="job-actions">${actions}
                    <button class="btn-secondary" type="button" data-ticket-chat="${j.id}">Notes</button>
                  </div>
                </article>`;
              })
              .join('')
          : '<div class="empty"><h3>No jobs assigned</h3><p>When a manager dispatches a ticket to you, it appears here.</p></div>'
      }
    </div>
  `;
}

function renderTickets() {
  document.getElementById('eyebrow').textContent = 'Service desk';
  document.getElementById('title').textContent = 'Tickets';
  document.getElementById('topCta').innerHTML = `
    <button class="btn-secondary" type="button" id="goDispatch">Dispatch</button>
    <button class="btn-primary" type="button" id="newTicket">+ Ticket</button>`;
  if (!state.tickets.length) return `<div class="panel empty"><h3>No tickets in database</h3></div>`;
  return `<div class="panel table-wrap"><table><thead><tr><th>Ticket</th><th>Client / site</th><th>Assignee</th><th>Priority</th><th>Status</th><th>Updated</th><th></th></tr></thead><tbody>${state.tickets
    .map((t) => {
      const canAssign = t.status === 'Unassigned' || !t.assignedUserId;
      return `<tr>
        <td><strong>${esc(t.code)}</strong><div>${esc(t.title)}</div>${t.description ? `<div class="muted">${esc(String(t.description).slice(0, 90))}</div>` : ''}</td>
        <td>${esc(t.client)}${t.siteName ? `<div class="muted">${esc(t.siteName)}</div>` : ''}</td>
        <td>${esc(t.person)}</td>
        <td>${badge(t.priority)}</td>
        <td>${badge(t.status)}</td>
        <td class="muted">${esc(t.updated || '—')}</td>
        <td class="job-actions">
          <button class="btn-secondary" type="button" data-ticket-chat="${t.id}">Notes</button>
          ${API.user.role === 'admin' ? `<button class="btn-secondary" type="button" data-ticket-att="${t.id}">Attendance</button>` : ''}
          ${canAssign ? `<button class="btn-secondary" type="button" data-open-assign="${t.id}">Assign</button>` : ''}
        </td>
      </tr>`;
    })
    .join('')}</tbody></table></div>`;
}

const TEAM_DEPTS = ['Electrician', 'Helper', 'Fire', 'Office Staff', 'Plumber'];

function renderPeople() {
  document.getElementById('eyebrow').textContent = 'Workforce';
  document.getElementById('title').textContent = 'Team';
  document.getElementById('topCta').innerHTML = '';
  const isOps = API.user.role === 'admin' || API.user.role === 'manager';
  const isOwner = API.user.role === 'admin';
  const payMonth = state.payMonth || localYmd().slice(0, 7);
  const rows = (state.people || []).filter((p) => p.role !== 'customer');
  const partners = rows.filter((p) => p.role === 'resource');
  const deptBlocks = TEAM_DEPTS.map((dept) => {
    const list = partners.filter((p) => String(p.department || p.team || '') === dept);
    return `<div class="panel table-wrap">
      <div class="panel-h"><div><h2>${esc(dept)}</h2><p>${list.length} partner${list.length === 1 ? '' : 's'} · KYC &amp; salary</p></div></div>
      ${
        list.length
          ? `<table><thead><tr><th>Name</th><th>Daily wage (${esc(fmtMonth(payMonth))})</th><th>TA / day</th><th>KYC</th><th>Actions</th></tr></thead><tbody>${list
              .map(
                (p) => `<tr>
            <td><strong>${esc(p.name)}</strong><div class="muted">${esc(p.phone || p.email || '')}</div></td>
            <td>${
              isOps
                ? `<input class="qty" data-salary-id="${p.id}" type="number" min="0" step="1" value="${Number(p.dailyWage) || 0}" />`
                : money(p.dailyWage)
            }</td>
            <td>${
              isOps
                ? `<input class="qty" data-ta-id="${p.id}" type="number" min="0" step="1" value="${Number(p.taRate) || 0}" />`
                : money(p.taRate)
            }</td>
            <td>${badge(p.kyc?.status || '—')}</td>
            <td class="job-actions">
              ${isOps ? `<button class="btn-primary" type="button" data-save-pay="${p.id}">Save pay</button>` : ''}
              <button class="btn-secondary" type="button" data-kyc-docs="${p.id}">KYC / docs</button>
              ${isOps ? `<select data-dept-id="${p.id}">${TEAM_DEPTS.map((d) => `<option value="${d}" ${String(p.department || p.team) === d ? 'selected' : ''}>${d}</option>`).join('')}</select>` : ''}
              ${p.role === 'resource' && isOps ? `<button class="btn-secondary" type="button" data-reset-pin="${p.id}">Reset PIN</button>` : ''}
              ${isOwner ? `<button class="btn-secondary" type="button" data-partner-ops="${p.id}">Ops</button>` : ''}
            </td>
          </tr>`
              )
              .join('')}</tbody></table>`
          : `<div class="empty" style="padding:12px"><h3>None in ${esc(dept)}</h3><p>Assign department from another group or Ops.</p></div>`
      }
    </div>`;
  }).join('');
  const ungrouped = partners.filter((p) => !TEAM_DEPTS.includes(String(p.department || p.team || '')));
  const staff = rows.filter((p) => p.role !== 'resource' && !(isOwner && p.role === 'manager'));
  const managers = rows.filter((p) => p.role === 'manager');
  const managerPanel =
    isOwner
      ? `<div class="panel table-wrap">
      <div class="panel-h"><div><h2>Managers</h2><p>Add, edit phone / password, or change a partner into a manager</p></div>
        <button class="btn-primary" type="button" id="addManagerBtn">+ Manager</button></div>
      ${
        managers.length
          ? `<table><thead><tr><th>Name</th><th>Phone</th><th></th></tr></thead><tbody>${managers
              .map(
                (p) => `<tr>
            <td><strong>${esc(p.name)}</strong><div class="muted">${esc(p.email || '')}</div></td>
            <td>${esc(p.phone || '—')}</td>
            <td class="job-actions">
              <button class="btn-secondary" type="button" data-edit-manager="${p.id}">Edit</button>
              <button class="btn-secondary" type="button" data-demote-manager="${p.id}">Make partner</button>
            </td>
          </tr>`
              )
              .join('')}</tbody></table>`
          : `<div class="empty" style="padding:12px"><h3>No managers yet</h3><p>Add a manager with mobile + password for /manager login.</p></div>`
      }
      ${
        partners.length
          ? `<div class="toolbar-row">
            <label class="muted" for="promoteManagerSel">Promote a partner</label>
            <select id="promoteManagerSel"><option value="">Select partner…</option>${partners
              .map((p) => `<option value="${p.id}">${esc(p.name)} · ${esc(p.phone || p.email || '')}</option>`)
              .join('')}</select>
            <button class="btn-secondary" type="button" id="promoteManagerBtn">Make manager</button>
          </div>`
          : ''
      }
    </div>`
      : '';
  return `
    ${
      isOps
        ? `<div class="panel"><div class="panel-h"><div><h2>Month wage rate</h2>
        <p>Saving pay stores the daily wage for the selected month only. Earlier months keep their own rates; unpaid balance carries forward at those rates.</p></div>
        <label>Apply save to <input type="month" id="payMonth" value="${esc(payMonth)}" /></label></div></div>`
        : ''
    }
    ${managerPanel}
    ${deptBlocks}
    ${
      ungrouped.length
        ? `<div class="panel table-wrap"><div class="panel-h"><div><h2>Unassigned department</h2><p>Set Electrician / Helper / Fire / Office Staff / Plumber</p></div></div>
        <table><thead><tr><th>Name</th><th>Wage (${esc(fmtMonth(payMonth))})</th><th>TA</th><th>KYC</th><th></th></tr></thead><tbody>${ungrouped
          .map(
            (p) => `<tr>
          <td><strong>${esc(p.name)}</strong></td>
          <td>${isOps ? `<input class="qty" data-salary-id="${p.id}" type="number" min="0" value="${Number(p.dailyWage) || 0}" />` : money(p.dailyWage)}</td>
          <td>${isOps ? `<input class="qty" data-ta-id="${p.id}" type="number" min="0" value="${Number(p.taRate) || 0}" />` : money(p.taRate)}</td>
          <td>${badge(p.kyc?.status || '—')}</td>
          <td class="job-actions">
            ${isOps ? `<button class="btn-primary" type="button" data-save-pay="${p.id}">Save pay</button>` : ''}
            <button class="btn-secondary" type="button" data-kyc-docs="${p.id}">KYC / docs</button>
            ${isOps ? `<select data-dept-id="${p.id}"><option value="">Department</option>${TEAM_DEPTS.map((d) => `<option value="${d}">${d}</option>`).join('')}</select>` : ''}
          </td>
        </tr>`
          )
          .join('')}</tbody></table></div>`
        : ''
    }
    ${
      staff.length && isOps
        ? `<div class="panel"><div class="panel-h"><div><h2>Office / admin</h2></div></div>
        <div class="list">${staff.map((p) => `<div class="row"><div><strong>${esc(p.name)}</strong><small>${esc(p.role)} · ${esc(p.jobTitle || '')}</small></div>${badge(p.kyc?.status || '—')}</div>`).join('')}</div></div>`
        : ''
    }
    <div class="panel"><p class="muted" style="margin:0">Daily wage × hajari units + travelling allowance once per present day (not per hajari). Change wage for December without changing November. KYC uploads: Aadhaar, PAN, photo, bank.</p></div>`;
}

function renderCharts() {
  document.getElementById('eyebrow').textContent = 'Internal';
  document.getElementById('title').textContent = 'Charts';
  document.getElementById('topCta').innerHTML = '';
  const c = state.charts;
  if (!c) return `<div class="panel empty"><h3>Loading charts…</h3></div>`;
  const bar = (items, color = 'var(--accent)') => {
    const max = Math.max(1, ...items.map((i) => Number(i.value) || 0));
    return `<div class="chart-bars">${items
      .map(
        (i) => `<div class="chart-bar-row"><span>${esc(i.label)}</span>
        <div class="chart-bar-track"><i style="width:${Math.round((Number(i.value) / max) * 100)}%;background:${color}"></i></div>
        <strong>${esc(String(i.value))}</strong></div>`
      )
      .join('')}</div>`;
  };
  return `
    <div class="metrics">
      <article class="metric"><span>Revenue this month</span><strong>${money(c.revenueThisMonth || 0)}</strong></article>
      <article class="metric"><span>Job margin</span><strong>${money(c.jobEconomics?.margin || 0)}</strong></article>
      <article class="metric"><span>Sale value</span><strong>${money(c.jobEconomics?.sale || 0)}</strong></article>
      <article class="metric"><span>Purchase</span><strong>${money(c.jobEconomics?.purchase || 0)}</strong></article>
    </div>
    <div class="panel"><div class="panel-h"><div><h2>Ticket status</h2><p>Open pipeline</p></div></div>${bar(c.ticketStatus || [])}</div>
    <div class="panel"><div class="panel-h"><div><h2>Orders · payment</h2><p>50% advance / balance</p></div></div>${bar(c.orderPayments || [], '#0b1f33')}</div>
    <div class="panel"><div class="panel-h"><div><h2>Tickets · last 14 days</h2></div></div>${bar(c.ticketsLast14Days || [], '#c2410c')}</div>
    <div class="panel"><div class="panel-h"><div><h2>Partner wage balances</h2><p>Retained shown in muted</p></div></div>
      <div class="list">${(c.partnerWages || [])
        .map(
          (p) =>
            `<div class="row"><div><strong>${esc(p.name)}</strong><small>${esc(p.engagement)}${p.locked ? ' · locked' : ''}</small></div>
            <div><strong>${money(p.balance)}</strong> <span class="muted">ret ${money(p.retained)}</span></div></div>`
        )
        .join('') || '<div class="empty"><h3>No partners</h3></div>'}</div>
    </div>
    ${
      API.user.role === 'admin'
        ? `<div class="panel"><div class="panel-h"><div><h2>Economics (superadmin)</h2><p>Labour / material on closed jobs</p></div></div>
        <div class="metrics">
          <article class="metric"><span>Labour</span><strong>${money(c.jobEconomics?.labour || 0)}</strong></article>
          <article class="metric"><span>Material</span><strong>${money(c.jobEconomics?.material || 0)}</strong></article>
          <article class="metric"><span>With labour sale</span><strong>${money(c.jobEconomics?.sale || 0)}</strong></article>
        </div></div>`
        : ''
    }`;
}

function renderClients() {
  document.getElementById('eyebrow').textContent = 'Accounts';
  document.getElementById('title').textContent = 'Clients';
  document.getElementById('topCta').innerHTML = `
    <button class="btn-secondary" type="button" id="exportClients">Export Excel</button>
    <button class="btn-secondary" type="button" id="importClientsBtn">Import Excel</button>
    <button class="btn-primary" type="button" id="addClient">+ Client</button>`;
  const q = String(state.clientListQuery || '').trim().toLowerCase();
  const list = (state.clients || []).filter((c) => {
    if (!q) return true;
    return [c.name, c.phone, c.email, c.gstin, c.location, c.address, c.contactPerson]
      .some((v) => String(v || '').toLowerCase().includes(q));
  });
  return `
    <div class="panel">
      <div class="panel-h"><div><h2>Find a client</h2><p>${list.length} of ${state.clients.length} · import Excel to auto-fill tickets &amp; quotes</p></div></div>
      <input class="search" id="clientListSearch" type="search" placeholder="Search name / phone / GSTIN / city…" value="${esc(state.clientListQuery || '')}" />
      <input type="file" id="clientImportFile" accept=".csv,.xls,.xlsx,.txt" hidden />
    </div>
    ${
      !state.clients.length
        ? `<div class="panel empty"><h3>No clients yet</h3><p>Add one, or import an Excel/CSV of name, phone, GSTIN, city, address.</p></div>`
        : !list.length
          ? `<div class="panel empty"><h3>No match</h3><p>Try another search, or add a client.</p></div>`
          : `<div class="service-grid">${list
              .map(
                (c) =>
                  `<article class="service-card">
          <h3>${esc(c.name)}</h3>
          <p>⌖ ${esc(c.address || c.location || '—')}</p>
          <p class="muted">${esc(c.contactPerson || '—')} · ${esc(c.phone || '—')}</p>
          <p class="muted">GSTIN ${esc(c.gstin || '—')}</p>
          <div class="client-att">
            <p class="client-att-total"><span>Total attendance</span><strong>${esc(fmtHajiri(c.totalHajiri || 0))}</strong> hajiri</p>
            ${
              (c.peopleOnSite || []).length
                ? `<p class="client-att-people">${c.visitCount || 0} visit${c.visitCount === 1 ? '' : 's'} · ${(c.peopleOnSite || []).length} people${c.lastVisitDate ? ` · last ${esc(fmtDate(c.lastVisitDate))}` : ''}</p>
                <ul>${(c.peopleTotals || [])
                  .map(
                    (p) =>
                      `<li><strong>${esc(p.name)}</strong> · ${esc(fmtHajiri(p.hajiri))} hajiri · ${p.visits} day${p.visits === 1 ? '' : 's'}</li>`
                  )
                  .join('')}</ul>
                <ul class="client-att-days">${(c.visits || [])
                  .slice(0, 5)
                  .map(
                    (v) =>
                      `<li>${esc(fmtDate(v.date))} · ${esc(v.name)}${v.hajiri ? ` · ${esc(fmtHajiri(v.hajiri))}` : ''}${v.workDone ? ` · ${esc(v.workDone)}` : ''}</li>`
                  )
                  .join('')}</ul>
                ${c.visitCount > 5 ? `<button type="button" class="linkish" data-client-att="${c.id}">+ ${c.visitCount - 5} more</button>` : ''}`
                : `<p class="muted">No attendance marked for this client / site yet</p>`
            }
          </div>
          <footer>
            <span>${c.sitesCount || c.sites?.length || 0} sites · ${c.openTickets || 0} open · ${c.quoteCount || 0} quotes · ${c.photoCount || 0} photos</span>
            ${badge(c.amcStatus)}
          </footer>
          <div class="client-card-actions">
            <button type="button" class="btn-primary" data-client-gallery="${c.id}">Work gallery</button>
            <button type="button" class="btn-secondary" data-client-copy="${c.id}">Copy</button>
            <button type="button" class="btn-secondary" data-client-share="${c.id}">Share</button>
            ${API.user.role === 'admin' ? `<button type="button" class="btn-secondary" data-client-att="${c.id}">Attendance</button>` : ''}
          </div>
        </article>`
              )
              .join('')}</div>`
    }`;
}

const QUOTE_UNITS = ['Pcs', 'Mtr', 'Ltr', 'Kg', 'Dozen', 'Nos', 'Coil', 'Box', 'Set', 'Pair', 'Pkt', 'Roll', 'Tin'];

function lineGross(l) {
  return Math.round(Number(l.qty || 0) * Number(l.rate || 0) * 100) / 100;
}

function lineDiscPct(l) {
  const n = Number(l.discountPct);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(100, n);
}

function lineDiscountAmount(l) {
  return Math.round(((lineGross(l) * lineDiscPct(l)) / 100) * 100) / 100;
}

function lineAmount(l) {
  return Math.round((lineGross(l) - lineDiscountAmount(l)) * 100) / 100;
}

function unitOptions(selected) {
  const cur = selected || 'Nos';
  const all = QUOTE_UNITS.includes(cur) ? QUOTE_UNITS : [cur, ...QUOTE_UNITS];
  return all.map((u) => `<option value="${esc(u)}" ${u === cur ? 'selected' : ''}>${esc(u)}</option>`).join('');
}

function lineGstPct(l) {
  const n = Number(l.gstPct);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(100, n);
}

function lineTax(l) {
  const amt = lineAmount(l);
  const gst = lineGstPct(l);
  if (state.quoteMeta.gstMode === 'inclusive') {
    return Math.round(((amt * gst) / (100 + gst)) * 100) / 100;
  }
  return Math.round(((amt * gst) / 100) * 100) / 100;
}

/** Line total payable: exclusive = amount+tax, inclusive = amount (tax already inside). */
function lineTotal(l) {
  const amt = lineAmount(l);
  if (state.quoteMeta.gstMode === 'inclusive') return amt;
  return Math.round((amt + lineTax(l)) * 100) / 100;
}

function roomAmount(r) {
  return Math.round((Number(r.pointCount) || 0) * (Number(r.ratePerPoint) || 0) * 100) / 100;
}

function quoteWorkingLines() {
  if (state.quoteMeta.pricingMode === 'point_wise') {
    const gst = Number(state.quoteMeta.defaultGstPct != null ? state.quoteMeta.defaultGstPct : 18);
    return (state.quoteRooms || []).map((r) => ({
      description: `${r.roomName || 'Room'} — ${r.pointType || 'Electrical point'}`,
      qty: Number(r.pointCount) || 0,
      rate: Number(r.ratePerPoint) || 0,
      gstPct: gst,
      unit: 'Pts'
    }));
  }
  return state.quoteLines;
}

function quoteMath() {
  const lines = quoteWorkingLines();
  const gross = lines.reduce((s, l) => s + lineGross(l), 0);
  const lineDiscTotal = lines.reduce((s, l) => s + lineDiscountAmount(l), 0);
  const taxable = lines.reduce((s, l) => s + lineAmount(l), 0);
  const discountPct = Number(state.quoteMeta.discountPct) || 0;
  const discountAmount = Math.round(((taxable * discountPct) / 100) * 100) / 100;
  const totalDiscount = Math.round((lineDiscTotal + discountAmount) * 100) / 100;
  const avgDiscountPct = gross > 0 ? Math.round((totalDiscount / gross) * 10000) / 100 : 0;
  const after = Math.max(0, taxable - discountAmount);
  const taxAmount =
    state.quoteMeta.gstMode === 'inclusive'
      ? lines.reduce((s, l) => s + lineTax(l), 0)
      : lines.reduce((s, l) => {
          const share = taxable ? lineAmount(l) / taxable : 0;
          const lineAfter = lineAmount(l) - discountAmount * share;
          return s + (lineAfter * lineGstPct(l)) / 100;
        }, 0);
  const grand =
    state.quoteMeta.gstMode === 'inclusive' ? after : Math.round((after + taxAmount) * 100) / 100;
  const mode = state.quoteMeta.advanceMode || 'percent';
  let advance = 0;
  let advanceLabel = 'Advance';
  if (mode === 'full') {
    advance = grand;
    advanceLabel = 'Advance (full amount)';
  } else if (mode === 'amount') {
    const raw = Number(state.quoteMeta.firstPaymentAmount);
    advance = Math.round(Math.min(grand, Math.max(0, Number.isFinite(raw) ? raw : 0)) * 100) / 100;
    const pctOfGrand = grand > 0 ? Math.round((advance / grand) * 10000) / 100 : 0;
    advanceLabel = `Advance (₹ fixed · ${pctOfGrand}%)`;
  } else {
    const pct = Number(state.quoteMeta.firstPaymentPct);
    const safePct = Number.isFinite(pct) ? Math.min(100, Math.max(0, pct)) : 0;
    advance = Math.round(grand * safePct * 0.01 * 100) / 100;
    advanceLabel = `Advance (${safePct}%)`;
  }
  return {
    taxable: Math.round(taxable * 100) / 100,
    gross: Math.round(gross * 100) / 100,
    lineDiscTotal: Math.round(lineDiscTotal * 100) / 100,
    discountAmount,
    totalDiscount,
    avgDiscountPct,
    taxAmount: Math.round(taxAmount * 100) / 100,
    cgst: Math.round((taxAmount / 2) * 100) / 100,
    sgst: Math.round((taxAmount / 2) * 100) / 100,
    grand,
    advance,
    advanceLabel,
    advanceMode: mode,
    balance: Math.round((grand - advance) * 100) / 100
  };
}

function filteredMaterials(queryOverride) {
  const q = String(queryOverride != null ? queryOverride : state.materialQuery)
    .trim()
    .toLowerCase();
  return state.materials.filter((m) => {
    if (state.materialCategory !== 'all' && m.category !== state.materialCategory) return false;
    if (state.materialColor !== 'all' && m.colorName !== state.materialColor) return false;
    if (!q) return true;
    return (
      m.name.toLowerCase().includes(q) ||
      m.sku.toLowerCase().includes(q) ||
      (m.description || '').toLowerCase().includes(q) ||
      m.category.toLowerCase().includes(q) ||
      (m.colorName || '').toLowerCase().includes(q) ||
      (m.barcode || '').toLowerCase().includes(q)
    );
  });
}

function boqSearchHits() {
  const q = String(state.quoteLineSearch || '').trim();
  if (q.length < 1) return [];
  return filteredMaterials(q).slice(0, 8);
}

function boqHitsHtml() {
  const hits = boqSearchHits();
  const q = String(state.quoteLineSearch || '').trim();
  if (!q) return '';
  if (hits.length) {
    const idx = Math.max(0, Math.min(state.quoteHitIndex || 0, hits.length - 1));
    return `<div class="boq-search-hits">${hits
      .map(
        (item, i) => `<div class="mat-item ${i === idx ? 'hit-on' : ''}">
                  <button type="button" class="mat-item-add" data-boq-add-mat="${item.id}">
                    <div class="mat-item-main">${colorSwatch(item)}<div><strong>${esc(item.name)}</strong>
                    <small>${esc(item.sku)} · ${esc(item.unit)}${item.colorName ? ' · ' + esc(item.colorName) : ''}</small></div></div>
                  </button>
                  ${catalogRateCell(item)}
                </div>`
      )
      .join('')}</div>
      <p class="muted" style="margin:6px 0 0">Enter adds highlighted item · Esc clears search</p>`;
  }
  return `<p class="muted" style="margin:6px 0 8px">No product found for “${esc(q)}” — add name and rate.</p>
    ${quickAddProductHtml(q)}`;
}

function quickAddProductHtml(name) {
  return `<form class="quick-add-prod">
    <input name="name" required placeholder="Product name" value="${esc(name || '')}" />
    <input name="rate" type="number" min="0" step="0.01" inputmode="decimal" placeholder="Rate ₹" required />
    <button class="btn-primary" type="submit">Add to list &amp; BOQ</button>
  </form>`;
}

async function submitQuickAddProduct(form) {
  const fd = new FormData(form);
  const name = String(fd.get('name') || '').trim();
  const rate = Number(fd.get('rate'));
  if (!name) return toast('Enter product name');
  if (!Number.isFinite(rate) || rate < 0) return toast('Enter rate');
  try {
    setBusy(true, 'Adding product…');
    const data = await API.post('/materials', {
      name,
      rate,
      category: 'CUSTOM',
      unit: 'Nos',
      gstPct: 18
    });
    if (data.material) {
      state.materials = [data.material, ...state.materials.filter((m) => m.id !== data.material.id)];
      const cats = state.materialCategories || [];
      if (!cats.some((c) => c.name === (data.material.category || 'CUSTOM'))) {
        state.materialCategories = [{ name: data.material.category || 'CUSTOM', count: 1 }, ...cats];
      }
      addMaterialToQuote(data.material);
    }
    toast(`${name} added to products & BOQ`);
    render();
    document.getElementById('boqLineSearch')?.focus();
  } catch (err) {
    toast(err.message || 'Could not add product');
  } finally {
    setBusy(false);
  }
}

function catalogRateCell(item) {
  const rate = Number(item.rate);
  const val = Number.isFinite(rate) ? rate : 0;
  return `<label class="mat-rate">
    <span>₹</span>
    <input type="number" min="0" step="0.01" inputmode="decimal" data-mat-rate="${item.id}" value="${val}" title="Edit rate" />
    <small>/${esc(item.unit || '')}</small>
  </label>`;
}

function addMaterialToQuote(mat) {
  if (!mat) return;
  const existing = state.quoteLines.find((l) => l.materialId === mat.id);
  if (existing) {
    existing.qty = Number(existing.qty) + 1;
    existing.rate = Number(mat.rate) || 0;
  } else {
    state.quoteLines.push({
      materialId: mat.id,
      sku: mat.sku,
      category: mat.category,
      description: mat.name,
      specs: [mat.colorName, mat.barcode, mat.description].filter(Boolean).join(' · '),
      unit: mat.unit,
      qty: 1,
      rate: mat.rate,
      gstPct:
        mat.gstPct != null
          ? Number(mat.gstPct)
          : Number(state.quoteMeta.defaultGstPct != null ? state.quoteMeta.defaultGstPct : 18),
      hsn: '',
      discountPct: 0,
      colorName: mat.colorName,
      barcode: mat.barcode
    });
  }
  state.quoteLineSearch = '';
  toast(`Added ${mat.name}`);
}

function colorSwatch(m) {
  if (!m.colorHex && !m.colorName) return '';
  const hex = m.colorHex || '#94a3b8';
  const striped = /green\/yellow|gy/i.test(m.colorName || '');
  const style = striped
    ? `background: repeating-linear-gradient(135deg,#22c55e 0 6px,#eab308 6px 12px);`
    : `background:${hex};`;
  return `<span class="color-dot" title="${esc(m.colorName || '')}" style="${style}"></span>`;
}

function barcodeHtml(code, compact = false) {
  if (!code || !window.DKBarcode) return `<code class="muted">${esc(code || '')}</code>`;
  return `<div class="barcode-wrap ${compact ? 'compact' : ''}">${DKBarcode.svgBarcode(code, compact ? 28 : 40, compact ? 1.2 : 1.5)}</div>`;
}

function applyClientToMeta(clientId) {
  const c = state.clients.find((x) => String(x.id) === String(clientId));
  state.quoteMeta.clientId = clientId;
  if (!c) return;
  state.quoteMeta.contactName = c.contactPerson || state.quoteMeta.contactName;
  state.quoteMeta.contactPhone = c.phone || state.quoteMeta.contactPhone;
  state.quoteMeta.contactEmail = c.email || state.quoteMeta.contactEmail;
  state.quoteMeta.siteAddress = c.address || c.location || state.quoteMeta.siteAddress;
  state.quoteMeta.clientGstin = c.gstin || state.quoteMeta.clientGstin;
  state.quoteMeta.placeOfSupply = c.location || state.quoteMeta.placeOfSupply;
}

function renderQuotations() {
  document.getElementById('eyebrow').textContent = 'Commercial';
  if (state.view === 'quote-new') {
    if (API.user.role !== 'admin' && API.user.role !== 'manager') {
      toast('Only owner or manager can edit the quotation BOQ');
      state.view = 'quote-detail';
      return renderQuoteDetail();
    }
    const revising = Boolean(state.quoteEditId);
    document.getElementById('title').textContent = revising ? 'Revise quotation · BOQ' : 'Detailed quotation';
    document.getElementById('topCta').innerHTML = `
      <button class="btn-secondary" type="button" id="cancelQuote">Back</button>
      <button class="btn-secondary" type="button" id="saveQuoteDraft">${revising ? 'Save revised draft' : 'Save draft'}</button>
      <button class="btn-primary" type="button" id="saveQuote">${revising ? 'Save revision & send' : 'Save & send'}</button>`;
    return renderQuoteBuilder();
  }
  if (state.view === 'quote-detail') {
    document.getElementById('title').textContent = 'Quotation detail';
    const isCustomer = API.user.role === 'customer';
    const canUpload = API.user.role === 'admin' || API.user.role === 'manager';
    document.getElementById('topCta').innerHTML = `
      <button class="btn-secondary" type="button" id="cancelQuote">Back</button>
      ${canUpload ? `<button class="btn-primary" type="button" id="uploadQuoteFileBtn">Upload file</button>` : ''}
      <button class="btn-secondary" type="button" id="printQuote">Print</button>
      ${!isCustomer ? `<button class="btn-secondary" type="button" id="payQuote">Record payment</button>` : ''}
      ${isCustomer && state.razorpay?.enabled ? `<button class="btn-primary" type="button" id="razorPay">Pay online</button>` : ''}
      ${isCustomer && !state.razorpay?.enabled ? `<span class="muted small">Online payments are unavailable right now. Contact DeepKamal to arrange payment.</span>` : ''}
      <button class="btn-secondary" type="button" id="printGstQuote">Share link / PDF</button>
      ${!isCustomer ? `<button class="btn-secondary" type="button" id="makeInvoice">Make invoice</button>` : ''}
      ${!isCustomer ? `<button class="btn-primary" type="button" id="makeRaInvoice">RA / milestone bill</button>` : ''}
      ${!isCustomer ? `<button class="btn-secondary" type="button" id="convertQuote">Convert to job</button>` : ''}`;
    return renderQuoteDetail();
  }
  document.getElementById('title').textContent = 'Quotations';
  document.getElementById('topCta').innerHTML = `<button class="btn-primary" type="button" id="newQuote">+ Detailed quotation</button>`;
  const mats = state.materials.length;
  const isOps = API.user.role === 'admin' || API.user.role === 'manager';
  const filt = state.quoteFilter || 'all';
  const filteredQuotes = state.quotations.filter((q) => {
    if (filt === 'approved') return q.status === 'Approved';
    if (filt === 'rejected') return q.status === 'Rejected';
    if (filt === 'revision') return q.status === 'Revision';
    if (filt === 'pending') return q.status === 'Sent' || q.status === 'Draft' || q.status === 'Revision';
    return true;
  });
  return `
    ${
      isOps
        ? `<div class="panel" style="margin-bottom:12px"><div class="panel-h"><div><h2>File uploads</h2>
            <p>Open a quote → <strong>Upload file</strong> for PDF revisions or AutoCAD DWG/DXF drawings to cost from.</p></div></div></div>`
        : ''
    }
    <div class="metrics">
      <article class="metric"><span>Quotations</span><strong>${state.quotations.length}</strong></article>
      <article class="metric"><span>Pending</span><strong>${state.quotations.filter((q) => q.status === 'Sent' || q.status === 'Draft' || q.status === 'Revision').length}</strong></article>
      <article class="metric"><span>Approved</span><strong>${state.quotations.filter((q) => q.status === 'Approved').length}</strong></article>
      <article class="metric"><span>Not approved</span><strong>${state.quotations.filter((q) => q.status === 'Rejected').length}</strong></article>
    </div>
    <div class="panel">
      <div class="panel-h"><div><h2>Commercial quotations</h2><p>Approve / reject / request revision (client or owner) · share PDF on WhatsApp</p></div></div>
      <div class="chips" style="margin-bottom:12px">
        <button type="button" class="chip ${filt === 'all' ? 'active' : ''}" data-qfilter="all">All</button>
        <button type="button" class="chip ${filt === 'pending' ? 'active' : ''}" data-qfilter="pending">Pending</button>
        <button type="button" class="chip ${filt === 'approved' ? 'active' : ''}" data-qfilter="approved">Approved</button>
        <button type="button" class="chip ${filt === 'rejected' ? 'active' : ''}" data-qfilter="rejected">Not approved</button>
        <button type="button" class="chip ${filt === 'revision' ? 'active' : ''}" data-qfilter="revision">Revision</button>
      </div>
      ${
        filteredQuotes.length
          ? `<div class="table-wrap"><table><thead><tr><th>Quote</th><th>Client / scope</th><th>Type</th><th>Rev</th><th>Total</th><th>Status</th><th></th></tr></thead><tbody>
          ${filteredQuotes
            .map(
              (q) => `<tr class="quote-row" data-open-quote="${q.id}">
              <td><strong>${esc(q.code)}</strong><div class="muted">${esc(fmtDate(q.validUntil, { empty: '' }))}</div></td>
              <td><strong>${esc(q.clientName || q.client)}</strong><div class="muted">${esc(q.title || q.scope)}</div></td>
              <td>${badge(pricingModeLabel(q.pricingMode))}</td>
              <td>R${q.revision || 1}</td>
              <td><strong>${money(q.amount)}</strong></td>
              <td>${badge(q.status)}</td>
              <td class="job-actions" onclick="event.stopPropagation()">
                ${q.status !== 'Approved' ? `<button type="button" class="btn-primary" data-quote-act="Approved" data-qid="${q.id}">Approve</button>` : ''}
                ${q.status !== 'Rejected' ? `<button type="button" class="btn-secondary" data-quote-act="Rejected" data-qid="${q.id}">Not approve</button>` : ''}
                ${isOps ? `<button type="button" class="btn-secondary" data-quote-rev="${q.id}">Revise BOQ</button>` : ''}
                <button type="button" class="btn-secondary" data-quote-share="${q.id}">Share</button>
              </td>
            </tr>`
            )
            .join('')}
          </tbody></table></div>`
          : '<div class="empty"><h3>No quotations in this filter</h3><p>Create a quote or pick another status.</p></div>'
      }
    </div>
    <div class="panel">
      <div class="panel-h"><div><h2>Materials rate card</h2><p>${mats} SKUs · colour-coded cables · barcodes on every item</p></div></div>
      <div class="chips">
        <button type="button" class="chip ${state.materialCategory === 'all' ? 'active' : ''}" data-mat-cat="all">All</button>
        ${state.materialCategories
          .map(
            (c) =>
              `<button type="button" class="chip ${state.materialCategory === c.name ? 'active' : ''}" data-mat-cat="${esc(c.name)}">${esc(c.name)} <em>${c.count}</em></button>`
          )
          .join('')}
      </div>
      <div class="chips color-chips">
        <button type="button" class="chip ${state.materialColor === 'all' ? 'active' : ''}" data-mat-color="all">All colours</button>
        ${state.materialColors
          .map(
            (c) =>
              `<button type="button" class="chip ${state.materialColor === c.name ? 'active' : ''}" data-mat-color="${esc(c.name)}">${colorSwatch({ colorName: c.name, colorHex: c.hex })} ${esc(c.name)} <em>${c.count}</em></button>`
          )
          .join('')}
      </div>
      <div class="mat-preview">${filteredMaterials()
        .slice(0, 36)
        .map(
          (m) =>
            `<div class="mat-pill">
              <div class="mat-pill-top">${colorSwatch(m)}<span>${esc(m.name)}<small class="muted"> ${esc(m.sku)}${m.colorName ? ' · ' + esc(m.colorName) : ''}</small></span><strong>${money(m.rate)}/${esc(m.unit)}</strong></div>
              ${barcodeHtml(m.barcode, true)}
            </div>`
        )
        .join('')}</div>
    </div>`;
}

function renderQuoteBuilder() {
  const m = state.quoteMeta;
  const lines = state.quoteLines;
  const rooms = state.quoteRooms || [];
  const calc = quoteMath();
  const revising = Boolean(state.quoteEditId);
  const revBanner = revising
    ? `<div class="panel" style="margin-bottom:12px"><div class="panel-h"><div>
        <h2>Revision ${Number(m.currentRevision || 1)} → ${Number(m.currentRevision || 1) + 1}</h2>
        <p>${esc(m.quoteCode || '')} · Owner/manager edits BOQ from the customer note. Change lines, qty, GST. Product rate is set in Products.</p></div></div>
        <label class="full">What changed in this revision
          <textarea id="qm-revisionNote" rows="2" placeholder="e.g. Reduced lighting qty, added extra MCB, GST 18%">${esc(m.revisionNote || '')}</textarea>
        </label>
      </div>`
    : '';
  const mode = m.pricingMode || 'with_material';
  const modeHint =
    mode === 'point_wise'
      ? 'Room × points × rate per point'
      : mode === 'without_material'
        ? 'Labour / installation only — search & add lines one by one'
        : 'With material — search catalog inside BOQ and add items one by one';

  const totalsHtml = `
    <div class="totals-box">
      <div><span>Gross (qty × rate)</span><strong>${money(calc.gross)}</strong></div>
      <div><span>Line discounts</span><strong>− ${money(calc.lineDiscTotal)}</strong></div>
      <div><span>Taxable value</span><strong>${money(calc.taxable)}</strong></div>
      <div><span>Header discount (${m.discountPct || 0}%)</span><strong>− ${money(calc.discountAmount)}</strong></div>
      <div><span>Average discount</span><strong>${calc.avgDiscountPct || 0}%</strong></div>
      <div><span>GST total</span><strong>${money(calc.taxAmount)}</strong></div>
      <div><span>CGST</span><strong>${money(calc.cgst)}</strong></div>
      <div><span>SGST</span><strong>${money(calc.sgst)}</strong></div>
      <div class="grand"><span>Grand total</span><strong>${money(calc.grand)}</strong></div>
      <div><span>${esc(calc.advanceLabel || 'Advance')}</span><strong>${money(calc.advance)}</strong></div>
      <div><span>Balance</span><strong>${money(calc.balance)}</strong></div>
    </div>`;

  const roomsBlock =
    mode === 'point_wise'
      ? `<div class="panel-h" style="margin-top:18px"><div><h2>Point-wise rooms</h2>
          <p>${rooms.length} room${rooms.length === 1 ? '' : 's'} · e.g. Living room · 10 electrical points × rate</p></div>
          <button type="button" class="btn-secondary" id="addQuoteRoom">+ Add room</button></div>
        <div class="table-wrap"><table class="boq"><thead>
          <tr><th>#</th><th>Room</th><th>Point type</th><th>Points</th><th>Rate / point</th><th>Amount</th><th>Notes</th><th></th></tr>
        </thead><tbody>
          ${
            rooms.length
              ? rooms
                  .map(
                    (r, i) => `<tr>
              <td>${i + 1}</td>
              <td><input data-room-name="${i}" value="${esc(r.roomName || '')}" placeholder="Living room" /></td>
              <td><input data-room-type="${i}" value="${esc(r.pointType || 'Electrical point')}" placeholder="Electrical point" /></td>
              <td><input class="qty" data-room-count="${i}" type="number" min="1" step="1" value="${r.pointCount || 0}" /></td>
              <td><input class="qty" data-room-rate="${i}" type="number" min="0" step="0.01" value="${r.ratePerPoint || 0}" /></td>
              <td class="num"><strong>${money(roomAmount(r))}</strong></td>
              <td><input data-room-notes="${i}" value="${esc(r.notes || '')}" placeholder="Optional" /></td>
              <td><button type="button" class="icon-btn" data-room-del="${i}">×</button></td>
            </tr>`
                  )
                  .join('')
              : `<tr><td colspan="8"><div class="empty" style="padding:12px"><h3>No rooms yet</h3><p>Add a room and enter how many points it has.</p></div></td></tr>`
          }
        </tbody></table></div>
        ${totalsHtml}`
      : '';

  const boqBlock =
    mode !== 'point_wise'
      ? `<div class="panel-h" style="margin-top:18px"><div><h2>Bill of quantities</h2>
          <p>${lines.length} lines · ${esc(modeHint)} · product rate comes from Products (not edited here)</p></div>
          <button type="button" class="btn-secondary" id="addBlankBoqLine">+ Blank labour line</button></div>
        <div class="boq-inline-search">
          <label>Search &amp; add material / labour (one after another)
            <input class="search" id="boqLineSearch" type="search" autocomplete="off"
              placeholder="${mode === 'without_material' ? 'Search labour / installation items…' : 'Type SKU / wire / pipe / MCB… then pick'}"
              value="${esc(state.quoteLineSearch || '')}" />
          </label>
          <div id="boqHitsBox">${boqHitsHtml()}</div>
        </div>
        ${
          true
            ? `<div class="table-wrap"><table class="boq"><thead><tr><th>#</th><th>Description</th><th>HSN</th><th>Qty</th><th>Unit</th><th>Rate</th><th>Disc%</th><th>GST%</th><th>Tax ₹</th><th>Amount</th><th>Line total</th><th></th></tr></thead><tbody>
            ${
              lines.length
                ? ''
                : `<tr class="boq-blank"><td>1</td><td class="muted">Pick a product from the left…</td><td></td><td></td><td></td><td></td><td></td><td></td><td class="num">${money(0)}</td><td class="num">${money(0)}</td><td><strong>${money(0)}</strong></td><td></td></tr>`
            }
            ${lines
              .map(
                (l, i) => `<tr>
                <td>${i + 1}</td>
                <td>${
                  l.materialId
                    ? `${colorSwatch(l)}<strong>${esc(l.description)}</strong><div class="muted">${esc(l.sku || '')}${l.barcode ? ' · ' + esc(l.barcode) : ''}${l.colorName ? ' · ' + esc(l.colorName) : ''}</div>`
                    : `<input data-line-desc="${i}" value="${esc(l.description || '')}" placeholder="Labour / custom description" style="width:100%" />`
                }</td>
                <td><input class="tiny" data-line-hsn="${i}" value="${esc(l.hsn || '')}" /></td>
                <td><input class="qty" data-line-qty="${i}" type="number" min="0.01" step="0.01" value="${l.qty}" /></td>
                <td>${
                  l.materialId
                    ? `<span class="muted">${esc(l.unit || 'Nos')}</span>`
                    : `<select class="tiny" data-line-unit="${i}">${unitOptions(l.unit || 'Nos')}</select>`
                }</td>
                <td>${
                  l.materialId
                    ? `<span class="num">${money(l.rate)}</span><div class="muted">product</div>`
                    : `<input class="qty" data-line-rate="${i}" type="number" min="0" step="0.01" value="${l.rate}" />`
                }</td>
                <td><input class="qty" data-line-disc="${i}" type="number" min="0" max="100" step="0.1" value="${lineDiscPct(l)}" title="Line discount %" /></td>
                <td><select class="qty gst-pct-input" data-line-gst="${i}" title="GST %">
                  <option value="0" ${lineGstPct(l) === 0 ? 'selected' : ''}>0</option>
                  <option value="18" ${lineGstPct(l) !== 0 ? 'selected' : ''}>18</option>
                </select></td>
                <td class="num">${money(lineTax(l))}</td>
                <td class="num">${money(lineAmount(l))}</td>
                <td><strong>${money(lineTotal(l))}</strong></td>
                <td><button type="button" class="icon-btn" data-line-del="${i}">×</button></td>
              </tr>`
              )
              .join('')}
            </tbody></table></div>
            ${totalsHtml}`
            : ''
        }`
      : '';

  const catQ = String(state.quoteCatQuery || '').trim().toLowerCase();
  const catActive = state.quoteCatFilter || 'all';
  const catItems = state.materials.filter((x) => {
    if (catActive !== 'all' && x.category !== catActive) return false;
    if (!catQ) return true;
    return (
      String(x.name || '').toLowerCase().includes(catQ) ||
      String(x.sku || '').toLowerCase().includes(catQ) ||
      String(x.category || '').toLowerCase().includes(catQ) ||
      String(x.colorName || '').toLowerCase().includes(catQ) ||
      String(x.barcode || '').toLowerCase().includes(catQ)
    );
  });
  const catalogPanel =
    mode !== 'point_wise'
      ? `<aside class="panel quote-catalog">
        <div class="panel-h"><div><h2>Products</h2><p>${catItems.length} items · tap name to add · change rate here (BOQ uses this rate)</p></div></div>
        <input class="search" id="quoteCatSearch" type="search" autocomplete="off" placeholder="Search product / SKU…" value="${esc(state.quoteCatQuery || '')}" />
        <div class="chips" style="margin-top:8px">
          <button type="button" class="chip ${catActive === 'all' ? 'active' : ''}" data-qcat="all">All</button>
          ${(state.materialCategories || [])
            .map(
              (c) =>
                `<button type="button" class="chip ${catActive === c.name ? 'active' : ''}" data-qcat="${esc(c.name)}">${esc(c.name)} <em>${c.count}</em></button>`
            )
            .join('')}
        </div>
        <div class="mat-list">${
          catItems.length
            ? catItems
                .slice(0, 200)
                .map(
                  (item) => `<div class="mat-item">
              <button type="button" class="mat-item-add" data-boq-add-mat="${item.id}">
                <div class="mat-item-main">${colorSwatch(item)}<div><strong>${esc(item.name)}</strong>
                <small>${esc(item.sku)}${item.colorName ? ' · ' + esc(item.colorName) : ''}</small></div></div>
              </button>
              ${catalogRateCell(item)}
            </div>`
                )
                .join('')
            : `<div class="quick-add-wrap">
              <p class="muted">No product found${catQ ? ` for “${esc(state.quoteCatQuery)}”` : ''} — add name and rate to the product list and this BOQ.</p>
              ${quickAddProductHtml(state.quoteCatQuery || '')}
            </div>`
        }</div>
      </aside>`
      : '';

  return `
    ${revBanner}
    <div class="quote-layout detailed ${mode === 'point_wise' ? 'single' : 'with-catalog'}">
      ${catalogPanel}
      <section class="panel quote-cart">
        <div class="panel-h"><div><h2>Quote header</h2><p>Pricing mode, client, AutoCAD notes &amp; commercial terms</p></div></div>
        <div class="form-grid">
          <label class="full">Quote type
            <select id="qm-pricingMode">
              <option value="with_material" ${mode === 'with_material' ? 'selected' : ''}>With material (BOQ)</option>
              <option value="without_material" ${mode === 'without_material' ? 'selected' : ''}>Without material (labour / install)</option>
              <option value="point_wise" ${mode === 'point_wise' ? 'selected' : ''}>Point-wise (room × points)</option>
            </select>
          </label>
          <p class="full muted" style="margin:0 0 8px">${esc(modeHint)}</p>
          <label>Search customer
            <input id="qm-clientSearch" type="search" placeholder="Type client name / phone / location…" value="${esc(state.clientSearch || '')}" />
          </label>
          <label>Customer
            <select id="qm-clientId">
              <option value="">Select customer</option>
              ${state.clients
                .filter((c) => {
                  const q = String(state.clientSearch || '')
                    .trim()
                    .toLowerCase();
                  if (!q) return true;
                  return (
                    String(c.name || '')
                      .toLowerCase()
                      .includes(q) ||
                    String(c.phone || '').includes(q) ||
                    String(c.location || '')
                      .toLowerCase()
                      .includes(q) ||
                    String(c.gstin || '')
                      .toLowerCase()
                      .includes(q)
                  );
                })
                .map(
                  (c) =>
                    `<option value="${c.id}" ${String(m.clientId) === String(c.id) ? 'selected' : ''}>${esc(c.name)}${c.location ? ' · ' + esc(c.location) : ''}${c.billingMode === 'running_account' ? ' · RA' : ''}</option>`
                )
                .join('')}
            </select>
          </label>
          <div class="full" style="margin-top:-8px"><button class="btn-secondary" type="button" id="qm-addClient">+ Add customer</button></div>
          <label>Title / project<input id="qm-title" value="${esc(m.title)}" placeholder="e.g. Electrical points – Floor 2" /></label>
          <label>Contact person<input id="qm-contactName" value="${esc(m.contactName)}" /></label>
          <label>Phone<input id="qm-contactPhone" value="${esc(m.contactPhone)}" /></label>
          <label>Email<input id="qm-contactEmail" value="${esc(m.contactEmail)}" /></label>
          <label>Client GSTIN<input id="qm-clientGstin" value="${esc(m.clientGstin)}" placeholder="22AAAAA0000A1Z5" /></label>
          <label class="full">Site / delivery address<textarea id="qm-siteAddress" rows="2">${esc(m.siteAddress)}</textarea></label>
          <label class="full">AutoCAD / drawing notes
            <textarea id="qm-drawingNotes" rows="2" placeholder="Drawing ref, sheet, floor, what to cost from DWG… Upload DWG/DXF/PDF after save.">${esc(m.drawingNotes || '')}</textarea>
          </label>
          <label>Quote date<input id="qm-quoteDate" class="dmy-in" type="text" inputmode="numeric" placeholder="DD-MM-YY" maxlength="10" autocomplete="off" value="${esc(fmtDate(m.quoteDate, { empty: '' }))}" /></label>
          <label>Valid until<input id="qm-validUntil" class="dmy-in" type="text" inputmode="numeric" placeholder="DD-MM-YY" maxlength="10" autocomplete="off" value="${esc(fmtDate(m.validUntil, { empty: '' }))}" /></label>
          <label>Place of supply<input id="qm-placeOfSupply" value="${esc(m.placeOfSupply)}" /></label>
          <label>GST mode
            <select id="qm-gstMode">
              <option value="exclusive" ${m.gstMode === 'exclusive' ? 'selected' : ''}>GST extra (exclusive)</option>
              <option value="inclusive" ${m.gstMode === 'inclusive' ? 'selected' : ''}>GST inclusive</option>
            </select>
          </label>
          <label>Discount %<input id="qm-discountPct" type="number" min="0" max="100" step="0.1" value="${m.discountPct}" /></label>
          <label>Default GST %
            <select id="qm-defaultGstPct">
              <option value="0" ${Number(m.defaultGstPct) === 0 ? 'selected' : ''}>0%</option>
              <option value="18" ${Number(m.defaultGstPct) !== 0 ? 'selected' : ''}>18%</option>
            </select>
          </label>
          <label>Advance type
            <select id="qm-advanceMode">
              <option value="percent" ${m.advanceMode === 'percent' || !m.advanceMode ? 'selected' : ''}>Percentage (%)</option>
              <option value="amount" ${m.advanceMode === 'amount' ? 'selected' : ''}>Fixed amount (₹)</option>
              <option value="full" ${m.advanceMode === 'full' ? 'selected' : ''}>Full amount (100%)</option>
            </select>
          </label>
          ${
            (m.advanceMode || 'percent') === 'amount'
              ? `<label>Advance amount (₹)<input id="qm-firstPaymentAmount" type="number" min="0" step="0.01" value="${m.firstPaymentAmount || 0}" /></label>`
              : (m.advanceMode || 'percent') === 'full'
                ? `<label>Advance<input type="text" value="Full quotation total" disabled /></label>`
                : `<label>Advance %<input id="qm-firstPaymentPct" type="number" min="0" max="100" step="0.01" value="${m.firstPaymentPct}" /></label>`
          }
          ${
            mode !== 'point_wise'
              ? `<div class="full" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:8px">
            <span class="muted" style="font-size:.85rem">Apply default GST% to all lines:</span>
            <button type="button" class="btn-secondary" id="applyGstAllBtn">Apply GST to all</button>
            <button type="button" class="chip" data-gst-preset="0">0%</button>
            <button type="button" class="chip" data-gst-preset="18">18%</button>
          </div>`
              : ''
          }
          <label class="full">Payment terms<textarea id="qm-paymentTerms" rows="2">${esc(m.paymentTerms)}</textarea></label>
          <label class="full">Delivery / schedule<textarea id="qm-deliveryTerms" rows="2">${esc(m.deliveryTerms)}</textarea></label>
          <label class="full">Warranty<textarea id="qm-warrantyTerms" rows="2">${esc(m.warrantyTerms)}</textarea></label>
          <label class="full">Notes<textarea id="qm-notes" rows="2">${esc(m.notes)}</textarea></label>
          <label class="full">Exclusions<textarea id="qm-exclusions" rows="2">${esc(m.exclusions)}</textarea></label>
        </div>
        ${roomsBlock}
        ${boqBlock}
      </section>
    </div>`;
}

function pricingModeLabel(mode) {
  if (mode === 'point_wise') return 'Point-wise';
  if (mode === 'without_material') return 'Without material';
  return 'With material';
}

function boqLineKey(i) {
  return String(i.sku || i.materialId || i.description || '')
    .trim()
    .toLowerCase();
}

function boqRevisionDiffHtml(q) {
  const prev = q.previousItems || [];
  const curr = q.items || [];
  if (!prev.length) return '';
  const prevMap = new Map();
  prev.forEach((i) => prevMap.set(boqLineKey(i), i));
  const currMap = new Map();
  curr.forEach((i) => currMap.set(boqLineKey(i), i));
  const keys = [...new Set([...prevMap.keys(), ...currMap.keys()])];
  const rows = keys
    .map((k) => {
      const a = prevMap.get(k);
      const b = currMap.get(k);
      let cls = '';
      let change = 'Same';
      if (a && !b) {
        cls = 'boq-diff-removed';
        change = 'Removed';
      } else if (!a && b) {
        cls = 'boq-diff-added';
        change = 'Added';
      } else if (
        Number(a.qty) !== Number(b.qty) ||
        Number(a.rate) !== Number(b.rate) ||
        Number(a.gstPct) !== Number(b.gstPct) ||
        String(a.description) !== String(b.description)
      ) {
        cls = 'boq-diff-changed';
        change = 'Changed';
      }
      if (change === 'Same') return '';
      const label = (b || a).description;
      return `<tr class="${cls}">
        <td>${esc(change)}</td>
        <td>${esc(label)}</td>
        <td>${a ? `${a.qty} × ${money(a.rate)}` : '—'}</td>
        <td>${b ? `${b.qty} × ${money(b.rate)}` : '—'}</td>
        <td>${money((b || a).amount)}</td>
      </tr>`;
    })
    .filter(Boolean)
    .join('');
  if (!rows) {
    return `<div class="panel" style="margin:14px 0"><p class="muted">BOQ unchanged vs Rev ${q.previousRevision}.</p></div>`;
  }
  return `<div class="panel table-wrap" style="margin:14px 0">
    <div class="panel-h"><div><h2>BOQ changes vs Rev ${esc(String(q.previousRevision))}</h2>
      <p>Added / removed / qty or rate changes in this revision</p></div></div>
    <table class="boq">
      <thead><tr><th>Change</th><th>Line</th><th>Previous</th><th>Current</th><th>Amount</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
  </div>`;
}

function renderQuoteDetail() {
  const q = state.quoteDetail || state.quotations.find((x) => x.id === state.quoteViewId);
  if (!q) return `<div class="panel empty"><h3>Quotation not found</h3></div>`;
  const items = q.items || [];
  const rooms = q.rooms || [];
  const t = q.totals || {};
  const mode = q.pricingMode || 'with_material';
  return `
    ${renderQuoteFilesPanel(q)}
    <div class="quote-doc" id="quotePrint">
      <header class="quote-doc-head">
        <div>
          <p class="eyebrow">DeepKamal · ${esc(pricingModeLabel(mode))} quotation</p>
          <h2>${esc(q.title || q.scope)}</h2>
          <p class="muted">${esc(q.code)} · Revision ${q.revision || 1} · ${badge(q.status)} · ${badge(pricingModeLabel(mode))}</p>
          ${
            q.revisionNote
              ? `<p class="muted"><strong>Customer revision note</strong> (${esc(q.revisionBy || 'customer')}): ${esc(q.revisionNote)}</p>`
              : ''
          }
          ${q.previousRevision ? `<p class="muted">Comparing current Rev ${q.revision || 1} with previous Rev ${q.previousRevision}</p>` : ''}
          ${q.drawingNotes ? `<p class="muted">Drawing: ${esc(q.drawingNotes)}</p>` : ''}
        </div>
        <div class="quote-doc-meta">
          <div><span>Date</span><strong>${esc(fmtDate(q.quoteDate))}</strong></div>
          <div><span>Valid until</span><strong>${esc(fmtDate(q.validUntil))}</strong></div>
          <div><span>Prepared by</span><strong>${esc(q.preparedBy || '—')}</strong></div>
        </div>
      </header>
      <div class="quote-parties">
        <div>
          <h3>Bill to</h3>
          <strong>${esc(q.clientName || q.client)}</strong>
          <p>${esc(q.siteAddress || q.clientAddress || q.clientLocation || '—')}</p>
          <p>Contact: ${esc(q.contactName || '—')} · ${esc(q.contactPhone || '—')}</p>
          <p>${esc(q.contactEmail || '')}</p>
          <p>GSTIN: ${esc(q.clientGstin || '—')}</p>
        </div>
        <div>
          <h3>From</h3>
          <strong>DeepKamal</strong>
          <p>Electrical · Fire safety · AMC</p>
          <p>Place of supply: ${esc(q.placeOfSupply || '—')}</p>
          <p>GSTIN: ${esc(q.companyGstin || '—')}</p>
          <p>GST mode: ${esc(q.gstMode || 'exclusive')}</p>
          <p>Quote type: ${esc(pricingModeLabel(mode))}</p>
        </div>
      </div>
      ${
        mode === 'point_wise' && rooms.length
          ? `<div class="table-wrap" style="margin-bottom:14px">
        <table class="boq">
          <thead><tr><th>#</th><th>Room</th><th>Point type</th><th>Points</th><th>Rate / point</th><th>Amount</th><th>Notes</th></tr></thead>
          <tbody>
            ${rooms
              .map(
                (r, n) => `<tr>
              <td>${n + 1}</td>
              <td><strong>${esc(r.roomName)}</strong></td>
              <td>${esc(r.pointType || 'Electrical point')}</td>
              <td>${r.pointCount}</td>
              <td>${money(r.ratePerPoint)}</td>
              <td>${money(r.amount)}</td>
              <td>${esc(r.notes || '—')}</td>
            </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>`
          : ''
      }
      <div class="table-wrap">
        <table class="boq">
          <thead><tr><th>#</th><th>Description</th><th>HSN/SAC</th><th>Qty</th><th>Unit</th><th>Rate</th><th>GST%</th><th>Tax ₹</th><th>Amount</th><th>Line total</th></tr></thead>
          <tbody>
            ${items
              .map((i, n) => {
                const gst = Number(i.gstPct);
                const gstPct = Number.isFinite(gst) ? gst : 18;
                const amt = Number(i.amount || 0);
                const tax = Number(i.taxAmount != null ? i.taxAmount : (amt * gstPct) / 100);
                const total =
                  (q.gstMode || 'exclusive') === 'inclusive'
                    ? amt
                    : Math.round((amt + tax) * 100) / 100;
                return `<tr>
                <td>${n + 1}</td>
                <td><strong>${esc(i.description)}</strong><div class="muted">${esc(i.sku || '')}${i.specs ? ' · ' + esc(i.specs) : ''}</div></td>
                <td>${esc(i.hsn || '—')}</td>
                <td>${i.qty}</td>
                <td>${esc(i.unit)}</td>
                <td>${money(i.rate)}</td>
                <td>${gstPct}%</td>
                <td>${money(tax)}</td>
                <td>${money(amt)}</td>
                <td><strong>${money(total)}</strong></td>
              </tr>`;
              })
              .join('') || '<tr><td colspan="10">No lines</td></tr>'}
          </tbody>
        </table>
      </div>
      ${boqRevisionDiffHtml(q)}
      <div class="quote-bottom">
        <div class="terms-grid">
          <div><h3>Payment terms</h3><p>${esc(q.paymentTerms || '—')}</p></div>
          <div><h3>Delivery</h3><p>${esc(q.deliveryTerms || '—')}</p></div>
          <div><h3>Warranty</h3><p>${esc(q.warrantyTerms || '—')}</p></div>
          <div><h3>Exclusions</h3><p>${esc(q.exclusions || '—')}</p></div>
          <div class="full"><h3>Notes</h3><p>${esc(q.notes || '—')}</p></div>
        </div>
        <div class="totals-box solid">
          <div><span>Taxable</span><strong>${money(t.taxable != null ? t.taxable : q.subtotal)}</strong></div>
          <div><span>Discount</span><strong>− ${money(q.discountAmount || 0)}</strong></div>
          <div><span>CGST</span><strong>${money(t.cgst != null ? t.cgst : (q.taxAmount || 0) / 2)}</strong></div>
          <div><span>SGST</span><strong>${money(t.sgst != null ? t.sgst : (q.taxAmount || 0) / 2)}</strong></div>
          <div class="grand"><span>Grand total</span><strong>${money(q.amount)}</strong></div>
          <div><span>Advance due</span><strong>${money(q.firstPayment)}</strong></div>
          <div><span>Amount paid</span><strong>${money(q.amountPaid || 0)}</strong></div>
          <div><span>Balance</span><strong>${money(q.balance)}</strong></div>
          ${q.ticketId ? `<div><span>Linked job</span><strong>#${q.ticketId}</strong></div>` : ''}
        </div>
      </div>
    </div>
    <div class="job-actions" style="margin-top:14px">
      ${q.status !== 'Approved' ? `<button class="btn-primary" type="button" data-quote-status="Approved">Approve${API.user.role === 'customer' ? '' : ' + create job'}</button>` : ''}
      ${q.status !== 'Rejected' ? `<button class="btn-secondary" type="button" data-quote-status="Rejected">Not approve</button>` : ''}
      ${
        API.user.role === 'customer'
          ? `<button class="btn-secondary" type="button" id="requestQuoteRevision">Send revision note</button>`
          : API.user.role === 'admin' || API.user.role === 'manager'
            ? `<button class="btn-primary" type="button" id="reviseQuoteBoq">Revise BOQ lines</button>`
            : ''
      }
      ${q.status === 'Revision' && (API.user.role === 'admin' || API.user.role === 'manager') ? `<button class="btn-secondary" type="button" data-quote-status="Sent">Mark revised &amp; sent</button>` : ''}
      ${q.status === 'Draft' && (API.user.role === 'admin' || API.user.role === 'manager') ? `<button class="btn-secondary" type="button" data-quote-status="Sent">Mark sent</button>` : ''}
      ${API.user.role === 'admin' || API.user.role === 'manager' ? `<button class="btn-secondary" type="button" id="uploadQuoteFileBtn3">Upload revised file</button>` : ''}
      <button class="btn-primary" type="button" id="printGstQuote2">Share WhatsApp / PDF</button>
    </div>
  `;
}

function renderQuoteFilesPanel(q) {
  const files = q.files || [];
  const canUpload = API.user.role === 'admin' || API.user.role === 'manager';
  const kindLabel = (k) =>
    k === 'original'
      ? 'Original'
      : k === 'revised'
        ? 'Revised'
        : k === 'autocad'
          ? 'AutoCAD'
          : 'Supporting';
  return `
    <div class="panel" style="margin-top:14px">
      <div class="panel-h"><div><h2>Uploaded quotations &amp; drawings</h2>
        <p>Original / revised PDFs, AutoCAD DWG·DXF, supporting docs · rev ${q.revision || 1}</p></div>
        ${canUpload ? `<button class="btn-primary" type="button" id="uploadQuoteFileBtn2">+ Upload</button>` : ''}
      </div>
      ${
        files.length
          ? `<div class="list">${files
              .map(
                (f) => `<div class="row">
                  <div>
                    <strong>${esc(kindLabel(f.kind))} · ${esc(f.fileName)}</strong>
                    <small>Rev ${f.revisionNo || 1}${f.uploaderName ? ` · ${esc(f.uploaderName)}` : ''}${
                      f.createdAt ? ` · ${esc(fmtDateTime(f.createdAt))}` : ''
                    }${f.notes ? ` · ${esc(f.notes)}` : ''}</small>
                  </div>
                  <div class="row-actions">
                    ${badge(kindLabel(f.kind))}
                    <button type="button" class="btn-secondary" data-quote-file-view="${f.id}">View</button>
                    ${canUpload ? `<button type="button" class="btn-secondary" data-quote-file-del="${f.id}">Delete</button>` : ''}
                  </div>
                </div>`
              )
              .join('')}</div>`
          : `<div class="empty"><h3>No files uploaded</h3><p>${
              canUpload
                ? 'Upload the signed PDF / image quotation, then add revised versions as they change.'
                : 'When DeepKamal uploads a PDF or revised quote, it appears here.'
            }</p></div>`
      }
    </div>`;
}

function dataUrlToObjectUrl(dataUrl, mimeHint) {
  const raw = String(dataUrl || '');
  if (!raw) return '';
  if (raw.startsWith('blob:')) return raw;
  try {
    const comma = raw.indexOf(',');
    const header = comma >= 0 ? raw.slice(0, comma) : '';
    const body = comma >= 0 ? raw.slice(comma + 1) : raw;
    const mime = (header.match(/data:([^;]+)/) || [])[1] || mimeHint || 'application/octet-stream';
    const binary = atob(body);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return URL.createObjectURL(new Blob([bytes], { type: mime }));
  } catch {
    return raw;
  }
}

function openFileViewer({ title, meta, data, mime, fileName }) {
  const mimeType = mime || '';
  const src = dataUrlToObjectUrl(data, mimeType);
  const isImage = /^image\//i.test(mimeType) || /^data:image\//i.test(String(data || ''));
  const isPdf = /pdf/i.test(mimeType) || /pdf/i.test(fileName || '') || /^data:application\/pdf/i.test(String(data || ''));
  openSheet(`
    <h2>${esc(title || fileName || 'Document')}</h2>
    ${meta ? `<p class="meta">${esc(meta)}</p>` : ''}
    ${
      isImage
        ? `<img class="complaint-full" src="${esc(src)}" alt="${esc(fileName || title || '')}" />`
        : isPdf
          ? `<iframe class="quote-file-frame" src="${esc(src)}" title="${esc(fileName || 'PDF')}"></iframe>`
          : `<p class="meta">Preview not available for this file type. Use Open / Download.</p>`
    }
    <div class="job-actions" style="margin-top:12px">
      <a class="btn-primary" href="${esc(src)}" target="_blank" rel="noopener" style="text-decoration:none;text-align:center">Open in new tab</a>
      <a class="btn-secondary" href="${esc(src)}" download="${esc(fileName || 'document')}" style="text-decoration:none;text-align:center">Download</a>
    </div>
  `);
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}

function openQuoteUploadSheet() {
  const q = state.quoteDetail;
  if (!q?.id) return toast('Open a quotation first');
  openSheet(`
    <h2>Upload quotation file</h2>
    <p class="meta">${esc(q.code)} · current revision ${q.revision || 1}</p>
    <form id="quoteUploadForm" class="login-form">
      <label>Type
        <select name="kind" required>
          <option value="original">Original quotation</option>
          <option value="revised">Revised quotation (bumps revision)</option>
          <option value="autocad">AutoCAD drawing (DWG / DXF / PDF)</option>
          <option value="supporting">Supporting document</option>
        </select>
      </label>
      <label>File (PDF / image / Word / DWG / DXF)
        <input name="file" type="file" accept="application/pdf,image/*,.doc,.docx,.dwg,.dxf,.dwf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/octet-stream" required />
      </label>
      <label>Notes (optional)<input name="notes" maxlength="200" placeholder="e.g. Floor-2 electrical layout · cost from this drawing" /></label>
      <p class="form-error" id="quoteUploadError" role="alert"></p>
      <button class="btn-primary" type="submit" style="width:100%">Upload</button>
    </form>
  `);
  document.getElementById('quoteUploadForm').onsubmit = async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('quoteUploadError');
    if (errEl) errEl.textContent = '';
    const fd = new FormData(e.target);
    const file = fd.get('file');
    if (!file || !file.size) {
      if (errEl) errEl.textContent = 'Choose a file';
    return;
  }
    if (file.size > 3.5 * 1024 * 1024) {
      if (errEl) errEl.textContent = 'Keep file under 3.5 MB';
      return;
    }
    try {
      setBusy(true, 'Uploading…');
      const fileData = await readFileAsDataUrl(file);
      const data = await API.post(`/quotations/${q.id}/files`, {
        kind: fd.get('kind'),
        fileName: file.name,
        mimeType: file.type || undefined,
        fileData,
        notes: fd.get('notes') || undefined
      });
      state.quoteDetail = data.quotation || state.quoteDetail;
      if (data.quotation) {
        const idx = state.quotations.findIndex((x) => x.id === data.quotation.id);
        if (idx >= 0) state.quotations[idx] = { ...state.quotations[idx], ...data.quotation, files: data.quotation.files };
      }
      closeSheet();
      toast(`Uploaded · Rev ${data.quotation?.revision || q.revision || 1}`);
      render();
    } catch (err) {
      if (errEl) errEl.textContent = err.message;
      toast(err.message);
    } finally {
      setBusy(false);
    }
  };
}

async function viewQuoteFile(fileId) {
  const q = state.quoteDetail;
  if (!q?.id) return;
  try {
    setBusy(true, 'Loading file…');
    const data = await API.get(`/quotations/${q.id}/files/${fileId}`);
    const f = data.file;
    if (!f?.fileData) throw new Error('File empty');
    openFileViewer({
      title: f.fileName,
      meta: `${f.kind} · Rev ${f.revisionNo || 1}${f.notes ? ' · ' + f.notes : ''}`,
      data: f.fileData,
      mime: f.mimeType,
      fileName: f.fileName
    });
  } catch (err) {
    toast(err.message);
  } finally {
    setBusy(false);
  }
}

function renderAttendance() {
  document.getElementById('eyebrow').textContent = 'Payroll';
  document.getElementById('title').textContent = 'Hajari register';
  const isOwner = API.user.role === 'admin';
  const canViewAtt = isOwner || API.user.role === 'manager';
  if (API.user.role === 'resource') {
    state.view = 'home';
    return renderPartnerHome();
  }

  if (!state.attendance.length) {
    document.getElementById('topCta').innerHTML = '';
    return `<div class="panel empty"><h3>No field team found</h3><p>Add partners in Team, then mark attendance here.</p></div>`;
  }

  const day = state.attendanceDate || localYmd();
  const month = state.attendanceMonth || day.slice(0, 7);
  const visible = state.attendance.filter((a) => !a.hiddenInAttendance);
  const hidden = state.attendance.filter((a) => a.hiddenInAttendance);
  const presentToday = visible.filter((a) => a.today === 'Present' || a.today === 'Half day').length;
  const monthHajiri = visible.reduce((s, a) => s + (Number(a.days) || 0), 0);
  const cols = (state.attendanceDateColumns || []).slice(0, 31);
  document.getElementById('topCta').innerHTML = isOwner
    ? `${
        hidden.length
          ? `<label class="unhide-dd">Unhide
          <select id="unhidePartner">
            <option value="">Choose who…</option>
            ${hidden.map((a) => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}
          </select>
        </label>`
          : ''
      }
       <button class="btn-secondary" type="button" id="markAllAbsent">Mark all absent</button>
       <button class="btn-secondary" type="button" id="markAllHalf">Mark all half-day</button>
       <button class="btn-primary" type="button" id="markAllPresent">Mark all present</button>`
    : canViewAtt
      ? `<span class="muted">View only — owner marks attendance</span>`
      : '';
  return `
    <div class="metrics">
      <article class="metric"><span>Present on date</span><strong>${presentToday}/${visible.length}</strong></article>
      <article class="metric"><span>Total attendance (month)</span><strong>${esc(fmtHajiri(monthHajiri))}</strong></article>
      <article class="metric"><span>Month payroll (net)</span><strong>${money(state.payrollTotal || 0)}</strong></article>
      ${hidden.length ? `<article class="metric"><span>Hidden</span><strong>${hidden.length}</strong></article>` : ''}
    </div>
    <div class="panel">
      <div class="panel-h"><div><h2>Calendar</h2><p>Pick any day — including previous months — then mark P/H/A on that date</p></div></div>
      ${attendanceCalendarHtml(month, day)}
      <div class="form-grid" style="margin-top:12px;margin-bottom:0">
        <label>Attendance date<input type="text" class="dmy-in" id="attDate" inputmode="numeric" placeholder="DD-MM-YY" maxlength="10" autocomplete="off" value="${esc(fmtDate(day, { empty: '' }))}" /></label>
        <label>Month register<input type="month" id="attMonth" value="${esc(month)}" /></label>
        ${
          isOwner
            ? `<label>Day type — for all
          <select id="dayWorkType">
            <option value="daily_wage" ${(state.attendanceAllType || 'daily_wage') === 'daily_wage' ? 'selected' : ''}>Daily wage</option>
            <option value="contract" ${state.attendanceAllType === 'contract' ? 'selected' : ''}>Contract</option>
          </select>
        </label>
        <label>&nbsp;
          <button type="button" class="btn-secondary" id="applyDayTypeAll">Apply day type to all marked</button>
        </label>
        <label>Travelling allowance (all present)
          <button type="button" class="btn-secondary" id="markTaAll">TA on for marked present</button>
        </label>`
            : `<p class="full muted">Manager can view hajari; only owner can mark or edit.</p>`
        }
      </div>
    </div>
    ${isOwner ? `<div class="panel">
      <div class="panel-h"><div><h2>Distribute work-days</h2>
        <p>If 10 days of work happen on this one date, split hajari across the selected partners. Pay = share × wage. TA is 1 per person per day, not × hajari.</p></div></div>
      <div class="form-grid">
        <label>Total hajari / work-days<input id="splitTotal" type="number" min="0.01" step="any" value="10" /></label>
        <label>Site / party<input id="splitSite" placeholder="Client / site" /></label>
        <label class="full">Partners
          <div class="chips" id="splitPartners">${visible
            .map(
              (a) =>
                `<label class="chip"><input type="checkbox" data-split-id="${a.id}" /> ${esc(a.name)}</label>`
            )
            .join('')}</div>
        </label>
        <label>TA for each selected
          <select id="splitTa"><option value="1">Yes — 1 TA each</option><option value="0">No TA</option></select>
        </label>
        <label>&nbsp;<button type="button" class="btn-primary" id="splitHajiriBtn">Distribute &amp; mark present</button></label>
      </div>
    </div>` : ''}
    <div class="panel table-wrap">
      <div class="panel-h"><div><h2>${isOwner ? 'Mark' : 'Hajari'} for ${esc(fmtDate(day))}</h2><p>Hajari units shown as numbers · TA once per day</p></div></div>
      <table>
        <thead><tr><th>Name</th><th>Rate</th><th>Hajari</th><th>TA days</th><th>Pay (hajari×rate + TA)</th><th>Paid (all dates)</th><th>Due</th><th>Site / work</th><th>Day type</th><th>Status</th>${isOwner ? '<th>Mark</th>' : ''}</tr></thead>
        <tbody>${visible
          .map((a) => {
            const d = a.dayDetail || {};
            return `<tr>
              <td><strong>${esc(a.name)}</strong><div class="muted">${esc(a.role || '')}</div></td>
              <td>${money(a.rate)}<div class="muted">${esc(fmtMonth(month))} rate</div></td>
              <td>${fmtHajiri(a.days)}${d.hajiri > 0 ? `<div class="muted">today ${fmtHajiri(d.hajiri)}</div>` : ''}</td>
              <td>${a.taDays || 0}${d.taFlag ? `<div class="muted">TA today</div>` : ''}</td>
              <td>${money(a.payable)}${Number(a.carryForward) ? `<div class="muted">CF ${money(a.carryForward)}</div>` : ''}</td>
              <td class="att-tip">${money(a.paidAll != null ? a.paidAll : a.advances || 0)}${Number(a.paidMonth) ? `<div class="muted">this month ${money(a.paidMonth)}</div>` : ''}${paidTipHtml(a)}</td>
              <td class="att-final-cell">${settlementHtml(a)}</td>
              <td class="muted">${esc(d.siteLabel || '—')}${d.workDone ? `<div>${esc(d.workDone)}</div>` : ''}${d.crewCount > 1 ? `<div>Crew ${d.crewCount}</div>` : ''}</td>
              <td>${(() => {
                const wt = (state.attendanceRowType || {})[a.id] || d.workType || state.attendanceAllType || 'daily_wage';
                return isOwner
                  ? `<select data-att-wt="${a.id}" style="padding:4px 6px">
                  <option value="daily_wage" ${wt === 'daily_wage' ? 'selected' : ''}>Daily wage</option>
                  <option value="contract" ${wt === 'contract' ? 'selected' : ''}>Contract</option>
                </select>`
                  : esc(wt === 'contract' ? 'Contract' : 'Daily wage');
              })()}</td>
              <td>${badge(a.today || 'Not marked')}${d.hajiri > 0 && a.today && a.today !== 'Absent' ? `<div class="muted">${fmtHajiri(d.hajiri)} hajari</div>` : ''}</td>
              ${
                isOwner
                  ? `<td>
                <div class="att-actions">
                  <button type="button" class="att-btn ${a.today === 'Present' ? 'on' : ''}" data-att="${a.id}" data-status="Present">P</button>
                  <button type="button" class="att-btn ${a.today === 'Half day' ? 'on' : ''}" data-att="${a.id}" data-status="Half day">H</button>
                  <button type="button" class="att-btn ${a.today === 'Absent' ? 'on' : ''}" data-att="${a.id}" data-status="Absent">A</button>
                  <button type="button" class="att-btn ${d.taFlag ? 'on' : ''}" data-att-ta="${a.id}" title="Travelling allowance (1 per day)">TA</button>
                  <button type="button" class="btn-secondary" data-att-detail="${a.id}" style="padding:4px 8px">Detail</button>
                  <button type="button" class="btn-secondary" data-att-hide="${a.id}" title="Hide from register">Hide</button>
                </div>
              </td>`
                  : ''
              }
            </tr>`;
          })
          .join('')}
        </tbody>
      </table>
    </div>
    <div class="panel table-wrap">
      <div class="panel-h"><div><h2>Month register ${esc(fmtMonth(month))}</h2><p>Gross uses this month’s daily wage only. Earlier months keep their own rates and unpaid balance carries forward. <strong>Payment done</strong> is a wage settlement (not an advance) — date and details show in Final.</p></div></div>
      <div style="overflow:auto">
        <table class="boq att-register">
          <thead><tr><th>Name</th>${cols.map((c) => `<th title="${esc(fmtDate(c))}">${esc(c.slice(8))}</th>`).join('')}<th>Hajari</th><th>TA</th><th>Gross</th><th>Advance</th><th>Carry</th><th>Final</th>${canViewAtt ? '<th></th>' : ''}</tr></thead>
          <tbody>
            ${visible
              .map((a) => {
                const reg = a.register || {};
                const paysOnDay = {};
                (a.payments || []).forEach((p) => {
                  if (!(Number(p.amount) > 0) || !p.date) return;
                  paysOnDay[p.date] = (paysOnDay[p.date] || 0) + Number(p.amount);
                });
                return `<tr>
                  <td><strong>${esc(a.name)}</strong></td>
                  ${cols
                    .map((c) => {
                      const cell = reg[c];
                      const units = cell
                        ? cell.status === 'Absent'
                          ? 0
                          : parseHajiri(cell.hajiri) > 0
                            ? parseHajiri(cell.hajiri)
                            : cell.status === 'Half day'
                              ? 0.5
                              : 1
                        : null;
                      const letter = !cell
                        ? ''
                        : cell.status === 'Absent'
                          ? 'A'
                          : fmtHajiri(units);
                      const cls = !letter
                        ? ''
                        : letter === 'A'
                          ? 'absent'
                          : 'on';
                      const paidAmt = paysOnDay[c];
                      return `<td class="att-cell ${cls}${paidAmt ? ' has-pay' : ''}" data-att-cell="${a.id}" data-att-date="${c}" title="${esc(c)} · ${esc(cell?.status || 'unmarked')} · ${units != null ? units + ' hajari' : ''}${cell?.taFlag ? ' · TA' : ''}${cell?.siteLabel ? ' · ' + esc(cell.siteLabel) : ''}${paidAmt ? ` · payment ${money(paidAmt)}` : ''}">${letter}${cell?.taFlag && letter && letter !== 'A' ? 't' : ''}${paidAmt ? `<span class="att-pay-mark">₹</span>` : ''}</td>`;
                    })
                    .join('')}
                  <td>${fmtHajiri(a.days)}</td>
                  <td>${a.taDays || 0}</td>
                  <td>${money(a.payable)}<div class="muted">${money(a.rate)}/day · ${esc(fmtMonth(month))}</div></td>
                  <td class="att-tip">${money(a.advances || 0)}${advanceTipHtml(a)}</td>
                  <td>${money(a.carryForward || 0)}</td>
                  <td class="att-final-cell att-tip">${settlementHtml(a)}${paidTipHtml(a)}</td>
                  ${canViewAtt ? `<td><button type="button" class="btn-secondary" data-att-pay="${a.id}" style="padding:4px 8px">Payment done</button></td>` : ''}
                </tr>`;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    </div>`;
}

function renderApprovals() {
  document.getElementById('eyebrow').textContent = 'Controls';
  document.getElementById('title').textContent = 'Approvals';
  document.getElementById('topCta').innerHTML = '';
  const approved = state.approvedClaims || [];
  if (!state.approvals.length && !approved.length) return `<div class="panel empty"><h3>Nothing pending</h3></div>`;
  return `
    <div class="panel"><div class="panel-h"><div><h2>Inbox</h2><p>Claims, AMC alerts, evidence</p></div></div>
    <div class="list">${state.approvals
      .map((a) => {
        let actions = badge(a.type);
        if (a.type === 'claim') {
          actions = `<span class="job-actions">
            <button class="btn-primary" data-approve="${a.id}">Approve</button>
            <button class="btn-secondary" data-reject="${a.id}">Reject</button>
          </span>`;
        }
        return `<div class="row"><div><strong>${esc(a.title)}</strong><small>${esc(a.detail)}</small></div>${actions}</div>`;
      })
      .join('') || '<div class="empty"><h3>Inbox clear</h3></div>'}</div></div>
    ${
      approved.length
        ? `<div class="panel"><div class="panel-h"><div><h2>Approved — ready to pay</h2></div></div>
        <div class="list">${approved
          .map(
            (a) =>
              `<div class="row"><div><strong>${esc(a.title)}</strong><small>${esc(a.detail)}</small></div>
              <button class="btn-primary" data-pay-claim="${a.id}">Mark paid</button></div>`
          )
          .join('')}</div></div>`
        : ''
    }`;
}

function openChangePasswordSheet() {
  const isOwner = API.user.role === 'admin';
  let otpSent = false;
  openSheet(`
    <h2>${esc(t('changePassword', 'Change password'))}</h2>
    ${isOwner ? `<p class="meta">${esc(t('changePasswordOwnerHint'))}</p>` : `<p class="meta">${esc(t('changePasswordHint'))}</p>`}
    <form id="passForm" class="login-form">
      ${
        API.user.mustChangePassword
          ? ''
          : `<label>${esc(t('currentPassword', 'Current password'))}<input name="currentPassword" type="password" required autocomplete="current-password" /></label>`
      }
      <label>${esc(t('newPassword', 'New password'))}<input name="newPassword" type="password" minlength="6" required autocomplete="new-password" /></label>
      <label>${esc(t('confirmNewPassword', 'Confirm new password'))}<input name="confirmPassword" type="password" minlength="6" required autocomplete="new-password" /></label>
      ${
        isOwner
          ? `<div class="otp-gate">
              <p class="meta" id="passOtpHint">${esc(t('otpRequiredOwner'))}</p>
              <button class="btn-secondary" type="button" id="passSendOtp" style="width:100%;margin-bottom:10px">${esc(t('sendOtpToChange', 'Send OTP'))}</button>
              <label>${esc(t('otpCode', 'OTP from SMS'))}<input name="otp" id="passOtpCode" inputmode="numeric" pattern="\\d{6}" maxlength="6" required autocomplete="one-time-code" /></label>
            </div>`
          : ''
      }
      <p class="form-error" id="passError" role="alert"></p>
      <button class="btn-primary" type="submit" style="width:100%">${esc(t('savePassword', 'Save password'))}</button>
    </form>`);

  const errEl = document.getElementById('passError');
  document.getElementById('passSendOtp')?.addEventListener('click', async () => {
    if (errEl) errEl.textContent = '';
    try {
      setBusy(true, t('sendOtp', 'Send OTP'));
      const data = await API.post('/auth/request-change-password-otp', {});
      otpSent = true;
      const hint = document.getElementById('passOtpHint');
      if (hint) hint.textContent = tf('otpSentTo', { mask: data.targetMasked || '***' });
      toast(t('sendOtp', 'Send OTP') + (data.targetMasked ? ` · ${data.targetMasked}` : ''));
      document.getElementById('passOtpCode')?.focus();
    } catch (err) {
      if (errEl) errEl.textContent = err.message;
      toast(err.message);
    } finally {
      setBusy(false);
    }
  });

  document.getElementById('passForm').onsubmit = async (e) => {
  e.preventDefault();
    if (errEl) errEl.textContent = '';
    const fd = new FormData(e.target);
    const newPassword = String(fd.get('newPassword') || '');
    const confirmPassword = String(fd.get('confirmPassword') || '');
    if (newPassword !== confirmPassword) {
      if (errEl) errEl.textContent = t('confirmMismatch');
      return;
    }
    if (isOwner && !otpSent) {
      if (errEl) errEl.textContent = t('sendOtpFirst');
      return;
    }
    try {
      setBusy(true, t('savePassword', 'Save password'));
      const body = {
        currentPassword: fd.get('currentPassword') || undefined,
        newPassword
      };
      if (isOwner) body.otp = String(fd.get('otp') || '').trim();
      await API.post('/auth/change-password', body);
      API.user.mustChangePassword = false;
      localStorage.setItem('deepkamal.user', JSON.stringify(API.user));
      closeSheet();
      toast(t('passwordUpdated', 'Password updated'));
      render();
    } catch (err) {
      if (errEl) errEl.textContent = err.message;
      toast(err.message);
    } finally {
      setBusy(false);
    }
  };
}

function renderAccount() {
  document.getElementById('eyebrow').textContent = t('profile', 'Profile');
  document.getElementById('title').textContent = t('account', 'Account');
  document.getElementById('topCta').innerHTML = '';
  const offlinePending = window.DKOffline ? DKOffline.pending() : 0;
  const isPartner = API.user.role === 'resource';
  const isOwner = API.user.role === 'admin';
  const lang = window.DKI18n ? DKI18n.getLang() : 'en';
  return `<div class="panel"><div class="list">
    <div class="row"><div><strong>${esc(API.user.name)}</strong><small>${esc(API.user.email)}</small></div>${badge(API.user.role)}</div>
    <div class="row"><div><strong>${esc(t('language', 'Language'))}</strong><small>${esc(t('languageHint', 'App language for this device'))}</small></div>
      <div class="lang-switch" role="group" aria-label="Language" style="margin:0">
        <button type="button" class="lang-btn ${lang === 'en' ? 'active' : ''}" data-set-lang="en">EN</button>
        <button type="button" class="lang-btn ${lang === 'hi' ? 'active' : ''}" data-set-lang="hi">हिन्दी</button>
      </div></div>
    ${API.user.mustChangePassword ? `<div class="row"><div><strong>${esc(t('passwordChangeRequired'))}</strong><small>${esc(t('passwordChangeRequiredHint'))}</small></div>${badge(t('action', 'Action'))}</div>` : ''}
    <div class="row"><div><strong>${esc(t('changePassword', 'Change password'))}</strong><small>${esc(isOwner ? t('changePasswordOwnerHint') : t('changePasswordHint'))}</small></div>
      <button class="btn-secondary" type="button" id="changePassBtn">${esc(t('update', 'Update'))}</button></div>
    ${
      isPartner
        ? `<div class="row"><div><strong>${esc(t('partnerPin'))}</strong><small>${esc(t('partnerPinHint'))}</small></div>
      <button class="btn-primary" type="button" id="setPinBtn">${esc(t('setPin'))}</button></div>`
        : ''
    }
    <div class="row"><div><strong>${esc(t('offlineQueue', 'Offline queue'))}</strong><small>${esc(tf('offlinePending', { n: offlinePending }))}</small></div>
      <button class="btn-secondary" type="button" id="flushOffline">${esc(t('syncNow', 'Sync now'))}</button></div>
    <div class="row logout-row"><div><strong>${esc(t('signOut', 'Sign out'))}</strong><small>${esc(t('clearSession', 'Clear this device session'))}</small></div>
      <button class="btn-logout-lg" type="button" id="logout2">${esc(t('logOut', 'Log out'))}</button></div>
  </div></div>`;
}

function renderDatabase() {
  document.getElementById('eyebrow').textContent = 'System';
  document.getElementById('title').textContent = 'Database';
  document.getElementById('topCta').innerHTML = `
    <button class="btn-secondary" type="button" id="dbBackup">Backup now</button>
    <button class="btn-primary" type="button" id="dbPing">Test write</button>`;
  const d = state.dbInfo;
  if (!d) {
    return `<div class="panel empty"><h3>Loading database status…</h3><p>If this stays empty, you are not on the Node server. Use http://localhost:3000 after npm start.</p></div>`;
  }
  const c = d.counts || {};
  const sb = d.supabase || {};
  const rz = state.razorpay || {};
  const isPg = d.engine === 'postgres';
  const title = d.ok ? (isPg ? 'Supabase Postgres connected' : 'SQLite connected') : 'Database error';
  const sizeLabel = isPg ? 'Hosted Postgres' : 'File size';
  const sizeValue = isPg ? 'Supabase' : `${Math.round((d.sizeBytes || 0) / 1024)} KB`;
  const sizeHint = isPg
    ? 'Live data on Supabase (Vercel-ready)'
    : 'data/deepkamal.db · backups in data/backups';
  const footer = isPg
    ? 'Primary store is <strong>Supabase Postgres</strong>. Vercel uses <code>DATABASE_URL</code> (transaction pooler :6543). Local SQLite is only a fallback when DATABASE_URL is unset.'
    : 'Primary store is SQLite on this machine. Set <code>DATABASE_URL</code> for Vercel / Supabase.';
  return `
    <div class="panel ${d.ok ? '' : 'bad-panel'}">
      <div class="panel-h"><div><h2>${title}</h2><p>${esc(d.path || '')}</p></div>${badge(d.ok ? 'Online' : 'Offline')}</div>
      <div class="list">
        <div class="row"><div><strong>Engine</strong><small>${esc(d.engine)} via ${esc(d.driver)}</small></div><span>${esc(d.journalMode || '')}</span></div>
        <div class="row"><div><strong>${sizeLabel}</strong><small>${sizeHint}</small></div><strong>${sizeValue}</strong></div>
        <div class="row"><div><strong>Supabase</strong><small>${esc(sb.note || '')}</small></div>${badge(sb.enabled ? (isPg ? 'Primary' : 'Configured') : 'Not set')}</div>
        <div class="row"><div><strong>Razorpay</strong><small>${esc(rz.note || 'Demo checkout without keys')}</small></div>${badge(rz.mode || 'demo')}</div>
        <div class="row"><div><strong>Nightly backup</strong><small>npm run backup:nightly · keep 30 copies in data/backups</small></div>
          <button class="btn-secondary" type="button" id="dbExportSb">Export for Supabase</button></div>
      </div>
    </div>
    <div class="metrics">
      <article class="metric"><span>Users</span><strong>${c.users || 0}</strong></article>
      <article class="metric"><span>Services</span><strong>${c.services || 0}</strong></article>
      <article class="metric"><span>Tickets</span><strong>${c.tickets || 0}</strong></article>
      <article class="metric"><span>Orders</span><strong>${c.orders || 0}</strong></article>
      <article class="metric"><span>Clients</span><strong>${c.clients || 0}</strong></article>
      <article class="metric"><span>Team</span><strong>${c.people || 0}</strong></article>
      <article class="metric"><span>Materials</span><strong>${c.materials || 0}</strong></article>
      <article class="metric"><span>Quotations</span><strong>${c.quotations || 0}</strong></article>
      <article class="metric"><span>Invoices</span><strong>${(state.invoices || []).length}</strong></article>
      <article class="metric"><span>Assets</span><strong>${(state.assets || []).length}</strong></article>
    </div>
    <div class="panel"><p style="color:var(--muted);margin:0;line-height:1.5">${footer}</p></div>
  `;
}

function compressImageFile(file, maxSide = 1280, quality = 0.72) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error('No photo selected'));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        URL.revokeObjectURL(url);
        resolve(dataUrl);
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read photo'));
    };
    img.src = url;
  });
}

async function openComplaintSheet() {
  const isOps = API.user?.role === 'admin' || API.user?.role === 'manager';
  if (isOps && !state.clients?.length) {
    try {
      const d = await API.get('/clients');
      state.clients = d.clients || [];
    } catch (_) {
      /* optional */
    }
  }
  const orderOpts = (state.orders || [])
    .slice(0, 20)
    .map((o) => `<option value="${o.id}">${esc(o.code || o.id)} · ${esc(o.serviceName || o.status || '')}</option>`)
    .join('');
  const clientOpts = (state.clients || [])
    .map((c) => `<option value="${c.id}">${esc(c.name)}${c.phone ? ` · ${esc(c.phone)}` : ''}</option>`)
    .join('');
  const today = localYmd();
  const tmr = new Date();
  tmr.setDate(tmr.getDate() + 1);
  const tomorrow = localYmd(tmr);
  const pin = { latitude: null, longitude: null, accuracy: null, label: '' };
  let photoData = null;
  openSheet(`
    <h2>New complaint</h2>
    <p class="meta">${isOps ? 'Same client can have many complaints. Set issue date to today or tomorrow.' : 'Pin your location and capture a photo. Ops will follow up on your registered mobile.'}</p>
    <form id="complaintForm" class="login-form">
      ${
        isOps
          ? `<label>Client
        <select name="clientId" required>
          <option value="">Select client</option>
          ${clientOpts}
        </select>
      </label>
      <label>Issue date
        <select name="issueDate" required>
          <option value="${esc(today)}">Today · ${esc(fmtDate(today))}</option>
          <option value="${esc(tomorrow)}">Tomorrow · ${esc(fmtDate(tomorrow))}</option>
        </select>
      </label>`
          : ''
      }
      <label>Category
        <select name="category" required>
          <option>Service</option>
          <option>Billing</option>
          <option>Partner conduct</option>
          <option>Delay</option>
          <option>Quality</option>
          <option>Safety</option>
          <option>Other</option>
        </select>
      </label>
      <label>Priority
        <select name="priority">
          <option>Normal</option>
          <option>Low</option>
          <option>High</option>
          <option>Urgent</option>
        </select>
      </label>
      <label>Subject<input name="subject" required maxlength="120" placeholder="Short summary" /></label>
      <label>Details<textarea name="details" rows="4" placeholder="What happened, when, and what you need"></textarea></label>
      ${
        orderOpts
          ? `<label>Related booking (optional)<select name="orderId"><option value="">— None —</option>${orderOpts}</select></label>`
          : ''
      }
      <div class="complaint-capture">
        <p class="meta" id="complaintGeoStatus">Location not pinned yet</p>
        <button class="btn-secondary" type="button" id="complaintPinBtn" style="width:100%;margin-bottom:10px">Pin my location</button>
        <label>Photo (camera)
          <input id="complaintPhotoInput" name="photo" type="file" accept="image/*" capture="environment" ${API.user?.role === 'customer' ? 'required' : ''} />
        </label>
        <img id="complaintPhotoPreview" class="complaint-preview" alt="" hidden />
      </div>
      <p class="form-error" id="complaintError" role="alert"></p>
      <button class="btn-primary" type="submit" style="width:100%">Submit complaint</button>
    </form>
  `);

  document.getElementById('complaintPinBtn')?.addEventListener('click', () => {
    const statusEl = document.getElementById('complaintGeoStatus');
    if (!navigator.geolocation) {
      if (statusEl) statusEl.textContent = 'This device has no GPS';
      return;
    }
    if (statusEl) statusEl.textContent = 'Pinning location…';
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        pin.latitude = pos.coords.latitude;
        pin.longitude = pos.coords.longitude;
        pin.accuracy = pos.coords.accuracy;
        pin.label = `GPS ±${Math.round(pos.coords.accuracy || 0)}m`;
        if (statusEl) {
          statusEl.textContent = `Pinned ${pin.latitude.toFixed(5)}, ${pin.longitude.toFixed(5)} (±${Math.round(pin.accuracy || 0)}m)`;
        }
        toast('Location pinned');
      },
      (err) => {
        if (statusEl) statusEl.textContent = err.message || 'Could not get location — allow GPS and retry';
        toast('Allow location access to pin complaint');
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  });

  document.getElementById('complaintPhotoInput')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    const preview = document.getElementById('complaintPhotoPreview');
    const errEl = document.getElementById('complaintError');
    if (errEl) errEl.textContent = '';
    photoData = null;
    if (!file) {
      if (preview) preview.hidden = true;
      return;
    }
    try {
      setBusy(true, 'Preparing photo…');
      photoData = await compressImageFile(file);
      if (preview) {
        preview.src = photoData;
        preview.hidden = false;
      }
    } catch (err) {
      if (errEl) errEl.textContent = err.message;
      toast(err.message);
      if (preview) preview.hidden = true;
    } finally {
      setBusy(false);
    }
  });

  document.getElementById('complaintForm').onsubmit = async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('complaintError');
    if (errEl) errEl.textContent = '';
    const needPin = API.user?.role === 'customer';
    if (needPin && (pin.latitude == null || pin.longitude == null)) {
      if (errEl) errEl.textContent = 'Pin your location before submitting';
      return;
    }
    if (needPin && !photoData) {
      if (errEl) errEl.textContent = 'Capture a photo before submitting';
      return;
    }
    const fd = new FormData(e.target);
    try {
      setBusy(true, 'Filing complaint…');
      const data = await API.post('/complaints', {
        category: fd.get('category'),
        priority: fd.get('priority'),
        subject: fd.get('subject'),
        details: fd.get('details'),
        orderId: fd.get('orderId') || undefined,
        clientId: fd.get('clientId') || undefined,
        issueDate: fd.get('issueDate') || undefined,
        latitude: pin.latitude,
        longitude: pin.longitude,
        locationAccuracy: pin.accuracy,
        locationLabel: pin.label,
        photoData
      });
      closeSheet();
      toast(`Filed ${data.complaint.code}`);
      const list = await API.get('/complaints');
      state.complaints = list.complaints || [];
      goView('complaints');
    } catch (err) {
      if (errEl) errEl.textContent = err.message;
      toast(err.message);
    } finally {
      setBusy(false);
    }
  };
}

function openCloseComplaintOtpSheet(complaintId, prevStatus) {
  const row = (state.complaints || []).find((c) => String(c.id) === String(complaintId));
  let otpSent = false;
  openSheet(`
    <h2>Close complaint</h2>
    <p class="meta">${esc(row?.code || '')} · ${esc(row?.subject || '')}</p>
    <p class="meta">Customer receives an SMS OTP. Owner/manager must enter that OTP to close.</p>
    <form id="closeComplaintForm" class="login-form">
      <button class="btn-secondary" type="button" id="sendCloseOtpBtn" style="width:100%;margin-bottom:10px">Send OTP to customer</button>
      <p class="meta" id="closeOtpHint">OTP not sent yet</p>
      <label>Customer OTP<input name="otp" id="closeOtpCode" inputmode="numeric" pattern="\\d{6}" maxlength="6" required autocomplete="one-time-code" /></label>
      <label>Resolution notes (optional)<textarea name="resolutionNotes" rows="3">${esc(row?.resolutionNotes || '')}</textarea></label>
      <p class="form-error" id="closeComplaintError" role="alert"></p>
      <button class="btn-primary" type="submit" style="width:100%">Verify OTP &amp; close</button>
    </form>
  `);

  const errEl = document.getElementById('closeComplaintError');
  const hintEl = document.getElementById('closeOtpHint');

  document.getElementById('sendCloseOtpBtn')?.addEventListener('click', async () => {
    if (errEl) errEl.textContent = '';
    try {
      setBusy(true, 'Sending OTP…');
      const data = await API.post(`/complaints/${complaintId}/request-close-otp`, {});
      otpSent = true;
      if (hintEl) {
        hintEl.textContent = `SMS sent to ${data.targetMasked || 'customer'}${
          data.devCode ? ` · demo ${data.devCode}` : ''
        }`;
      }
      if (data.devCode) toast(`Close OTP ${data.devCode}`);
      else toast('OTP sent to customer');
      document.getElementById('closeOtpCode')?.focus();
    } catch (err) {
      if (errEl) errEl.textContent = err.message;
      toast(err.message);
    } finally {
      setBusy(false);
    }
  });

  document.getElementById('closeComplaintForm').onsubmit = async (e) => {
    e.preventDefault();
    if (errEl) errEl.textContent = '';
    if (!otpSent) {
      if (errEl) errEl.textContent = 'Send OTP to the customer first';
      return;
    }
    const fd = new FormData(e.target);
    try {
      setBusy(true, 'Closing…');
      await API.patch(`/complaints/${complaintId}`, {
        status: 'Closed',
        otp: String(fd.get('otp') || '').trim(),
        resolutionNotes: fd.get('resolutionNotes') || undefined
      });
      closeSheet();
      toast('Complaint closed');
      const list = await API.get('/complaints');
      state.complaints = list.complaints || [];
      render();
    } catch (err) {
      if (errEl) errEl.textContent = err.message;
      toast(err.message);
      const sel = document.querySelector(`[data-complaint-status="${complaintId}"]`);
      if (sel && prevStatus) sel.value = prevStatus;
    } finally {
      setBusy(false);
    }
  };
}

function bindScreen() {
  document.querySelectorAll('[data-go]').forEach((btn) => {
    btn.onclick = () => goView(btn.dataset.go);
  });
  document.querySelectorAll('[data-order-pay]').forEach((btn) => {
    btn.onclick = async () => {
      try {
        const order = (state.orders || []).find((row) => String(row.id) === String(btn.dataset.orderPay));
        if (!order) throw new Error('Booking not found. Refresh and try again.');
        await DKExtras.payOnline({
          entityType: 'order',
          entityId: order.id,
          amount: Number(btn.dataset.payAmount),
          description: `${btn.dataset.payKind === 'advance' ? 'Advance' : 'Balance'} · ${order.code}`
        });
        toast('Payment verified and saved');
        await loadAll();
        render();
      } catch (err) {
        toast(err.message || 'Could not save payment');
      }
    };
  });
  document.querySelectorAll('[data-order-record]').forEach((btn) => {
    btn.onclick = async () => {
      const order = (state.orders || []).find((row) => String(row.id) === String(btn.dataset.orderRecord));
      if (!order) return toast('Booking not found. Refresh and try again.');
      const due = Math.max(0, Number(order.amount || 0) - Number(order.amountPaid || 0));
      const amount = Number(prompt('Amount received (INR)', String(due)));
      if (!(amount > 0)) return;
      const method = prompt('Payment method', 'UPI') || 'UPI';
      try {
        await API.post('/payments', { entityType: 'order', entityId: order.id, amount, method });
        toast('Payment receipt saved');
        await loadAll();
        render();
      } catch (err) {
        toast(err.message || 'Could not save payment');
      }
    };
  });
  document.getElementById('newComplaintBtn')?.addEventListener('click', () => openComplaintSheet());
  document.getElementById('refreshComplaintsBtn')?.addEventListener('click', async () => {
    try {
      setBusy(true, t('loading', 'Loading…'));
      const list = await API.get('/complaints');
      state.complaints = list.complaints || [];
      render();
      toast(t('complaints', 'Complaints'));
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  });
  document.querySelectorAll('[data-complaint-status]').forEach((sel) => {
    sel.onchange = async () => {
      const id = sel.dataset.complaintStatus;
      const prev = sel.dataset.prevStatus || 'Open';
      const next = sel.value;
      if (next === 'Closed') {
        sel.value = prev;
        openCloseComplaintOtpSheet(id, prev);
        return;
      }
      try {
        setBusy(true, 'Updating…');
        await API.patch(`/complaints/${id}`, { status: next });
        sel.dataset.prevStatus = next;
        toast(`Marked ${next}`);
        const list = await API.get('/complaints');
        state.complaints = list.complaints || [];
        render();
      } catch (err) {
        sel.value = prev;
        toast(err.message);
      } finally {
        setBusy(false);
      }
    };
  });
  document.querySelectorAll('[data-complaint-photo]').forEach((btn) => {
    btn.onclick = async () => {
      const id = btn.dataset.complaintPhoto;
      let row = (state.complaints || []).find((c) => String(c.id) === String(id));
      try {
        setBusy(true, 'Loading photo…');
        const data = await API.get(`/complaints/${id}`);
        row = data.complaint || row;
        if (row) {
          const idx = (state.complaints || []).findIndex((c) => String(c.id) === String(id));
          if (idx >= 0) state.complaints[idx] = { ...state.complaints[idx], ...row };
        }
      } catch (err) {
        toast(err.message);
        return;
      } finally {
        setBusy(false);
      }
      if (!row?.photoData) return toast('No photo on this complaint');
      const mapHref =
        row.latitude != null && row.longitude != null
          ? `https://www.openstreetmap.org/?mlat=${encodeURIComponent(row.latitude)}&mlon=${encodeURIComponent(row.longitude)}#map=17/${encodeURIComponent(row.latitude)}/${encodeURIComponent(row.longitude)}`
          : null;
      openSheet(`
        <h2>${esc(row.code)} photo</h2>
        <p class="meta">${esc(row.subject || '')}${
          row.latitude != null
            ? ` · ${Number(row.latitude).toFixed(5)}, ${Number(row.longitude).toFixed(5)}`
            : ''
        }</p>
        <img class="complaint-full" src="${esc(row.photoData)}" alt="Complaint evidence" />
        ${mapHref ? `<p style="margin-top:12px"><a href="${esc(mapHref)}" target="_blank" rel="noopener">Open pinned map</a></p>` : ''}
      `);
    };
  });
  document.querySelectorAll('[data-complaint-note]').forEach((btn) => {
    btn.onclick = () => {
      const id = btn.dataset.complaintNote;
      const row = (state.complaints || []).find((c) => String(c.id) === String(id));
      openSheet(`
        <h2>Resolution notes</h2>
        <p class="meta">${esc(row?.code || '')} · ${esc(row?.subject || '')}</p>
        <form id="complaintNoteForm" class="login-form">
          <label>Notes<textarea name="resolutionNotes" rows="4">${esc(row?.resolutionNotes || '')}</textarea></label>
          <button class="btn-primary" type="submit" style="width:100%">Save notes</button>
        </form>
      `);
      document.getElementById('complaintNoteForm').onsubmit = async (e) => {
  e.preventDefault();
        const fd = new FormData(e.target);
        try {
          setBusy(true, 'Saving…');
          await API.patch(`/complaints/${id}`, { resolutionNotes: fd.get('resolutionNotes') });
          closeSheet();
          toast('Notes saved');
          const list = await API.get('/complaints');
          state.complaints = list.complaints || [];
          render();
        } catch (err) {
          toast(err.message);
        } finally {
          setBusy(false);
        }
      };
    };
  });
  document.querySelectorAll('[data-cat]').forEach((btn) => {
    btn.onclick = () => {
      state.categoryId = btn.dataset.cat;
      if (state.view === 'home' && API.user.role === 'customer') {
        goView('services');
    return;
  }
      render();
    };
  });
  document.querySelectorAll('[data-sid]').forEach((card) => {
    const svc = state.services.find((s) => String(s.id) === card.dataset.sid);
    if (!svc) return;
    card.querySelector('button')?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (API.user.role === 'customer') bookService(svc);
    });
    card.onclick = () => {
      if (API.user.role === 'customer') bookService(svc);
    };
  });
  document.getElementById('newTicket')?.addEventListener('click', createTicket);
  document.getElementById('goDispatch')?.addEventListener('click', () => goView('dispatch'));
  document.getElementById('addClient')?.addEventListener('click', addClient);
  document.getElementById('addSvc')?.addEventListener('click', addService);
  document.getElementById('markAllPresent')?.addEventListener('click', () => markAttendanceAll('Present'));
  document.getElementById('markAllHalf')?.addEventListener('click', () => markAttendanceAll('Half day'));
  document.getElementById('markAllAbsent')?.addEventListener('click', () => markAttendanceAll('Absent'));
  document.getElementById('dayWorkType')?.addEventListener('change', (e) => {
    state.attendanceAllType = e.target.value;
  });
  document.getElementById('applyDayTypeAll')?.addEventListener('click', applyDayTypeToAll);
  document.querySelectorAll('[data-att-wt]').forEach((sel) => {
    sel.onchange = async () => {
      const id = Number(sel.dataset.attWt);
      state.attendanceRowType = state.attendanceRowType || {};
      state.attendanceRowType[id] = sel.value;
      const a = state.attendance.find((x) => x.id === id);
      // already marked for this date → save the new day type straight away
      if (a && a.dayDetail) {
        await markOneAttendance(id, a.today, {
          hajiri: parseHajiri(a.dayDetail.hajiri) > 0 ? parseHajiri(a.dayDetail.hajiri) : undefined
        });
      }
    };
  });
  document.getElementById('markSelfPresent')?.addEventListener('click', () => markOneAttendance(API.user.id, 'Present'));
  document.querySelectorAll('[data-att-self]').forEach((btn) => {
    btn.onclick = () => markOneAttendance(API.user.id, btn.dataset.attSelf);
  });
  document.querySelectorAll('[data-att]').forEach((btn) => {
    btn.onclick = () => {
      const id = Number(btn.dataset.att);
      const status = btn.dataset.status;
      const a = (state.attendance || []).find((x) => Number(x.id) === id);
      const prev = parseHajiri(a?.dayDetail?.hajiri);
      const extra = {};
      if (status === 'Absent') extra.hajiri = 0;
      else if (prev != null && prev > 0) extra.hajiri = prev;
      markOneAttendance(id, status, extra);
    };
  });
  document.querySelectorAll('[data-att-detail]').forEach((btn) => {
    btn.onclick = () => openAttendanceDetail(Number(btn.dataset.attDetail));
  });
  document.querySelectorAll('[data-att-cell]').forEach((cell) => {
    cell.onclick = async () => {
      const iso = cell.dataset.attDate;
      const uid = Number(cell.dataset.attCell);
      if (iso) {
        state.attendanceDate = iso;
        state.attendanceMonth = iso.slice(0, 7);
        state.attendanceRowType = {};
        await loadAttendanceData();
        render();
      }
      if (API.user.role === 'admin') openAttendanceDetail(uid);
    };
  });
  async function goAttendanceDay(iso) {
    if (!iso) return;
    state.attendanceDate = iso;
    state.attendanceMonth = iso.slice(0, 7);
    state.attendanceRowType = {};
    await loadAttendanceData();
    render();
  }
  document.getElementById('attDate')?.addEventListener('change', (e) => {
    const iso = parseDmyToIso(e.target.value);
    if (iso) e.target.value = fmtDate(iso, { empty: '' });
    goAttendanceDay(iso);
  });
  document.getElementById('attMonth')?.addEventListener('change', async (e) => {
    const ym = e.target.value;
    if (!ym) return;
    state.attendanceMonth = ym;
    const d = Number(String(state.attendanceDate || '').slice(8, 10)) || 1;
    const last = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate();
    state.attendanceDate = `${ym}-${String(Math.min(d, last)).padStart(2, '0')}`;
    state.attendanceRowType = {};
    await loadAttendanceData();
    render();
  });
  document.getElementById('attCalPrev')?.addEventListener('click', async () => {
    const ym = shiftMonth(state.attendanceMonth || localYmd().slice(0, 7), -1);
    state.attendanceMonth = ym;
    const d = Number(String(state.attendanceDate || '').slice(8, 10)) || 1;
    const last = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate();
    state.attendanceDate = `${ym}-${String(Math.min(d, last)).padStart(2, '0')}`;
    state.attendanceRowType = {};
    await loadAttendanceData();
    render();
  });
  document.getElementById('attCalNext')?.addEventListener('click', async () => {
    const ym = shiftMonth(state.attendanceMonth || localYmd().slice(0, 7), 1);
    state.attendanceMonth = ym;
    const d = Number(String(state.attendanceDate || '').slice(8, 10)) || 1;
    const last = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate();
    state.attendanceDate = `${ym}-${String(Math.min(d, last)).padStart(2, '0')}`;
    state.attendanceRowType = {};
    await loadAttendanceData();
    render();
  });
  document.querySelectorAll('[data-att-cal]').forEach((btn) => {
    btn.onclick = () => goAttendanceDay(btn.dataset.attCal);
  });
  document.getElementById('newQuote')?.addEventListener('click', () => {
    state.quoteLines = [];
    state.quoteRooms = [];
    state.quoteLineSearch = '';
    state.quoteEditId = null;
    state.quoteMeta = defaultQuoteMeta();
    state.clientSearch = '';
    state.materialCategory = 'all';
    state.materialQuery = '';
    goView('quote-new');
  });
  document.getElementById('cancelQuote')?.addEventListener('click', () => {
    state.quoteViewId = null;
    state.quoteEditId = null;
    state.quoteDetail = null;
    goBack();
  });
  document.getElementById('saveQuote')?.addEventListener('click', () => saveQuotation('Sent'));
  document.getElementById('saveQuoteDraft')?.addEventListener('click', () => saveQuotation('Draft'));
  document.getElementById('printQuote')?.addEventListener('click', () => window.print());
  bindQuoteMetaFields();
  document.getElementById('boqLineSearch')?.addEventListener('input', (e) => {
    state.quoteLineSearch = e.target.value;
    state.quoteHitIndex = 0;
    const box = document.getElementById('boqHitsBox');
    if (box) box.innerHTML = boqHitsHtml();
    bindBoqHitActions();
  });
  bindBoqHitActions();
  document.querySelectorAll('[data-line-disc]').forEach((input) => {
    input.onchange = () => {
      const idx = Number(input.dataset.lineDisc);
      state.quoteLines[idx].discountPct = Number(input.value) || 0;
      rerenderQuoteLineFocus('data-line-disc', idx);
    };
  });
  document.getElementById('clientListSearch')?.addEventListener('input', (e) => {
    state.clientListQuery = e.target.value;
    render();
    const el = document.getElementById('clientListSearch');
    if (el) {
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }
  });
  document.getElementById('exportClients')?.addEventListener('click', exportClientsExcel);
  document.getElementById('importClientsBtn')?.addEventListener('click', () => {
    document.getElementById('clientImportFile')?.click();
  });
  document.getElementById('clientImportFile')?.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (file) importClientsFile(file);
  });
  document.querySelectorAll('[data-client-gallery]').forEach((btn) => {
    btn.onclick = () => {
      const c = findClient(btn.dataset.clientGallery);
      if (window.DKExtras) DKExtras.openWorkGallery({ clientId: c?.id, title: c ? `${c.name} · work gallery` : 'Work gallery' });
    };
  });
  document.getElementById('addManagerBtn')?.addEventListener('click', () => openManagerSheet());
  document.querySelectorAll('[data-edit-manager]').forEach((btn) => {
    btn.onclick = () => {
      const p = (state.people || []).find((x) => String(x.id) === String(btn.dataset.editManager));
      if (p) openManagerSheet(p);
    };
  });
  document.querySelectorAll('[data-demote-manager]').forEach((btn) => {
    btn.onclick = async () => {
      if (!confirm('Change this manager to a field partner?')) return;
      try {
        await API.patch(`/people/${btn.dataset.demoteManager}`, { role: 'resource' });
        toast('Now a partner');
        const list = await API.get('/people');
        state.people = list.people || [];
        render();
      } catch (err) {
        toast(err.message);
      }
    };
  });
  document.getElementById('promoteManagerBtn')?.addEventListener('click', async () => {
    const id = document.getElementById('promoteManagerSel')?.value;
    if (!id) return toast('Select a partner');
    const p = (state.people || []).find((x) => String(x.id) === String(id));
    if (!p?.phone) {
      openManagerSheet({ ...(p || {}), id });
      return;
    }
    try {
      await API.patch(`/people/${id}`, { role: 'manager' });
      toast('Promoted to manager');
      const list = await API.get('/people');
      state.people = list.people || [];
      render();
    } catch (err) {
      toast(err.message);
    }
  });
  document.querySelectorAll('[data-client-copy]').forEach((btn) => {
    btn.onclick = () => copyClientCard(btn.dataset.clientCopy);
  });
  document.querySelectorAll('[data-client-share]').forEach((btn) => {
    btn.onclick = () => shareClientCard(btn.dataset.clientShare);
  });
  document.querySelectorAll('[data-att-hide]').forEach((btn) => {
    btn.onclick = () => setPartnerAttendanceHidden(btn.dataset.attHide, true);
  });
  document.getElementById('unhidePartner')?.addEventListener('change', (e) => {
    if (e.target.value) setPartnerAttendanceHidden(e.target.value, false);
  });
  document.getElementById('splitHajiriBtn')?.addEventListener('click', distributeHajiri);
  document.getElementById('markTaAll')?.addEventListener('click', markTaAllPresent);
  document.querySelectorAll('[data-att-ta]').forEach((btn) => {
    btn.onclick = () => togglePartnerTa(btn.dataset.attTa);
  });
  document.getElementById('payMonth')?.addEventListener('change', async (e) => {
    state.payMonth = e.target.value;
    try {
      const d = await API.get(`/people?month=${encodeURIComponent(state.payMonth)}`);
      state.people = d.people || [];
      render();
    } catch (err) {
      toast(err.message);
    }
  });
  document.querySelectorAll('[data-save-pay]').forEach((btn) => {
    btn.onclick = () => savePartnerPay(btn.dataset.savePay);
  });
  document.querySelectorAll('[data-att-pay]').forEach((btn) => {
    btn.onclick = () => openWagePaymentSheet(Number(btn.dataset.attPay));
  });
  document.querySelectorAll('[data-kyc-docs]').forEach((btn) => {
    btn.onclick = () => openKycSheet(btn.dataset.kycDocs);
  });
  document.querySelectorAll('[data-dept-id]').forEach((sel) => {
    sel.onchange = () => savePartnerPay(sel.dataset.deptId);
  });
  document.querySelectorAll('[data-ticket-att]').forEach((btn) => {
    btn.onclick = () => {
      const t = state.tickets.find((x) => String(x.id) === String(btn.dataset.ticketAtt));
      openQuickAttendance({
        siteLabel: t?.client || t?.siteName || '',
        hint: t ? `${t.code} · ${t.title}` : 'Ticket',
        clientId: t?.clientId,
        siteId: t?.siteId
      });
    };
  });
  document.querySelectorAll('[data-client-att]').forEach((btn) => {
    btn.onclick = () => openClientAttendanceSheet(btn.dataset.clientAtt);
  });
  document.querySelectorAll('[data-complaint-att]').forEach((btn) => {
    btn.onclick = () => {
      const c = (state.complaints || []).find((x) => String(x.id) === String(btn.dataset.complaintAtt));
      openQuickAttendance({
        siteLabel: c?.clientName || c?.customerName || '',
        hint: c ? `${c.code} · ${c.subject}` : 'Complaint',
        clientId: c?.clientId
      });
    };
  });
  document.getElementById('quoteCatSearch')?.addEventListener('input', (e) => {
    state.quoteCatQuery = e.target.value;
    render();
    const input = document.getElementById('quoteCatSearch');
    if (input) {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
  });
  document.querySelectorAll('[data-qcat]').forEach((btn) => {
    btn.onclick = () => {
      state.quoteCatFilter = btn.dataset.qcat;
      render();
    };
  });
  bindBoqHitActions();
  document.getElementById('addBlankBoqLine')?.addEventListener('click', () => {
    state.quoteLines.push({
      materialId: null,
      sku: '',
      category: state.quoteMeta.pricingMode === 'without_material' ? 'Labour' : 'Custom',
      description: '',
      specs: '',
      unit: 'Nos',
      qty: 1,
      rate: 0,
      gstPct: Number(state.quoteMeta.defaultGstPct != null ? state.quoteMeta.defaultGstPct : 18),
      hsn: '998719',
      discountPct: 0
    });
    render();
    const idx = state.quoteLines.length - 1;
    const el = document.querySelector(`[data-line-desc="${idx}"]`);
    if (el) el.focus();
  });
  document.getElementById('addQuoteRoom')?.addEventListener('click', () => {
    state.quoteRooms.push({
      roomName: '',
      pointType: 'Electrical point',
      pointCount: 1,
      ratePerPoint: 0,
      notes: ''
    });
    render();
    const idx = state.quoteRooms.length - 1;
    const el = document.querySelector(`[data-room-name="${idx}"]`);
    if (el) el.focus();
  });
  const rerenderQuoteLineFocus = (selector, idx) => {
    render();
    const el = document.querySelector(`[${selector}="${idx}"]`);
    if (el) {
      el.focus();
      if (typeof el.select === 'function') el.select();
    }
  };
  document.querySelectorAll('[data-line-qty]').forEach((input) => {
    input.onchange = () => {
      const idx = Number(input.dataset.lineQty);
      state.quoteLines[idx].qty = Number(input.value) || 1;
      rerenderQuoteLineFocus('data-line-qty', idx);
    };
  });
  document.querySelectorAll('[data-line-rate]').forEach((input) => {
    input.onchange = () => {
      const idx = Number(input.dataset.lineRate);
      state.quoteLines[idx].rate = Number(input.value) || 0;
      rerenderQuoteLineFocus('data-line-rate', idx);
    };
  });
  document.querySelectorAll('[data-line-gst]').forEach((input) => {
    input.onchange = () => {
      const idx = Number(input.dataset.lineGst);
      const n = Number(input.value) === 0 ? 0 : 18;
      state.quoteLines[idx].gstPct = n;
      rerenderQuoteLineFocus('data-line-gst', idx);
    };
  });
  document.getElementById('qm-clientSearch')?.addEventListener('input', (e) => {
    state.clientSearch = e.target.value;
    const keep = e.target.value;
    render();
    const input = document.getElementById('qm-clientSearch');
    if (input) {
      input.focus();
      input.value = keep;
      input.setSelectionRange(keep.length, keep.length);
    }
  });
  document.getElementById('qm-addClient')?.addEventListener('click', () => addClient({ selectForQuote: true }));
  document.querySelectorAll('[data-line-desc]').forEach((input) => {
    input.onchange = () => {
      state.quoteLines[Number(input.dataset.lineDesc)].description = input.value;
    };
  });
  document.querySelectorAll('[data-line-unit]').forEach((input) => {
    input.onchange = () => {
      state.quoteLines[Number(input.dataset.lineUnit)].unit = input.value || 'Nos';
    };
  });
  document.querySelectorAll('[data-room-name]').forEach((input) => {
    input.onchange = () => {
      state.quoteRooms[Number(input.dataset.roomName)].roomName = input.value;
    };
  });
  document.querySelectorAll('[data-room-type]').forEach((input) => {
    input.onchange = () => {
      state.quoteRooms[Number(input.dataset.roomType)].pointType = input.value || 'Electrical point';
    };
  });
  document.querySelectorAll('[data-room-notes]').forEach((input) => {
    input.onchange = () => {
      state.quoteRooms[Number(input.dataset.roomNotes)].notes = input.value;
    };
  });
  document.querySelectorAll('[data-room-count]').forEach((input) => {
    input.onchange = () => {
      const idx = Number(input.dataset.roomCount);
      state.quoteRooms[idx].pointCount = Number(input.value) || 0;
      rerenderQuoteLineFocus('data-room-count', idx);
    };
  });
  document.querySelectorAll('[data-room-rate]').forEach((input) => {
    input.onchange = () => {
      const idx = Number(input.dataset.roomRate);
      state.quoteRooms[idx].ratePerPoint = Number(input.value) || 0;
      rerenderQuoteLineFocus('data-room-rate', idx);
    };
  });
  document.querySelectorAll('[data-room-del]').forEach((btn) => {
    btn.onclick = () => {
      state.quoteRooms.splice(Number(btn.dataset.roomDel), 1);
      render();
    };
  });
  document.getElementById('applyGstAllBtn')?.addEventListener('click', () => {
    const gst = Number(state.quoteMeta.defaultGstPct) === 0 ? 0 : 18;
    state.quoteMeta.defaultGstPct = gst;
    state.quoteLines.forEach((l) => {
      l.gstPct = gst;
    });
    toast(`GST ${gst}% applied to all lines`);
    render();
  });
  document.querySelectorAll('[data-gst-preset]').forEach((btn) => {
    btn.onclick = () => {
      const gst = Number(btn.dataset.gstPreset) === 0 ? 0 : 18;
      state.quoteMeta.defaultGstPct = gst;
      state.quoteLines.forEach((l) => {
        l.gstPct = gst;
      });
      toast(`GST ${gst}% on all lines`);
      render();
    };
  });
  document.querySelectorAll('[data-line-hsn]').forEach((input) => {
    input.onchange = () => {
      state.quoteLines[Number(input.dataset.lineHsn)].hsn = input.value;
    };
  });
  document.querySelectorAll('[data-line-del]').forEach((btn) => {
    btn.onclick = () => {
      state.quoteLines.splice(Number(btn.dataset.lineDel), 1);
      render();
    };
  });
  document.querySelectorAll('[data-open-quote]').forEach((row) => {
    row.onclick = async () => {
      try {
        const data = await API.get(`/quotations/${row.dataset.openQuote}`);
        state.quoteDetail = data.quotation;
        state.quoteViewId = data.quotation.id;
        const idx = state.quotations.findIndex((q) => q.id === data.quotation.id);
        if (idx >= 0) state.quotations[idx] = data.quotation;
        goView('quote-detail');
      } catch (err) {
        toast(err.message);
      }
    };
  });
  document.querySelectorAll('[data-quote-status]').forEach((btn) => {
    btn.onclick = async () => {
      try {
        const data = await API.patch(`/quotations/${state.quoteViewId}`, {
          status: btn.dataset.quoteStatus,
          convert: btn.dataset.quoteStatus === 'Approved'
        });
        state.quoteDetail = data.quotation;
        await loadAll();
        const extra = data.conversion?.ticketCode ? ` · job ${data.conversion.ticketCode}` : '';
        toast(`Status → ${btn.dataset.quoteStatus}${extra}`);
        render();
      } catch (err) {
        toast(err.message);
      }
    };
  });
  document.getElementById('uploadQuoteFileBtn')?.addEventListener('click', () => openQuoteUploadSheet());
  document.getElementById('uploadQuoteFileBtn2')?.addEventListener('click', () => openQuoteUploadSheet());
  document.getElementById('uploadQuoteFileBtn3')?.addEventListener('click', () => openQuoteUploadSheet());
  document.querySelectorAll('[data-quote-file-view]').forEach((btn) => {
    btn.onclick = () => viewQuoteFile(btn.dataset.quoteFileView);
  });
  document.querySelectorAll('[data-quote-file-del]').forEach((btn) => {
    btn.onclick = async () => {
      const q = state.quoteDetail;
      if (!q?.id) return;
      if (!confirm('Delete this uploaded file?')) return;
      try {
        setBusy(true, 'Deleting…');
        await API.del(`/quotations/${q.id}/files/${btn.dataset.quoteFileDel}`);
        const fresh = await API.get(`/quotations/${q.id}`);
        state.quoteDetail = fresh.quotation;
        toast('File deleted');
        render();
      } catch (err) {
        toast(err.message);
      } finally {
        setBusy(false);
      }
    };
  });

  document.querySelectorAll('[data-assign]').forEach((btn) => {
    btn.onclick = async () => {
      const id = btn.dataset.assign;
      const partnerId = Number(document.querySelector(`[data-partner-for="${id}"]`)?.value);
      const crewRequired = Number(document.querySelector(`[data-crew-for="${id}"]`)?.value) || 1;
      const workType = document.querySelector(`[data-worktype-for="${id}"]`)?.value || 'daily_wage';
      if (!partnerId) return toast('Select a lead partner');
      try {
        await API.post(`/tickets/${id}/assign`, {
          assignedUserId: partnerId,
          crewRequired,
          workType,
          crewUserIds: [partnerId]
        });
        toast(`Assigned · ${crewRequired} people · ${workType === 'contract' ? 'contract' : 'daily wage'}`);
        await loadAll();
        render();
      } catch (err) {
        toast(err.message);
      }
    };
  });

  document.querySelectorAll('[data-open-assign]').forEach((btn) => {
    btn.onclick = () => openAssignSheet(Number(btn.dataset.openAssign));
  });
  document.querySelectorAll('[data-job-start-otp]').forEach((btn) => {
    btn.onclick = () => startJobWithOtp(Number(btn.dataset.jobStartOtp));
  });
  document.querySelectorAll('[data-partner-ops]').forEach((btn) => {
    btn.onclick = () => openPartnerOps(Number(btn.dataset.partnerOps));
  });

  document.querySelectorAll('[data-job-status]').forEach((btn) => {
    btn.onclick = async () => {
      try {
        await API.post(`/tickets/${btn.dataset.jobStatus}/status`, { status: btn.dataset.next });
        toast(`Status → ${btn.dataset.next}`);
        await loadAll();
        render();
      } catch (err) {
        if (err.data?.needsStartOtp) startJobWithOtp(Number(btn.dataset.jobStatus));
        else toast(err.message);
      }
    };
  });

  document.querySelectorAll('[data-job-complete]').forEach((btn) => {
    btn.onclick = () => completeJob(Number(btn.dataset.jobComplete));
  });
  document.getElementById('claimBtn')?.addEventListener('click', async () => {
    try {
      const data = await API.post('/attendance/claim');
      toast(`Claim ${money(data.amount)} · retained ${money(data.retained)} (20%) · once/week`);
      await loadAll();
      render();
    } catch (err) {
      toast(err.message);
    }
  });
  document.getElementById('logout2')?.addEventListener('click', logout);
  document.getElementById('flushOffline')?.addEventListener('click', async () => {
    if (!window.DKOffline) return toast('Offline helper not loaded');
    const r = await DKOffline.flush();
    toast(r.flushed ? `Synced ${r.flushed}` : 'Nothing to sync');
  });
  document.getElementById('changePassBtn')?.addEventListener('click', () => {
    openChangePasswordSheet();
  });
  document.getElementById('setPinBtn')?.addEventListener('click', () => {
    openSheet(`
      <h2>Set partner PIN</h2>
      <form id="pinForm">
        <label>New PIN (4–6 digits)<input name="pin" inputmode="numeric" pattern="\\d{4,6}" required /></label>
        <label>Confirm with password or current PIN<input name="confirm" required /></label>
        <button class="btn-primary" type="submit" style="width:100%">Save PIN</button>
      </form>`);
    document.getElementById('pinForm').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const confirm = String(fd.get('confirm') || '');
      const body = { pin: fd.get('pin') };
      if (/^\d{4,6}$/.test(confirm)) body.currentPin = confirm;
      else body.currentPassword = confirm;
      await API.post('/auth/set-pin', body);
      closeSheet();
      toast('PIN saved — use it at login');
    };
  });
  document.querySelectorAll('[data-reset-pin]').forEach((btn) => {
    btn.onclick = async () => {
      try {
        const data = await API.post(`/auth/reset-partner/${btn.dataset.resetPin}`);
        openSheet(`
          <h2>Partner access reset</h2>
          <p><strong>${esc(data.partner.name)}</strong><br/>${esc(data.partner.email)}</p>
          <p>PIN: <code style="font-size:1.4rem">${esc(data.pin)}</code></p>
          <p>Temporary password: <code>${esc(data.temporaryPassword)}</code></p>
          <p class="meta">${esc(data.note)}</p>
          <button class="btn-primary" type="button" id="copyPinCreds" style="width:100%">Copy details</button>`);
        document.getElementById('copyPinCreds').onclick = async () => {
          await navigator.clipboard.writeText(
            `${data.partner.email}\nPIN: ${data.pin}\nTemp password: ${data.temporaryPassword}`
          );
          toast('Copied');
        };
      } catch (err) {
        toast(err.message);
      }
    };
  });
  document.querySelectorAll('[data-ticket-chat]').forEach((btn) => {
    btn.onclick = () => DKField.openTicketChat(Number(btn.dataset.ticketChat));
  });
  document.getElementById('printGstQuote')?.addEventListener('click', () => {
    if (state.quoteDetail?.id) openQuoteShareSheet(state.quoteDetail.id);
  });
  document.getElementById('printGstQuote2')?.addEventListener('click', () => {
    if (state.quoteDetail?.id) openQuoteShareSheet(state.quoteDetail.id);
  });
  document.getElementById('requestQuoteRevision')?.addEventListener('click', () => {
    if (state.quoteDetail?.id) openRevisionSheet(state.quoteDetail.id);
  });
  document.getElementById('reviseQuoteBoq')?.addEventListener('click', () => {
    if (state.quoteDetail?.id) startQuoteRevision(state.quoteDetail.id);
  });
  document.querySelectorAll('[data-qfilter]').forEach((btn) => {
    btn.onclick = () => {
      state.quoteFilter = btn.dataset.qfilter;
      render();
    };
  });
  document.querySelectorAll('[data-quote-act]').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      setQuoteDecision(btn.dataset.qid, btn.dataset.quoteAct);
    };
  });
  document.querySelectorAll('[data-quote-rev]').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      if (API.user.role === 'admin' || API.user.role === 'manager') startQuoteRevision(btn.dataset.quoteRev);
      else openRevisionSheet(btn.dataset.quoteRev);
    };
  });
  document.querySelectorAll('[data-quote-share]').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      openQuoteShareSheet(btn.dataset.quoteShare);
    };
  });
  document.getElementById('dbExportSb')?.addEventListener('click', () => {
    toast('Run on server: npm run db:export-supabase');
  });
  if (state.view === 'dispatch' && window.DKField && state.dispatch) {
    setTimeout(() => {
      DKField.renderDispatchMap(state.dispatch.mapJobs, state.dispatch.hq, state.dispatch.partners);
    }, 30);
  }
  document.getElementById('dbPing')?.addEventListener('click', async () => {
    try {
      const data = await API.post('/db/ping-write');
      state.dbInfo = data.status;
      toast('Write OK — ' + data.wrote.message);
      render();
    } catch (err) {
      toast(err.message);
    }
  });
  document.getElementById('dbBackup')?.addEventListener('click', async () => {
    try {
      const data = await API.post('/db/backup');
      if (data.note) toast(data.note);
      else if (data.sizeBytes != null) toast(`Backup saved (${Math.round(data.sizeBytes / 1024)} KB)`);
      else toast('Backup OK');
      if (data.status) state.dbInfo = data.status;
      else if (data.supabase) state.dbInfo = { ...state.dbInfo, supabase: data.supabase };
      render();
    } catch (err) {
      toast(err.message);
    }
  });
  document.querySelectorAll('[data-approve]').forEach((btn) => {
    btn.onclick = async () => {
      await API.post(`/approvals/claims/${btn.dataset.approve}/decide`, { decision: 'approve' });
      toast('Approved');
      await loadAll();
      render();
    };
  });
  document.querySelectorAll('[data-reject]').forEach((btn) => {
    btn.onclick = async () => {
      await API.post(`/approvals/claims/${btn.dataset.reject}/decide`, { decision: 'reject' });
      toast('Rejected — balance restored');
      await loadAll();
      render();
    };
  });
  document.querySelectorAll('[data-pay-claim]').forEach((btn) => {
    btn.onclick = async () => {
      await API.post(`/approvals/claims/${btn.dataset.payClaim}/decide`, { decision: 'pay' });
      toast('Claim marked Paid');
      await loadAll();
      render();
    };
  });
  if (window.DKExtras) DKExtras.bind();
}

function bindQuoteMetaFields() {
  const map = [
    'clientId',
    'title',
    'contactName',
    'contactPhone',
    'contactEmail',
    'clientGstin',
    'siteAddress',
    'quoteDate',
    'validUntil',
    'placeOfSupply',
    'gstMode',
    'pricingMode',
    'drawingNotes',
    'discountPct',
    'defaultGstPct',
    'advanceMode',
    'firstPaymentPct',
    'firstPaymentAmount',
    'paymentTerms',
    'deliveryTerms',
    'warrantyTerms',
    'notes',
    'exclusions',
    'revisionNote'
  ];
  map.forEach((key) => {
    const el = document.getElementById(`qm-${key}`);
    if (!el) return;
    const evt = el.tagName === 'SELECT' || el.type === 'date' || el.type === 'number' || el.classList.contains('dmy-in') ? 'change' : 'input';
    el.addEventListener(evt, () => {
      if (key === 'clientId') {
        applyClientToMeta(el.value);
        render();
        return;
      }
      if (key === 'pricingMode') {
        state.quoteMeta.pricingMode = el.value;
        state.quoteLineSearch = '';
        render();
        return;
      }
      if (key === 'quoteDate' || key === 'validUntil') {
        const iso = parseDmyToIso(el.value);
        if (iso) {
          el.value = fmtDate(iso, { empty: '' });
          state.quoteMeta[key] = iso;
        }
        return;
      }
      state.quoteMeta[key] = el.type === 'number' ? Number(el.value) : el.value;
      if (
        key === 'discountPct' ||
        key === 'firstPaymentPct' ||
        key === 'firstPaymentAmount' ||
        key === 'advanceMode' ||
        key === 'gstMode' ||
        key === 'defaultGstPct'
      ) {
        if (key === 'advanceMode') {
          if (el.value === 'full') state.quoteMeta.firstPaymentPct = 100;
          if (el.value === 'amount' && !(Number(state.quoteMeta.firstPaymentAmount) > 0)) {
            const g = quoteMath().grand;
            const pct = Number(state.quoteMeta.firstPaymentPct) || 40;
            state.quoteMeta.firstPaymentAmount = Math.round(g * pct * 0.01 * 100) / 100;
          }
        }
        render();
        if (key === 'firstPaymentPct' || key === 'firstPaymentAmount') {
          const again = document.getElementById(`qm-${key}`);
          if (again) {
            again.focus();
            if (typeof again.select === 'function') again.select();
          }
        }
      }
    });
  });
}

function clientSelectOptions(selectedId) {
  return `<option value="">Walk-in / none</option>${state.clients
    .map((c) => `<option value="${c.id}" ${String(c.id) === String(selectedId) ? 'selected' : ''}>${esc(c.name)}${c.phone ? ' · ' + esc(c.phone) : ''}</option>`)
    .join('')}`;
}

function createTicket() {
  openSheet(`
    <h2>New ticket</h2>
    <form id="ticketForm" class="login-form">
      <label>Issue / fault<input name="title" required placeholder="e.g. Hydrant pressure drop at terrace" /></label>
      <label>Detailed description<textarea name="description" placeholder="Symptoms, location on site, safety risk, access notes"></textarea></label>
      <label>Client
        <select name="clientId" id="ticketClientId">${clientSelectOptions('')}</select>
      </label>
      <button class="btn-secondary" type="button" id="ticketNewClientBtn">+ Add new client</button>
      <div id="ticketNewClientBox" hidden class="nested-box">
        <label>Client name<input id="tnc-name" placeholder="Company / person" /></label>
        <label>Phone<input id="tnc-phone" inputmode="numeric" maxlength="10" placeholder="10-digit mobile" /></label>
        <label>City<input id="tnc-location" placeholder="City" /></label>
        <label>Address<input id="tnc-address" placeholder="Site address" /></label>
        <button class="btn-primary" type="button" id="ticketSaveNewClient">Save client &amp; select</button>
      </div>
      <label>People required on work
        <select name="crewRequired">${[1, 2, 3, 4, 5, 6].map((n) => `<option value="${n}">${n}</option>`).join('')}</select>
      </label>
      <label>Work type
        <select name="workType">
          <option value="daily_wage">Daily wage</option>
          <option value="contract">Contract</option>
        </select>
      </label>
      <label>Priority
        <select name="priority"><option>Normal</option><option>High</option><option>Critical</option></select>
      </label>
      <button class="btn-primary" type="submit" style="width:100%">Save ticket</button>
    </form>
  `);
  document.getElementById('ticketNewClientBtn').onclick = () => {
    const box = document.getElementById('ticketNewClientBox');
    box.hidden = !box.hidden;
    if (!box.hidden) document.getElementById('tnc-name')?.focus();
  };
  document.getElementById('ticketSaveNewClient').onclick = async () => {
    const name = document.getElementById('tnc-name')?.value?.trim();
    if (!name) return toast('Client name is required');
    try {
      setBusy(true, 'Saving client…');
      const data = await API.post('/clients', {
        name,
        phone: document.getElementById('tnc-phone')?.value || '',
        location: document.getElementById('tnc-location')?.value || '',
        address: document.getElementById('tnc-address')?.value || '',
        siteName: 'Main site',
        sitesCount: 1
      });
      if (data.client) {
        state.clients = [data.client, ...state.clients.filter((c) => String(c.id) !== String(data.client.id))];
        const sel = document.getElementById('ticketClientId');
        if (sel) sel.innerHTML = clientSelectOptions(data.client.id);
        document.getElementById('ticketNewClientBox').hidden = true;
        toast(`Client ${data.client.name} added`);
      }
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  };
  document.getElementById('ticketForm').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await API.post('/tickets', {
      title: fd.get('title'),
      description: fd.get('description'),
      priority: fd.get('priority'),
      clientId: fd.get('clientId') ? Number(fd.get('clientId')) : null,
      crewRequired: Number(fd.get('crewRequired')) || 1,
      workType: fd.get('workType')
    });
    closeSheet();
    toast('Ticket saved — assign from Dispatch');
    await loadAll();
    goView('dispatch');
  };
}

function openAssignSheet(ticketId) {
  const ticket = state.tickets.find((t) => t.id === ticketId);
  const partners = state.dispatch?.partners || state.people.filter((p) => p.role === 'resource');
  openSheet(`
    <h2>Assign crew</h2>
    <p class="meta">${esc(ticket?.code || '')} · people needed + daily wage / contract</p>
    <form id="assignForm">
      <label>Lead partner
        <select name="assignedUserId" required>
          <option value="">Select</option>
          ${partners.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}
        </select>
      </label>
      <label>People required
        <select name="crewRequired">${[1, 2, 3, 4, 5, 6].map((n) => `<option value="${n}">${n}</option>`).join('')}</select>
      </label>
      <label>Work type that day
        <select name="workType">
          <option value="daily_wage">Daily wage</option>
          <option value="contract">Contract</option>
        </select>
      </label>
      <label>Helpers (optional, multi-select)
        <select name="helpers" multiple size="4">
          ${partners.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}
        </select>
      </label>
      <button class="btn-primary" type="submit" style="width:100%">Assign crew</button>
    </form>
  `);
  document.getElementById('assignForm').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const lead = Number(fd.get('assignedUserId'));
    const helpers = [...e.target.helpers.selectedOptions].map((o) => Number(o.value));
    await API.post(`/tickets/${ticketId}/assign`, {
      assignedUserId: lead,
      crewRequired: Number(fd.get('crewRequired')) || 1,
      workType: fd.get('workType'),
      crewUserIds: [...new Set([lead, ...helpers])]
    });
    closeSheet();
    toast('Crew assigned');
    await loadAll();
    render();
  };
}

function openPartnerOps(partnerId) {
  const p = state.people.find((x) => x.id === partnerId);
  if (!p) return;
  openSheet(`
    <h2>${esc(p.name)}</h2>
    <p class="meta">Superadmin · engagement & payment lock</p>
    <form id="opsForm">
      <label>Engagement
        <select name="engagementType">
          <option value="daily_wage" ${p.engagementType !== 'contract' ? 'selected' : ''}>Daily wage</option>
          <option value="contract" ${p.engagementType === 'contract' ? 'selected' : ''}>Contract</option>
        </select>
      </label>
      <label>Daily wage ₹<input name="dailyWage" type="number" value="${Number(p.dailyWage) || 0}" /></label>
      <label>10-digit mobile<input name="phone" data-phone10 value="${esc(p.phone || '')}" inputmode="numeric" maxlength="10" placeholder="98XXXXXXXX" /></label>
      <label class="row" style="border:0"><span><input type="checkbox" name="paymentLocked" ${p.paymentLocked ? 'checked' : ''} /> Lock partner payments</span></label>
      <button class="btn-primary" type="submit" style="width:100%">Save</button>
    </form>
    ${
      API.user.role === 'admin'
        ? `<hr style="margin:18px 0;border:none;border-top:1px solid var(--line)" />
    <h3 style="margin:0 0 8px;font-size:1rem">Ticket sale / purchase costing</h3>
    <form id="costForm">
      <label>Ticket<select name="ticketId" required>${state.tickets
        .slice(0, 40)
        .map((t) => `<option value="${t.id}">${esc(t.code)} · ${esc(t.title)}</option>`)
        .join('')}</select></label>
      <label>Sale value<input name="saleValue" type="number" step="0.01" /></label>
      <label>Purchase value<input name="purchaseValue" type="number" step="0.01" /></label>
      <label>Labour cost<input name="labourCost" type="number" step="0.01" /></label>
      <label>Material cost<input name="materialCost" type="number" step="0.01" /></label>
      <label>Mode<select name="costMode">
        <option value="with_labour">With labour</option>
        <option value="with_material">With material</option>
        <option value="without_material">Without material</option>
      </select></label>
      <button class="btn-secondary" type="submit" style="width:100%">Save costing</button>
    </form>`
        : ''
    }
  `);
  bindPhoneInputs(document.getElementById('sheetBody') || document);
  document.getElementById('opsForm').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await API.patch(`/people/${partnerId}/ops`, {
      engagementType: fd.get('engagementType'),
      dailyWage: Number(fd.get('dailyWage')),
      phone: fd.get('phone'),
      paymentLocked: Boolean(fd.get('paymentLocked'))
    });
    toast('Partner ops saved');
    await loadAll();
    closeSheet();
    render();
  };
  document.getElementById('costForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await API.post(`/tickets/${fd.get('ticketId')}/costing`, {
      saleValue: Number(fd.get('saleValue')) || 0,
      purchaseValue: Number(fd.get('purchaseValue')) || 0,
      labourCost: Number(fd.get('labourCost')) || 0,
      materialCost: Number(fd.get('materialCost')) || 0,
      costMode: fd.get('costMode')
    });
    toast('Costing saved');
  });
}

async function startJobWithOtp(ticketId) {
  try {
    const issued = await API.post(`/tickets/${ticketId}/otp/start`);
    openSheet(`
      <h2>Work start OTP</h2>
      <p class="meta">Sent to partner ${esc(issued.targetMasked || '')}${
        issued.devCode ? ` · demo <strong>${esc(issued.devCode)}</strong>` : ''
      }</p>
      <form id="startOtpForm">
        <label>OTP<input name="code" inputmode="numeric" pattern="\\d{6}" maxlength="6" required /></label>
        <button class="btn-primary" type="submit" style="width:100%">Verify & start</button>
      </form>`);
    if (issued.devCode) toast(`Start OTP ${issued.devCode}`);
    document.getElementById('startOtpForm').onsubmit = async (e) => {
      e.preventDefault();
      await API.post(`/tickets/${ticketId}/otp/start/verify`, { code: new FormData(e.target).get('code') });
      closeSheet();
      toast('Work started');
      await loadAll();
      render();
    };
  } catch (err) {
    toast(err.message);
  }
}

async function compressEvidencePhoto(file, maxBytes = 2_400_000) {
  if (!file || file.size <= maxBytes) return file;
  if (!window.createImageBitmap) throw new Error('This photo is too large. Choose an image under 2.5 MB.');
  const bitmap = await createImageBitmap(file);
  try {
    let scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    for (let resize = 0; resize < 4; resize += 1) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d', { alpha: false });
      if (!context) throw new Error('Could not prepare the site photo.');
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.86, 0.78, 0.7, 0.62, 0.54]) {
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
        if (blob && blob.size <= maxBytes) {
          const name = String(file.name || 'site-photo').replace(/\.[^.]+$/, '') + '.jpg';
          return new File([blob], name, { type: 'image/jpeg', lastModified: Date.now() });
        }
      }
      scale *= 0.78;
    }
  } finally {
    bitmap.close?.();
  }
  throw new Error('Could not reduce this image below 2.5 MB. Choose a smaller photo.');
}

async function completeJob(ticketId) {
  const ticket = state.tickets.find((t) => t.id === ticketId) || state.dashboard?.resource?.activeJobs?.find((j) => j.id === ticketId);
  let otpHint = '';
  try {
    const issued = await API.post(`/tickets/${ticketId}/otp/complete`);
    otpHint = `Customer OTP → ${esc(issued.targetMasked || '')}${issued.devCode ? ` · demo <strong>${esc(issued.devCode)}</strong>` : ''}`;
    if (issued.devCode) toast(`Customer OTP ${issued.devCode}`);
  } catch (err) {
    toast(err.message || 'Could not send customer OTP');
    return;
  }
  openSheet(`
    <h2>Complete job</h2>
    <p class="meta">${esc(ticket?.code || '')} · ${esc(ticket?.title || '')}</p>
    <p class="meta">${otpHint}</p>
    <form id="completeForm">
      <label>Customer completion OTP<input name="otp" inputmode="numeric" pattern="\\d{6}" maxlength="6" required /></label>
      <label>Notes<textarea name="notes" placeholder="What was done on site"></textarea></label>
      <label>Work-done photo ${API.user.role === 'manager' || API.user.role === 'admin' ? '(required for sub-admin)' : ''}<input name="photo" type="file" accept="image/*" capture="environment" ${API.user.role === 'manager' ? 'required' : ''} /></label>
      <p class="meta" id="geoStatus">Capturing GPS…</p>
      <button class="btn-primary" type="submit" style="width:100%">Verify OTP & complete</button>
    </form>
  `);
  const geo = { latitude: null, longitude: null };
  const geoEl = document.getElementById('geoStatus');
  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        geo.latitude = pos.coords.latitude;
        geo.longitude = pos.coords.longitude;
        geoEl.textContent = `GPS ${geo.latitude.toFixed(5)}, ${geo.longitude.toFixed(5)}`;
      },
      () => {
        geoEl.textContent = 'GPS unavailable — completion will save without coordinates';
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  } else {
    geoEl.textContent = 'This device has no geolocation';
  }

  document.getElementById('completeForm').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const photo = fd.get('photo');
    const payload = {
      ticketId,
      notes: fd.get('notes') || 'Job completed',
      complete: true,
      capturedAt: new Date().toISOString(),
      latitude: geo.latitude,
      longitude: geo.longitude
    };
    if ((!photo || !photo.size) && API.user.role !== 'admin') {
      return toast('Upload a completion photo before closing this job.');
    }
    try {
      if (e.target.dataset.otpVerified !== '1') {
        await API.post(`/tickets/${ticketId}/otp/complete/verify`, { code: fd.get('otp') });
        e.target.dataset.otpVerified = '1';
      }
      if (photo && photo.size) {
        const uploadPhoto = await compressEvidencePhoto(photo);
        const form = new FormData();
        form.append('photo', uploadPhoto);
        form.append('ticketId', String(ticketId));
        form.append('notes', payload.notes);
        form.append('complete', 'true');
        form.append('capturedAt', payload.capturedAt);
        if (geo.latitude != null) form.append('latitude', String(geo.latitude));
        if (geo.longitude != null) form.append('longitude', String(geo.longitude));
        await API.postForm('/uploads/evidence', form);
      } else if (API.user.role === 'manager') {
        return toast('Sub-admin must upload work-done photo');
      } else {
        await API.post(`/tickets/${ticketId}/complete`, payload);
      }
      closeSheet();
      toast('Job completed · balance 50% due on order if linked');
      await loadAll();
      render();
    } catch (err) {
      toast(err.status === 0
        ? 'Could not upload completion evidence. Your job was not closed; reconnect and retry.'
        : err.message || 'Could not complete the job. Please retry.');
    }
  };
}

function bindBoqHitActions() {
  document.querySelectorAll('[data-boq-add-mat]').forEach((btn) => {
    btn.onclick = () => {
      const catList = document.querySelector('.quote-catalog .mat-list');
      const scroll = catList ? catList.scrollTop : 0;
      const mat = state.materials.find((m) => String(m.id) === btn.dataset.boqAddMat);
      const typed = btn.closest('.mat-item')?.querySelector('[data-mat-rate]');
      if (mat && typed) mat.rate = Number(typed.value) || 0;
      addMaterialToQuote(mat);
      render();
      const newList = document.querySelector('.quote-catalog .mat-list');
      if (newList) newList.scrollTop = scroll;
      const search = document.getElementById('boqLineSearch');
      if (search) search.focus();
    };
  });
  document.querySelectorAll('[data-mat-rate]').forEach((input) => {
    const save = () => saveCatalogMaterialRate(input.dataset.matRate, input.value);
    input.onkeydown = (e) => e.stopPropagation();
    input.onclick = (e) => e.stopPropagation();
    input.onchange = save;
    input.onblur = save;
  });
  document.getElementById('boqAddNewProduct')?.addEventListener('click', () => {
    openNewProductSheet(state.quoteLineSearch || state.quoteCatQuery || '');
  });
  document.querySelectorAll('form.quick-add-prod').forEach((form) => {
    form.onsubmit = (e) => {
      e.preventDefault();
      submitQuickAddProduct(form);
    };
  });
}

function applyProductRateToQuoteLines(id, rate) {
  let changed = false;
  (state.quoteLines || []).forEach((l) => {
    if (String(l.materialId) === String(id) && Number(l.rate) !== Number(rate)) {
      l.rate = Number(rate) || 0;
      changed = true;
    }
  });
  return changed;
}

async function saveCatalogMaterialRate(id, raw) {
  const n = Number(raw);
  const rate = Number.isFinite(n) && n >= 0 ? Math.round((n + Number.EPSILON) * 100) / 100 : 0;
  const mat = state.materials.find((m) => String(m.id) === String(id));
  const sameMat = mat && Number(mat.rate) === rate;
  if (mat) mat.rate = rate;
  const linesChanged = applyProductRateToQuoteLines(id, rate);
  if (sameMat && !linesChanged) return;
  if (!sameMat) {
    try {
      const data = await API.patch(`/materials/${id}`, { rate });
      if (data.material) {
        const idx = state.materials.findIndex((m) => String(m.id) === String(id));
        if (idx >= 0) state.materials[idx] = { ...state.materials[idx], ...data.material };
      }
    } catch (err) {
      toast(err.message || 'Could not save rate');
    }
  }
  if (linesChanged && (state.view === 'quote-new' || state.view === 'quote-detail')) {
    const catList = document.querySelector('.quote-catalog .mat-list');
    const scroll = catList ? catList.scrollTop : 0;
    render();
    const newList = document.querySelector('.quote-catalog .mat-list');
    if (newList) newList.scrollTop = scroll;
  }
}

function openNewProductSheet(presetName) {
  openSheet(`
    <h2>Add new product</h2>
    <p class="meta">Name and rate only — saved to the product list and this BOQ</p>
    <form id="newProductForm" class="login-form">
      <label>Name<input name="name" required value="${esc(presetName || '')}" /></label>
      <label>Rate ₹<input name="rate" type="number" min="0" step="0.01" value="" required placeholder="0" /></label>
      <button class="btn-primary" type="submit" style="width:100%">Add to list &amp; BOQ</button>
    </form>
  `);
  document.getElementById('newProductForm').onsubmit = async (e) => {
    e.preventDefault();
    closeSheet();
    submitQuickAddProduct(e.target);
  };
}

function clientCardText(c) {
  return [
    c.name,
    c.contactPerson ? `Contact: ${c.contactPerson}` : '',
    c.phone ? `Phone: ${c.phone}` : '',
    c.email ? `Email: ${c.email}` : '',
    c.gstin ? `GSTIN: ${c.gstin}` : '',
    c.address || c.location ? `Address: ${c.address || c.location}` : ''
  ]
    .filter(Boolean)
    .join('\n');
}

function findClient(id) {
  return (state.clients || []).find((c) => String(c.id) === String(id));
}

async function copyClientCard(id) {
  const c = findClient(id);
  if (!c) return;
  try {
    await navigator.clipboard.writeText(clientCardText(c));
    toast('Client details copied');
  } catch {
    toast('Could not copy');
  }
}

async function shareClientCard(id) {
  const c = findClient(id);
  if (!c) return;
  const text = clientCardText(c);
  try {
    if (navigator.share) {
      await navigator.share({ title: c.name, text });
      return;
    }
  } catch {
    /* fall through */
  }
  const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
  window.open(url, '_blank', 'noopener');
}

function xmlEsc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function exportClientsExcel() {
  const headers = ['Name', 'ContactPerson', 'Phone', 'Email', 'GSTIN', 'City', 'Address', 'BillingMode', 'AMC'];
  const rows = (state.clients || []).map((c) => [
    c.name,
    c.contactPerson || '',
    c.phone || '',
    c.email || '',
    c.gstin || '',
    c.location || '',
    c.address || '',
    c.billingMode || 'standard',
    c.amcStatus || ''
  ]);
  const cell = (v) => `<Cell><Data ss:Type="String">${xmlEsc(v)}</Data></Cell>`;
  const xml = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
<Worksheet ss:Name="Clients"><Table>
<Row>${headers.map(cell).join('')}</Row>
${rows.map((r) => `<Row>${r.map(cell).join('')}</Row>`).join('\n')}
</Table></Worksheet></Workbook>`;
  const blob = new Blob([xml], { type: 'application/vnd.ms-excel' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `DeepKamal-clients-${new Date().toISOString().slice(0, 10)}.xls`;
  a.click();
  URL.revokeObjectURL(a.href);
  toast('Excel downloaded');
}

function parseCsvText(text) {
  const lines = String(text || '').replace(/^\ufeff/, '').split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return [];
  const split = (line) => {
    const out = [];
    let cur = '';
    let q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (q && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = !q;
      } else if ((ch === ',' || ch === '\t') && !q) {
        out.push(cur);
        cur = '';
      } else cur += ch;
    }
    out.push(cur);
    return out;
  };
  const headers = split(lines[0]).map((h) => h.trim());
  return lines.slice(1).map((line) => {
    const cells = split(line);
    const row = {};
    headers.forEach((h, i) => {
      row[h] = cells[i] || '';
    });
    return row;
  });
}

async function ensureXlsxLib() {
  if (window.XLSX) return window.XLSX;
  await new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
    s.onload = resolve;
    s.onerror = () => reject(new Error('Could not load Excel reader'));
    document.head.appendChild(s);
  });
  return window.XLSX;
}

async function importClientsFile(file) {
  try {
    setBusy(true, 'Reading Excel…');
    const name = String(file.name || '').toLowerCase();
    let rows = [];
    if (name.endsWith('.csv') || name.endsWith('.txt')) {
      rows = parseCsvText(await file.text());
    } else if (name.endsWith('.xls') && !name.endsWith('.xlsx')) {
      const text = await file.text();
      if (text.includes('<Workbook') || text.includes('<Table')) {
        const parser = new DOMParser();
        const doc = parser.parseFromString(text, 'text/xml');
        const tableRows = [...doc.getElementsByTagName('Row')];
        if (!tableRows.length) throw new Error('No rows in Excel file');
        const cellText = (row) =>
          [...row.getElementsByTagName('Cell')].map((c) => (c.textContent || '').trim());
        const headers = cellText(tableRows[0]);
        rows = tableRows.slice(1).map((r) => {
          const cells = cellText(r);
          const o = {};
          headers.forEach((h, i) => {
            o[h] = cells[i] || '';
          });
          return o;
        });
      } else {
        const XLSX = await ensureXlsxLib();
        const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
        rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]] || {}, { defval: '' });
      }
    } else {
      const XLSX = await ensureXlsxLib();
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]] || {}, { defval: '' });
    }
    if (!rows.length) return toast('No data rows found');
    const data = await API.post('/clients/import', { rows });
    toast(`Imported ${data.created} new, updated ${data.updated}`);
    await loadAll();
    render();
  } catch (err) {
    toast(err.message || 'Import failed');
  } finally {
    setBusy(false);
  }
}

async function setPartnerAttendanceHidden(userId, hidden) {
  try {
    await API.post('/attendance/visibility', { userId: Number(userId), hidden: Boolean(hidden) });
    toast(hidden ? 'Partner hidden from attendance' : 'Partner unhidden');
    await loadAttendanceData();
    render();
  } catch (err) {
    toast(err.message);
  }
}

function formFields(form) {
  return [...form.querySelectorAll('input, select, textarea, button[type="submit"]')].filter(
    (el) => !el.disabled && el.type !== 'hidden' && el.offsetParent !== null
  );
}

function advanceFormEnter(e) {
  const form = e.target.closest('form');
  if (!form) return false;
  if (e.target.tagName === 'TEXTAREA') return false;
  if (e.target.type === 'submit' || e.target.tagName === 'BUTTON') return false;
  e.preventDefault();
  const fields = formFields(form);
  const i = fields.indexOf(e.target);
  const next = fields[i + 1];
  if (next) {
    if (next.tagName === 'BUTTON' || next.type === 'submit') next.click();
    else next.focus();
    return true;
  }
  form.requestSubmit?.() || form.querySelector('[type="submit"]')?.click();
  return true;
}

function handleAppEscape() {
  const popup = document.getElementById('opsPopup');
  if (popup && !popup.hidden) {
    dismissOpsPopup();
    return;
  }
  const sheet = document.getElementById('sheet');
  if (sheet && !sheet.hidden) {
    const nested = document.getElementById('ticketNewClientBox');
    if (nested && !nested.hidden) {
      nested.hidden = true;
      return;
    }
    closeSheet();
    return;
  }
  if (state.quoteLineSearch) {
    state.quoteLineSearch = '';
    const box = document.getElementById('boqHitsBox');
    const input = document.getElementById('boqLineSearch');
    if (input) input.value = '';
    if (box) box.innerHTML = '';
    return;
  }
  if (state.clientListQuery && state.view === 'clients') {
    state.clientListQuery = '';
    render();
    return;
  }
  goBack();
}

function handleAppEnter(e) {
  if (e.target.tagName === 'TEXTAREA') return;
  const boq = document.getElementById('boqLineSearch');
  if (e.target === boq) {
    e.preventDefault();
    const hits = boqSearchHits();
    if (hits.length) {
      const idx = Math.max(0, Math.min(state.quoteHitIndex || 0, hits.length - 1));
      const mat = hits[idx];
      const typed = document.querySelector('.boq-search-hits .hit-on [data-mat-rate]');
      if (mat && typed) mat.rate = Number(typed.value) || 0;
      addMaterialToQuote(mat);
      render();
      document.getElementById('boqLineSearch')?.focus();
      return;
    }
    if (String(state.quoteLineSearch || '').trim()) {
      openNewProductSheet(state.quoteLineSearch);
    }
    return;
  }
  if (e.target.id === 'quoteCatSearch') {
    e.preventDefault();
    const q = String(state.quoteCatQuery || '').trim().toLowerCase();
    const catActive = state.quoteCatFilter || 'all';
    const item = state.materials.find(
      (x) =>
        (catActive === 'all' || x.category === catActive) &&
        (!q ||
          String(x.name || '').toLowerCase().includes(q) ||
          String(x.sku || '').toLowerCase().includes(q))
    );
    if (item) {
      addMaterialToQuote(item);
      render();
      return;
    }
    if (q) openNewProductSheet(state.quoteCatQuery);
    return;
  }
  if (e.target.closest('#sheet') && e.target.closest('form')) {
    advanceFormEnter(e);
    return;
  }
  const scope = e.target.closest('.quote-cart') || e.target.closest('#screen .panel');
  if (scope && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) {
    const formLike = scope;
    const fields = [...formLike.querySelectorAll('input, select, textarea, button.btn-primary')].filter(
      (el) => !el.disabled && el.type !== 'hidden' && el.offsetParent !== null
    );
    const i = fields.indexOf(e.target);
    const next = fields[i + 1];
    if (next) {
      e.preventDefault();
      next.focus();
    }
  }
}

if (!window.__dkKeysBound) {
  window.__dkKeysBound = true;
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!document.body.classList.contains('in-app')) return;
      e.preventDefault();
      handleAppEscape();
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const boq = document.getElementById('boqLineSearch');
      if (e.target === boq) {
        const hits = boqSearchHits();
        if (!hits.length) return;
        e.preventDefault();
        const dir = e.key === 'ArrowDown' ? 1 : -1;
        state.quoteHitIndex = Math.max(0, Math.min(hits.length - 1, (state.quoteHitIndex || 0) + dir));
        const box = document.getElementById('boqHitsBox');
        if (box) box.innerHTML = boqHitsHtml();
        bindBoqHitActions();
      }
      return;
    }
    if (e.key === 'Enter' && !e.isComposing) {
      if (!document.body.classList.contains('in-app')) return;
      handleAppEnter(e);
    }
  });
}

function addClient({ selectForQuote = false } = {}) {
  openSheet(`
    <h2>Add client</h2>
    <form id="clientForm">
      <label>Company / client name<input name="name" required /></label>
      <label>Contact person<input name="contactPerson" /></label>
      <label>Phone<input name="phone" placeholder="10-digit mobile" /></label>
      <label>Email<input name="email" type="email" /></label>
      <label>GSTIN<input name="gstin" placeholder="22AAAAA0000A1Z5" /></label>
      <label>City / place of supply<input name="location" required placeholder="City" /></label>
      <label>Full address<textarea name="address" placeholder="Site / billing address"></textarea></label>
      <label>Site name<input name="siteName" placeholder="Main site" /></label>
      <button class="btn-primary" type="submit" style="width:100%">Save client</button>
    </form>
  `);
  document.getElementById('clientForm').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const data = await API.post('/clients', {
      name: fd.get('name'),
      location: fd.get('location'),
      address: fd.get('address'),
      phone: fd.get('phone'),
      email: fd.get('email'),
      gstin: fd.get('gstin'),
      contactPerson: fd.get('contactPerson'),
      siteName: fd.get('siteName') || 'Main site',
      sitesCount: 1
    });
    closeSheet();
    toast('Client saved');
    if (data?.client) {
      state.clients = [data.client, ...state.clients.filter((c) => String(c.id) !== String(data.client.id))];
      if (selectForQuote && state.view === 'quote-new') applyClientToMeta(data.client.id);
    } else {
      await loadAll();
      if (selectForQuote && state.view === 'quote-new' && state.clients[0]) {
        applyClientToMeta(state.clients[0].id);
      }
    }
    render();
  };
}

function addService() {
  openSheet(`
    <h2>Add service</h2>
    <form id="svcForm">
      <label>Name<input name="name" required /></label>
      <label>Description<textarea name="description"></textarea></label>
      <label>Price (INR)<input name="price" type="number" required /></label>
      <button class="btn-primary" type="submit" style="width:100%">Publish</button>
    </form>
  `);
  document.getElementById('svcForm').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await API.post('/services', {
      name: fd.get('name'),
      description: fd.get('description'),
      price: Number(fd.get('price'))
    });
    closeSheet();
    toast('Service published');
    await loadAll();
    render();
  };
}

function openManagerSheet(person) {
  const p = person || {};
  openSheet(`
    <h2>${p.id ? 'Edit manager' : 'Add manager'}</h2>
    <p class="meta">Managers sign in at /manager with mobile + password.</p>
    <form id="managerForm">
      <label>Name<input name="name" required value="${esc(p.name || '')}" /></label>
      <label>Mobile (10 digits)<input name="phone" required inputmode="numeric" value="${esc(p.phone || '')}" /></label>
      <label>Password${p.id ? ' (leave blank to keep)' : ''}<input name="password" ${p.id ? '' : 'required'} type="password" autocomplete="new-password" /></label>
      <button class="btn-primary" type="submit" style="width:100%">${p.id ? 'Save manager' : 'Create manager'}</button>
    </form>`);
  document.getElementById('managerForm').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const body = {
      name: fd.get('name'),
      phone: fd.get('phone'),
      role: 'manager'
    };
    const password = String(fd.get('password') || '');
    if (password) body.password = password;
    try {
      if (p.id) await API.patch(`/people/${p.id}`, body);
      else {
        if (!password) return toast('Password is required');
        await API.post('/people', body);
      }
      closeSheet();
      toast(p.id ? 'Manager updated' : 'Manager added');
      const list = await API.get('/people');
      state.people = list.people || [];
      render();
    } catch (err) {
      toast(err.message);
    }
  };
}

async function savePartnerPay(id) {
  const wageEl = document.querySelector(`[data-salary-id="${id}"]`);
  const taEl = document.querySelector(`[data-ta-id="${id}"]`);
  const deptEl = document.querySelector(`[data-dept-id="${id}"]`);
  const monthEl = document.getElementById('payMonth');
  const month = (monthEl && monthEl.value) || state.payMonth || localYmd().slice(0, 7);
  state.payMonth = month;
  try {
    const data = await API.patch(`/people/${id}/payroll`, {
      dailyWage: wageEl ? Number(wageEl.value) : undefined,
      taRate: taEl ? Number(taEl.value) : undefined,
      department: deptEl ? deptEl.value : undefined,
      month
    });
    if (data.person) {
      const i = state.people.findIndex((p) => String(p.id) === String(id));
      if (i >= 0) state.people[i] = { ...state.people[i], ...data.person };
    }
    toast(`Salary / TA saved for ${fmtMonth(month)}`);
    const list = await API.get(`/people?month=${encodeURIComponent(month)}`);
    if (list.people) state.people = list.people;
    render();
  } catch (err) {
    toast(err.message);
  }
}

async function openKycSheet(userId) {
  const p = (state.people || []).find((x) => String(x.id) === String(userId)) || { id: userId, name: 'Partner' };
  let docs = [];
  try {
    const data = await API.get(`/people/${userId}/documents`);
    docs = data.documents || [];
  } catch (err) {
    toast(err.message);
  }
  const kinds = [
    ['photo', 'Photo'],
    ['aadhaar', 'Aadhaar'],
    ['pan', 'PAN'],
    ['bank', 'Bank / passbook'],
    ['other', 'Other']
  ];
  openSheet(`
    <h2>KYC / documents</h2>
    <p class="meta">${esc(p.name)} · ${esc(p.department || p.team || '')} · ${badge(p.kyc?.status || '—')}</p>
    <div class="list">${
      docs.length
        ? docs
            .map(
              (d) => `<div class="row"><div><strong>${esc(d.kind)}</strong><small>${esc(d.fileName || '')} · ${esc(fmtDateTime(d.createdAt))}</small></div>
              <span class="job-actions">
                <button type="button" class="btn-secondary" data-kyc-view="${d.id}">View</button>
                ${API.user.role !== 'resource' ? `<button type="button" class="btn-secondary" data-kyc-del="${d.id}">Delete</button>` : ''}
              </span></div>`
            )
            .join('')
        : '<div class="empty"><h3>No documents yet</h3></div>'
    }</div>
    <form id="kycUploadForm" class="login-form" style="margin-top:14px">
      <label>Document type
        <select name="kind">${kinds.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>
      </label>
      <label>File (image or PDF)<input name="file" type="file" accept="image/*,application/pdf" required /></label>
      ${
        API.user.role !== 'resource'
          ? `<label>KYC status
        <select name="status">
          <option value="Submitted">Submitted</option>
          <option value="Verified">Verified</option>
          <option value="Action required">Action required</option>
        </select>
      </label>`
          : ''
      }
      <button class="btn-primary" type="submit" style="width:100%">Upload</button>
    </form>
  `);
  document.querySelectorAll('[data-kyc-view]').forEach((btn) => {
    btn.onclick = async () => {
      try {
        const data = await API.get(`/people/document/${btn.dataset.kycView}`);
        const doc = data.document;
        if (!doc?.data) return toast('No file data');
        openFileViewer({
          title: doc.kind || doc.fileName,
          meta: doc.fileName || '',
          data: doc.data,
          mime: doc.mime,
          fileName: doc.fileName || `${doc.kind || 'document'}.jpg`
        });
      } catch (err) {
        toast(err.message);
      }
    };
  });
  document.querySelectorAll('[data-kyc-del]').forEach((btn) => {
    btn.onclick = async () => {
      if (!confirm('Delete this document?')) return;
      await API.del(`/people/${userId}/documents/${btn.dataset.kycDel}`);
      toast('Deleted');
      openKycSheet(userId);
    };
  });
  document.getElementById('kycUploadForm').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const file = fd.get('file');
    if (!file || !file.size) return toast('Choose a file');
    try {
      setBusy(true, 'Uploading…');
      let dataUrl;
      if (String(file.type).startsWith('image/')) {
        dataUrl = await compressImageFile(file, 1400, 0.72);
      } else {
        dataUrl = await new Promise((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(r.result);
          r.onerror = reject;
          r.readAsDataURL(file);
        });
      }
      await API.post(`/people/${userId}/documents`, {
        kind: fd.get('kind'),
        fileName: file.name,
        mime: file.type,
        data: dataUrl,
        status: fd.get('status') || undefined
      });
      toast('Document uploaded');
      const list = await API.get('/people');
      state.people = list.people || state.people;
      openKycSheet(userId);
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  };
}

function openClientAttendanceSheet(clientId) {
  const c = findClient(clientId);
  if (!c) return;
  const visits = c.visits || [];
  const people = c.peopleOnSite || [];
  openSheet(`
    <h2>${esc(c.name)}</h2>
    <p class="meta"><strong>Total attendance ${esc(fmtHajiri(c.totalHajiri || 0))} hajiri</strong> · ${c.visitCount || 0} visits · ${people.length} people${people.length ? ` · ${esc(people.join(', '))}` : ''}</p>
    <div class="list">${(c.peopleTotals || [])
      .map(
        (p) =>
          `<div class="row"><div><strong>${esc(p.name)}</strong><small>Total ${esc(fmtHajiri(p.hajiri))} hajiri · ${p.visits} day${p.visits === 1 ? '' : 's'}</small></div></div>`
      )
      .join('')}</div>
    <div class="list">${
      visits.length
        ? visits
            .map(
              (v) =>
                `<div class="row"><div><strong>${esc(v.name)}</strong><small>${esc(fmtDate(v.date))}${v.hajiri ? ` · ${esc(fmtHajiri(v.hajiri))} hajiri` : ''}${v.department ? ` · ${esc(v.department)}` : ''}${v.workDone ? ` · ${esc(v.workDone)}` : ''}</small></div>${badge(v.status)}</div>`
            )
            .join('')
        : '<div class="empty"><h3>No visits yet</h3><p>When attendance is marked with this client as site / party, people show here.</p></div>'
    }</div>
    ${API.user.role === 'admin' ? `<button class="btn-primary" type="button" id="markClientAtt" style="width:100%;margin-top:12px">Mark who went</button>` : ''}
  `);
  document.getElementById('markClientAtt')?.addEventListener('click', () => {
    openQuickAttendance({
      siteLabel: `${c.name}${c.location ? ' · ' + c.location : ''}`,
      hint: c.name,
      clientId: c.id,
      siteId: c.sites && c.sites[0] ? c.sites[0].id : undefined
    });
  });
}

async function openQuickAttendance({ siteLabel, hint, clientId, siteId } = {}) {
  if (API.user.role !== 'admin') return toast('Only owner can mark attendance');
  if (!state.attendance?.length) {
    try {
      await loadAttendanceData();
    } catch (err) {
      return toast(err.message);
    }
  }
  const visible = (state.attendance || []).filter((a) => !a.hiddenInAttendance);
  const day = state.attendanceDate || localYmd();
  openSheet(`
    <h2>Mark attendance</h2>
    <p class="meta">${esc(hint || '')} · TA is 1 per partner per day</p>
    <form id="quickAttForm" class="login-form">
      <label>Date<input name="date" class="dmy-in" type="text" inputmode="numeric" placeholder="DD-MM-YY" maxlength="10" autocomplete="off" value="${esc(fmtDate(day, { empty: '' }))}" /></label>
      <label>Status
        <select name="status">
          <option value="Present">Present</option>
          <option value="Half day">Half day</option>
          <option value="Absent">Absent</option>
        </select>
      </label>
      <label>Hajari units (any decimal · split if several ticked)<input name="hajiri" type="number" min="0" step="any" value="1" /></label>
      <label>Site / party<input name="siteLabel" value="${esc(siteLabel || '')}" /></label>
      <label class="row" style="border:0"><span><input type="checkbox" name="taFlag" checked /> Travelling allowance (once per day)</span></label>
      <div class="chips">${visible
        .map(
          (a) =>
            `<label class="chip"><input type="checkbox" name="uids" value="${a.id}" /> ${esc(a.name)}</label>`
        )
        .join('')}</div>
      <button class="btn-primary" type="submit" style="width:100%">Save attendance</button>
    </form>
  `);
  document.getElementById('quickAttForm').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const ids = [...e.target.querySelectorAll('input[name="uids"]:checked')].map((el) => Number(el.value));
    if (!ids.length) return toast('Select at least one partner');
    const status = fd.get('status');
    const date = parseDmyToIso(fd.get('date')) || fd.get('date');
    const total = parseHajiri(fd.get('hajiri'));
    const units = total != null && total > 0 ? total : status === 'Half day' ? 0.5 : 1;
    const ta = Boolean(fd.get('taFlag'));
    const site = fd.get('siteLabel') || '';
    try {
      setBusy(true, 'Saving…');
      if (status === 'Present' && ids.length > 1) {
        await API.post('/attendance/distribute', {
          date,
          totalHajiri: units,
          userIds: ids,
          taFlag: ta,
          siteLabel: site,
          clientId: clientId || undefined,
          siteId: siteId || undefined
        });
      } else {
        for (const id of ids) {
          await API.post('/attendance', {
            userId: id,
            status,
            date,
            hajiri: status === 'Absent' ? 0 : units,
            siteLabel: site,
            taFlag: status === 'Absent' ? false : ta,
            clientId: clientId || undefined,
            siteId: siteId || undefined
          });
        }
      }
      closeSheet();
      toast(`Attendance saved for ${ids.length}`);
      await loadAttendanceData();
      if (state.view === 'clients') {
        try {
          const d = await API.get('/clients');
          state.clients = d.clients || state.clients;
        } catch (_) {}
      }
      render();
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  };
}

async function distributeHajiri() {
  const ids = [...document.querySelectorAll('[data-split-id]:checked')].map((el) => Number(el.dataset.splitId));
  const total = parseHajiri(document.getElementById('splitTotal')?.value);
  if (!ids.length) return toast('Tick the partners who did the work');
  if (!(total > 0)) return toast('Enter total hajari / work-days');
  try {
    const data = await API.post('/attendance/distribute', {
      date: state.attendanceDate,
      totalHajiri: total,
      userIds: ids,
      taFlag: document.getElementById('splitTa')?.value !== '0',
      siteLabel: document.getElementById('splitSite')?.value || ''
    });
    toast(`Split ${data.totalHajiri} hajari across ${data.partners}`);
    await loadAttendanceData();
    render();
  } catch (err) {
    toast(err.message);
  }
}

async function togglePartnerTa(userId) {
  const a = state.attendance.find((x) => String(x.id) === String(userId));
  if (!a) return;
  const on = !(a.dayDetail && a.dayDetail.taFlag);
  const status = a.today && a.today !== 'Absent' ? a.today : 'Present';
  await markOneAttendance(userId, status, {
      hajiri: parseHajiri(a.dayDetail?.hajiri) > 0 ? parseHajiri(a.dayDetail.hajiri) : 1,
    taFlag: on
  });
}

async function markTaAllPresent() {
  const marked = (state.attendance || []).filter((a) => !a.hiddenInAttendance && (a.today === 'Present' || a.today === 'Half day'));
  for (const a of marked) {
    await API.post('/attendance', {
      userId: a.id,
      status: a.today,
      date: state.attendanceDate,
      hajiri: parseHajiri(a.dayDetail?.hajiri) > 0 ? parseHajiri(a.dayDetail.hajiri) : undefined,
      taFlag: true
    });
  }
  toast(`TA on for ${marked.length}`);
  await loadAttendanceData();
  render();
}

function opsAlertSnapshot() {
  const tickets = (state.tickets || []).filter((t) => t.status === 'Unassigned' || t.status === 'Assigned');
  const complaints = (state.complaints || []).filter((c) => c.status === 'Open' || c.status === 'In progress');
  return {
    tickets: tickets.length,
    complaints: complaints.length,
    ticketCodes: tickets.slice(0, 5).map((t) => t.code).join(', '),
    complaintCodes: complaints.slice(0, 5).map((c) => c.code).join(', ')
  };
}

function maybeShowOpsPopup(force) {
  if (!['admin', 'manager'].includes(API.user?.role)) return;
  const snap = opsAlertSnapshot();
  if (!snap.tickets && !snap.complaints) return;
  const key = `dk-ops-alert:${snap.tickets}:${snap.complaints}`;
  if (!force && sessionStorage.getItem(key) === '1') return;
  const el = document.getElementById('opsPopup');
  const body = document.getElementById('opsPopupBody');
  if (!el || !body) return;
  body.innerHTML = `
    <p>${snap.tickets ? `<strong>${snap.tickets}</strong> open / unassigned tickets${snap.ticketCodes ? ` · ${esc(snap.ticketCodes)}` : ''}` : 'No pending tickets.'}</p>
    <p>${snap.complaints ? `<strong>${snap.complaints}</strong> open complaints${snap.complaintCodes ? ` · ${esc(snap.complaintCodes)}` : ''}` : 'No open complaints.'}</p>`;
  el.hidden = false;
  el.dataset.key = key;
}

function dismissOpsPopup() {
  const el = document.getElementById('opsPopup');
  if (!el) return;
  if (el.dataset.key) sessionStorage.setItem(el.dataset.key, '1');
  el.hidden = true;
}

async function loadAttendanceData() {
  const month = state.attendanceMonth || localYmd().slice(0, 7);
  let date = state.attendanceDate || localYmd();
  if (!String(date).startsWith(month)) {
    const d = Number(String(date).slice(8, 10)) || 1;
    const last = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
    date = `${month}-${String(Math.min(d, last)).padStart(2, '0')}`;
    state.attendanceDate = date;
  }
  const q = new URLSearchParams({
    month,
    date
  });
  const d = await API.get(`/attendance?${q}`);
  state.attendance = d.attendance || [];
  state.payrollTotal = d.payrollTotal || 0;
  state.attendanceDateColumns = d.dateColumns || [];
  state.attendanceMonth = d.month || state.attendanceMonth;
  state.attendanceDate = d.date || state.attendanceDate;
  return d;
}

async function markOneAttendance(userId, status, extra = {}) {
  try {
    const rowType = (state.attendanceRowType || {})[Number(userId)];
    const workType = rowType || document.getElementById('dayWorkType')?.value || 'daily_wage';
    const date = state.attendanceDate || localYmd();
    await API.post('/attendance', {
      userId: Number(userId) || API.user.id,
      status,
      workType,
      date,
      ...extra
    });
    toast(`${esc(date)} · ${status}`);
    await loadAttendanceData();
    render();
  } catch (err) {
    toast(err.message || 'Could not save attendance');
  }
}

async function applyDayTypeToAll() {
  try {
    const workType = document.getElementById('dayWorkType')?.value || 'daily_wage';
    const date = state.attendanceDate || localYmd();
    state.attendanceAllType = workType;
    state.attendanceRowType = {};
    const marked = state.attendance.filter((a) => a.dayDetail);
    for (const a of marked) {
      await API.post('/attendance', {
        userId: a.id,
        status: a.today,
        workType,
        date,
        hajiri: parseHajiri(a.dayDetail.hajiri) > 0 ? parseHajiri(a.dayDetail.hajiri) : undefined
      });
    }
    toast(`${workType === 'contract' ? 'Contract' : 'Daily wage'} applied to ${marked.length} on ${fmtDate(date)}`);
    await loadAttendanceData();
    render();
  } catch (err) {
    toast(err.message || 'Could not apply day type');
  }
}

async function markAttendanceAll(status = 'Present') {
  try {
    const workType = document.getElementById('dayWorkType')?.value || 'daily_wage';
    const date = state.attendanceDate || localYmd();
    const data = await API.post('/attendance', { markAll: true, status, workType, date });
    toast(`Marked ${data.marked} on ${fmtDate(date)} · ${status}`);
    await loadAttendanceData();
    render();
  } catch (err) {
    toast(err.message);
  }
}

function openAttendanceDetail(userId) {
  if (API.user.role !== 'admin') return toast('Only owner can edit attendance');
  const a = state.attendance.find((x) => String(x.id) === String(userId));
  if (!a) return;
  const d = a.dayDetail || {};
  const date = state.attendanceDate || localYmd();
  const month = state.attendanceMonth || date.slice(0, 7);
  openSheet(`
    <h2>Hajari detail</h2>
    <p class="meta">${esc(a.name)} · ${esc(fmtDate(date))}</p>
    <form id="attDetailForm" class="login-form">
      <label>Status
        <select name="status">
          <option value="Present" ${a.today === 'Present' ? 'selected' : ''}>Present</option>
          <option value="Half day" ${a.today === 'Half day' ? 'selected' : ''}>Half day</option>
          <option value="Absent" ${a.today === 'Absent' ? 'selected' : ''}>Absent</option>
        </select>
      </label>
      <label>Hajari units (2.1, 0.5, 3.33…)<input name="hajiri" type="number" min="0" step="any" value="${d.hajiri > 0 ? fmtHajiri(d.hajiri) : a.today === 'Present' ? 1 : a.today === 'Half day' ? 0.5 : 0}" /></label>
      <label>Site / party<input name="siteLabel" value="${esc(d.siteLabel || '')}" placeholder="e.g. Kandivali · RCL" /></label>
      <label>People with them<input name="crewCount" type="number" min="0" step="1" value="${d.crewCount || 1}" /></label>
      <label>Work doing<textarea name="workDone" rows="2" placeholder="Slab piping, box fitting…">${esc(d.workDone || '')}</textarea></label>
      <label>Advance ₹ (this date)<input name="advanceAmount" type="number" min="0" step="0.01" value="${d.advanceAmount || 0}" /></label>
      <label>Daily wage for ${esc(fmtMonth(month))}<input name="dailyWage" type="number" min="0" step="1" value="${Number(a.rate) || 0}" /></label>
      <label class="row" style="border:0"><span><input type="checkbox" name="taFlag" ${d.taFlag ? 'checked' : ''} /> Travelling allowance (1 per day, not × hajari)</span></label>
      <p class="muted">Wage change applies to ${esc(fmtMonth(month))} only. Use Pay on the month register for settlement (not advance).</p>
      <button class="btn-primary" type="submit" style="width:100%">Save</button>
    </form>
  `);
  document.getElementById('attDetailForm').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const nextWage = Number(fd.get('dailyWage'));
    closeSheet();
    if (Number.isFinite(nextWage) && nextWage !== Number(a.rate)) {
      try {
        await API.post('/attendance/wage-rate', { userId: a.id, month, dailyWage: nextWage, taRate: a.taRate });
      } catch (err) {
        toast(err.message);
      }
    }
    await markOneAttendance(a.id, fd.get('status'), {
      hajiri: parseHajiri(fd.get('hajiri')),
      siteLabel: fd.get('siteLabel'),
      crewCount: fd.get('crewCount'),
      workDone: fd.get('workDone'),
      advanceAmount: fd.get('advanceAmount'),
      taFlag: Boolean(fd.get('taFlag'))
    });
  };
}

function openWagePaymentSheet(userId) {
  if (!['admin', 'manager'].includes(API.user.role)) return toast('Only owner can record wage payment');
  const a = state.attendance.find((x) => String(x.id) === String(userId));
  if (!a) return;
  const date = state.attendanceDate || localYmd();
  const monthPays = (a.payments || []).filter((p) => Number(p.amount) > 0);
  openSheet(`
    <h2>Payment done</h2>
    <p class="meta">${esc(a.name)} · wage settlement (not advance) · due ${money(a.due != null ? a.due : a.netPay)}</p>
    <div class="list">${
      monthPays.length
        ? monthPays
            .map(
              (p) =>
                `<div class="row"><div><strong>${esc(fmtDate(p.date))} · ${money(p.amount)}</strong><small>${esc(p.details || 'Payment')}</small></div>
                ${API.user.role === 'admin' ? `<button type="button" class="btn-secondary" data-del-pay="${p.id}">Remove</button>` : ''}</div>`
            )
            .join('')
        : '<div class="empty"><h3>No payments this month yet</h3></div>'
    }</div>
    <form id="wagePayForm" class="login-form" style="margin-top:14px">
      <label>Payment date<input name="date" type="text" class="dmy-in" inputmode="numeric" placeholder="DD-MM-YY" maxlength="10" value="${esc(fmtDate(date, { empty: '' }))}" /></label>
      <label>Amount ₹<input name="amount" type="number" min="0.01" step="0.01" required /></label>
      <label>Details<textarea name="details" rows="2" placeholder="Cash / UPI / bank ref, reason…"></textarea></label>
      <button class="btn-primary" type="submit" style="width:100%">Save payment done</button>
    </form>
  `);
  document.querySelectorAll('[data-del-pay]').forEach((btn) => {
    btn.onclick = async () => {
      try {
        await API.del(`/attendance/payment/${btn.dataset.delPay}`);
        toast('Payment removed');
        closeSheet();
        await loadAttendanceData();
        render();
      } catch (err) {
        toast(err.message);
      }
    };
  });
  document.getElementById('wagePayForm').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const iso = parseDmyToIso(fd.get('date')) || date;
    try {
      await API.post('/attendance/payment', {
        userId: a.id,
        date: iso,
        amount: Number(fd.get('amount')),
        details: fd.get('details') || ''
      });
      closeSheet();
      toast('Payment recorded');
      await loadAttendanceData();
      render();
    } catch (err) {
      toast(err.message);
    }
  };
}

async function setQuoteDecision(quoteId, status, extra = {}) {
  try {
    setBusy(true, 'Saving…');
    const data = await API.patch(`/quotations/${quoteId}`, {
      status,
      convert: status === 'Approved' && API.user.role !== 'customer',
      ...extra
    });
    if (data.quotation) {
      state.quoteDetail = data.quotation;
      const idx = state.quotations.findIndex((q) => String(q.id) === String(data.quotation.id));
      if (idx >= 0) state.quotations[idx] = { ...state.quotations[idx], ...data.quotation };
      else state.quotations.unshift(data.quotation);
    }
    const extraMsg = data.conversion?.ticketCode ? ` · job ${data.conversion.ticketCode}` : '';
    toast(`${status}${extraMsg}`);
    render();
  } catch (err) {
    toast(err.message);
  } finally {
    setBusy(false);
  }
}

async function startQuoteRevision(quoteId) {
  if (API.user.role !== 'admin' && API.user.role !== 'manager') {
    return toast('Only owner or manager can revise the BOQ');
  }
  try {
    setBusy(true, 'Loading BOQ…');
    const data = await API.get(`/quotations/${quoteId}`);
    const q = data.quotation;
    if (!q) throw new Error('Quotation not found');
    state.quoteEditId = q.id;
    state.quoteViewId = q.id;
    state.quoteDetail = q;
    const meta = defaultQuoteMeta();
    state.quoteMeta = {
      ...meta,
      clientId: q.clientId || '',
      title: q.title || q.scope || '',
      scope: q.scope || q.title || '',
      contactName: q.contactName || '',
      contactPhone: q.contactPhone || q.clientPhone || '',
      contactEmail: q.contactEmail || q.clientEmail || '',
      siteAddress: q.siteAddress || q.clientAddress || '',
      clientGstin: q.clientGstin || '',
      placeOfSupply: q.placeOfSupply || meta.placeOfSupply,
      quoteDate: String(q.quoteDate || meta.quoteDate).slice(0, 10),
      validUntil: String(q.validUntil || meta.validUntil).slice(0, 10),
      discountPct: Number(q.discountPct || 0),
      gstMode: q.gstMode || 'exclusive',
      pricingMode: q.pricingMode || 'with_material',
      drawingNotes: q.drawingNotes || '',
      paymentTerms: q.paymentTerms || meta.paymentTerms,
      deliveryTerms: q.deliveryTerms || meta.deliveryTerms,
      warrantyTerms: q.warrantyTerms || meta.warrantyTerms,
      notes: q.notes || meta.notes,
      exclusions: q.exclusions || meta.exclusions,
      revisionNote: q.revisionNote || '',
      quoteCode: q.code,
      currentRevision: q.revision || 1,
      firstPaymentPct: meta.firstPaymentPct,
      firstPaymentAmount: Number(q.firstPayment || 0),
      advanceMode: Number(q.firstPayment) > 0 ? 'amount' : 'percent'
    };
    state.quoteLines = (q.items || []).map((l) => ({
      materialId: l.materialId || null,
      sku: l.sku || '',
      category: l.category || '',
      description: l.description || '',
      specs: l.specs || '',
      unit: l.unit || 'Nos',
      qty: Number(l.qty) || 0,
      rate: Number(l.rate) || 0,
      gstPct: Number(l.gstPct != null ? l.gstPct : 18),
      discountPct: Number(l.discountPct || 0),
      hsn: l.hsn || ''
    }));
    state.quoteRooms = (q.rooms || []).map((r) => ({
      roomName: r.roomName || '',
      pointType: r.pointType || 'Electrical point',
      pointCount: Number(r.pointCount) || 0,
      ratePerPoint: Number(r.ratePerPoint) || 0,
      notes: r.notes || ''
    }));
    state.quoteLineSearch = '';
    goView('quote-new');
  } catch (err) {
    toast(err.message || 'Could not open revision');
  } finally {
    setBusy(false);
  }
}

function openRevisionSheet(quoteId) {
  if (API.user.role !== 'customer') {
    return toast('The customer sends the revision note. You revise the BOQ.');
  }
  const q = state.quotations.find((x) => String(x.id) === String(quoteId)) || state.quoteDetail;
  openSheet(`
    <h2>Send revision note</h2>
    <p class="meta">${esc(q?.code || '')} · Rev ${q?.revision || 1} · owner/manager will update the BOQ</p>
    <form id="revForm" class="login-form">
      <label>What should change?
        <textarea name="revisionNote" rows="4" required placeholder="e.g. Reduce lighting BOQ, change GST, extra points in hall">${esc(q?.revisionNote || '')}</textarea>
      </label>
      <button class="btn-primary" type="submit" style="width:100%">Send note to DeepKamal</button>
    </form>
  `);
  document.getElementById('revForm').onsubmit = async (e) => {
    e.preventDefault();
    const note = new FormData(e.target).get('revisionNote');
    closeSheet();
    await setQuoteDecision(quoteId, 'Revision', { revisionNote: note });
  };
}

async function openQuoteShareSheet(quoteId) {
  const q =
    (state.quoteDetail && String(state.quoteDetail.id) === String(quoteId) && state.quoteDetail) ||
    state.quotations.find((x) => String(x.id) === String(quoteId));
  if (!q) return toast('Open the quotation first');
  const phone = (q.contactPhone || q.clientPhone || '').replace(/\D/g, '').slice(-10);
  openSheet(`
    <h2>Share quotation</h2>
    <p class="meta">${esc(q.code)} · Rev ${q.revision || 1} · ${esc(q.clientName || q.client || '')}</p>
    <form id="shareQuoteForm" class="login-form">
      <label>WhatsApp number<input name="phone" inputmode="numeric" maxlength="10" value="${esc(phone)}" placeholder="10-digit mobile" /></label>
      <p class="muted" id="shareQuoteUrl">Creating PDF link…</p>
      <div class="job-actions" style="margin-top:12px">
        <button type="button" class="btn-primary" id="shareWaLink" style="width:100%">WhatsApp — PDF link</button>
        <button type="button" class="btn-secondary" id="shareOpenPdf" style="width:100%">Open / print PDF</button>
        <button type="button" class="btn-secondary" id="shareCopyLink" style="width:100%">Copy link</button>
        <button type="button" class="btn-secondary" id="shareNative" style="width:100%">Share sheet (WhatsApp / PDF)</button>
      </div>
    </form>
  `);
  let pack = null;
  try {
    pack = await API.post('/print/token', { entityType: 'quotation', entityId: q.id });
  } catch (err) {
    toast(err.message);
    return;
  }
  const url = pack.url;
  const text = pack.whatsappText || `DeepKamal quotation ${q.code} (Rev ${q.revision || 1}): ${url}`;
  const urlEl = document.getElementById('shareQuoteUrl');
  if (urlEl) urlEl.innerHTML = `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(url)}</a>`;
  const phoneVal = () => document.querySelector('#shareQuoteForm [name="phone"]')?.value || phone;
  document.getElementById('shareWaLink').onclick = () => {
    const p = String(phoneVal()).replace(/\D/g, '');
    const href = p
      ? `https://wa.me/91${p.slice(-10)}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(href, '_blank', 'noopener');
  };
  document.getElementById('shareOpenPdf').onclick = () => window.open(url, '_blank', 'noopener');
  document.getElementById('shareCopyLink').onclick = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast('PDF link copied');
    } catch {
      toast(url);
    }
  };
  document.getElementById('shareNative').onclick = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: `DeepKamal ${q.code}`, text, url });
        return;
      }
    } catch {
      /* fall through */
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  };
}

async function saveQuotation(status = 'Sent') {
  const m = state.quoteMeta;
  if (!m.clientId) return toast('Select a client');
  const pricingMode = m.pricingMode || 'with_material';
  if (pricingMode === 'point_wise') {
    const validRooms = (state.quoteRooms || []).filter(
      (r) => String(r.roomName || '').trim() && Number(r.pointCount) > 0
    );
    if (!validRooms.length) return toast('Add at least one room with points');
  } else if (!state.quoteLines.length) {
    return toast('Add at least one BOQ line via search');
  } else if (state.quoteLines.some((l) => !String(l.description || '').trim())) {
    return toast('Fill description on every BOQ line');
  }
  const calc = quoteMath();
  try {
    const payload = {
      clientId: Number(m.clientId),
      title: m.title || undefined,
      scope: m.title || undefined,
      contactName: m.contactName,
      contactPhone: m.contactPhone,
      contactEmail: m.contactEmail,
      siteAddress: m.siteAddress,
      clientGstin: m.clientGstin,
      placeOfSupply: m.placeOfSupply,
      quoteDate: parseDmyToIso(m.quoteDate) || m.quoteDate,
      validUntil: parseDmyToIso(m.validUntil) || m.validUntil,
      paymentTerms: m.paymentTerms,
      deliveryTerms: m.deliveryTerms,
      warrantyTerms: m.warrantyTerms,
      notes: m.notes,
      exclusions: m.exclusions,
      discountPct: Number(m.discountPct) || 0,
      gstMode: m.gstMode,
      pricingMode,
      drawingNotes: m.drawingNotes || undefined,
      defaultGstPct: Number(m.defaultGstPct) || 18,
      pointGstPct: Number(m.defaultGstPct) || 18,
      firstPayment: calc.advance,
      status,
      rooms:
        pricingMode === 'point_wise'
          ? (state.quoteRooms || []).map((r) => ({
              roomName: r.roomName,
              pointType: r.pointType || 'Electrical point',
              pointCount: Number(r.pointCount) || 0,
              ratePerPoint: Number(r.ratePerPoint) || 0,
              notes: r.notes || null
            }))
          : undefined,
      items:
        pricingMode === 'point_wise'
          ? []
          : state.quoteLines.map((l) => ({
              materialId: l.materialId || undefined,
              sku: l.sku,
              category: l.category,
              description: l.description,
              specs: l.specs,
              unit: l.unit,
              qty: Number(l.qty),
              rate: Number(l.rate),
              gstPct: Number(l.gstPct) || 18,
              discountPct: Number(l.discountPct) || 0,
              hsn: l.hsn
            })),
      revisionNote: m.revisionNote || undefined
    };
    const data = state.quoteEditId
      ? await API.put(`/quotations/${state.quoteEditId}`, payload)
      : await API.post('/quotations', payload);
    toast(
      state.quoteEditId
        ? `Revision ${data.quotation.revision} saved · ${data.quotation.code} · ${money(data.quotation.amount)}`
        : `Saved ${data.quotation.code} · ${money(data.quotation.amount)}`
    );
    state.quoteLines = [];
    state.quoteRooms = [];
    state.quoteLineSearch = '';
    state.quoteEditId = null;
    state.quoteMeta = defaultQuoteMeta();
    await loadAll();
    state.quoteDetail = data.quotation;
    state.quoteViewId = data.quotation.id;
    goView('quote-detail');
  } catch (err) {
    toast(err.message);
  }
}

function render() {
  setChrome();
  updateBackButton();
  const role = API.user.role;
  const root = document.getElementById('screen');
  if (state.view === 'account') root.innerHTML = renderAccount();
  else if (state.view === 'database') root.innerHTML = renderDatabase();
  else if (state.view === 'dispatch') root.innerHTML = renderDispatch();
  else if (state.view === 'services') root.innerHTML = renderServices();
  else if (state.view === 'orders') root.innerHTML = renderOrders();
  else if (state.view === 'tickets') root.innerHTML = renderTickets();
  else if (state.view === 'people') root.innerHTML = renderPeople();
  else if (state.view === 'clients') root.innerHTML = renderClients();
  else if (state.view === 'quotations' || state.view === 'quote-new' || state.view === 'quote-detail') {
    if (role === 'customer' && state.view === 'quotations') root.innerHTML = DKExtras.renderCustomerQuotes();
    else root.innerHTML = renderQuotations();
  } else if (state.view === 'inventory') root.innerHTML = DKExtras.renderInventory();
  else if (state.view === 'assets') root.innerHTML = DKExtras.renderAssets();
  else if (state.view === 'amc') root.innerHTML = DKExtras.renderAmc();
  else if (state.view === 'invoices') root.innerHTML = DKExtras.renderInvoices();
  else if (state.view === 'procurement') root.innerHTML = DKExtras.renderProcurement();
  else if (state.view === 'notifications') root.innerHTML = DKExtras.renderNotifications();
  else if (state.view === 'costing') root.innerHTML = DKExtras.renderCosting();
  else if (state.view === 'works') root.innerHTML = DKExtras.renderWorks();
  else if (state.view === 'banks') root.innerHTML = DKExtras.renderBanks();
  else if (state.view === 'feedback') root.innerHTML = DKExtras.renderFeedback();
  else if (state.view === 'complaints') root.innerHTML = DKExtras.renderComplaints();
  else if (state.view === 'attendance') root.innerHTML = renderAttendance();
  else if (state.view === 'charts') root.innerHTML = renderCharts();
  else if (state.view === 'approvals') root.innerHTML = renderApprovals();
  else if (role === 'customer') root.innerHTML = renderCustomerHome();
  else if (role === 'resource') root.innerHTML = renderPartnerHome();
  else root.innerHTML = renderOpsHome();
  bindScreen();
  applyI18n(document.getElementById('app') || document);
}

async function enterApp() {
  const portal = portalRoleFromLocation();
  if (portal && API.user?.role && API.user.role !== portal) {
    const correct = portalPathForRole(API.user.role);
    API.clearSession();
    showLoginOnly();
    toast(`Wrong portal — use ${correct}`);
    return;
  }
  if (API.user?.role) {
    const want = portalPathForRole(API.user.role);
    if (!portal && want !== '/') history.replaceState({}, '', want);
  }
  showAppOnly();
  state.navHistory = [];
  state.view = 'home';
  setBusy(true, 'Loading your workspace…');
  try {
    await Promise.all([loadAll(), checkDb()]);
    if (window.DKOffline) {
      const r = await DKOffline.flush();
      if (r.flushed) toast(`Synced ${r.flushed} offline action(s)`);
    }
  } catch (err) {
    console.error(err);
    toast(err.message || 'Loaded with some data errors');
  } finally {
    setBusy(false);
  }
  try {
    history.replaceState({ view: 'home', dk: 1 }, '', '#home');
  } catch (_) {
    /* ignore */
  }
  render();
  maybeShowOpsPopup(true);
  setTimeout(() => maybeShowOpsPopup(), 2500);
  startLiveRefresh();
  if (API.user?.mustChangePassword) {
    setTimeout(() => {
      toast('Set your own password on Account');
      goView('account');
    }, 400);
  }
}

window.onDeepKamalLangChange = function onDeepKamalLangChange() {
  if (document.body.classList.contains('in-app') && API.user) {
    render();
    return;
  }
  applyI18n(document.getElementById('loginScreen') || document);
  if (authUi?.step === 'sign-in') syncSignInStep();
};

async function boot() {
  applyI18n(document);
  showLoginOnly();
  setBusy(true, 'Connecting…');
  let online = false;
  // Vercel cold starts can exceed 20s — retry with longer backoff
  for (let i = 0; i < 6 && !online; i++) {
    online = await checkDb();
    if (!online) await new Promise((r) => setTimeout(r, Math.min(12000, 900 * (i + 1) * (i + 1))));
  }
  setBusy(false);
  if (!online) {
    const err = document.getElementById('loginError');
    if (err && !err.textContent) {
      err.textContent = apiOfflineMessage() + ' — wait a moment and try again (cold start).';
    }
    // Keep session; user can retry login when API is up
    return;
  }
  if (API.token && API.user) {
    try {
      const me = await API.get('/auth/me');
      API.setSession(API.token, me.user);
      await enterApp();
      return;
    } catch {
      API.clearSession();
    }
  }
  showLoginOnly();
  const err = document.getElementById('loginError');
  if (err) err.textContent = '';
}

boot();
