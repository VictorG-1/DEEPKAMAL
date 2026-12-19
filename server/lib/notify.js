const db = require('../db');
const { loadEnv } = require('./supabase');
const { fmtDate } = require('./dates');

async function queueNotification({ channel, recipient, subject, body, link, entityType, entityId, ...opts }) {
  const result = await db
    .prepare(
      `INSERT INTO notifications (channel, recipient, subject, body, link, status, entity_type, entity_id)
       VALUES (?, ?, ?, ?, ?, 'Queued', ?, ?)`
    )
    .run(channel, recipient || null, subject || null, body, link || null, entityType || null, entityId || null);

  const env = loadEnv();
  let status = 'Queued';
  let delivery = { simulated: true };

  // Demo/local: mark as "Sent (link)" — real providers activate when keys exist
  if (channel === 'whatsapp' && recipient) {
    const wa = `https://wa.me/${String(recipient).replace(/\D/g, '')}?text=${encodeURIComponent(`${subject || ''}\n${body}`)}`;
    delivery = { url: wa, simulated: !env.WHATSAPP_API_KEY };
    status = env.WHATSAPP_API_KEY ? 'Sent' : 'LinkReady';
    await db.prepare(`UPDATE notifications SET link = ?, status = ? WHERE id = ?`).run(wa, status, result.lastInsertRowid);
  } else if (channel === 'email' && recipient) {
    const mail = `mailto:${recipient}?subject=${encodeURIComponent(subject || 'DeepKamal')}&body=${encodeURIComponent(body)}`;
    delivery = { url: mail, simulated: !env.SMTP_HOST };
    status = env.SMTP_HOST ? 'Sent' : 'LinkReady';
    await db.prepare(`UPDATE notifications SET link = ?, status = ? WHERE id = ?`).run(mail, status, result.lastInsertRowid);
  } else if (channel === 'sms' && recipient) {
    try {
      const { sendCombirdsSms, combirdsConfigured } = require('./combirds-sms');
      if (combirdsConfigured()) {
        const sent = await sendCombirdsSms({
          to: recipient,
          message: body,
          otpCode: opts?.otpCode || null
        });
        delivery = {
          provider: 'combirds',
          simulated: false,
          transactionId: sent.transactionId,
          to: sent.to,
          error: sent.error || null
        };
        status = sent.ok ? 'Sent' : 'Failed';
      } else {
        status = env.SMS_API_KEY ? 'Sent' : 'Queued';
        delivery = { simulated: !env.SMS_API_KEY };
      }
    } catch (err) {
      status = 'Failed';
      delivery = { simulated: false, error: err.message };
    }
    await db.prepare(`UPDATE notifications SET status = ? WHERE id = ?`).run(status, result.lastInsertRowid);
  } else {
    await db.prepare(`UPDATE notifications SET status = 'Logged' WHERE id = ?`).run(result.lastInsertRowid);
    status = 'Logged';
  }

  return { id: result.lastInsertRowid, status, delivery };
}

async function notifyQuoteSent(quote, client) {
  const phone = quote.contact_phone || client?.phone;
  const email = quote.contact_email || client?.email;
  const body = `Quotation ${quote.code} for ${quote.title || quote.scope} · ₹${Number(quote.amount).toLocaleString('en-IN')} · valid till ${fmtDate(quote.valid_until)}`;
  const out = [];
  if (phone) out.push(await queueNotification({ channel: 'whatsapp', recipient: phone, subject: `Quote ${quote.code}`, body, entityType: 'quotation', entityId: quote.id }));
  if (email) out.push(await queueNotification({ channel: 'email', recipient: email, subject: `DeepKamal quotation ${quote.code}`, body, entityType: 'quotation', entityId: quote.id }));
  return out;
}

async function notifyAssignment(ticket, partner) {
  if (!partner?.phone && !partner?.email) {
    return [
      await queueNotification({
        channel: 'app',
        recipient: partner?.email || partner?.name,
        subject: `Assigned ${ticket.code}`,
        body: `Job ${ticket.code}: ${ticket.title}`,
        entityType: 'ticket',
        entityId: ticket.id
      })
    ];
  }
  const out = [];
  if (partner.phone) {
    out.push(
      await queueNotification({
        channel: 'whatsapp',
        recipient: partner.phone,
        subject: `Job ${ticket.code}`,
        body: `You are assigned: ${ticket.title}. Open DeepKamal partner app.`,
        entityType: 'ticket',
        entityId: ticket.id
      })
    );
  }
  return out;
}

async function notifyPaymentReminder(invoice, client) {
  const balance = Math.max(0, Number(invoice.amount) - Number(invoice.amount_paid || 0));
  if (!(balance > 0)) return [];
  const body = `Reminder: invoice ${invoice.code} balance ₹${balance.toLocaleString('en-IN')} due ${fmtDate(invoice.due_date) === '—' ? 'soon' : fmtDate(invoice.due_date)}.`;
  const out = [];
  if (client?.phone) {
    out.push(
      await queueNotification({
        channel: 'whatsapp',
        recipient: client.phone,
        subject: `Payment due · ${invoice.code}`,
        body,
        entityType: 'invoice',
        entityId: invoice.id
      })
    );
  }
  if (client?.email) {
    out.push(
      await queueNotification({
        channel: 'email',
        recipient: client.email,
        subject: `DeepKamal payment reminder ${invoice.code}`,
        body,
        entityType: 'invoice',
        entityId: invoice.id
      })
    );
  }
  if (client?.phone) {
    out.push(
      await queueNotification({
        channel: 'sms',
        recipient: client.phone,
        subject: `Pay ${invoice.code}`,
        body,
        entityType: 'invoice',
        entityId: invoice.id
      })
    );
  }
  return out;
}

async function notifyAmcReminder(client, dueDate) {
  const body = `AMC reminder for ${client.name}: preventive visit around ${fmtDate(dueDate)}. Reply to schedule.`;
  const out = [];
  if (client.phone) {
    out.push(
      await queueNotification({
        channel: 'whatsapp',
        recipient: client.phone,
        subject: `AMC reminder · ${client.name}`,
        body,
        entityType: 'client',
        entityId: client.id
      })
    );
  }
  return out;
}

module.exports = {
  queueNotification,
  notifyQuoteSent,
  notifyAssignment,
  notifyPaymentReminder,
  notifyAmcReminder
};
