/** Extra screens: inventory, works, banks, feedback, customer quotes, payments */
function loadRazorpayCheckout() {
  if (window.Razorpay) return Promise.resolve();
  if (window.__dkRazorpayCheckoutPromise) return window.__dkRazorpayCheckoutPromise;
  window.__dkRazorpayCheckoutPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => (window.Razorpay ? resolve() : reject(new Error('Payment checkout did not load.')));
    script.onerror = () => reject(new Error('Could not load Razorpay checkout. Check your connection and try again.'));
    document.head.appendChild(script);
  });
  window.__dkRazorpayCheckoutPromise.catch(() => {
    window.__dkRazorpayCheckoutPromise = null;
  });
  return window.__dkRazorpayCheckoutPromise;
}

window.DKExtras = {
  async payOnline({ entityType, entityId, amount, description }) {
    const order = await API.post('/razorpay/order', { entityType, entityId, amount });
    await loadRazorpayCheckout();
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        fn(value);
      };
      try {
        const checkout = new window.Razorpay({
          key: order.keyId,
          amount: order.amount,
          currency: order.currency || 'INR',
          name: 'DeepKamal Electrical & Fire Safety',
          description: description || 'DeepKamal service payment',
          order_id: order.orderId,
          handler: async (response) => {
            try {
              const result = await API.post('/razorpay/confirm', {
                paymentId: order.paymentId,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpayOrderId: response.razorpay_order_id,
                razorpaySignature: response.razorpay_signature
              });
              finish(resolve, result);
            } catch (err) {
              finish(reject, err);
            }
          },
          modal: { ondismiss: () => finish(reject, new Error('Checkout closed; no payment was recorded.')) },
          theme: { color: '#ef4b2b' }
        });
        checkout.on('payment.failed', (event) => {
          finish(reject, new Error(event?.error?.description || 'Payment was not completed. Please retry.'));
        });
        checkout.open();
      } catch (err) {
        finish(reject, err);
      }
    });
  },

  renderInventory() {
    document.getElementById('eyebrow').textContent = 'Stores';
    document.getElementById('title').textContent = 'Inventory';
    document.getElementById('topCta').innerHTML = `
      <button class="btn-secondary" type="button" id="invReceive">Receive stock</button>
      <button class="btn-primary" type="button" id="invIssue">Issue to site</button>`;
    const stock = state.inventory || [];
    const mov = state.movements || [];
    return `
      <div class="metrics">
        <article class="metric"><span>SKUs</span><strong>${stock.length}</strong></article>
        <article class="metric"><span>Below reorder</span><strong>${stock.filter((s) => Number(s.qty) <= Number(s.reorderLevel ?? 50)).length}</strong></article>
      </div>
      <div class="panel table-wrap">
        <div class="panel-h"><div><h2>Stock on hand</h2><p>Wires, pipes, fittings — barcode ready</p></div></div>
        <table><thead><tr><th>Material</th><th>Qty</th><th>Rate</th><th>Barcode</th></tr></thead>
        <tbody>${stock
          .slice(0, 80)
          .map(
            (s) =>
              `<tr><td><strong>${esc(s.name)}</strong><div class="muted">${esc(s.sku)} · ${esc(s.category)}</div></td>
              <td><strong class="${s.qty <= 50 ? 'danger-text' : ''}">${s.qty}</strong> ${esc(s.unit)}</td>
              <td>${money(s.rate)}</td><td><code>${esc(s.barcode || '')}</code></td></tr>`
          )
          .join('')}</tbody></table>
      </div>
      <div class="panel">
        <div class="panel-h"><div><h2>Recent movements</h2></div></div>
        <div class="list">${mov
          .slice(0, 20)
          .map(
            (m) =>
              `<div class="row"><div><strong>${esc(m.direction)} · ${esc(m.material)}</strong><small>${esc(m.notes || m.site || '')} · ${esc(m.user || '')}</small></div><strong>${m.qty}</strong></div>`
          )
          .join('') || '<div class="empty"><h3>No movements yet</h3></div>'}</div>
      </div>`;
  },

  renderWorks() {
    document.getElementById('eyebrow').textContent = 'Projects';
    document.getElementById('title').textContent = 'Site works';
    document.getElementById('topCta').innerHTML = `<button class="btn-primary" type="button" id="addWork">+ Site work</button>`;
    const works = state.works || [];
    if (!works.length) return `<div class="panel empty"><h3>No active site works</h3><p>Create one, or approve a quotation to auto-create.</p></div>`;
    return `<div class="service-grid">${works
      .map(
        (w) => `<article class="service-card">
          <h3>${esc(w.title)}</h3>
          <p>${esc(w.client)} · ${esc(w.location || '')}</p>
          <p class="muted">Team ${esc(w.team || '—')} · Due ${esc(fmtDate(w.dueDate))} · ${Number(w.photoCount) || 0} photo(s)</p>
          <div class="progress"><span style="width:${Number(w.progress) || 0}%"></span></div>
          <footer>
            <span>${Number(w.progress) || 0}%</span>
            <div class="client-card-actions" style="margin:0">
              <button class="btn-primary" type="button" data-work-gallery="${w.id}">Photos</button>
              <button class="btn-secondary" type="button" data-work-prog="${w.id}">Update</button>
            </div>
          </footer>
        </article>`
      )
      .join('')}</div>`;
  },

  renderBanks() {
    document.getElementById('eyebrow').textContent = 'Finance';
    document.getElementById('title').textContent = 'Bank accounts';
    document.getElementById('topCta').innerHTML = `<button class="btn-primary" type="button" id="addBank">+ Account</button>`;
    const accounts = state.banks || [];
    return `<div class="panel"><div class="list">${accounts
      .map(
        (b) =>
          `<div class="row"><div><strong>${esc(b.bank)}</strong><small>${esc(b.type)} · ****${esc(b.suffix)}</small></div>
          ${b.active ? badge('Active') : `<button class="btn-secondary" type="button" data-bank-act="${b.id}">Activate</button>`}</div>`
      )
      .join('') || '<div class="empty"><h3>No accounts</h3></div>'}</div></div>`;
  },

  renderFeedback() {
    document.getElementById('eyebrow').textContent = 'Voice of customer';
    document.getElementById('title').textContent = 'Feedback';
    document.getElementById('topCta').innerHTML = '';
    const rows = state.feedback || [];
    return `
      <div class="metrics"><article class="metric"><span>Average</span><strong>${esc(state.feedbackAvg || '—')}</strong></article>
      <article class="metric"><span>Reviews</span><strong>${rows.length}</strong></article></div>
      <div class="panel"><div class="list">${rows
        .map(
          (f) =>
            `<div class="row"><div><strong>${'★'.repeat(f.rating)}${'☆'.repeat(5 - f.rating)}</strong><small>${esc(f.customerName || '')} · ${esc(f.comment || '')}</small></div>${badge(f.recommend || '—')}</div>`
        )
        .join('') || '<div class="empty"><h3>No feedback yet</h3></div>'}</div></div>`;
  },

  renderComplaints() {
    const role = API.user?.role;
    const isCustomer = role === 'customer';
    const isOps = role === 'admin' || role === 'manager';
    document.getElementById('eyebrow').textContent = isCustomer ? 'Support' : 'Customer care';
    document.getElementById('title').textContent = 'Complaints';
    document.getElementById('topCta').innerHTML = isCustomer
      ? `<button class="btn-primary" type="button" id="newComplaintBtn">+ New complaint</button>`
      : isOps
        ? `<button class="btn-primary" type="button" id="newComplaintBtn">+ Complaint</button>
           <button class="btn-secondary" type="button" id="refreshComplaintsBtn">Refresh</button>`
        : '';
    const rows = state.complaints || [];
    const open = rows.filter((c) => c.status === 'Open' || c.status === 'In progress').length;
    return `
      <div class="metrics">
        <article class="metric"><span>Total</span><strong>${rows.length}</strong></article>
        <article class="metric"><span>Open</span><strong>${open}</strong></article>
        ${isOps ? `<article class="metric"><span>Resolved</span><strong>${rows.filter((c) => c.status === 'Resolved' || c.status === 'Closed').length}</strong></article>` : ''}
      </div>
      <div class="panel">
        <div class="panel-h"><div><h2>${isCustomer ? 'Your complaints' : 'All complaints'}</h2>
        <p>${isCustomer ? 'File an issue about service, billing, delay, or partner conduct.' : 'Owner/manager inbox — update status and add resolution notes.'}</p></div></div>
        <div class="list">${
          rows
            .map((c) => {
              const meta = [
                c.category,
                c.priority,
                !isCustomer ? c.clientName || c.customerName : null,
                c.issueDate ? fmtDate(c.issueDate) : c.createdAt ? fmtDate(c.createdAt) : null,
                c.latitude != null && c.longitude != null
                  ? `${Number(c.latitude).toFixed(5)}, ${Number(c.longitude).toFixed(5)}`
                  : null
              ]
                .filter(Boolean)
                .join(' · ');
              const mapHref =
                c.latitude != null && c.longitude != null
                  ? `https://www.openstreetmap.org/?mlat=${encodeURIComponent(c.latitude)}&mlon=${encodeURIComponent(c.longitude)}#map=17/${encodeURIComponent(c.latitude)}/${encodeURIComponent(c.longitude)}`
                  : null;
              const photo = c.hasPhoto || c.photoData
                ? `<button type="button" class="complaint-thumb-btn" data-complaint-photo="${c.id}" title="View photo">${
                    c.photoData
                      ? `<img class="complaint-thumb" src="${esc(c.photoData)}" alt="Complaint photo" />`
                      : `<span class="complaint-thumb-ph">Photo</span>`
                  }</button>`
                : '';
              const loc = mapHref
                ? `<a class="complaint-map-link" href="${esc(mapHref)}" target="_blank" rel="noopener">Open pin map</a>${
                    c.locationLabel ? ` <small>${esc(c.locationLabel)}</small>` : ''
                  }`
                : '';
              const actions = isCustomer
                ? ''
                : `<div class="row-actions">
                    <select data-complaint-status="${c.id}" data-prev-status="${esc(c.status)}" aria-label="Status">
                      ${['Open', 'In progress', 'Resolved', 'Closed']
                        .map((s) => `<option value="${s}" ${c.status === s ? 'selected' : ''}>${s}</option>`)
                        .join('')}
                    </select>
                    <button type="button" class="btn-secondary" data-complaint-note="${c.id}">Notes</button>
                    ${API.user?.role === 'admin' ? `<button type="button" class="btn-secondary" data-complaint-att="${c.id}">Attendance</button>` : ''}
                  </div>`;
              return `<div class="row complaint-row">
                ${photo}
                <div class="complaint-body">
                  <strong>${esc(c.code)} · ${esc(c.subject)}</strong>
                  ${c.clientName ? `<small>Client: ${esc(c.clientName)}${c.issueDate ? ` · issue ${esc(fmtDate(c.issueDate))}` : ''}</small>` : c.issueDate ? `<small>Issue ${esc(fmtDate(c.issueDate))}</small>` : ''}
                  <small>${esc(meta)}</small>
                  ${c.details ? `<small>${esc(c.details)}</small>` : ''}
                  ${loc}
                  ${c.resolutionNotes ? `<small>Resolution: ${esc(c.resolutionNotes)}</small>` : ''}
                  ${c.closeVerifiedAt && c.status === 'Closed' ? `<small>Close OTP verified</small>` : ''}
                </div>
                <div>${badge(c.status)}${actions}</div>
              </div>`;
            })
            .join('') ||
          `<div class="empty"><h3>No complaints yet</h3><p>${
            isCustomer ? 'Tap + New complaint if something went wrong.' : 'Customer-filed issues will show here.'
          }</p></div>`
        }</div>
      </div>`;
  },

  renderCustomerQuotes() {
    document.getElementById('eyebrow').textContent = 'Commercial';
    document.getElementById('title').textContent = 'My quotations';
    document.getElementById('topCta').innerHTML = '';
    const rows = state.quotations || [];
    if (!rows.length) {
      return `<div class="panel empty"><h3>No quotations yet</h3><p>When DeepKamal sends a material quote to your account, it appears here for approval and advance payment.</p></div>`;
    }
    return `<div class="list panel">${rows
      .map(
        (q) => `<div class="row quote-row" data-open-quote="${q.id}">
          <div><strong>${esc(q.code)}</strong><small>${esc(q.title || q.scope)} · Due ${esc(fmtDate(q.validUntil))}${q.fileCount ? ` · ${q.fileCount} file(s)` : ''} · Rev ${q.revision || 1}</small></div>
          <div><strong>${money(q.amount)}</strong> ${badge(q.status)}
            ${q.status !== 'Approved' && q.status !== 'Rejected' ? `<button type="button" class="btn-secondary" data-quote-rev="${q.id}">Send revision note</button>` : ''}
          </div>
        </div>`
      )
      .join('')}</div>`;
  },

  renderAssets() {
    document.getElementById('eyebrow').textContent = 'Compliance';
    document.getElementById('title').textContent = 'Site assets';
    document.getElementById('topCta').innerHTML = `<button class="btn-primary" type="button" id="addAsset">+ Asset</button>`;
    const rows = state.assets || [];
    return `
      <div class="metrics">
        <article class="metric"><span>Assets</span><strong>${rows.length}</strong></article>
        <article class="metric"><span>Overdue / due</span><strong>${rows.filter((a) => a.overdue).length}</strong></article>
      </div>
      <div class="panel table-wrap"><table>
        <thead><tr><th>Asset</th><th>Site</th><th>Service</th><th>Refill</th><th>Hydro</th><th>Status</th><th>QR</th></tr></thead>
        <tbody>${rows
          .map(
            (a) => `<tr class="${a.overdue ? 'danger-text' : ''}">
            <td><strong>${esc(a.name)}</strong><div class="muted">${esc(a.assetType)} · ${esc(a.serialNo || '')}</div></td>
            <td>${esc(a.client)} · ${esc(a.site || '')}</td>
            <td>${esc(fmtDate(a.nextServiceDue))}</td>
            <td>${esc(fmtDate(a.nextRefillDue))}</td>
            <td>${esc(fmtDate(a.nextHydroDue))}</td>
            <td>${badge(a.status)}</td>
            <td><button class="btn-secondary" type="button" data-asset-qr="${a.id}">Sticker</button></td></tr>`
          )
          .join('')}</tbody></table></div>`;
  },

  renderAmc() {
    document.getElementById('eyebrow').textContent = 'Compliance';
    document.getElementById('title').textContent = 'AMC calendar';
    document.getElementById('topCta').innerHTML = `
      <button class="btn-secondary" type="button" id="genAmc">Generate visits</button>`;
    const visits = state.amcVisits || [];
    return `<div class="panel table-wrap"><table>
      <thead><tr><th>Visit</th><th>Client</th><th>Due</th><th>Status</th><th></th></tr></thead>
      <tbody>${visits
        .map(
          (v) => `<tr>
          <td><strong>${esc(v.title)}</strong></td>
          <td>${esc(v.client)}</td>
          <td>${esc(fmtDate(v.dueDate))}</td>
          <td>${badge(v.status)}${v.ticketCode ? ` <small>${esc(v.ticketCode)}</small>` : ''}</td>
          <td>${v.status === 'Scheduled' ? `<button class="btn-primary" type="button" data-amc-ticket="${v.id}">Create ticket</button>` : ''}</td>
        </tr>`
        )
        .join('') || '<tr><td colspan="5">No visits — click Generate visits</td></tr>'}</tbody></table></div>`;
  },

  renderInvoices() {
    document.getElementById('eyebrow').textContent = 'Finance';
    const isCustomer = API.user?.role === 'customer';
    document.getElementById('title').textContent = isCustomer ? 'My invoices' : 'Invoices & AR';
    document.getElementById('topCta').innerHTML = isCustomer ? '' : `
      <button class="btn-secondary" type="button" id="addAccountNote">+ Debit / credit note</button>`;
    const rows = state.invoices || [];
    const notes = state.accountNotes || [];
    return `
      <div class="metrics">
        <article class="metric"><span>Receivables</span><strong>${money(state.receivables || 0)}</strong></article>
        <article class="metric"><span>Invoices</span><strong>${rows.length}</strong></article>
      </div>
      <div class="panel table-wrap"><table>
        <thead><tr><th>Invoice</th><th>Client</th><th>Due</th><th>Amount</th><th>Paid</th><th>Balance</th><th>Aging</th><th></th></tr></thead>
        <tbody>${rows
          .map(
            (i) => `<tr>
            <td><strong>${esc(i.code)}</strong><div class="muted">${badge(i.status)}${i.invoiceKind === 'ra' ? ` · ${badge(i.milestoneLabel || 'RA')}` : ''}${i.quotationCode ? ` · from ${esc(i.quotationCode)}` : ''}</div></td>
            <td>${esc(i.client)}</td>
            <td>${esc(fmtDate(i.dueDate))}</td>
            <td>${money(i.amount)}</td>
            <td>${money(i.amountPaid)}</td>
            <td><strong>${money(i.balance)}</strong></td>
            <td>${i.agingDays || 0}d</td>
            <td class="job-actions">
              <button class="btn-secondary" data-inv-pdf="${i.id}">PDF</button>
              ${['Unpaid', 'Partial'].includes(i.status) && (!isCustomer || state.razorpay?.enabled) ? `<button class="btn-secondary" data-inv-pay="${i.id}">${isCustomer ? 'Pay online' : 'Record payment'}</button>` : ''}
              ${isCustomer && ['Unpaid', 'Partial'].includes(i.status) && !state.razorpay?.enabled ? `<span class="muted">Contact DeepKamal to pay</span>` : ''}
              ${!isCustomer && i.status !== 'CreditNote' ? `<button class="btn-secondary" data-inv-cn="${i.id}">Credit note</button>` : ''}
              ${!isCustomer && i.status !== 'CreditNote' ? `<button class="btn-secondary" data-inv-dn="${i.id}">Debit note</button>` : ''}
            </td></tr>`
          )
          .join('')}</tbody></table></div>
      ${!isCustomer ? `<div class="panel"><div class="panel-h"><div><h2>Debit &amp; credit notes</h2><p>Clients and vendors · GST 0% or 18%</p></div>
        <button class="btn-secondary" type="button" id="refreshAccountNotes">Refresh</button></div>
        <div class="list">${notes.length
          ? notes
              .map(
                (n) =>
                  `<div class="row"><div><strong>${esc(n.code)} · ${esc(n.noteType)} · ${esc(n.partyType)}</strong>
                  <small>${esc(n.partyName || '')} · ${money(n.total)} · GST ${n.gstPct}%${n.reason ? ' · ' + esc(n.reason) : ''}</small></div>
                  <div>${badge(n.noteType)}</div></div>`
              )
              .join('')
          : '<div class="empty"><h3>No notes yet</h3><p>Create debit/credit notes for clients or vendors.</p></div>'}</div></div>
      <div class="panel"><p class="muted" style="margin:0">Full tax invoice or <strong>RA / milestone bill</strong> from quotation detail. Running Account clients can be billed progressively.</p></div>` : ''}`;
  },

  renderProcurement() {
    document.getElementById('eyebrow').textContent = 'Stores';
    document.getElementById('title').textContent = 'Vendors & PO';
    document.getElementById('topCta').innerHTML = `
      <button class="btn-secondary" type="button" id="addVendor">+ Vendor</button>
      <button class="btn-secondary" type="button" id="addVendorNote">+ Vendor note</button>
      <button class="btn-primary" type="button" id="addPo">+ Purchase order</button>`;
    const vendors = state.vendors || [];
    const orders = state.purchaseOrders || [];
    const sug = state.reorderSuggestions || [];
    const vq = String(state.vendorSearch || '')
      .trim()
      .toLowerCase();
    const filteredVendors = vendors.filter(
      (v) =>
        !vq ||
        String(v.name || '')
          .toLowerCase()
          .includes(vq) ||
        String(v.phone || '').includes(vq) ||
        String(v.gstin || '')
          .toLowerCase()
          .includes(vq)
    );
    return `
      <div class="panel"><div class="panel-h"><div><h2>Reorder suggestions</h2><p>Below reorder level</p></div></div>
        <div class="list">${sug
          .slice(0, 8)
          .map(
            (s) =>
              `<div class="row"><div><strong>${esc(s.name)}</strong><small>${esc(s.sku)} · stock ${s.qty} / reorder ${s.reorderLevel}</small></div><span>Buy ${s.suggestQty}</span></div>`
          )
          .join('') || '<div class="empty"><h3>Stock healthy</h3></div>'}</div></div>
      <div class="panel"><div class="panel-h"><div><h2>Vendors</h2><p>Search then raise PO</p></div></div>
        <input class="search" id="vendorSearch" type="search" placeholder="Search vendor name / phone / GSTIN…" value="${esc(state.vendorSearch || '')}" />
        <div class="list">${filteredVendors.map((v) => `<div class="row"><div><strong>${esc(v.name)}</strong><small>${esc(v.phone || '')} · ${esc(v.gstin || '')}</small></div>
          <button type="button" class="btn-secondary" data-po-vendor="${v.id}">PO</button></div>`).join('') || '<div class="empty"><h3>No vendors</h3></div>'}</div></div>
      <div class="panel table-wrap"><div class="panel-h"><div><h2>Purchase orders</h2></div></div>
        <table><thead><tr><th>PO</th><th>Vendor</th><th>Total</th><th>Status</th><th></th></tr></thead>
        <tbody>${orders
          .map(
            (p) => `<tr><td><strong>${esc(p.code)}</strong></td><td>${esc(p.vendor)}</td><td>${money(p.total)}</td><td>${badge(p.status)}</td>
            <td>${p.status !== 'Received' ? `<button class="btn-primary" data-grn="${p.id}">GRN receive</button>` : ''}</td></tr>`
          )
          .join('')}</tbody></table></div>`;
  },

  renderNotifications() {
    document.getElementById('eyebrow').textContent = 'Comms';
    document.getElementById('title').textContent = 'Notifications';
    document.getElementById('topCta').innerHTML = `
      <button class="btn-secondary" type="button" id="remindPay">Payment reminders</button>
      <button class="btn-secondary" type="button" id="remindAmc">AMC reminders</button>`;
    const rows = state.notifications || [];
    return `<div class="panel"><div class="list">${rows
      .map(
        (n) =>
          `<div class="row"><div><strong>${esc(n.channel)} · ${esc(n.subject || '')}</strong><small>${esc(n.recipient || '')} · ${esc(n.body)}</small></div>
          <div>${badge(n.status)}${n.link ? ` <a href="${esc(n.link)}" target="_blank" rel="noopener">Open</a>` : ''}</div></div>`
      )
      .join('') || '<div class="empty"><h3>No notifications yet</h3></div>'}</div></div>`;
  },

  renderCosting() {
    document.getElementById('eyebrow').textContent = 'Finance';
    document.getElementById('title').textContent = 'Job costing';
    document.getElementById('topCta').innerHTML = '';
    const rows = state.jobCosts || [];
    return `<div class="panel table-wrap"><table>
      <thead><tr><th>Job</th><th>Quoted</th><th>Material</th><th>Labour</th><th>Actual</th><th>Margin</th></tr></thead>
      <tbody>${rows
        .map(
          (c) => `<tr>
          <td><strong>${esc(c.code)}</strong><div class="muted">${esc(c.title)}</div></td>
          <td>${money(c.quotedAmount)}</td><td>${money(c.materialCost)}</td><td>${money(c.labourCost)}</td>
          <td>${money(c.actualTotal)}</td>
          <td><strong class="${c.margin < 0 ? 'danger-text' : ''}">${money(c.margin)} ${c.marginPct != null ? `(${c.marginPct}%)` : ''}</strong></td>
        </tr>`
        )
        .join('')}</tbody></table></div>`;
  },

  bind() {
    document.getElementById('invReceive')?.addEventListener('click', () => this.stockSheet('receive'));
    document.getElementById('invIssue')?.addEventListener('click', () => this.stockSheet('issue'));
    document.getElementById('addWork')?.addEventListener('click', () => this.addWorkSheet());
    document.getElementById('addBank')?.addEventListener('click', () => this.addBankSheet());
    document.querySelectorAll('[data-bank-act]').forEach((btn) => {
      btn.onclick = async () => {
        state.banks = (await API.post(`/banks/${btn.dataset.bankAct}/activate`)).accounts;
        toast('Bank activated');
        render();
      };
    });
    document.querySelectorAll('[data-work-gallery]').forEach((btn) => {
      btn.onclick = () => {
        const w = (state.works || []).find((x) => String(x.id) === String(btn.dataset.workGallery));
        this.openWorkGallery({ workId: btn.dataset.workGallery, title: w ? `${w.title} · ${w.client || ''}` : 'Site photos' });
      };
    });
    document.querySelectorAll('[data-work-prog]').forEach((btn) => {
      btn.onclick = async () => {
        const progress = Number(prompt('Progress %', '50'));
        if (Number.isNaN(progress)) return;
        await API.patch(`/works/${btn.dataset.workProg}`, { progress });
        toast('Progress updated');
        await loadAll();
        render();
      };
    });
    document.getElementById('payQuote')?.addEventListener('click', async () => {
      const q = state.quoteDetail;
      if (!q) return;
      const amount = Number(prompt('Payment amount (INR)', String(q.firstPayment || q.balance || q.amount)));
      if (!(amount > 0)) return;
      try {
        const data = await API.post('/payments', {
          entityType: 'quotation',
          entityId: q.id,
          amount,
          method: 'UPI',
          reference: `ADV-${q.code}`
        });
        toast(`Paid ${money(amount)} · balance ${money(data.balance)}`);
        const fresh = await API.get(`/quotations/${q.id}`);
        state.quoteDetail = fresh.quotation;
        render();
      } catch (err) {
        toast(err.message);
      }
    });
    document.getElementById('convertQuote')?.addEventListener('click', async () => {
      try {
        const data = await API.post(`/quotations/${state.quoteViewId}/convert`);
        state.quoteDetail = data.quotation;
        toast(data.conversion?.ticketCode ? `Job ${data.conversion.ticketCode} created` : 'Converted');
        await loadAll();
        render();
      } catch (err) {
        toast(err.message);
      }
    });
    document.getElementById('makeInvoice')?.addEventListener('click', async () => {
      const quoteId = state.quoteViewId || state.quoteDetail?.id;
      if (!quoteId) return toast('Open a quotation first');
      try {
        setBusy(true, 'Creating invoice…');
        let data;
        try {
          data = await API.post(`/invoices/from-quotation/${quoteId}`, {});
        } catch (err) {
          if (err.status === 409 && err.data?.invoice) {
            toast(err.message || 'Invoice already exists — use RA bill for next milestone');
            state.invoices = [err.data.invoice, ...(state.invoices || []).filter((i) => i.id !== err.data.invoice.id)];
            goView('invoices');
            return;
          }
          throw err;
        }
        toast(`Invoice ${data.invoice.code} created`);
        state.invoices = [data.invoice, ...(state.invoices || []).filter((i) => i.id !== data.invoice.id)];
        state.receivables = (state.receivables || 0) + (data.invoice.balance || 0);
        await goView('invoices');
      } catch (err) {
        toast(err.message || 'Could not create invoice');
      } finally {
        setBusy(false);
      }
    });
    document.getElementById('makeRaInvoice')?.addEventListener('click', () => {
      this.raInvoiceSheet(state.quoteViewId || state.quoteDetail?.id);
    });
    document.getElementById('addAccountNote')?.addEventListener('click', () => this.accountNoteSheet());
    document.getElementById('addVendorNote')?.addEventListener('click', () =>
      this.accountNoteSheet({ partyType: 'vendor', noteType: 'debit' })
    );
    document.getElementById('refreshAccountNotes')?.addEventListener('click', async () => {
      try {
        const d = await API.get('/account-notes');
        state.accountNotes = d.notes || [];
        render();
      } catch (err) {
        toast(err.message);
      }
    });
    document.getElementById('vendorSearch')?.addEventListener('input', (e) => {
      state.vendorSearch = e.target.value;
      render();
      const input = document.getElementById('vendorSearch');
      if (input) {
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
      }
    });
    document.querySelectorAll('[data-po-vendor]').forEach((btn) => {
      btn.onclick = () => this.poSheet(Number(btn.dataset.poVendor));
    });
    document.getElementById('razorPay')?.addEventListener('click', async () => {
      try {
        const q = state.quoteDetail;
        const amount = Number(prompt('Pay amount', String(q?.balance || q?.firstPayment || q?.amount || 0)));
        if (!(amount > 0)) return;
        await this.payOnline({ entityType: 'quotation', entityId: q.id, amount, description: `Quotation ${q.code || ''}` });
        toast(`Payment of ${money(amount)} verified and saved`);
        state.quoteDetail = (await API.get(`/quotations/${q.id}`)).quotation;
        await loadAll();
        render();
      } catch (err) {
        toast(err.message || 'Could not verify payment');
      }
    });
    document.getElementById('addAsset')?.addEventListener('click', () => this.assetSheet());
    document.getElementById('genAmc')?.addEventListener('click', async () => {
      const data = await API.post('/amc/generate');
      toast(`Created ${data.created} AMC visit(s)`);
      await loadAll();
      render();
    });
    document.querySelectorAll('[data-amc-ticket]').forEach((btn) => {
      btn.onclick = async () => {
        const data = await API.post(`/amc/visits/${btn.dataset.amcTicket}/ticket`);
        toast(`Ticket ${data.ticketCode}`);
        await loadAll();
        render();
      };
    });
    document.querySelectorAll('[data-inv-pay]').forEach((btn) => {
      btn.onclick = async () => {
        const inv = (state.invoices || []).find((i) => String(i.id) === btn.dataset.invPay);
        if (!inv) return;
        const amount = Number(prompt('Payment amount (INR)', String(inv.balance || 0)));
        if (!(amount > 0)) return;
        try {
          if (API.user.role === 'customer') {
            await this.payOnline({ entityType: 'invoice', entityId: inv.id, amount, description: `Invoice ${inv.code || ''}` });
          } else {
            await API.post(`/invoices/${inv.id}/pay`, { amount, method: 'UPI' });
          }
          toast('Payment verified and saved');
          await loadAll();
          render();
        } catch (err) {
          toast(err.message || 'Could not save payment');
        }
      };
    });
    document.querySelectorAll('[data-inv-cn]').forEach((btn) => {
      btn.onclick = () => {
        const inv = (state.invoices || []).find((i) => String(i.id) === btn.dataset.invCn);
        this.accountNoteSheet({
          partyType: 'client',
          noteType: 'credit',
          invoiceId: Number(btn.dataset.invCn),
          prefillAmount: inv?.balance || inv?.amount || 0
        });
      };
    });
    document.querySelectorAll('[data-inv-dn]').forEach((btn) => {
      btn.onclick = () => {
        const inv = (state.invoices || []).find((i) => String(i.id) === btn.dataset.invDn);
        this.accountNoteSheet({
          partyType: 'client',
          noteType: 'debit',
          invoiceId: Number(btn.dataset.invDn),
          prefillAmount: 0
        });
      };
    });
    document.getElementById('addVendor')?.addEventListener('click', () => this.vendorSheet());
    document.getElementById('addPo')?.addEventListener('click', () => this.poSheet());
    document.querySelectorAll('[data-grn]').forEach((btn) => {
      btn.onclick = async () => {
        const po = (state.purchaseOrders || []).find((p) => String(p.id) === btn.dataset.grn);
        if (!po) return;
        const items = (po.items || []).map((i) => ({ id: i.id, qty: Math.max(0, Number(i.qty) - Number(i.receivedQty || 0)) })).filter((i) => i.qty > 0);
        if (!items.length) return toast('Nothing left to receive');
        await API.post(`/vendors/orders/${po.id}/receive`, { items });
        toast('GRN posted to stock');
        await loadAll();
        render();
      };
    });
    document.getElementById('dbBackup')?.addEventListener('click', async () => {
      const data = await API.post('/db/backup');
      toast(`Backup saved (${Math.round(data.sizeBytes / 1024)} KB)`);
    });
    document.getElementById('remindPay')?.addEventListener('click', async () => {
      const data = await API.post('/notifications/reminders/payments');
      toast(`Queued ${data.notifications} payment reminder(s)`);
      await loadAll();
      render();
    });
    document.getElementById('remindAmc')?.addEventListener('click', async () => {
      const data = await API.post('/notifications/reminders/amc');
      toast(`Queued ${data.notifications} AMC reminder(s)`);
      await loadAll();
      render();
    });
    document.querySelectorAll('[data-asset-qr]').forEach((btn) => {
      btn.onclick = async () => {
        const data = await API.get(`/assets/${btn.dataset.assetQr}/sticker`);
        openSheet(`
          <h2>QR sticker</h2>
          <p class="meta">${esc(data.label)}</p>
          <img src="${esc(data.qrImage)}" alt="QR" width="240" height="240" style="display:block;margin:12px auto;background:#fff;padding:8px;border-radius:12px" />
          <p style="word-break:break-all;font-size:.85rem">${esc(data.url)}</p>
          <button class="btn-primary" type="button" id="openAssetScan" style="width:100%;margin-bottom:8px">Open scan page</button>
          <button class="btn-secondary" type="button" id="copyAssetUrl" style="width:100%">Copy link</button>`);
        document.getElementById('openAssetScan').onclick = () => window.open(data.url, '_blank');
        document.getElementById('copyAssetUrl').onclick = async () => {
          await navigator.clipboard.writeText(data.url);
          toast('Link copied — print QR for sticker');
        };
      };
    });
    document.querySelectorAll('[data-inv-pdf]').forEach((btn) => {
      btn.onclick = async () => {
        try {
          await DKField.sharePrint('invoice', Number(btn.dataset.invPdf));
        } catch (err) {
          toast(err.message);
        }
      };
    });
  },

  assetSheet() {
    openSheet(`
      <h2>Add site asset</h2>
      <form id="assetForm">
        <label>Client<select name="clientId" required>${(state.clients || []).map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></label>
        <label>Type<select name="assetType"><option>Extinguisher</option><option>Hydrant</option><option>Panel</option><option>Pump</option><option>Other</option></select></label>
        <label>Name<input name="name" required placeholder="ABC 6kg — Lobby" /></label>
        <label>Serial<input name="serialNo" /></label>
        <label>Location note<input name="locationNote" /></label>
        <label>Next service<input name="nextServiceDue" class="dmy-in" type="text" inputmode="numeric" placeholder="DD-MM-YY" maxlength="10" autocomplete="off" /></label>
        <label>Next refill<input name="nextRefillDue" class="dmy-in" type="text" inputmode="numeric" placeholder="DD-MM-YY" maxlength="10" autocomplete="off" /></label>
        <label>Next hydro<input name="nextHydroDue" class="dmy-in" type="text" inputmode="numeric" placeholder="DD-MM-YY" maxlength="10" autocomplete="off" /></label>
        <button class="btn-primary" type="submit" style="width:100%">Save asset</button>
      </form>`);
    document.getElementById('assetForm').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const clientId = Number(fd.get('clientId'));
      const client = state.clients.find((c) => c.id === clientId);
      await API.post('/assets', {
        clientId,
        siteId: client?.sites?.[0]?.id || null,
        assetType: fd.get('assetType'),
        name: fd.get('name'),
        serialNo: fd.get('serialNo'),
        locationNote: fd.get('locationNote'),
        nextServiceDue: parseDmyToIso(fd.get('nextServiceDue')) || null,
        nextRefillDue: parseDmyToIso(fd.get('nextRefillDue')) || null,
        nextHydroDue: parseDmyToIso(fd.get('nextHydroDue')) || null
      });
      closeSheet();
      toast('Asset saved');
      await loadAll();
      render();
    };
  },

  vendorSheet() {
    openSheet(`
      <h2>Add vendor</h2>
      <form id="vendorForm">
        <label>Name<input name="name" required /></label>
        <label>Phone<input name="phone" /></label>
        <label>Email<input name="email" /></label>
        <label>GSTIN<input name="gstin" /></label>
        <button class="btn-primary" type="submit" style="width:100%">Save</button>
      </form>`);
    document.getElementById('vendorForm').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      await API.post('/vendors', Object.fromEntries(fd.entries()));
      closeSheet();
      toast('Vendor added');
      await loadAll();
      render();
    };
  },

  poSheet(preselectVendorId) {
    const sug = state.reorderSuggestions?.[0];
    const vendors = state.vendors || [];
    openSheet(`
      <h2>New purchase order</h2>
      <form id="poForm">
        <label>Search vendor<input type="search" id="poVendorFilter" placeholder="Type to filter vendors…" /></label>
        <label>Vendor
          <select name="vendorId" id="poVendorId" required>
            <option value="">Select vendor</option>
            ${vendors
              .map(
                (v) =>
                  `<option value="${v.id}" ${String(preselectVendorId) === String(v.id) ? 'selected' : ''}>${esc(v.name)}${v.gstin ? ' · ' + esc(v.gstin) : ''}</option>`
              )
              .join('')}
          </select>
        </label>
        <label>Search material<input type="search" id="poMatFilter" placeholder="SKU / name…" /></label>
        <label>Material
          <select name="materialId" id="poMaterialId">
            ${(state.materials || [])
              .slice(0, 200)
              .map(
                (m) =>
                  `<option value="${m.id}" ${sug && sug.materialId === m.id ? 'selected' : ''}>${esc(m.sku)} · ${esc(m.name)}</option>`
              )
              .join('')}
          </select>
        </label>
        <label>Qty<input name="qty" type="number" min="0.01" step="0.01" value="${sug?.suggestQty || 100}" /></label>
        <label>Rate ₹<input name="rate" type="number" min="0" step="0.01" value="${sug ? '' : ''}" placeholder="Uses catalog rate if blank" /></label>
        <label>Notes<input name="notes" placeholder="Optional" /></label>
        <button class="btn-primary" type="submit" style="width:100%">Create PO</button>
      </form>`);
    const filterSelect = (inputId, selectId, getText) => {
      const input = document.getElementById(inputId);
      const sel = document.getElementById(selectId);
      if (!input || !sel) return;
      const all = [...sel.options].map((o) => ({ value: o.value, text: o.textContent, selected: o.selected }));
      input.oninput = () => {
        const q = input.value.trim().toLowerCase();
        sel.innerHTML = all
          .filter((o) => !q || o.text.toLowerCase().includes(q) || !o.value)
          .map((o) => `<option value="${o.value}">${esc(o.text)}</option>`)
          .join('');
      };
    };
    filterSelect('poVendorFilter', 'poVendorId');
    filterSelect('poMatFilter', 'poMaterialId');
    document.getElementById('poForm').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const vendorId = Number(fd.get('vendorId'));
      if (!vendorId) return toast('Select a vendor');
      const materialId = Number(fd.get('materialId'));
      const mat = state.materials.find((m) => m.id === materialId);
      const rate = fd.get('rate') !== '' && fd.get('rate') != null ? Number(fd.get('rate')) : mat?.rate || 0;
      const data = await API.post('/vendors/orders', {
        vendorId,
        notes: fd.get('notes') || undefined,
        items: [{ materialId, qty: Number(fd.get('qty')), rate, description: mat?.name }]
      });
      closeSheet();
      toast(`PO ${data.code || ''} created`);
      await loadAll();
      render();
    };
  },

  accountNoteSheet({ partyType = 'client', invoiceId = null, noteType = 'credit', prefillAmount = 0 } = {}) {
    const clients = state.clients || [];
    const vendors = state.vendors || [];
    const invoices = state.invoices || [];
    openSheet(`
      <h2>${noteType === 'debit' ? 'Debit' : 'Credit'} note</h2>
      <form id="accountNoteForm" class="login-form">
        <label>Party type
          <select name="partyType" id="anPartyType">
            <option value="client" ${partyType === 'client' ? 'selected' : ''}>Client</option>
            <option value="vendor" ${partyType === 'vendor' ? 'selected' : ''}>Vendor</option>
          </select>
        </label>
        <label>Note type
          <select name="noteType">
            <option value="credit" ${noteType === 'credit' ? 'selected' : ''}>Credit note</option>
            <option value="debit" ${noteType === 'debit' ? 'selected' : ''}>Debit note</option>
          </select>
        </label>
        <label>Party
          <select name="partyId" id="anPartyId" required>
            ${
              partyType === 'vendor'
                ? vendors.map((v) => `<option value="${v.id}">${esc(v.name)}</option>`).join('')
                : clients.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')
            }
          </select>
        </label>
        <label>Linked invoice (optional)
          <select name="invoiceId">
            <option value="">None</option>
            ${invoices
              .filter((i) => i.status !== 'CreditNote')
              .map(
                (i) =>
                  `<option value="${i.id}" ${String(invoiceId) === String(i.id) ? 'selected' : ''}>${esc(i.code)} · ${esc(i.client)} · ${money(i.amount)}</option>`
              )
              .join('')}
          </select>
        </label>
        <label>Amount ₹<input name="amount" type="number" min="0.01" step="0.01" value="${prefillAmount || ''}" required /></label>
        <label>GST %
          <select name="gstPct"><option value="0">0%</option><option value="18" selected>18%</option></select>
        </label>
        <label>Reason<textarea name="reason" rows="2" placeholder="Rate difference / return / short supply…"></textarea></label>
        <button class="btn-primary" type="submit" style="width:100%">Save note</button>
      </form>`);
    const refreshParties = () => {
      const type = document.getElementById('anPartyType').value;
      const sel = document.getElementById('anPartyId');
      const list = type === 'vendor' ? vendors : clients;
      sel.innerHTML = list.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('');
    };
    document.getElementById('anPartyType').onchange = refreshParties;
    if (invoiceId) {
      const inv = invoices.find((i) => String(i.id) === String(invoiceId));
      if (inv?.clientId) {
        document.getElementById('anPartyType').value = 'client';
        refreshParties();
        document.getElementById('anPartyId').value = String(inv.clientId);
      }
    }
    document.getElementById('accountNoteForm').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const data = await API.post('/account-notes', {
          partyType: fd.get('partyType'),
          noteType: fd.get('noteType'),
          partyId: Number(fd.get('partyId')),
          invoiceId: fd.get('invoiceId') ? Number(fd.get('invoiceId')) : null,
          amount: Number(fd.get('amount')),
          gstPct: Number(fd.get('gstPct')),
          reason: fd.get('reason') || undefined
        });
        closeSheet();
        toast(`${data.note.code} saved`);
        state.accountNotes = [data.note, ...(state.accountNotes || [])];
        await loadAll();
        render();
      } catch (err) {
        toast(err.message);
      }
    };
  },

  raInvoiceSheet(quoteId) {
    const q = state.quoteDetail || state.quotations.find((x) => String(x.id) === String(quoteId));
    if (!q) return toast('Open a quotation first');
    openSheet(`
      <h2>Running Account / milestone bill</h2>
      <p class="meta">${esc(q.code)} · quote total ${money(q.amount)}</p>
      <form id="raForm" class="login-form">
        <label>Milestone label<input name="milestoneLabel" placeholder="RA Bill 1 · Slab piping done" value="RA Bill" /></label>
        <label>Certified % of quote<input name="milestonePct" type="number" min="1" max="100" step="0.01" value="40" /></label>
        <p class="muted">Or leave % and enter absolute certified amount below</p>
        <label>Certified amount ₹ (optional)<input name="certifiedAmount" type="number" min="0" step="0.01" placeholder="Overrides % if filled" /></label>
        <label>GST %
          <select name="gstPct"><option value="0">0%</option><option value="18" selected>18%</option></select>
        </label>
        <button class="btn-primary" type="submit" style="width:100%">Create RA invoice</button>
      </form>`);
    document.getElementById('raForm').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        setBusy(true, 'Creating RA bill…');
        const payload = {
          ra: true,
          milestoneLabel: fd.get('milestoneLabel') || undefined,
          gstPct: Number(fd.get('gstPct'))
        };
        const cert = fd.get('certifiedAmount');
        if (cert !== '' && cert != null) payload.certifiedAmount = Number(cert);
        else payload.milestonePct = Number(fd.get('milestonePct')) || 40;
        const data = await API.post(`/invoices/from-quotation/${q.id}`, payload);
        closeSheet();
        toast(`RA invoice ${data.invoice.code} · ${money(data.invoice.amount)}`);
        state.invoices = [data.invoice, ...(state.invoices || []).filter((i) => i.id !== data.invoice.id)];
        goView('invoices');
      } catch (err) {
        toast(err.message || 'RA bill failed');
      } finally {
        setBusy(false);
      }
    };
  },

  stockSheet(mode) {
    const mats = state.materials || [];
    openSheet(`
      <h2>${mode === 'receive' ? 'Receive stock' : 'Issue to site'}</h2>
      <form id="stockForm">
        <label>Material
          <select name="materialId" required>
            ${mats.slice(0, 200).map((m) => `<option value="${m.id}">${esc(m.sku)} · ${esc(m.name)}</option>`).join('')}
          </select>
        </label>
        <label>Qty<input name="qty" type="number" min="0.01" step="0.01" required value="10" /></label>
        ${
          mode === 'issue'
            ? `<label>Site
                <select name="siteId">
                  <option value="">—</option>
                  ${(state.clients || [])
                    .flatMap((c) => (c.sites || []).map((s) => ({ ...s, client: c.name })))
                    .map((s) => `<option value="${s.id}">${esc(s.client)} · ${esc(s.name)}</option>`)
                    .join('')}
                </select>
              </label>`
            : ''
        }
        <label>Notes<input name="notes" /></label>
        <button class="btn-primary" type="submit" style="width:100%">Save</button>
      </form>`);
    document.getElementById('stockForm').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const body = {
        materialId: Number(fd.get('materialId')),
        qty: Number(fd.get('qty')),
        notes: fd.get('notes'),
        siteId: fd.get('siteId') ? Number(fd.get('siteId')) : null
      };
      await API.post(mode === 'receive' ? '/inventory/receive' : '/inventory/issue', body);
      closeSheet();
      toast(mode === 'receive' ? 'Stock received' : 'Stock issued');
      await loadAll();
      render();
    };
  },

  galleryHtml(photos) {
    if (!photos.length) {
      return `<div class="empty"><h3>No photos yet</h3><p>Upload from office, or photos partners send when completing a job will show here.</p></div>`;
    }
    return `<div class="work-gallery">${photos
      .map((p) => {
        const src = p.photoData || p.photoPath || '';
        return `<figure class="work-gallery-item">
          ${src ? `<img src="${esc(src)}" alt="" data-gallery-src="${esc(src)}" />` : '<div class="work-gallery-ph">No preview</div>'}
          <figcaption><strong>${esc(p.userName || 'Team')}</strong> ${esc(p.capturedAt ? String(p.capturedAt).slice(0, 16).replace('T', ' ') : '')}
            <small>${esc([p.notes, p.ticketCode, p.workTitle].filter(Boolean).join(' · '))}</small></figcaption>
        </figure>`;
      })
      .join('')}</div>`;
  },

  async openWorkGallery({ workId, clientId, title }) {
    setBusy(true, 'Loading photos…');
    let photos = [];
    try {
      const data = workId
        ? await API.get(`/works/${workId}/photos`)
        : await API.get(`/clients/${clientId}/gallery`);
      photos = data.photos || [];
    } catch (err) {
      toast(err.message);
      setBusy(false);
      return;
    }
    setBusy(false);
    const canUpload = API.user?.role === 'admin' || API.user?.role === 'manager' || API.user?.role === 'resource';
    openSheet(`
      <h2>${esc(title || 'Work gallery')}</h2>
      <p class="meta">Office uploads and partner job photos for this site.</p>
      ${
        canUpload
          ? `<form id="workPhotoForm">
              <label>Add photo<input name="photo" type="file" accept="image/*" capture="environment" required /></label>
              <label>Note<input name="notes" placeholder="What is in this photo" /></label>
              <button class="btn-primary" type="submit" style="width:100%">Upload photo</button>
            </form>`
          : ''
      }
      <div id="workGalleryBody">${this.galleryHtml(photos)}</div>`);
    document.querySelectorAll('#workGalleryBody img[data-gallery-src]').forEach((img) => {
      img.onclick = () =>
        openFileViewer({
          title: title || 'Site photo',
          data: img.dataset.gallerySrc,
          mime: 'image/jpeg',
          fileName: 'site-photo.jpg'
        });
    });
    const form = document.getElementById('workPhotoForm');
    if (!form) return;
    form.onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const file = fd.get('photo');
      if (!file || !file.size) return toast('Choose a photo');
      try {
        setBusy(true, 'Uploading photo…');
        const photoData = await compressImageFile(file, 1400, 0.72);
        const body = { photoData, notes: fd.get('notes') || 'Site photo' };
        const data = workId
          ? await API.post(`/works/${workId}/photos`, body)
          : await API.post(`/clients/${clientId}/gallery`, body);
        toast('Photo added');
        const bodyEl = document.getElementById('workGalleryBody');
        if (bodyEl) bodyEl.innerHTML = this.galleryHtml(data.photos || []);
        form.reset();
        const list = await API.get('/works').catch(() => null);
        if (list) state.works = list.works || state.works;
      } catch (err) {
        toast(err.message);
      } finally {
        setBusy(false);
      }
    };
  },

  addWorkSheet() {
    openSheet(`
      <h2>New site work</h2>
      <form id="workForm">
        <label>Title<input name="title" required /></label>
        <label>Client
          <select name="clientId" required>
            ${(state.clients || []).map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}
          </select>
        </label>
        <label>Team<input name="team" value="Field" /></label>
        <label>Due date<input name="dueDate" class="dmy-in" type="text" inputmode="numeric" placeholder="DD-MM-YY" maxlength="10" autocomplete="off" /></label>
        <button class="btn-primary" type="submit" style="width:100%">Create</button>
      </form>`);
    document.getElementById('workForm').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      await API.post('/works', {
        title: fd.get('title'),
        clientId: Number(fd.get('clientId')),
        team: fd.get('team'),
        dueDate: parseDmyToIso(fd.get('dueDate')) || fd.get('dueDate')
      });
      closeSheet();
      toast('Site work created');
      await loadAll();
      goView('works');
    };
  },

  addBankSheet() {
    openSheet(`
      <h2>Add bank account</h2>
      <form id="bankForm">
        <label>Bank name<input name="bank" required /></label>
        <label>Type<input name="type" value="Current account" /></label>
        <label>Last 4 digits<input name="suffix" required maxlength="4" /></label>
        <button class="btn-primary" type="submit" style="width:100%">Save</button>
      </form>`);
    document.getElementById('bankForm').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      await API.post('/banks', { bank: fd.get('bank'), type: fd.get('type'), suffix: fd.get('suffix') });
      closeSheet();
      toast('Bank added');
      state.banks = (await API.get('/banks')).accounts;
      render();
    };
  }
};
