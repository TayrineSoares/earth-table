// Helper: turn cents into "$12.34 CAD"
function formatMoney(cents) {
  if (!Number.isFinite(cents)) return "$0.00 CAD";
  const dollars = (cents / 100).toFixed(2);
  return `$${dollars} CAD`;
}

function withHst(amount) {
  return `${amount} + HST`;
}

function formatMoneyHst(cents) {
  return withHst(formatMoney(cents));
}

const { mealsAWeek, mealPlanPhrase, formatFulfillmentLine } = require('../queries/subscriptionWeek');
const {
  PAUSE_CANCEL_BY,
  MEAL_LOCK_BY,
  RESUME_BY,
  CHARGE_DAY_TIME,
  PICKUP_ADDRESS,
  UNCHANGED_MEALS,
} = require('../emails/subscriptionEmailSpec');

function formatDollars(cents) {
  return `$${((Number(cents) || 0) / 100).toFixed(2)}`;
}

/** Split delivery special_note into Address + Notes (matches frontend specialNote.js). */
function splitDeliverySpecialNote(raw) {
  const text = String(raw || '').replace(/\r\n/g, '\n').trim();
  if (!text) return { address: '', notes: '' };
  if (/^Address:\s*/i.test(text) || /^Notes:\s*/i.test(text)) {
    if (/^Address:\s*/i.test(text)) {
      const after = text.replace(/^Address:\s*/i, '');
      const parts = after.split(/\n\s*Notes:\s*/i);
      return {
        address: String(parts[0] || '').trim(),
        notes: String(parts[1] || '').trim(),
      };
    }
    return { address: '', notes: text.replace(/^Notes:\s*/i, '').trim() };
  }
  return { address: text, notes: '' };
}

/** KV rows for delivery street address + optional notes (no "Address:" markers). */
function deliveryAddressNotesRows(raw, { last = true } = {}) {
  const { address, notes } = splitDeliverySpecialNote(raw);
  const street = address || '—';
  if (notes) {
    return `${kvRow('Address', street)}${kvRow('Notes', notes, { last })}`;
  }
  return `${kvRow('Address', street, { last })}`;
}

function deliveryAddressNotesText(raw) {
  const { address, notes } = splitDeliverySpecialNote(raw);
  const street = address || '—';
  if (notes) return `Address: ${street}\nNotes: ${notes}`;
  return `Address: ${street}`;
}

/** Pickup / delivery + address/notes block for resume & plan-change box emails. */
function boxFulfillmentHtml({ delivery, deliveryLabel, pickupSlot, specialNote } = {}) {
  const sunday = deliveryLabel || 'Sunday';
  const line = formatFulfillmentLine({
    delivery: !!delivery,
    deliveryLabel: sunday,
    pickupSlot,
  });
  const raw = String(specialNote || '').trim();
  if (delivery) {
    return card(kvTable(`
      ${kvRow('Next box', line)}
      ${deliveryAddressNotesRows(raw)}
    `));
  }
  return card(kvTable(`
    ${kvRow('Next box', line)}
    ${kvRow('Address', PICKUP_ADDRESS, { last: !raw })}
    ${raw ? kvRow('Notes', raw, { last: true }) : ''}
  `));
}

function boxFulfillmentText({ delivery, deliveryLabel, pickupSlot, specialNote } = {}) {
  const sunday = deliveryLabel || 'Sunday';
  const line = formatFulfillmentLine({
    delivery: !!delivery,
    deliveryLabel: sunday,
    pickupSlot,
  });
  const raw = String(specialNote || '').trim();
  if (delivery) {
    return `\n\nNext box: ${line}\n${deliveryAddressNotesText(raw)}`;
  }
  return `\n\nNext box: ${line}\nAddress: ${PICKUP_ADDRESS}${raw ? `\nNotes: ${raw}` : ''}`;
}

function appUrl(path) {
  const base = String(process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

function ctaLink(href, label) {
  return `<p style="margin:0 0 24px; font-family:${FONT};"><a href="${href}" style="color:${C_AMBER}; font-weight:700; font-size:15px; line-height:1.55; text-decoration:underline;">${label}</a></p>`;
}

function sundayDatePart(label) {
  const raw = String(label || '').trim();
  const stripped = raw.replace(/^Sunday,?\s*/i, '').trim();
  return stripped || raw || 'this week';
}

/** "this Sunday" or "this Sunday, September 20" — never "this Sunday, Sunday". */
function thisSundayPhrase(label) {
  const part = sundayDatePart(label);
  if (!part || /^sunday$/i.test(part) || /^this week$/i.test(part)) return 'this Sunday';
  return `this Sunday, ${part}`;
}

function ThisSundayPhrase(label) {
  const phrase = thisSundayPhrase(label);
  return phrase.charAt(0).toUpperCase() + phrase.slice(1);
}

function nextSundayPhrase(label) {
  const part = sundayDatePart(label);
  if (!part || /^sunday$/i.test(part) || /^this week$/i.test(part)) return 'next Sunday';
  return `next Sunday, ${part}`;
}

function formatPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  const d = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
  if (d.length === 10) return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
  return String(phone || '').trim() || '—';
}

function itemLineName(item, fallback = 'Item') {
  return item.slug || item.name || item.products?.slug || item.products?.name || fallback;
}

function itemQtyLine(item, fallback = 'Item') {
  const qty = Number(item.quantity) || 1;
  return `${itemLineName(item, fallback)} x ${qty}`;
}

function itemLinesHtml(items, fallback) {
  return (items || []).map((item) => itemQtyLine(item, fallback)).join('<br/>');
}

function itemLinesText(items, fallback) {
  return (items || []).map((item) => itemQtyLine(item, fallback)).join('\n');
}

// helper so multi-line notes render nicely in HTML
const nl2br = (s = "") => String(s).replace(/\n/g, "<br/>");

// TAX
const HST_RATE = 0.13;

const parseBuyerStripeInfo = (buyerStripeInfo) => {
  try {
    return typeof buyerStripeInfo === "string"
      ? JSON.parse(buyerStripeInfo)
      : buyerStripeInfo || {};
  } catch {
    return {};
  }
};

const getPostalFromBuyerInfo = (buyerStripeInfo) => {
  return parseBuyerStripeInfo(buyerStripeInfo)?.delivery_meta?.postal_code || "—";
};

function namesMatch(a, b) {
  return String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
}

function customerNamesFromOrder(order = {}) {
  const user = order.user || {};
  const account = [user.first_name, user.last_name].filter(Boolean).join(" ").trim();
  const stripe = parseBuyerStripeInfo(order.buyer_stripe_payment_info);
  const card = String(
    order.cardholder_name || stripe.customer_name || order.buyer_name || ""
  ).trim();
  return {
    customerName: account || card || "—",
    cardholderName: account && card && !namesMatch(account, card) ? card : "",
  };
}

// STRICT: read fee_cents_server (pre-tax) from Stripe meta and compute tax-included
const getDeliveryFeeFromBuyerInfoStrict = (buyerStripeInfo) => {
  const parsed = parseBuyerStripeInfo(buyerStripeInfo);
  const preTax = Number(parsed?.delivery_meta?.fee_cents_server) || 0;
  const withTax = preTax > 0 ? Math.round(preTax * (1 + HST_RATE)) : 0;
  return { preTaxCents: preTax, withTaxCents: withTax };
};

// ---------------------------------------------------------------------------
// HTML email chrome (table layout, inline styles only — Outlook/Gmail safe)
// ---------------------------------------------------------------------------
const FONT = "Arial, Helvetica, sans-serif";
const C_AMBER = "#BE7200";
const C_AMBER_LIGHT = "#EDA413";
const C_CREAM = "#FFFBF3";
const C_INK = "#1A1A1A";
const C_MUTED = "#6B6258";
const C_PAGE = "#F4F1EA";
const C_LINE = "#EEDCC0";
const C_WHITE = "#FFFFFF";

// Stacked lockup (high-logo-2.png).
// Production uses a public https URL so Gmail/Outlook can load it.
// Local/dev falls back to an inline CID attachment from backend/assets/email/.
// Override with EMAIL_LOGO_URL if needed.
function getEmailLogoUrl() {
  if (process.env.EMAIL_LOGO_URL) return process.env.EMAIL_LOGO_URL;
  const frontend = String(process.env.FRONTEND_URL || '').replace(/\/+$/, '');
  if (frontend && !/localhost|127\.0\.0\.1/.test(frontend)) {
    return `${frontend}/email/high-logo-2.png`;
  }
  return 'cid:earth-table-logo';
}

function spacer(px = 24) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;"><tr><td style="height:${px}px; line-height:${px}px; font-size:1px;">&nbsp;</td></tr></table>`;
}

const QUESTIONS_FOOTER_HTML = `Questions? Email us at <a href="mailto:hello@earthtableco.ca" style="color:${C_AMBER}; text-decoration:underline;">hello@earthtableco.ca</a>.`;

const MAILING_ADDRESS_HTML = '77 Woodstream Blvd, Vaughan, ON';
const MAILING_ADDRESS_TEXT = 'Earth Table Co., 77 Woodstream Blvd, Vaughan, ON';

function wrapEmail(inner, { preheader, replyOk: _replyOk, title, unsubscribeHref } = {}) {
  // Always point people to hello@ — do not ask them to reply to the message.
  const footerCopy = QUESTIONS_FOOTER_HTML;
  const unsub = String(unsubscribeHref || '').trim();
  const unsubLine = unsub
    ? `<p style="margin:12px 0 0; font-size:12px; line-height:1.5; color:${C_MUTED}; font-family:${FONT};"><a href="${unsub.replace(/"/g, '&quot;')}" style="color:${C_AMBER}; text-decoration:underline;">Unsubscribe from reminder emails</a></p>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <title>${title || "Earth Table"}</title>
  <!--[if mso]>
  <style type="text/css">
    table { border-collapse: collapse; }
    td, p, a, h1, h2, li { font-family: Arial, Helvetica, sans-serif !important; }
  </style>
  <![endif]-->
</head>
<body style="margin:0; padding:0; background-color:${C_PAGE};">
  ${preheader
    ? `<div style="display:none; max-height:0; overflow:hidden; mso-hide:all; font-size:1px; line-height:1px; color:${C_PAGE};">${preheader}</div>`
    : ""}
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${C_PAGE};">
    <tr>
      <td align="center" style="padding:24px 12px;">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%; max-width:600px;">
          <tr>
            <td align="center" bgcolor="${C_WHITE}" style="padding:32px 24px 24px; background-color:${C_WHITE};">
              <img src="${getEmailLogoUrl()}" width="140" alt="Earth Table Co" style="display:block; margin:0 auto; width:140px; max-width:140px; height:auto; border:0; outline:none; text-decoration:none;">
            </td>
          </tr>
          <tr>
            <td bgcolor="${C_AMBER}" style="height:4px; line-height:4px; font-size:1px; background-color:${C_AMBER};">&nbsp;</td>
          </tr>
          <tr>
            <td bgcolor="${C_AMBER_LIGHT}" style="height:2px; line-height:2px; font-size:1px; background-color:${C_AMBER_LIGHT};">&nbsp;</td>
          </tr>
          <tr>
            <td bgcolor="${C_WHITE}" style="padding:32px 28px 8px; background-color:${C_WHITE}; font-family:${FONT}; color:${C_INK};">
              ${inner}
            </td>
          </tr>
          <tr>
            <td bgcolor="${C_CREAM}" style="padding:22px 28px 28px; background-color:${C_CREAM}; font-family:${FONT};">
              <p style="margin:0 0 6px; font-size:13px; line-height:1.5; color:${C_INK}; font-family:${FONT};">Earth Table Co.</p>
              <p style="margin:0 0 6px; font-size:12px; line-height:1.5; color:${C_MUTED}; font-family:${FONT};">${MAILING_ADDRESS_HTML}</p>
              <p style="margin:0; font-size:12px; line-height:1.5; color:${C_MUTED}; font-family:${FONT};">${footerCopy}</p>
              ${unsubLine}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function eyebrow(text) {
  return `<p style="margin:0 0 8px; font-size:11px; letter-spacing:0.14em; text-transform:uppercase; color:${C_AMBER}; font-weight:700; font-family:${FONT};">${text}</p>`;
}

function h1(text) {
  return `<h1 style="margin:0 0 10px; font-size:24px; line-height:1.25; color:${C_INK}; font-weight:700; font-family:${FONT};">${text}</h1>`;
}

function h2(text) {
  return `<h2 style="margin:0 0 12px; font-size:12px; letter-spacing:0.12em; text-transform:uppercase; color:${C_AMBER}; font-weight:700; font-family:${FONT};">${text}</h2>`;
}

function intro(text) {
  return `<p style="margin:0 0 24px; font-size:15px; line-height:1.55; color:${C_MUTED}; font-family:${FONT};">${text}</p>`;
}

function card(inner) {
  return `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;">
    <tr>
      <td bgcolor="${C_CREAM}" style="background-color:${C_CREAM}; border:1px solid ${C_LINE}; padding:18px 20px; font-family:${FONT};">
        ${inner}
      </td>
    </tr>
  </table>
  ${spacer(24)}`;
}

function kvTable(inner) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;">${inner}</table>`;
}

function kvRow(label, value, { last = false, highlight = false } = {}) {
  const border = last ? "none" : `1px solid ${C_LINE}`;
  const labelColor = highlight ? C_AMBER : C_MUTED;
  const valueColor = highlight ? C_AMBER : C_INK;
  const valueSize = highlight ? "16px" : "14px";
  const weight = highlight ? 700 : 600;
  const pad = highlight ? "12px" : "10px";
  return `<tr>
    <td style="padding:${pad} 12px ${pad} 0; border-bottom:${border}; font-size:14px; line-height:1.4; color:${labelColor}; font-weight:${highlight ? 700 : 400}; font-family:${FONT}; vertical-align:top;">${label}</td>
    <td style="padding:${pad} 0; border-bottom:${border}; font-size:${valueSize}; line-height:1.4; color:${valueColor}; font-weight:${weight}; font-family:${FONT}; text-align:right; vertical-align:top;">${value}</td>
  </tr>`;
}

function rowHtml(label, value, last = false) {
  return kvRow(label, value, { last });
}

function highlightRowHtml(label, value, last = false) {
  return kvRow(label, value, { last, highlight: true });
}

function heroBanner(label, amount, note = "") {
  return `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;">
    <tr>
      <td bgcolor="${C_AMBER}" style="background-color:${C_AMBER}; padding:22px 24px;">
        <p style="margin:0 0 6px; font-size:11px; letter-spacing:0.14em; text-transform:uppercase; color:${C_CREAM}; font-family:${FONT};">${label}</p>
        <p style="margin:0; font-size:32px; line-height:1.15; font-weight:700; color:${C_CREAM}; font-family:${FONT};">${amount}</p>
        ${note
          ? `<p style="margin:12px 0 0; font-size:13px; line-height:1.45; color:${C_CREAM}; font-family:${FONT};">${note}</p>`
          : ""}
      </td>
    </tr>
  </table>
  ${spacer(24)}`;
}

function payoutBreakdownLabels(audience = "admin") {
  const admin = audience === "admin";
  return {
    earnings: "Total earnings",
    credit: admin
      ? "Total store credit (already applied)"
      : "Total store credit (already in your wallet)",
    pay: admin ? "Amount to pay" : "Amount you will be paid (cash)",
    payText: admin ? "AMOUNT TO PAY (cash only)" : "AMOUNT YOU WILL BE PAID (cash)",
  };
}

function payoutBreakdownHtml({ cash, credit, total, audience = "admin" }) {
  const labels = payoutBreakdownLabels(audience);
  return kvTable(`
        ${rowHtml(labels.earnings, formatMoney(total))}
        ${rowHtml(labels.credit, formatMoney(credit))}
        ${highlightRowHtml("Total cash", formatMoney(cash))}
        ${highlightRowHtml(labels.pay, formatMoney(cash), true)}
  `);
}

function payoutBreakdownText({ cash, credit, total, audience = "admin" }) {
  const labels = payoutBreakdownLabels(audience);
  return `${labels.earnings}: ${formatMoney(total)}
${labels.credit}: ${formatMoney(credit)}
Total cash: ${formatMoney(cash)}
${labels.payText}: ${formatMoney(cash)}`;
}

function getOrderDiscount(order = {}) {
  const parsed = parseBuyerStripeInfo(order.buyer_stripe_payment_info);
  const meta = parsed.discount_meta || {};
  const code = String(meta.code || order.referral_code || "").trim();
  if (!code) return null;

  const kind = meta.kind || (order.referral_code ? "referral" : "promo");
  const percent = Number(meta.percent);
  const itemSubtotalCents = Number(order.item_subtotal_cents) || 0;
  let amountOffCents = Number(meta.amount_off_cents);
  if (!Number.isFinite(amountOffCents) || amountOffCents < 0) {
    const pct = Number.isFinite(percent) ? percent : kind === "referral" ? 15 : 0;
    amountOffCents = Math.round(itemSubtotalCents * pct / 100);
  }

  return {
    kind,
    label: kind === "referral" ? "Referral" : "Promo",
    code: code.toUpperCase(),
    percent: Number.isFinite(percent) ? percent : kind === "referral" ? 15 : null,
    amountOffCents,
    itemSubtotalCents,
  };
}

function listItems(order) {
  return Array.isArray(order.products) ? order.products : [];
}

function itemParts(p) {
  const qty = Number(p.quantity) || 1;
  const unit = Number(p.unit_price_cents) || 0;
  return {
    name: p.slug ?? p.name ?? "Item",
    qty,
    price: formatMoneyHst(unit * qty),
  };
}

function itemsHtml(order) {
  const rows = listItems(order)
    .map((p) => {
      const { name, qty, price } = itemParts(p);
      return rowHtml(`${name} × ${qty}`, price);
    })
    .join("");
  return kvTable(rows || rowHtml("Items", "—", true));
}

function itemsText(order) {
  const rows = listItems(order).map((p) => {
    const { name, qty, price } = itemParts(p);
    return `- ${name} × ${qty} — ${price}`;
  });
  return rows.join("\n") || "(no items)";
}

function hasOrderBreakdown(order) {
  return !!(getOrderDiscount(order) || Number(order.credit_applied_cents) > 0);
}

function totalsParts(order = {}) {
  const discount = getOrderDiscount(order);
  const itemSubtotalCents = Number(order.item_subtotal_cents) || 0;
  const creditCents = Number(order.credit_applied_cents) || 0;
  return { discount, itemSubtotalCents, creditCents };
}

function renderTotalsHtml(order, {
  totalLabel = "Total",
  subtotalLabel,
  includeBreakdown = true,
  includeTotal = true,
} = {}) {
  const { discount, itemSubtotalCents, creditCents } = totalsParts(order);
  const lines = [];
  const subtotalText = subtotalLabel
    || (discount ? "Items subtotal (before discount)" : "Subtotal");
  if (includeBreakdown && itemSubtotalCents > 0) {
    lines.push(rowHtml(subtotalText, formatMoney(itemSubtotalCents)));
  }
  if (includeBreakdown && discount) {
    const pct = discount.percent != null ? ` — ${discount.percent}% off` : "";
    lines.push(rowHtml(
      `${discount.label} (${discount.code})${pct}`,
      `−${formatMoney(discount.amountOffCents)}`
    ));
  }
  if (includeBreakdown && creditCents > 0) {
    lines.push(rowHtml("Store credit", `−${formatMoney(creditCents)}`));
  }
  if (includeTotal) {
    lines.push(highlightRowHtml(totalLabel, formatMoney(order.total_cents ?? 0), true));
  }
  if (!lines.length) return "";
  return kvTable(lines.join("\n"));
}

function renderTotalsText(order, {
  totalLabel = "Total",
  subtotalLabel,
  includeBreakdown = true,
  includeTotal = true,
} = {}) {
  const { discount, itemSubtotalCents, creditCents } = totalsParts(order);
  const lines = [];
  const subtotalText = subtotalLabel
    || (discount ? "Items subtotal (before discount)" : "Subtotal");
  if (includeBreakdown && itemSubtotalCents > 0) {
    lines.push(`${subtotalText}: ${formatMoney(itemSubtotalCents)}`);
  }
  if (includeBreakdown && discount) {
    const pct = discount.percent != null ? ` (${discount.percent}% off)` : "";
    lines.push(`${discount.label} (${discount.code})${pct}: -${formatMoney(discount.amountOffCents)}`);
  }
  if (includeBreakdown && creditCents > 0) {
    lines.push(`Store credit: -${formatMoney(creditCents)}`);
  }
  if (includeTotal) {
    lines.push(`${totalLabel}: ${formatMoney(order.total_cents ?? 0)}`);
  }
  return lines.join("\n");
}

function mutedHtml(text) {
  return `<p style="margin:8px 0 0; font-size:12px; line-height:1.45; color:${C_MUTED}; font-family:${FONT};">${text}</p>`;
}

function deliveryFeeLine(order) {
  const { preTaxCents, withTaxCents } = getDeliveryFeeFromBuyerInfoStrict(
    order.buyer_stripe_payment_info
  );
  if (preTaxCents <= 0) return { html: "", text: "" };
  const value = `${formatMoney(preTaxCents)} + HST (13%): = ${formatMoney(withTaxCents)} Total`;
  return {
    html: rowHtml("Delivery Fee", value),
    text: `Delivery Fee: ${value}`,
  };
}

function fulfillmentHtml(order) {
  const rawNote = (order.special_note || "").trim();
  if (order.delivery === true) {
    const postal = getPostalFromBuyerInfo(order.buyer_stripe_payment_info);
    const date = order.delivery_date_formatted ?? "—";
    const fee = deliveryFeeLine(order);
    const { address, notes } = splitDeliverySpecialNote(rawNote);
    const hasAddress = Boolean(address);
    const hasNotes = Boolean(notes);
    return `
      ${h2("Delivery")}
      ${card(kvTable(`
          ${rowHtml("Delivery Date & Time", `${date}, between 11:00 AM – 6:00 PM`)}
          ${fee.html}
          ${rowHtml("Delivery postal (quote)", postal, !(hasAddress || hasNotes))}
          ${hasAddress ? rowHtml("Address", nl2br(address), !hasNotes) : ""}
          ${hasNotes ? rowHtml("Notes", nl2br(notes), true) : ""}
          ${!hasAddress && !hasNotes ? rowHtml("Address", "—", true) : ""}
      `))}
    `;
  }
  const date = order.pickup_date_formatted ?? "—";
  const time = order.pickup_time_slot ?? "—";
  const pickupNotes = splitDeliverySpecialNote(rawNote).notes || rawNote;
  return `
    ${h2("Pickup")}
    ${card(kvTable(`
      ${rowHtml("Pickup Date & Time", `${date}, between ${time}`)}
      ${rowHtml("Pickup Address", "77 Woodstream Blvd, Vaughan, ON L4L 7Y7", !pickupNotes)}
      ${pickupNotes ? rowHtml("Notes", nl2br(pickupNotes), true) : ""}
    `))}
  `;
}

function fulfillmentText(order) {
  const rawNote = (order.special_note || "").trim();
  if (order.delivery === true) {
    const postal = getPostalFromBuyerInfo(order.buyer_stripe_payment_info);
    const date = order.delivery_date_formatted ?? "—";
    const fee = deliveryFeeLine(order);
    const { address, notes } = splitDeliverySpecialNote(rawNote);
    const lines = [
      "Delivery",
      `Delivery Date & Time: ${date}, between 11:00 AM – 6:00 PM`,
    ];
    if (fee.text) lines.push(fee.text);
    lines.push(`Delivery postal (quote): ${postal || "—"}`);
    lines.push(`Address: ${address || "—"}`);
    if (notes) lines.push(`Notes: ${notes}`);
    return lines.join("\n");
  }
  const date = order.pickup_date_formatted ?? "—";
  const time = order.pickup_time_slot ?? "—";
  const pickupNotes = splitDeliverySpecialNote(rawNote).notes || rawNote;
  return `Pickup
Pickup Date & Time: ${date}, between ${time}
Pickup Address: 77 Woodstream Blvd, Vaughan, ON L4L 7Y7${pickupNotes ? `\nNotes: ${pickupNotes}` : ""}`;
}

/**
 * Customer order confirmation email
 */
function renderCustomerOrderEmail(detailedOrder = {}) {
  const id = detailedOrder.id ?? "N/A";
  const status = detailedOrder.status ?? "processing";
  const subject = `Order Confirmation #${id} — Earth Table`;
  const hasBreakdown = hasOrderBreakdown(detailedOrder);

  const html = wrapEmail(`
      ${eyebrow("Order confirmation")}
      ${h1("Thank you for your order")}
      ${intro("We've received your order and it's being prepared.")}
      ${heroBanner("Total", formatMoney(detailedOrder.total_cents ?? 0), `Order #${id} · ${status}`)}
      ${h2("Order details")}
      ${card(kvTable(`
        ${rowHtml("Order ID", id)}
        ${rowHtml("Status", status, true)}
      `))}
      ${h2("Items")}
      ${card(itemsHtml(detailedOrder))}
      ${hasBreakdown
        ? `${h2("Pricing")}${card(renderTotalsHtml(detailedOrder, { includeTotal: false }))}`
        : ""}
      ${fulfillmentHtml(detailedOrder)}
  `, { preheader: `Order #${id} · ${formatMoney(detailedOrder.total_cents ?? 0)}` });

  const text = `Thank you for your order!

Order ID: ${id}
Status: ${status}
Total: ${formatMoney(detailedOrder.total_cents ?? 0)}

Items
${itemsText(detailedOrder)}
${hasBreakdown
  ? `\n${renderTotalsText(detailedOrder, { includeTotal: false })}\n`
  : "\n"}

${fulfillmentText(detailedOrder)}

Earth Table Team
${MAILING_ADDRESS_TEXT}
Questions? Email us at hello@earthtableco.ca.`;

  return { subject, html, text };
}

function partnerFirstName(partnerEarn) {
  const name = partnerEarn?.name || "Partner";
  return (partnerEarn?.first_name || name.split(" ")[0] || "Partner").trim();
}

function partnerEarnHtml(partnerEarn) {
  if (!partnerEarn) return "";
  const name = partnerEarn.name || "Partner";
  const first = partnerFirstName(partnerEarn);
  return `
      ${h2("Partner cashback")}
      ${card(kvTable(`
        ${rowHtml("Partner", name)}
        ${rowHtml("Code", partnerEarn.code || "—")}
        ${rowHtml("Items subtotal (before discount)", formatMoney(partnerEarn.item_subtotal_cents))}
        ${highlightRowHtml(`${first} cashback`, formatMoney(partnerEarn.cashback_cents), true)}
      `))}
  `;
}

function partnerEarnText(partnerEarn) {
  if (!partnerEarn) return "";
  const name = partnerEarn.name || "Partner";
  const first = partnerFirstName(partnerEarn);
  return `
Partner cashback
Partner: ${name}
Code: ${partnerEarn.code || "—"}
Items subtotal (before discount): ${formatMoney(partnerEarn.item_subtotal_cents)}
${first} cashback: ${formatMoney(partnerEarn.cashback_cents)}
`;
}

/**
 * Owner/manager notification email
 */
function renderOwnerOrderEmail(detailedOrder = {}, extras = {}) {
  const id = detailedOrder.id ?? "N/A";
  const status = detailedOrder.status ?? "processing";
  const buyerEmail = detailedOrder.buyer_email ?? "—";
  const { customerName, cardholderName } = customerNamesFromOrder(detailedOrder);
  const buyerPhone = detailedOrder.buyer_phone_number ?? "—";
  const partnerEarn = extras.partnerEarn || detailedOrder.partnerEarn || null;
  const subject = `🛒 New order #${id} — Earth Table`;

  const html = wrapEmail(`
      ${eyebrow("New order")}
      ${h1("New order received")}
      ${intro(`Order #${id} is in and ready to review.`)}
      ${heroBanner("Total", formatMoney(detailedOrder.total_cents ?? 0), `Order #${id} · ${status}`)}
      ${h2("Customer")}
      ${card(kvTable(`
        ${rowHtml("Customer", customerName)}
        ${cardholderName ? rowHtml("Cardholder", cardholderName) : ""}
        ${rowHtml("Email", buyerEmail)}
        ${rowHtml("Phone", buyerPhone)}
        ${rowHtml("Order ID", id)}
        ${rowHtml("Status", status, true)}
      `))}
      ${h2("Items")}
      ${card(itemsHtml(detailedOrder))}
      ${h2("Totals")}
      ${card(renderTotalsHtml(detailedOrder, {
        subtotalLabel: "Subtotal",
        totalLabel: "Total (including tax)",
      }))}
      ${fulfillmentHtml(detailedOrder)}
      ${partnerEarnHtml(partnerEarn)}
  `, { preheader: `New order #${id} · ${formatMoney(detailedOrder.total_cents ?? 0)}` });

  const text = `New order received!

Customer: ${customerName}${cardholderName ? `\nCardholder: ${cardholderName}` : ""}
Email: ${buyerEmail}
Phone: ${buyerPhone}
Order ID: ${id}
Status: ${status}
Total: ${formatMoney(detailedOrder.total_cents ?? 0)}

Items
${itemsText(detailedOrder)}

${renderTotalsText(detailedOrder, {
  subtotalLabel: "Subtotal",
  totalLabel: "Total (including tax)",
})}

${fulfillmentText(detailedOrder)}
${partnerEarnText(partnerEarn)}`;

  return { subject, html, text };
}

function stripHtml(s) {
  return String(s).replace(/<[^>]+>/g, "");
}

function partnerProgramRuleLists(audience = "partner", rates = {}) {
  const isPartner = audience === "partner";
  const discount = Number.isFinite(Number(rates.discount_percent))
    ? Math.round(Number(rates.discount_percent))
    : 10;
  const cashback = Number.isFinite(Number(rates.cashback_percent))
    ? Math.round(Number(rates.cashback_percent))
    : 10;
  const minCents = Number(process.env.REFERRAL_MIN_SUBTOTAL_CENTS ?? 0);
  const minDollars = Number.isFinite(minCents) && minCents > 0
    ? (minCents / 100).toFixed(0)
    : null;

  const how = [
    `Friends get <strong>${discount}% off</strong> their item subtotal (delivery and tax excluded from the discount).`,
    "They must be registered with Earth Table and logged in.",
    "It only applies to their <strong>first order ever</strong> on the site.",
  ];
  if (minDollars) {
    how.push(
      `The item subtotal must be at least <strong>$${minDollars}</strong> before discount, tax, and delivery.`
    );
  }
  how.push(
    "A referral code cannot be combined with a regular promo code.",
    isPartner
      ? "<strong>You cannot use your own referral code</strong> on your own orders."
      : "The partner <strong>cannot use their own referral code</strong> on their own orders."
  );

  return {
    how,
    cashback: [
      isPartner
        ? `You earn <strong>${cashback}% of the pre-discount item subtotal</strong> (not the discounted amount, not delivery, not tax) on orders that use your code.`
        : `The partner earns <strong>${cashback}% of the pre-discount item subtotal</strong> (not the discounted amount, not delivery, not tax) on orders that use their code.`,
      isPartner
        ? "Cashback starts as <strong>pending</strong>. On the 1st of each month, the previous month's invoice closes. You'll get an email showing <strong>cash</strong> and <strong>store credit</strong> totals separately — including who used your code. Store credit is added to your wallet automatically; cash can be marked paid after the invoice is sent."
        : "Cashback starts as pending. On the 1st of each month, the previous month's invoice closes. The partner (and admin) get an email showing cash and store credit totals separately — including who used the code. Store credit is added to the wallet automatically; cash can be marked paid after the invoice is sent.",
      isPartner
        ? "Default payout is <strong>cash</strong>, paid by Earth Table outside the site. You can switch to <strong>store credit</strong> (or back) anytime from your <strong>partner wallet</strong>. Each order keeps whatever payout type was active when that order was placed."
        : "Default payout is <strong>cash</strong>, paid by Earth Table outside the site. The partner can switch to <strong>store credit</strong> (or back) anytime from their partner wallet. Each order keeps whatever payout type was active when that order was placed.",
      isPartner
        ? "Store credit never expires and auto-applies at your own checkout."
        : "Store credit never expires and auto-applies at the partner's own checkout.",
    ],
  };
}

function ruleListHtml(items) {
  const li = `margin:0 0 10px; font-size:14px; line-height:1.5; color:${C_INK}; font-family:${FONT};`;
  return card(`
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="padding:0 0 0 4px;">
          <ul style="margin:0; padding-left:18px;">
            ${items.map((item, i) => `<li style="${li}${i === items.length - 1 ? " margin:0;" : ""}">${item}</li>`).join("")}
          </ul>
        </td></tr></table>
      `);
}

function partnerProgramRulesHtml(audience = "partner", rates = {}) {
  const { how, cashback } = partnerProgramRuleLists(audience, rates);
  return `
      ${h2("How the code works")}
      ${ruleListHtml(how)}
      ${h2("Cashback")}
      ${ruleListHtml(cashback)}
  `;
}

function partnerProgramRulesText(audience = "partner", rates = {}) {
  const { how, cashback } = partnerProgramRuleLists(audience, rates);
  return `How the code works
${how.map((item) => `- ${stripHtml(item)}`).join("\n")}

Cashback
${cashback.map((item) => `- ${stripHtml(item)}`).join("\n")}`;
}

/**
 * Partner program welcome — sent to the new partner when admin assigns a code.
 */
function renderPartnerWelcomeEmail(partner = {}, user = {}) {
  const code = String(partner.referral_code || '').toUpperCase() || '—';
  const firstName = user.first_name || 'there';
  const discount = Number.isFinite(Number(partner.discount_percent))
    ? Math.round(Number(partner.discount_percent))
    : 10;
  const cashback = Number.isFinite(Number(partner.cashback_percent))
    ? Math.round(Number(partner.cashback_percent))
    : 10;
  const rates = { discount_percent: discount, cashback_percent: cashback };

  const subject = `You're an Earth Table partner — code ${code}`;

  const html = wrapEmail(`
      ${eyebrow("Partner program")}
      ${h1("Welcome to the partner program")}
      ${intro(`Hi ${firstName}, you've been set up as an Earth Table partner.`)}
      ${heroBanner("Your referral code", code, `Share this with friends. They get ${discount}% off their first order.`)}
      ${h2("Payout")}
      ${card(kvTable(`
        ${rowHtml("Payout type", "Cash (default)", true)}
      `))}
      <p style="margin:0 0 24px; font-size:14px; line-height:1.55; color:${C_MUTED}; font-family:${FONT};">Switch to store credit anytime from your partner wallet — new orders use whatever you have selected.</p>
      ${partnerProgramRulesHtml("partner", rates)}
  `, {
    preheader: `Your Earth Table referral code is ${code}`,
    replyOk: true,
  });

  const text = `Welcome to the Earth Table partner program

Hi ${firstName}, you've been set up as an Earth Table partner.

Your referral code: ${code}
Friends get ${discount}% off. You earn ${cashback}% cashback.
Payout type: Cash (default). Switch to store credit anytime from your partner wallet — new orders use whatever you have selected.

${partnerProgramRulesText("partner", rates)}

${MAILING_ADDRESS_TEXT}
Questions? Email us at hello@earthtableco.ca.
`;

  return { subject, html, text };
}

/**
 * Admin copy when a partner is created.
 */
function renderAdminPartnerWelcomeEmail(partner = {}, user = {}) {
  const code = String(partner.referral_code || '').toUpperCase() || '—';
  const email = user.email || '—';
  const name = [user.first_name, user.last_name].filter(Boolean).join(' ') || '—';
  const phone = user.phone_number || '—';
  const discount = Number.isFinite(Number(partner.discount_percent))
    ? Math.round(Number(partner.discount_percent))
    : 10;
  const cashback = Number.isFinite(Number(partner.cashback_percent))
    ? Math.round(Number(partner.cashback_percent))
    : 10;
  const rates = { discount_percent: discount, cashback_percent: cashback };

  const subject = `New partner assigned — ${code}`;

  const html = wrapEmail(`
      ${eyebrow("Admin")}
      ${h1("New partner created")}
      ${intro("A registered user was assigned a referral code.")}
      ${heroBanner("Referral code", code)}
      ${h2("Partner")}
      ${card(kvTable(`
        ${rowHtml("Name", name)}
        ${rowHtml("Email", email)}
        ${rowHtml("Phone", phone)}
        ${rowHtml("Discount", `${discount}%`)}
        ${rowHtml("Cashback", `${cashback}%`)}
        ${rowHtml("Payout type", "Cash (default)", true)}
      `))}
      <p style="margin:0 0 24px; font-size:14px; line-height:1.55; color:${C_MUTED}; font-family:${FONT};">They can switch to store credit anytime from their partner wallet.</p>
      ${partnerProgramRulesHtml('admin', rates)}
  `, { preheader: `New partner ${code} · ${name}` });

  const text = `New partner created

Code: ${code}
Name: ${name}
Email: ${email}
Phone: ${phone}
Discount: ${discount}%
Cashback: ${cashback}%
Payout type: Cash (default). They can switch to store credit anytime from their partner wallet.

${partnerProgramRulesText('admin', rates)}
`;

  return { subject, html, text };
}

/**
 * Notify a partner that their referral code was used on an order.
 */
function renderPartnerCodeUsedEmail({
  partner = {},
  partnerUser = {},
  order = {},
  earn = {},
} = {}) {
  const code = String(partner.referral_code || order.referral_code || "").toUpperCase() || "—";
  const firstName = partnerUser.first_name || "there";
  const orderId = order.id ?? "N/A";
  const { customerName } = customerNamesFromOrder(order);

  const subject = `Your code ${code} was used — Earth Table`;

  const payoutLabel = earn.payout_type === 'credit' ? 'Store credit' : 'Cash';

  const html = wrapEmail(`
      ${eyebrow("Referral")}
      ${h1("Your referral code was used")}
      ${intro(`Hi ${firstName}, someone just placed an order with your code <strong style="color:${C_INK};">${code}</strong>.`)}
      ${heroBanner("Your cashback", formatMoney(earn.amount_cents), `Recorded as ${payoutLabel}`)}
      ${h2("Order")}
      ${card(kvTable(`
        ${rowHtml("Order ID", orderId)}
        ${rowHtml("Customer Name", customerName)}
        ${rowHtml("Items subtotal (before discount)", formatMoney(order.item_subtotal_cents), true)}
      `))}
  `, {
    preheader: `${code} earned ${formatMoney(earn.amount_cents)}`,
    replyOk: true,
  });

  const text = `Your referral code was used
Hi ${firstName}, someone just placed an order with your code ${code}.

Order ID: ${orderId}
Customer Name: ${customerName}
Items subtotal (before discount): ${formatMoney(order.item_subtotal_cents)}
Your cashback: ${formatMoney(earn.amount_cents)}
Recorded as: ${payoutLabel}
`;

  return { subject, html, text };
}

function formatOrderDateShort(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

function payoutTypeLabel(type) {
  return type === 'credit' ? 'Store credit' : 'Cash';
}

function invoiceOrderLines(orders = [], { includeCardholder = false } = {}) {
  return (orders || []).map((order) => {
    const date = formatOrderDateShort(order.order_date);
    const customer = order.customer_name || '—';
    const card = includeCardholder && order.cardholder_name ? ` (card: ${order.cardholder_name})` : '';
    const cashback = formatMoney(order.amount_cents);
    const method = order.payout_type ? payoutTypeLabel(order.payout_type) : '—';
    return `${date} — ${customer}${card} — ${cashback} (${method})`;
  });
}

function invoiceOrdersHtml(orders = [], options = {}) {
  const lines = invoiceOrderLines(orders, options);
  if (!lines.length) {
    return `<p style="margin:0 0 16px; font-size:14px; line-height:1.5; color:${C_MUTED}; font-family:${FONT};">No referred orders this period.</p>`;
  }
  const rows = lines.map((line, idx) => {
    const last = idx === lines.length - 1;
    return `<tr>
      <td style="padding:10px 0; border-bottom:${last ? "none" : `1px solid ${C_LINE}`}; font-size:14px; line-height:1.45; color:${C_INK}; font-family:${FONT};">${line}</td>
    </tr>`;
  }).join("");
  return `${card(kvTable(rows))}`;
}

/**
 * Monthly statement for the partner after month-end close.
 */
function renderPartnerMonthlyInvoiceEmail({
  invoice = {},
  partner = {},
  user = {},
  periodLabel = '',
  orders = [],
} = {}) {
  const firstName = user.first_name || 'there';
  const code = String(partner.referral_code || '').toUpperCase() || '—';
  const cash = Number(invoice.cash_cents) || 0;
  const credit = Number(invoice.credit_cents) || 0;
  const total = Number(invoice.total_cents) || cash + credit;
  const lines = invoiceOrderLines(orders);

  const subject = `Your Earth Table partner statement — ${periodLabel}`;

  const payNoteText = credit > 0
    ? 'Store credit is already in your wallet.\nYou can download a PDF or see the invoice on your profile page.'
    : 'You can download a PDF or see the invoice on your profile page.';
  const payNote = payNoteText.replace(/\n/g, '<br/>');

  const html = wrapEmail(`
      ${eyebrow("Partner statement")}
      ${h1("Your partner statement is ready")}
      ${intro(`Hi ${firstName}, ${periodLabel} is closed. Here's the cashback from orders that used <strong style="color:${C_INK};">${code}</strong>.`)}
      ${heroBanner('Amount you will be paid (cash only)', formatMoney(cash), payNote)}
      ${h2("Summary")}
      ${card(`
        ${kvTable(`
          ${rowHtml('Period', periodLabel)}
          ${rowHtml('Referral code', code, true)}
        `)}
        ${spacer(8)}
        ${payoutBreakdownHtml({ cash, credit, total, audience: 'partner' })}
      `)}
      ${h2('Referred orders')}
      ${invoiceOrdersHtml(orders)}
      <p style="margin:0 0 8px; font-size:14px; line-height:1.55; color:${C_MUTED}; font-family:${FONT};">Store credit auto-applies on your next order. Cash is paid by Earth Table outside the site.</p>
  `, {
    preheader: `${periodLabel}: ${formatMoney(cash)} cash to be paid`,
    replyOk: true,
  });

  const text = `Your partner statement is ready
Hi ${firstName}, ${periodLabel} is closed. Here's the cashback from orders that used ${code}.

AMOUNT YOU WILL BE PAID (cash only): ${formatMoney(cash)}
${payNoteText}

Period: ${periodLabel}
Referral code: ${code}
${payoutBreakdownText({ cash, credit, total, audience: 'partner' })}

Referred orders
${lines.length ? lines.map((line) => `- ${line}`).join('\n') : '- None'}

Store credit auto-applies on your next order. Cash is paid by Earth Table outside the site.

${MAILING_ADDRESS_TEXT}
Questions? Email us at hello@earthtableco.ca.
`;

  return { subject, html, text };
}

/**
 * Admin copy of the monthly partner statement.
 */
function renderAdminMonthlyInvoiceEmail({
  invoice = {},
  partner = {},
  user = {},
  periodLabel = '',
  orders = [],
} = {}) {
  const code = String(partner.referral_code || '').toUpperCase() || '—';
  const name = [user.first_name, user.last_name].filter(Boolean).join(' ') || '—';
  const email = user.email || '—';
  const cash = Number(invoice.cash_cents) || 0;
  const credit = Number(invoice.credit_cents) || 0;
  const total = Number(invoice.total_cents) || cash + credit;
  const status = cash > 0 ? 'Unpaid (cash)' : 'Credited';
  const lines = invoiceOrderLines(orders, { includeCardholder: true });
  const dueLabel = cash > 0 ? 'Amount to pay (cash only)' : 'Amount to pay';
  const creditNote = credit > 0
    ? 'Store credit is already in their wallet. You can download the PDF from the Partners tab.'
    : 'No store credit this period. You can download the PDF from the Partners tab.';

  const subject = cash > 0
    ? `Pay ${formatMoney(cash)} cash — ${code} — ${periodLabel}`
    : `Partner invoice — ${code} — ${periodLabel}`;

  const html = wrapEmail(`
      ${eyebrow("Partner invoice")}
      ${h1("Monthly partner invoice")}
      ${intro(`${periodLabel} closed for <strong style="color:${C_INK};">${code}</strong>.`)}
      ${heroBanner(dueLabel, formatMoney(cash), creditNote)}
      ${h2("Partner")}
      ${card(kvTable(`
        ${rowHtml('Partner', name)}
        ${rowHtml('Email', email)}
        ${rowHtml('Code', code)}
        ${rowHtml('Status', status, true)}
      `))}
      ${h2("Totals")}
      ${card(payoutBreakdownHtml({ cash, credit, total, audience: 'admin' }))}
      ${h2('Referred orders')}
      ${invoiceOrdersHtml(orders, { includeCardholder: true })}
  `, { preheader: `Pay ${formatMoney(cash)} cash · ${code} · ${periodLabel}` });

  const text = `Monthly partner invoice
${periodLabel} closed for ${code}.

AMOUNT TO PAY (CASH ONLY): ${formatMoney(cash)}
${creditNote}

Partner: ${name}
Email: ${email}
Code: ${code}
Status: ${status}
${payoutBreakdownText({ cash, credit, total, audience: 'admin' })}

Referred orders
${lines.length ? lines.map((line) => `- ${line}`).join('\n') : '- None'}
`;

  return { subject, html, text };
}

/**
 * First-week subscription welcome.
 */
function renderSubscriptionWelcomeEmail({
  firstName,
  mealCount,
  planPriceCents,
  delivery,
  deliveryLabel,
  pickupSlot,
  subscriptionId,
  notes,
  meals,
  addons,
  discountCode,
  discountKind,
  discountLabel,
  discountSavedCents,
  planSavedCents,
  addonSavedCents,
  addonRegularCents,
} = {}) {
  const name = firstName || 'there';
  const planWeek = mealsAWeek(mealCount);
  const planPhrase = mealPlanPhrase(mealCount);
  const sunday = deliveryLabel || 'Sunday';
  const fulfillment = formatFulfillmentLine({ delivery, deliveryLabel: sunday, pickupSlot });
  const manageHref = appUrl(`/my-subscriptions/${subscriptionId || ''}`);
  const cutoff = MEAL_LOCK_BY;
  const rawNote = String(notes || '').trim();
  const noteHtmlRows = delivery
    ? deliveryAddressNotesRows(rawNote, { last: false })
    : kvRow('Notes', rawNote || '—');
  const noteTextLines = delivery
    ? (rawNote ? deliveryAddressNotesText(rawNote) : 'Address: —')
    : `Notes: ${rawNote || '—'}`;
  const planOff = Math.max(0, Number(planSavedCents) || 0);
  const addonOff = Math.max(0, Number(addonSavedCents) || 0);
  const addonRegular = Math.max(0, Number(addonRegularCents) || 0);
  const saved = planOff + addonOff || Math.max(0, Number(discountSavedCents) || 0);
  const code = String(discountCode || '').toUpperCase();
  const savingsLabel = discountLabel
    || (code ? `${discountKind === 'promo' ? 'Promo' : discountKind === 'referral' ? 'Referral' : 'Code'} (${code})` : '');
  const label = savingsLabel || code;
  const savingsLine = saved > 0 && label
    ? `You saved ${formatDollars(saved)} this first week with ${code || savingsLabel}. Later weeks are regular price.`
    : '';
  const planDiscountRow = planOff > 0 && label
    ? kvRow(`${label} · first week only`, `−${formatDollars(planOff)}`)
    : (planOff === 0 && addonOff === 0 && saved > 0 && label
      ? kvRow(`${label} · first week only`, `−${formatDollars(saved)}`)
      : '');
  const addonHtml = itemLinesHtml(addons);
  const showAddons = addonRegular > 0 || addonOff > 0 || !!addonHtml;
  const addonRows = [
    addonRegular > 0 ? kvRow('Add-ons', formatDollars(addonRegular)) : '',
    addonOff > 0 && label ? kvRow(`${label} · first week only`, `−${formatDollars(addonOff)}`) : '',
    kvRow('Billed', cutoff, { last: true }),
  ].join('');

  const subject = `Welcome to weekly plans — your first box is ${sunday}`;

  const html = wrapEmail(`
      ${eyebrow("Weekly subscription")}
      ${h1(`Welcome to weekly plans, ${name}`)}
      ${intro(`Your ${planPhrase} is confirmed. Plan and delivery are paid. Add-ons still on the box are billed ${MEAL_LOCK_BY}.`)}
      ${savingsLine ? `<p style="margin:0 0 24px; font-size:15px; line-height:1.55; color:${C_INK}; font-family:${FONT};">${savingsLine}</p>` : ''}
      ${card(kvTable(`
        ${kvRow("Plan", planWeek)}
        ${planPriceCents != null ? kvRow('Price', `${formatDollars(planPriceCents)}/week + HST`) : ''}
        ${planDiscountRow}
        ${kvRow("This Sunday", fulfillment)}
        ${noteHtmlRows}
        ${kvRow("Change your meals by", cutoff, { last: true })}
      `))}
      ${h2("Meals")}
      ${itemListHtml(meals, '—')}
      ${showAddons ? `${h2("Add-ons")}${addonHtml ? itemListHtml(addons, '') : ''}${card(kvTable(addonRows))}` : `${h2("Add-ons")}${itemListHtml([], 'None this week.')}`}
      ${ctaLink(manageHref, "Manage my subscription")}
      <p style="margin:0 0 24px; font-size:15px; line-height:1.55; color:${C_MUTED}; font-family:${FONT};">Your plan renews every week. Plan and delivery are charged every ${CHARGE_DAY_TIME}. Pause or cancel before ${PAUSE_CANCEL_BY} to skip that Sunday. Change meals and extras until ${MEAL_LOCK_BY}. ${UNCHANGED_MEALS}</p>
  `, {
    preheader: `Your first box is ${sunday}.`,
    replyOk: true,
    title: subject,
  });

  const addonText = showAddons
    ? `\nAdd-ons\n${itemLinesText(addons) || ''}${addonRegular > 0 ? `\nAdd-ons: ${formatDollars(addonRegular)}` : ''}${addonOff > 0 && label ? `\n${label} · first week only: −${formatDollars(addonOff)}` : ''}\nBilled: ${cutoff}\n`
    : `\nAdd-ons\nNone this week.\n`;

  const text = `Welcome to weekly plans, ${name}

Your ${planPhrase} is confirmed. Plan and delivery are paid. Add-ons still on the box are billed ${MEAL_LOCK_BY}.
${savingsLine ? `\n${savingsLine}\n` : ''}
Plan: ${planWeek}${planPriceCents != null ? `\nPrice: ${formatDollars(planPriceCents)}/week + HST` : ''}${planOff > 0 && label ? `\n${label} · first week only: −${formatDollars(planOff)}` : (planOff === 0 && addonOff === 0 && saved > 0 && label ? `\n${label} · first week only: −${formatDollars(saved)}` : '')}
This Sunday: ${fulfillment}
${noteTextLines}
Change your meals by: ${cutoff}

Meals
${itemLinesText(meals) || '—'}
${addonText}
Manage my subscription: ${manageHref}

Your plan renews every week. Plan and delivery are charged every ${CHARGE_DAY_TIME}. Pause or cancel before ${PAUSE_CANCEL_BY} to skip that Sunday. Change meals and extras until ${MEAL_LOCK_BY}. ${UNCHANGED_MEALS}

${MAILING_ADDRESS_TEXT}
Questions? Email us at hello@earthtableco.ca.`;

  return { subject, html, text };
}

function renderOwnerSubscriptionEmail({
  firstName,
  lastName,
  mealCount,
  planPriceCents,
  delivery,
  deliveryLabel,
  pickupSlot,
  subscribedAtLabel,
  paidCents,
  chargeId,
  meals,
  addons,
  email,
  phone,
  notes,
  deliveryFeeCents,
  discountCode,
  discountKind,
  discountLabel,
  planSavedCents,
  addonSavedCents,
  addonRegularCents,
} = {}) {
  const fullName = [firstName, lastName].filter(Boolean).join(' ').trim() || 'Customer';
  const planWeek = mealsAWeek(mealCount);
  const sunday = deliveryLabel || 'Sunday';
  const fulfillment = formatFulfillmentLine({ delivery, deliveryLabel: sunday, pickupSlot });
  const mealHtml = itemLinesHtml(meals) || '—';
  const mealText = itemLinesText(meals) || '—';
  const addonHtml = itemLinesHtml(addons);
  const addonText = itemLinesText(addons);
  const cutoff = MEAL_LOCK_BY;
  const paid = formatDollars(paidCents);
  const stripeRef = chargeId || '—';
  const rawNote = String(notes || '').trim();
  const noteHtmlRows = delivery
    ? deliveryAddressNotesRows(rawNote, { last: true })
    : kvRow('Notes', rawNote || '—', { last: true });
  const noteTextLines = delivery
    ? (rawNote ? deliveryAddressNotesText(rawNote) : 'Address: —')
    : `Notes: ${rawNote || '—'}`;
  const planOff = Math.max(0, Number(planSavedCents) || 0);
  const addonOff = Math.max(0, Number(addonSavedCents) || 0);
  const addonRegular = Math.max(0, Number(addonRegularCents) || 0);
  const deliveryFee = Math.max(0, Number(deliveryFeeCents) || 0);
  const code = String(discountCode || '').toUpperCase();
  const codeLabel = discountLabel
    || (code
      ? `${discountKind === 'promo' ? 'Promo' : discountKind === 'referral' ? 'Referral' : 'Code'} (${code})`
      : 'First-week discount');
  const hasDiscount = planOff > 0 || addonOff > 0;

  const moneyRows = hasDiscount
    ? `${kvRow('Regular price', `${formatDollars(planPriceCents)}/week + HST`)}
        ${planOff > 0 ? kvRow(`${codeLabel} · first week only`, `−${formatDollars(planOff)}`) : ''}
        ${deliveryFee > 0 ? kvRow('Delivery', `${formatDollars(deliveryFee)} + HST`) : ''}
        ${addonRegular > 0
          ? kvRow(
            'Add-ons (cutoff)',
            addonOff > 0
              ? `${formatDollars(addonRegular)} regular · ${codeLabel} −${formatDollars(addonOff)}`
              : `${formatDollars(addonRegular)} billed at cutoff`
          )
          : ''}
        ${kvRow('Paid today', `${paid} including HST${stripeRef !== '—' ? ` · Stripe ${stripeRef}` : ''}`, { last: true, highlight: true })}`
    : `${kvRow('Plan', `${planWeek} — ${formatDollars(planPriceCents)}/week + HST`)}
        ${deliveryFee > 0 ? kvRow('Delivery', `${formatDollars(deliveryFee)} + HST`) : ''}
        ${kvRow('First payment', `${paid} paid · Stripe ${stripeRef}`, { last: true })}`;

  const moneyText = hasDiscount
    ? [
      `Regular price: ${formatDollars(planPriceCents)}/week + HST`,
      planOff > 0 ? `Discount: ${codeLabel} · first week only −${formatDollars(planOff)}` : null,
      deliveryFee > 0 ? `Delivery: ${formatDollars(deliveryFee)} + HST` : null,
      addonRegular > 0
        ? (addonOff > 0
          ? `Add-ons (cutoff): ${formatDollars(addonRegular)} regular · ${codeLabel} −${formatDollars(addonOff)}`
          : `Add-ons (cutoff): ${formatDollars(addonRegular)}`)
        : null,
      `Paid today: ${paid} including HST${stripeRef !== '—' ? ` · Stripe ${stripeRef}` : ''}`,
    ].filter(Boolean).join('\n')
    : [
      `Plan: ${planWeek} — ${formatDollars(planPriceCents)}/week + HST`,
      deliveryFee > 0 ? `Delivery: ${formatDollars(deliveryFee)} + HST` : null,
      `First payment: ${paid} paid · Stripe ${stripeRef}`,
    ].filter(Boolean).join('\n');

  const subject = `New subscription — ${fullName} — ${planWeek}`;

  const html = wrapEmail(`
      ${eyebrow("New subscription")}
      ${h1(`${fullName} — ${planWeek}`)}
      ${intro(`Subscribed ${subscribedAtLabel || 'just now'}. First box: ${sunday}.`)}
      ${card(kvTable(`
        ${kvRow("Fulfillment", fulfillment)}
        ${moneyRows}
      `))}
      ${h2("Meals selected")}
      <p style="margin:0 0 8px; font-size:14px; line-height:1.5; color:${C_INK}; font-family:${FONT};">${mealHtml}</p>
      ${addonHtml ? `${h2("Add-ons")}<p style="margin:0 0 8px; font-size:14px; line-height:1.5; color:${C_INK}; font-family:${FONT};">${addonHtml}</p>` : ''}
      <p style="margin:0 0 24px; font-size:13px; line-height:1.5; color:${C_MUTED}; font-family:${FONT};">Maybe change by ${cutoff}</p>
      ${card(kvTable(`
        ${kvRow("Customer", `${email || '—'} · ${formatPhone(phone)}`)}
        ${noteHtmlRows}
      `))}
  `, {
    preheader: `${fullName} subscribed — first box ${sunday}.`,
    replyOk: true,
  });

  const text = `New subscription
${fullName} — ${planWeek}
Subscribed ${subscribedAtLabel || 'just now'}.
First box: ${sunday}.

Fulfillment: ${fulfillment}
${moneyText}

Meals selected
${mealText}
${addonHtml ? `\nAdd-ons\n${addonText}\n` : ''}
Maybe change by ${cutoff}

Customer: ${email || '—'} · ${formatPhone(phone)}
${noteTextLines}`;

  return { subject, html, text };
}

function renderSubscriptionUpdatedEmail({
  firstName,
  mealCount,
  delivery,
  deliveryLabel,
  pickupSlot,
  appliesTo,
  meals,
  addons,
  notes,
} = {}) {
  const name = firstName || 'there';
  const planWeek = mealsAWeek(mealCount);
  const sunday = deliveryLabel || 'Sunday';
  const fulfillment = formatFulfillmentLine({ delivery, deliveryLabel: sunday, pickupSlot });
  const cutoff = MEAL_LOCK_BY;
  const note = String(notes || '').trim() || '—';
  const thisSunday = appliesTo !== 'next_week';
  const timing = thisSunday
    ? `These changes apply to ${thisSundayPhrase(sunday)}.`
    : `This week's cutoff has passed, so these changes apply to ${nextSundayPhrase(sunday)} only. This Sunday's box is already locked.`;
  const mealHtml = itemLinesHtml(meals) || '—';
  const addonHtml = itemLinesHtml(addons);
  const mealText = itemLinesText(meals) || '—';
  const addonText = itemLinesText(addons);

  const subject = thisSunday
    ? `You've updated this Sunday's box — ${sunday}`
    : `You've updated next week's box — ${sunday}`;

  const html = wrapEmail(`
      ${eyebrow("Weekly subscription")}
      ${h1(`You've updated your box, ${name}`)}
      ${intro(timing)}
      ${card(kvTable(`
        ${kvRow("Plan", planWeek)}
        ${kvRow("That Sunday", fulfillment)}
        ${kvRow("Notes", note)}
        ${kvRow("Change meals by", cutoff, { last: true })}
      `))}
      ${h2("Meals")}
      <p style="margin:0 0 24px; font-size:14px; line-height:1.5; color:${C_INK}; font-family:${FONT};">${mealHtml}</p>
      ${h2("Add-ons")}
      <p style="margin:0 0 24px; font-size:14px; line-height:1.5; color:${C_INK}; font-family:${FONT};">${addonHtml || 'None this week.'}</p>
      ${thisSunday
        ? ''
        : `<p style="margin:0 0 24px; font-size:15px; line-height:1.55; color:${C_MUTED}; font-family:${FONT};">If you need a delivery change for this Sunday, email <a href="mailto:hello@earthtableco.ca" style="color:${C_AMBER};">hello@earthtableco.ca</a>.</p>`}
      <p style="margin:0 0 24px; font-size:15px; line-height:1.55; color:${C_MUTED}; font-family:${FONT};">Manage anything else in My Subscriptions before ${cutoff}. ${UNCHANGED_MEALS}</p>
  `, {
    preheader: timing,
    replyOk: true,
  });

  const text = `You've updated your box, ${name}

${timing}

Plan: ${planWeek}
That Sunday: ${fulfillment}
Notes: ${note}
Change meals by: ${cutoff}

Meals
${mealText}

Add-ons
${addonText || 'None this week.'}

${thisSunday ? '' : 'If you need a delivery change for this Sunday, email hello@earthtableco.ca.\n\n'}Manage anything else in My Subscriptions before ${cutoff}. ${UNCHANGED_MEALS}`;

  return { subject, html, text };
}

function renderSubscriptionManageEmail(payload = {}) {
  const {
    kind,
    firstName,
    mealCount,
    oldMealCount,
    nextMealCount,
    deliveryLabel,
    fulfillmentDate,
    cardBrand,
    last4,
    expMonth,
    expYear,
    address,
    pickupSlot,
    planAlreadyPaid = false,
    refundedCents = 0,
    chargedDeltaCents = 0,
  } = payload;
  const name = firstName || 'there';
  const planWeek = mealsAWeek(mealCount);
  const sunday = fulfillmentDate || deliveryLabel || 'Sunday';
  const cutoff = MEAL_LOCK_BY;
  const resumeBy = RESUME_BY;
  const manageHref = appUrl('/my-subscriptions');
  const nextPlan = mealsAWeek(nextMealCount);
  const previousPlan = mealsAWeek(
    oldMealCount != null
      ? oldMealCount
      : (kind === 'plan_next' ? mealCount : null)
  );
  const refunded = Number(refundedCents) || 0;
  const chargedDelta = Number(chargedDeltaCents) || 0;

  if (kind === 'fulfillment_delivery' || kind === 'fulfillment_pickup') {
    const toDelivery = kind === 'fulfillment_delivery';
    const fulfillment = formatFulfillmentLine({
      delivery: toDelivery,
      deliveryLabel: sunday,
      pickupSlot,
    });
    const chargedDelivery = Number(chargedDeltaCents) || 0;
    const feePreTax = Number(payload.deliveryFeeCents) || 0;
    const subject = toDelivery ? "You're switched to delivery" : "You're switched to pickup";
    const heading = toDelivery ? "You've switched to delivery" : "You've switched to pickup";
    const introText = toDelivery
      ? `Starting with ${sunday}, your box comes to you:`
      : `Starting with ${sunday}, your box will be labeled and waiting at:`;
    const after = toDelivery
      ? (planAlreadyPaid
        ? (chargedDelivery > 0
          ? `This Sunday's plan is already charged, so a delivery fee of ${formatDollars(chargedDelivery)} (including tax) has been charged to your card. You can still update meals until ${cutoff}. Questions? Email us at hello@earthtableco.ca.`
          : `This Sunday's plan is already charged, so the delivery fee was charged to your card now. You can still update meals until ${cutoff}. Questions? Email us at hello@earthtableco.ca.`)
        : (feePreTax > 0
          ? `This Sunday is still unpaid, so delivery (${formatDollars(feePreTax)} plus 13% HST) will be charged with your plan on ${CHARGE_DAY_TIME} — switch back to pickup before ${PAUSE_CANCEL_BY} if you change your mind. You can still update meals until ${cutoff}. Questions? Email us at hello@earthtableco.ca.`
          : `If this Sunday is still unpaid, delivery is charged with your plan on ${CHARGE_DAY_TIME} — switch back to pickup before ${PAUSE_CANCEL_BY} if you change your mind. You can still update meals until ${cutoff}. Questions? Email us at hello@earthtableco.ca.`))
      : planAlreadyPaid
        ? (refunded > 0
          ? `A refund of ${formatDollars(refunded)} (including tax) has been issued to your card for this Sunday's delivery fee. You can switch back to delivery any time before ${cutoff}. Questions? Email us at hello@earthtableco.ca.`
          : `You can switch back to delivery any time before ${cutoff}. If a delivery fee was charged for this Sunday, it was cleared from this box. Questions? Email us at hello@earthtableco.ca.`)
        : `You can switch back to delivery any time before ${cutoff}. If this Sunday is still unpaid, no delivery fee will be charged on Tuesday. Questions? Email us at hello@earthtableco.ca.`;
    const detail = toDelivery
      ? `${kvRow('Next box', fulfillment)}${deliveryAddressNotesRows(address)}`
      : `${kvRow('Next box', fulfillment)}${kvRow('Address', PICKUP_ADDRESS, { last: true })}`;
    const html = wrapEmail(`
      ${eyebrow('Weekly subscription')}
      ${h1(heading)}
      ${intro(introText)}
      ${card(kvTable(detail))}
      ${intro(after)}
      ${ctaLink(manageHref, 'My Subscriptions →')}
    `, { preheader: subject, replyOk: true, title: subject });
    const text = toDelivery
      ? `${heading}\n\n${introText}\n\nNext box: ${fulfillment}\n${deliveryAddressNotesText(address)}\n\n${after}\n\nMy Subscriptions: ${manageHref}`
      : `${heading}\n\n${introText}\n\nNext box: ${fulfillment}\nAddress: ${PICKUP_ADDRESS}\n\n${after}\n\nMy Subscriptions: ${manageHref}`;
    return { subject, html, text };
  }

  if (kind === 'card_expiry') {
    const month = String(expMonth || '').padStart(2, '0');
    const label = expYear ? `${month}/${expYear}` : '';
    const brand = String(cardBrand || 'card');
    const niceBrand = brand.charAt(0).toUpperCase() + brand.slice(1);
    const cardOnFile = `${niceBrand} •••• ${last4 || '••••'}`;
    const subject = `This card expires ${label}`;
    const note = `This card expires ${label}. Update it before then and nothing on your plan changes.`;
    const html = wrapEmail(`
      ${eyebrow('Weekly subscription')}
      ${h1('Your card is expiring')}
      ${card(kvTable(`
        ${kvRow('Card on file', cardOnFile)}
        ${kvRow('Expires', label || '—', { last: true })}
      `))}
      ${intro(note)}
      ${ctaLink(manageHref, 'My Subscriptions →')}
    `, { preheader: note, replyOk: true, title: subject });
    const text = `Your card is expiring

Card on file: ${cardOnFile}
Expires: ${label}

${note}

My Subscriptions: ${manageHref}`;
    return { subject, html, text };
  }

  const pauseNowIntro = refunded > 0
    ? `${ThisSundayPhrase(sunday)} will not go out, and your charge for that box was refunded. The plan stays paused until you tap Resume.`
    : `${ThisSundayPhrase(sunday)} will not go out. The plan stays paused until you tap Resume.`;
  const planNowMoney = refunded > 0
    ? ` A refund of ${formatDollars(refunded)} (including tax) has been issued to your card.`
    : chargedDelta > 0
      ? ` An additional charge of ${formatDollars(chargedDelta)} (including tax) was made to your card.`
      : '';

  const copy = {
    pause_now: {
      subject: `Your weekly plan is paused until you resume`,
      heading: `You're paused, ${name}`,
      intro: pauseNowIntro,
    },
    pause_first: {
      subject: `Your weekly plan is paused — first box still runs`,
      heading: `First box still goes out, ${name}`,
      intro: `Your first box on ${sunday} can't be cancelled — it still goes out. Later weeks are paused until you resume. You can still change add-ons on that first box until ${MEAL_LOCK_BY}.`,
    },
    pause_next: {
      subject: `Pause confirmed — this Sunday still runs`,
      heading: `Pause starts after this Sunday, ${name}`,
      intro: `This Sunday's box is already locked, so ${thisSundayPhrase(sunday)} still goes out. The plan is paused starting the following week until you resume.`,
    },
    // Cancel button = pause (plan + card kept). Same outcome as pause_now / pause_next.
    cancel_now: {
      subject: `Your weekly plan is paused until you resume`,
      heading: `You're paused, ${name}`,
      intro: refunded > 0
        ? `${ThisSundayPhrase(sunday)} will not go out, and your charge for that box was refunded. Your meals and card stay ready for when you resume.`
        : `${ThisSundayPhrase(sunday)} will not go out. Your meals and card stay ready for when you resume.`,
    },
    cancel_next: {
      subject: `Pause confirmed — this Sunday still runs`,
      heading: `Pause starts after this Sunday, ${name}`,
      intro: `This Sunday's box is already locked, so ${thisSundayPhrase(sunday)} still goes out. The plan is paused starting the following week until you resume.`,
    },
    pause_nudge: {
      subject: `Your weekly plan is still paused — ready when you are`,
      heading: `We saved your plan, ${name}`,
      intro: `Your ${planWeek} is still paused. When you want another box, resume in My Subscriptions by ${resumeBy} for that Sunday.`,
    },
    payment_failed: {
      subject: `Update your card to keep this Sunday's box`,
      heading: `We could not charge this week, ${name}`,
      intro: `Your card was declined for ${thisSundayPhrase(sunday)}. Update your card or tap Resume in My Subscriptions before ${cutoff} (meal lock) to keep this Sunday's box — we charge then. If it is still unpaid by then, this Sunday is skipped. We will not charge again on our own; for later weeks, update your card or resume when you are ready.`,
    },
    addons_dropped: {
      subject: `This Sunday's add-ons were not charged`,
      heading: `Add-ons were left off this box, ${name}`,
      intro: `We could not charge add-ons for ${thisSundayPhrase(sunday)}, so they were removed from this week's box. Your plan meals still go out. Update your card in My Subscriptions before the next week if you want extras again. Questions? Email us at hello@earthtableco.ca.`,
    },
    notes_updated: {
      subject: `Notes saved for ${sunday}`,
      heading: `Notes updated, ${name}`,
      intro: (() => {
        const when = payload.appliesTo === 'next_week'
          ? nextSundayPhrase(sunday)
          : thisSundayPhrase(sunday);
        return String(payload.notes || '').trim()
          ? `We saved your notes for ${when}. Here's a copy — change them again anytime before ${cutoff} in My Subscriptions. Questions? Email us at hello@earthtableco.ca.`
          : `We cleared notes for ${when}. Add new notes anytime before ${cutoff} in My Subscriptions. Questions? Email us at hello@earthtableco.ca.`;
      })(),
    },
    resume: {
      subject: `Your weekly plan is active again`,
      heading: `Welcome back, ${name}`,
      intro: payload.charged
        ? `Your ${planWeek} is active again. We charged this box for ${thisSundayPhrase(sunday)}. Here's what's set.`
        : payload.followingWeek
          ? `Your ${planWeek} is active again. Here's what's set for ${nextSundayPhrase(sunday)}. Next charge is ${CHARGE_DAY_TIME}.`
          : `Your ${planWeek} is active again. Here's what's set for ${thisSundayPhrase(sunday)}. Next charge is ${CHARGE_DAY_TIME}.`,
    },
    plan_now: {
      subject: `You're on a ${nextPlan}`,
      heading: `Plan updated, ${name}`,
      intro: `You're moving from a ${previousPlan || 'previous plan'} to a ${nextPlan}. Here's what's set for ${thisSundayPhrase(sunday)}.${planNowMoney} Questions? Email us at hello@earthtableco.ca.`,
    },
    plan_next: {
      subject: `Plan change saved — starts after this Sunday`,
      heading: `Your plan changes starting next week, ${name}`,
      intro: `You're moving from a ${previousPlan || planWeek} to a ${nextPlan}. ${ThisSundayPhrase(sunday)} stays as-is; the new plan starts the following week with these meals. Questions? Email us at hello@earthtableco.ca.`,
    },
  }[kind] || {
    subject: 'Your weekly plan',
    heading: `Update, ${name}`,
    intro: 'Your weekly plan was updated.',
  };

  const unsubscribeHref = kind === 'pause_nudge' ? payload.unsubscribeHref : '';
  const showBox = kind === 'resume' || kind === 'plan_now' || kind === 'plan_next';
  // plan_now already names the new size in the intro + Plan row — only plan_next needs "New plan".
  const showPlanChange = kind === 'plan_next';
  const showNotesCopy = kind === 'notes_updated';
  const notesCopy = String(payload.notes || '').trim();
  const meals = payload.meals || [];
  const addons = payload.addons || [];
  const boxSunday = payload.boxDeliveryLabel || sunday;
  const fulfillOpts = {
    delivery: payload.delivery,
    deliveryLabel: boxSunday,
    pickupSlot: payload.pickupSlot || payload.pickup_time_slot,
    specialNote: payload.specialNote != null ? payload.specialNote : payload.special_note,
  };
  const showFulfillment = showBox && (
    payload.delivery != null
    || fulfillOpts.pickupSlot
    || String(fulfillOpts.specialNote || '').trim()
  );
  const planChangeHtml = showPlanChange
    ? card(kvTable(`${kvRow('New plan', nextPlan || '—', { last: true })}`))
    : '';
  const planChangeText = showPlanChange
    ? `

New plan: ${nextPlan || '—'}`
    : '';
  const fulfillHtml = showFulfillment ? boxFulfillmentHtml(fulfillOpts) : '';
  const fulfillText = showFulfillment ? boxFulfillmentText(fulfillOpts) : '';
  const boxHtml = showBox
    ? `${h2('Meals')}${itemListHtml(meals, '—')}${h2('Add-ons')}${itemListHtml(addons, 'None this week.')}`
    : '';
  const boxText = showBox
    ? `

Meals
${itemLinesText(meals) || '—'}

Add-ons
${itemLinesText(addons) || 'None this week.'}`
    : '';
  const notesHtml = showNotesCopy
    ? `${h2('Notes')}${card(`<p style="margin:0; font-size:15px; line-height:1.55; color:${C_INK}; font-family:${FONT}; white-space:pre-wrap;">${
      notesCopy ? nl2br(notesCopy) : 'None — notes cleared'
    }</p>`)}`
    : '';
  const notesText = showNotesCopy
    ? `

Notes
${notesCopy || 'None — notes cleared'}`
    : '';

  const html = wrapEmail(`
      ${eyebrow("Weekly subscription")}
      ${h1(copy.heading)}
      ${intro(copy.intro)}
      ${planChangeHtml}
      ${fulfillHtml}
      ${boxHtml}
      ${notesHtml}
      ${ctaLink(manageHref, "My Subscriptions →")}
  `, {
    preheader: copy.subject,
    replyOk: true,
    title: copy.subject,
    unsubscribeHref,
  });

  const text = `${copy.heading}

${copy.intro}${planChangeText}${fulfillText}${boxText}${notesText}

My Subscriptions: ${manageHref}

${MAILING_ADDRESS_TEXT}
Questions? Email us at hello@earthtableco.ca.${unsubscribeHref ? `

Unsubscribe from reminder emails: ${unsubscribeHref}` : ''}`;

  return { subject: copy.subject, html, text };
}

function renderSubscriptionHolidaySkipEmail({
  firstName,
  skippedSunday,
  nextSunday,
  owner = false,
} = {}) {
  const name = firstName || 'there';
  const skipped = skippedSunday || 'this Sunday';
  const next = nextSunday || 'the next Sunday';
  const charge = CHARGE_DAY_TIME;
  const subject = owner
    ? `Holiday skip — no boxes ${skipped}`
    : `No box this Sunday — next delivery is ${next}`;
  const heading = owner ? `Holiday skip` : `No box this Sunday, ${name}`;
  const bodyText = owner
    ? `${skipped} is a holiday. No weekly boxes go out and no one is charged. Next Sunday that runs is ${next}.`
    : `${skipped} is a holiday, so there is no box and no charge. Your next delivery is ${next}. Weekly billing stays on the usual ${charge} schedule.`;

  const html = wrapEmail(`
      ${eyebrow("Weekly subscription")}
      ${h1(heading)}
      ${intro(bodyText)}
  `, {
    preheader: subject,
    replyOk: true,
    title: subject,
  });
  const text = `${heading}\n\n${bodyText}\n\n${MAILING_ADDRESS_TEXT}\nQuestions? Email us at hello@earthtableco.ca.\n`;
  return { subject, html, text };
}

/** One-shot holiday break announcement (Dec 2026 / Jan 2027). */
function renderSubscriptionHolidayBreakEmail({ firstName } = {}) {
  const name = firstName || 'there';
  const manageHref = appUrl('/my-subscriptions');
  const subject = 'Subscription boxes will take a holiday break';
  const preheader = "There won't be any boxes Dec 24–28 or Dec 31–Jan 3. Weekly boxes resume Sunday, January 10.";
  const lead = 'Our subscription boxes will take a short holiday break. There won\'t be any boxes Dec 24–28 or Dec 31–Jan 3.';
  const dec20 = 'If your next box is on Sunday, December 20, it will arrive as usual. Your weekly box starts again on Sunday, January 10.';
  const wishes = 'Happy holidays!';
  const signoff = 'The Earth Table team';

  const html = wrapEmail(`
      ${eyebrow('Weekly subscription')}
      ${h1(`Hi ${name},`)}
      ${intro(lead)}
      ${intro(dec20)}
      ${intro(wishes)}
      ${ctaLink(manageHref, 'My Subscriptions')}
      <p style="margin:0 0 24px; font-size:15px; line-height:1.55; color:${C_INK}; font-family:${FONT};">${signoff}</p>
  `, {
    preheader,
    replyOk: true,
    title: subject,
  });

  const text = `Hi ${name},

${lead}

${dec20}

${wishes}
${signoff}

My Subscriptions: ${manageHref}

${MAILING_ADDRESS_TEXT}
Questions? Email us at hello@earthtableco.ca.`;

  return { subject, html, text };
}

function boxMealCount(row) {
  const n = Number(row?.mealCount);
  if (n > 0) return n;
  const fromItems = (row?.meals || []).reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
  return fromItems > 0 ? fromItems : '—';
}

function boxSelectedMealQty(row) {
  return (row?.meals || []).reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
}

function boxMealMismatchNote(row) {
  const need = Number(row?.mealCount) || 0;
  const got = boxSelectedMealQty(row);
  if (!need || got === need) return '';
  if (got < need) {
    return `Only ${got} ${got === 1 ? 'meal' : 'meals'} selected — please contact customer`;
  }
  return `${got} meals selected (plan is ${need}) — please contact customer`;
}

function renderOwnerLockEmail({ sunday, boxes = [] } = {}) {
  const pickup = boxes.filter((row) => !row.delivery);
  const delivery = boxes.filter((row) => row.delivery);
  const ordered = [...pickup, ...delivery];
  const count = ordered.length;
  const orderIds = ordered.map((row) => row.orderId).filter(Boolean);
  const orderTag = orderIds.length ? ` · #${orderIds.join(', #')}` : '';
  const subject = `Weekly boxes locked — ${sunday || 'Sunday'} (${count})${orderTag}`;
  const block = (row, i) => {
    const name = String(row.name || '').trim() || 'Customer';
    const meals = boxMealCount(row);
    const mismatch = boxMealMismatchNote(row);
    const keepSunday = String(row.keepSundayNote || '').trim();
    const method = row.method || (row.delivery ? 'Delivery' : 'Pickup');
    const start = row.windowStart || '—';
    const end = row.windowEnd || '—';
    const notes = String(row.notes || '').trim();
    const extrasHtml = itemLinesHtml(row.extras, 'Add-on');
    const loc = row.address || (row.delivery ? '—' : PICKUP_ADDRESS);
    const boxLine = `${method} ${sunday || 'Sunday'}, ${start} – ${end}`;
    const orderLine = row.orderId ? ` · order #${row.orderId}` : '';
    const place = row.delivery
      ? `<p style="margin:0 0 6px; font-size:14px; color:${C_INK}; font-family:${FONT};"><strong>Address:</strong> ${loc}</p>
      ${notes ? `<p style="margin:0 0 10px; font-size:14px; color:${C_INK}; font-family:${FONT};"><strong>Notes:</strong> ${notes}</p>` : ''}`
      : `<p style="margin:0 0 6px; font-size:14px; color:${C_INK}; font-family:${FONT};">${PICKUP_ADDRESS}</p>
      ${notes ? `<p style="margin:0 0 10px; padding:8px 10px; background-color:${C_CREAM}; font-size:14px; color:${C_INK}; font-family:${FONT};"><strong>Notes:</strong> ${notes}</p>` : ''}`;
    const warn = mismatch
      ? `<p style="margin:0 0 8px; font-size:14px; font-weight:700; color:#B42318; font-family:${FONT};">${mismatch}</p>`
      : '';
    const keepNote = keepSunday
      ? `<p style="margin:0 0 8px; font-size:14px; font-weight:700; color:#8A5A00; font-family:${FONT};">${keepSunday}</p>`
      : '';
    return `
    <div style="margin:0 0 24px; padding:16px 0; border-top:1px solid ${C_LINE};">
      <p style="margin:0 0 8px; font-size:16px; font-weight:700; color:${C_INK}; font-family:${FONT};">${i}. ${name} — ${meals} meals</p>
      ${keepNote}
      ${warn}
      <p style="margin:0 0 6px; font-size:14px; color:${C_INK}; font-family:${FONT};">${boxLine}</p>
      <p style="margin:0 0 10px; font-size:14px; color:${C_MUTED}; font-family:${FONT};">${formatPhone(row.phone)} · ${row.email || '—'}${orderLine}</p>
      ${place}
      <p style="margin:0 0 10px; font-size:14px; line-height:1.5; color:${C_INK}; font-family:${FONT};">${itemLinesHtml(row.meals, 'Meal') || '—'}</p>
      ${extrasHtml ? `<p style="margin:0; font-size:14px; line-height:1.5; color:${C_INK}; font-family:${FONT};"><strong>Extras:</strong><br/>${extrasHtml}</p>` : ''}
    </div>`;
  };
  const html = wrapEmail(`
      ${eyebrow("Kitchen")}
      ${h1(`${count} weekly box${count === 1 ? '' : 'es'} for ${sunday || 'Sunday'}`)}
      ${intro(`Meals are locked. These rows are on the Subscriptions tab, not Orders. <strong>${count} plan${count === 1 ? '' : 's'}</strong> · ${pickup.length} pickup, ${delivery.length} delivery.`)}
      ${ordered.map((row, i) => block(row, i + 1)).join('') || `<p style="margin:0; font-size:14px; color:${C_MUTED}; font-family:${FONT};">None.</p>`}
  `, {
    preheader: subject,
    replyOk: true,
    title: subject,
  });
  const textLines = ordered.map((row, i) => {
    const notes = String(row.notes || '').trim();
    const loc = row.address || (row.delivery ? '—' : PICKUP_ADDRESS);
    const method = row.method || (row.delivery ? 'Delivery' : 'Pickup');
    const mismatch = boxMealMismatchNote(row);
    const keepSunday = String(row.keepSundayNote || '').trim();
    return [
      `${i + 1}. ${String(row.name || '').trim() || 'Customer'} — ${boxMealCount(row)} meals`,
      keepSunday || '',
      mismatch || '',
      `${method} ${sunday || 'Sunday'}, ${row.windowStart || '—'} – ${row.windowEnd || '—'}`,
      `${formatPhone(row.phone)} · ${row.email || '—'}${row.orderId ? ` · order #${row.orderId}` : ''}`,
      row.delivery ? `Address: ${loc}` : `Address: ${PICKUP_ADDRESS}`,
      notes ? `Notes: ${notes}` : '',
      itemLinesText(row.meals, 'Meal') || '—',
      row.extras?.length ? `Extras:\n${itemLinesText(row.extras, 'Add-on')}` : '',
    ].filter(Boolean).join('\n');
  });
  const text = `${subject}\n\n${count} plan${count === 1 ? '' : 's'} · ${pickup.length} pickup, ${delivery.length} delivery\n\n${textLines.join('\n\n') || 'None.'}\n`;
  return { subject, html, text };
}

function receiptMoney(cents) {
  const n = Number(cents) || 0;
  if (n < 0) return `−${formatDollars(Math.abs(n))}`;
  return formatDollars(n);
}

function moneyReceiptHtml(lines, totalLabel, totalCents) {
  const rows = (lines || []).map((line, i, all) => {
    const last = i === all.length - 1 && !totalLabel;
    return kvRow(line.label, receiptMoney(line.cents), { last });
  });
  if (totalLabel) {
    rows.push(kvRow(totalLabel, formatDollars(totalCents), { last: true, highlight: true }));
  }
  return card(kvTable(rows.join('')));
}

function moneyReceiptText(lines, totalLabel, totalCents) {
  const body = (lines || []).map((line) => `${line.label}: ${receiptMoney(line.cents)}`).join('\n');
  if (!totalLabel) return body;
  return `${body}\n${totalLabel}: ${formatDollars(totalCents)}`;
}

function itemListHtml(items, emptyCopy) {
  const html = itemLinesHtml(items);
  return `<p style="margin:0 0 24px; font-size:14px; line-height:1.5; color:${C_INK}; font-family:${FONT};">${html || emptyCopy}</p>`;
}

function receiptLines({
  planCents,
  deliveryCents,
  addonCents,
  chargedCents,
  discountCents,
  discountLabel,
} = {}) {
  const lines = [];
  const off = Math.max(0, Number(discountCents) || 0);
  if (planCents > 0) lines.push({ label: 'Plan', cents: planCents });
  if (deliveryCents > 0) lines.push({ label: 'Delivery', cents: deliveryCents });
  if (addonCents > 0) lines.push({ label: 'Add-ons', cents: addonCents });
  if (off > 0) {
    lines.push({ label: discountLabel || 'First-week discount · first week only', cents: -off });
  }
  const pretax = (Number(planCents) || 0) + (Number(deliveryCents) || 0) + (Number(addonCents) || 0) - off;
  const tax = Math.max(0, (Number(chargedCents) || 0) - pretax);
  if (tax > 0) lines.push({ label: 'HST', cents: tax });
  return lines;
}

/**
 * Tuesday: plan+delivery receipt (if the card was billed) plus tomorrow's meal cutoff.
 */
function renderSubscriptionChargeEmail({
  firstName,
  mealCount,
  delivery,
  deliveryLabel,
  pickupSlot,
  charged = false,
  planCents = 0,
  deliveryCents = 0,
  chargedCents = 0,
  meals,
  addons,
  cardBrand,
  last4,
  unsubscribeHref,
} = {}) {
  const name = firstName || 'there';
  const planWeek = mealsAWeek(mealCount);
  const sunday = deliveryLabel || 'Sunday';
  const fulfillment = formatFulfillmentLine({ delivery, deliveryLabel: sunday, pickupSlot });
  const cutoff = MEAL_LOCK_BY;
  const manageHref = appUrl('/my-subscriptions');
  const chargeLines = charged
    ? receiptLines({ planCents, deliveryCents, chargedCents })
    : [];
  const cardLine = charged && last4
    ? `${cardBrand || 'Card'} •••• ${last4}`
    : '';
  const chargedLabel = cardLine ? `Charged to ${cardLine}` : 'Charged to your card';

  const introText = charged
    ? `This is your receipt for this week's plan and delivery${cardLine ? `, charged to ${cardLine}` : ''}. You can still change meals and extras until ${MEAL_LOCK_BY}.`
    : `Plan and delivery for this Sunday are already paid. You can still change meals and extras until ${MEAL_LOCK_BY}.`;

  const subject = charged
    ? `Receipt — ${planWeek} charged for ${sunday}`
    : `This Sunday's box — change meals and add extras until ${MEAL_LOCK_BY}`;

  const html = wrapEmail(`
      ${eyebrow("Weekly subscription")}
      ${h1(charged ? `Your receipt, ${name}` : `This week's box, ${name}`)}
      ${intro(introText)}
      ${intro(UNCHANGED_MEALS)}
      ${card(kvTable(`
        ${kvRow("Plan", planWeek)}
        ${kvRow("This Sunday", fulfillment)}
        ${kvRow("Change meals by", cutoff, { last: true })}
      `))}
      ${charged ? `${h2("Receipt")}${moneyReceiptHtml(chargeLines, chargedLabel, chargedCents)}` : ''}
      ${h2("Meals")}
      ${itemListHtml(meals, `None yet — pick them before ${cutoff} and we will have them ready.`)}
      ${h2("Add-ons")}
      ${itemListHtml(addons, `None yet. Add extras before ${cutoff} if you want them this week.`)}
      ${ctaLink(manageHref, "My Subscriptions →")}
  `, {
    preheader: introText,
    replyOk: true,
    title: subject,
    unsubscribeHref,
  });

  const text = `${charged ? `Your receipt, ${name}` : `This week's box, ${name}`}

${introText}

${UNCHANGED_MEALS}

Plan: ${planWeek}
This Sunday: ${fulfillment}
Change meals by: ${cutoff}

${charged ? `Receipt\n${moneyReceiptText(chargeLines, chargedLabel, chargedCents)}\n\n` : ''}Meals
${itemLinesText(meals) || `None yet — pick them before ${cutoff}.`}

Add-ons
${itemLinesText(addons) || 'None yet.'}

My Subscriptions: ${manageHref}

${MAILING_ADDRESS_TEXT}
Questions? Email us at hello@earthtableco.ca.${unsubscribeHref ? `

Unsubscribe from reminder emails: ${unsubscribeHref}` : ''}`;

  return { subject, html, text };
}

/**
 * Wednesday lock: box is placed. Add-on receipt only if extras were billed.
 */
function renderSubscriptionLockEmail({
  firstName,
  mealCount,
  delivery,
  deliveryLabel,
  pickupSlot,
  postalCode,
  address,
  notes,
  chargedAddons = false,
  addonCents = 0,
  chargedCents = 0,
  discountCents = 0,
  discountLabel,
  addonItems,
  meals,
} = {}) {
  const name = firstName || 'there';
  const planWeek = mealsAWeek(mealCount);
  const sunday = deliveryLabel || 'Sunday';
  const fulfillment = formatFulfillmentLine({ delivery, deliveryLabel: sunday, pickupSlot });
  const postal = String(postalCode || '').trim();
  const rawNote = String(notes || address || '').trim();
  const parts = splitDeliverySpecialNote(rawNote);
  const street = delivery
    ? (parts.address || String(address || '').trim() || postal || '—')
    : PICKUP_ADDRESS;
  const extraNotes = delivery ? parts.notes : (parts.notes || rawNote);
  const chargeLines = chargedAddons
    ? receiptLines({ addonCents, chargedCents, discountCents, discountLabel })
    : [];
  const introText = `Your weekly box has been placed and cannot be modified. ${delivery
    ? 'It will be delivered in the window below.'
    : 'Pick it up in the window below.'}`;

  const subject = `This Sunday's box is locked — ${sunday}`;
  const fulfillRows = delivery
    ? `${kvRow('Plan', planWeek)}${kvRow('Delivery', fulfillment)}${kvRow('Address', street, { last: !extraNotes })}${extraNotes ? kvRow('Notes', extraNotes, { last: true }) : ''}`
    : `${kvRow('Plan', planWeek)}${kvRow('Pickup', fulfillment)}${kvRow('Address', PICKUP_ADDRESS, { last: !extraNotes && !postal })}${extraNotes ? kvRow('Notes', extraNotes, { last: !postal }) : ''}${postal ? kvRow('Postal code', postal, { last: true }) : ''}`;

  const html = wrapEmail(`
      ${eyebrow("Weekly subscription")}
      ${h1(`This Sunday is locked, ${name}`)}
      ${intro(introText)}
      ${card(kvTable(fulfillRows))}
      ${chargedAddons ? `${h2("Add-ons charged today")}${moneyReceiptHtml(chargeLines, "Charged to your card", chargedCents)}` : ''}
      ${h2("Meals")}
      ${itemListHtml(meals, '—')}
      ${h2("Add-ons")}
      ${itemListHtml(addonItems, 'None this week.')}
      ${ctaLink(appUrl('/my-subscriptions'), "My Subscriptions →")}
  `, {
    preheader: introText,
    replyOk: true,
    title: subject,
  });

  const text = `This Sunday is locked, ${name}

${introText}

Plan: ${planWeek}
${delivery ? 'Delivery' : 'Pickup'}: ${fulfillment}
${delivery ? `Address: ${street}\n${extraNotes ? `Notes: ${extraNotes}\n` : ''}` : `Address: ${PICKUP_ADDRESS}\n${extraNotes ? `Notes: ${extraNotes}\n` : ''}${postal ? `Postal code: ${postal}\n` : ''}`}
${chargedAddons ? `Add-ons charged today\n${moneyReceiptText(chargeLines, 'Charged to your card', chargedCents)}\n\n` : ''}Meals
${itemLinesText(meals) || '—'}

Add-ons
${itemLinesText(addonItems) || 'None this week.'}

My Subscriptions: ${appUrl('/my-subscriptions')}

${MAILING_ADDRESS_TEXT}
Questions? Email us at hello@earthtableco.ca.`;

  return { subject, html, text };
}

function brandLabel(brand) {
  const raw = String(brand || 'card').trim();
  if (!raw) return 'Card';
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

/**
 * Owner copy when a subscriber pauses, resumes, or changes plan size.
 */
function renderOwnerSubscriptionEventEmail({
  kind,
  customerName,
  email,
  mealCount,
  oldMealCount,
  nextMealCount,
  deliveryLabel,
  boxDeliveryLabel,
  charged,
  meals,
  addons,
  refundedCents = 0,
  chargedCents = 0,
  chargedDeltaCents = 0,
  delivery,
  pickupSlot,
  pickup_time_slot,
  specialNote,
  special_note,
} = {}) {
  const name = customerName || 'Customer';
  const contact = String(email || '').trim() || '—';
  const sunday = deliveryLabel || 'this Sunday';
  const planWeek = mealsAWeek(mealCount);
  const previousPlan = mealsAWeek(
    oldMealCount != null
      ? oldMealCount
      : (kind === 'plan_next' ? mealCount : null)
  );
  const nextPlan = mealsAWeek(nextMealCount);
  const showBox = kind === 'resume' || kind === 'plan_now' || kind === 'plan_next';
  // plan_now already names the new size in the intro + Plan row — only plan_next needs "New plan".
  const showPlan = kind === 'plan_next';
  // Owners don't get the Stripe/customer receipt — put the dollar amount here.
  const chargedAmount = Number(chargedCents) || 0;
  const chargedNote = charged
    ? (chargedAmount > 0
      ? ` Charged ${formatDollars(chargedAmount)} (incl. tax) for ${sunday}.`
      : ` Charged for ${sunday}.`)
    : '';
  const refunded = Number(refundedCents) || 0;
  const chargedDelta = Number(chargedDeltaCents) || 0;
  const pauseRefundNote = refunded > 0
    ? ` Charge refunded (${formatDollars(refunded)} incl. tax).`
    : '';
  const planDeltaNote = refunded > 0
    ? ` A refund of ${formatDollars(refunded)} (incl. tax) has been issued.`
    : chargedDelta > 0
      ? ` An additional charge of ${formatDollars(chargedDelta)} (incl. tax) was issued.`
      : '';

  const copy = {
    pause_now: {
      subject: `Paused — ${name}`,
      heading: 'Subscription paused',
      intro: `<strong>${name}</strong> paused. ${ThisSundayPhrase(sunday)} will not go out.${pauseRefundNote}`,
    },
    pause_first: {
      subject: `Paused after first box — ${name}`,
      heading: 'Subscription paused',
      intro: `<strong>${name}</strong> paused. First box on ${sunday} still goes out; later weeks are paused.`,
    },
    pause_next: {
      subject: `Paused after this Sunday — ${name}`,
      heading: 'Subscription paused',
      intro: `<strong>${name}</strong> paused. ${ThisSundayPhrase(sunday)} still goes out (locked); later weeks are paused.`,
    },
    cancel_now: {
      subject: `Paused — ${name}`,
      heading: 'Subscription paused',
      intro: `<strong>${name}</strong> paused (Cancel). ${ThisSundayPhrase(sunday)} will not go out.${pauseRefundNote}`,
    },
    cancel_next: {
      subject: `Paused after this Sunday — ${name}`,
      heading: 'Subscription paused',
      intro: `<strong>${name}</strong> paused (Cancel). ${ThisSundayPhrase(sunday)} still goes out (locked); later weeks are paused.`,
    },
    resume: {
      subject: `Resumed — ${name}`,
      heading: 'Subscription resumed',
      intro: `<strong>${name}</strong> resumed their ${planWeek}. Box: ${sunday}.${chargedNote}`,
    },
    plan_now: {
      subject: `Plan changed — ${name}`,
      heading: 'Plan changed',
      intro: `<strong>${name}</strong> moved from a ${previousPlan || 'previous plan'} to a ${nextPlan}. Applies to ${sunday}.${planDeltaNote}`,
    },
    plan_next: {
      subject: `Plan change next week — ${name}`,
      heading: 'Plan change next week',
      intro: `<strong>${name}</strong> moves from a ${previousPlan || planWeek} to a ${nextPlan} starting after ${sunday}.`,
    },
  }[kind] || {
    subject: `Subscription update — ${name}`,
    heading: 'Subscription update',
    intro: `<strong>${name}</strong> updated their weekly plan.`,
  };

  const planHtml = showPlan
    ? card(kvTable(`${kvRow('New plan', nextPlan || '—', { last: true })}`))
    : '';
  const boxSunday = boxDeliveryLabel || sunday;
  const fulfillOpts = {
    delivery,
    deliveryLabel: boxSunday,
    pickupSlot: pickupSlot || pickup_time_slot,
    specialNote: specialNote != null ? specialNote : special_note,
  };
  const showFulfillment = showBox && (
    delivery != null
    || fulfillOpts.pickupSlot
    || String(fulfillOpts.specialNote || '').trim()
  );
  const fulfillHtml = showFulfillment ? boxFulfillmentHtml(fulfillOpts) : '';
  const fulfillText = showFulfillment ? boxFulfillmentText(fulfillOpts) : '';
  const boxHtml = showBox
    ? `${h2('Meals')}${itemListHtml(meals, '—')}${h2('Add-ons')}${itemListHtml(addons, 'None this week.')}`
    : '';
  const planText = showPlan ? `\nNew plan: ${nextPlan || '—'}` : '';
  const boxText = showBox
    ? `\n\nMeals\n${itemLinesText(meals) || '—'}\n\nAdd-ons\n${itemLinesText(addons) || 'None this week.'}`
    : '';

  const html = wrapEmail(`
      ${eyebrow('Weekly subscription')}
      ${h1(copy.heading)}
      ${intro(copy.intro)}
      ${card(kvTable(`
        ${kvRow('Customer', name)}
        ${kvRow('Email', contact)}
        ${kvRow('Plan', planWeek || '—', { last: true })}
      `))}
      ${planHtml}
      ${fulfillHtml}
      ${boxHtml}
      ${ctaLink(appUrl('/admin'), 'View Admin →')}
  `, {
    preheader: copy.subject,
    replyOk: true,
    title: copy.subject,
  });

  const text = `${copy.heading}

${String(copy.intro).replace(/<\/?strong>/g, '')}

Customer: ${name}
Email: ${contact}
Plan: ${planWeek || '—'}${planText}${fulfillText}${boxText}

Admin: ${appUrl('/admin')}`;

  return { subject: copy.subject, html, text };
}

function renderOwnerFulfillmentEmail({
  customerName,
  oldMethod,
  newMethod,
  fulfillmentDate,
  address,
  windowStart,
  windowEnd,
  planAlreadyPaid = false,
  refundedCents = 0,
  chargedDeltaCents = 0,
  deliveryFeeCents = 0,
} = {}) {
  const name = customerName || 'Customer';
  const when = fulfillmentDate || 'this Sunday';
  const method = newMethod === 'delivery' ? 'Delivery' : 'Pickup';
  const start = windowStart || '—';
  const end = windowEnd || '—';
  const toDelivery = newMethod === 'delivery';
  const refunded = Number(refundedCents) || 0;
  const charged = Number(chargedDeltaCents) || 0;
  const feePreTax = Number(deliveryFeeCents) || 0;
  let moneyNote = '';
  if (toDelivery) {
    if (planAlreadyPaid && charged > 0) {
      moneyNote = ` A delivery fee of ${formatDollars(charged)} (incl. tax) has been charged.`;
    } else if (!planAlreadyPaid && feePreTax > 0) {
      moneyNote = ` Delivery fee ${formatDollars(feePreTax)} + HST will be charged with the Tuesday plan charge.`;
    }
  } else if (refunded > 0) {
    moneyNote = ` A refund of ${formatDollars(refunded)} (incl. tax) has been issued for the delivery fee.`;
  } else if (planAlreadyPaid && oldMethod === 'delivery') {
    moneyNote = ' Delivery fee cleared from this box (no refund amount recorded).';
  }
  const subject = `Switched to ${newMethod || 'pickup'} — ${name}, ${when}`;
  const html = wrapEmail(`
      ${eyebrow('Weekly subscription')}
      ${h1('Fulfillment changed')}
      ${intro(`<strong>${name}</strong> — ${oldMethod || 'pickup'} → <strong>${newMethod || 'pickup'}</strong>.${moneyNote}`)}
      ${card(kvTable(`
        ${kvRow('Next box', `${method} ${when}, ${start} – ${end}`, { last: !toDelivery })}
        ${toDelivery
          ? deliveryAddressNotesRows(address)
          : `${kvRow('Address', PICKUP_ADDRESS, { last: true })}`}
      `))}
      ${ctaLink(appUrl('/admin'), 'View subscription →')}
  `, {
    preheader: subject,
    replyOk: true,
    title: subject,
  });
  const text = `${subject}\n\n${name} — ${oldMethod || 'pickup'} → ${newMethod || 'pickup'}.${moneyNote}\n${method} ${when}, ${start} – ${end}\n${toDelivery ? deliveryAddressNotesText(address) : `Address: ${PICKUP_ADDRESS}`}\n`;
  return { subject, html, text };
}

/**
 * Owner alert when a mid-week Stripe refund fails and the customer change was aborted.
 * action: pause | plan_downgrade | delivery_fee
 */
function renderOwnerRefundFailedEmail({
  customerName,
  email,
  action = 'pause',
  reason,
  deliveryLabel,
  subscriptionId,
} = {}) {
  const name = customerName || 'Customer';
  const contact = String(email || '').trim() || '—';
  const sunday = deliveryLabel || 'this Sunday';
  const failReason = String(reason || 'refund_failed').trim() || 'refund_failed';
  const actionCopy = {
    pause: {
      subject: `Refund failed — pause ${name}`,
      heading: 'Pause refund failed',
      tried: `tried to pause and skip ${sunday}`,
      outcome: 'The box was not skipped and the plan is still active. Customer saw a retry / contact message.',
    },
    plan_downgrade: {
      subject: `Refund failed — plan change ${name}`,
      heading: 'Plan refund failed',
      tried: `tried to downgrade their plan for ${sunday}`,
      outcome: 'Plan size was not changed. Customer saw a retry / contact message.',
    },
    delivery_fee: {
      subject: `Refund failed — delivery fee ${name}`,
      heading: 'Delivery fee refund failed',
      tried: `tried to switch to pickup for ${sunday}`,
      outcome: 'Pickup was not saved; they are still on delivery. Customer saw a retry / contact message.',
    },
  }[action] || {
    subject: `Refund failed — ${name}`,
    heading: 'Refund failed',
    tried: `tried a change that needs a refund for ${sunday}`,
    outcome: 'No change was saved. Customer saw a retry / contact message.',
  };

  const html = wrapEmail(`
      ${eyebrow('Weekly subscription')}
      ${h1(actionCopy.heading)}
      ${intro(`<strong>${name}</strong> ${actionCopy.tried}. Stripe refund failed, so nothing was changed.`)}
      ${card(kvTable(`
        ${kvRow('Customer', name)}
        ${kvRow('Email', contact)}
        ${kvRow('Sunday', sunday)}
        ${kvRow('Reason', failReason, { last: !subscriptionId })}
        ${subscriptionId ? kvRow('Subscription', String(subscriptionId), { last: true }) : ''}
      `))}
      ${intro(actionCopy.outcome)}
      ${ctaLink(appUrl('/admin'), 'View Admin →')}
  `, {
    preheader: actionCopy.subject,
    replyOk: true,
    title: actionCopy.subject,
  });

  const text = `${actionCopy.heading}

${name} ${actionCopy.tried}. Stripe refund failed, so nothing was changed.

Customer: ${name}
Email: ${contact}
Sunday: ${sunday}
Reason: ${failReason}${subscriptionId ? `\nSubscription: ${subscriptionId}` : ''}

${actionCopy.outcome}

Admin: ${appUrl('/admin')}`;

  return { subject: actionCopy.subject, html, text };
}

function renderOwnerPaymentFailedEmail({
  customerName,
  amount,
  fulfillmentDate,
  cardBrand,
  last4,
  declineReason,
  dateTime,
  cutoffDateTime,
} = {}) {
  const name = customerName || 'Customer';
  const paid = amount || formatDollars(0);
  const when = fulfillmentDate || 'this Sunday';
  const subject = `Payment failed — ${name}, ${paid}`;
  const html = wrapEmail(`
      ${eyebrow('Weekly subscription')}
      ${h1('Payment failed')}
      ${intro(`<strong>${name} — ${paid} for ${when}</strong>`)}
      ${card(kvTable(`
        ${kvRow('Card', `${brandLabel(cardBrand)} •••• ${last4 || '••••'}`)}
        ${kvRow('Declined', `${declineReason || 'card_declined'} · ${dateTime || ''}`, { last: true })}
      `))}
      ${intro("The plan is paused until they update their card or resume. This Sunday's box will not go out unless they recover before meal lock.")}
      ${cutoffDateTime ? intro(`Meal lock (last chance for this Sunday): ${cutoffDateTime}`) : ''}
      ${ctaLink(appUrl('/admin'), 'View subscription →')}
  `, {
    preheader: subject,
    replyOk: true,
    title: subject,
  });
  const text = `${subject}\n\n${name} — ${paid} for ${when}\n${brandLabel(cardBrand)} •••• ${last4 || '••••'} · declined (${declineReason || 'card_declined'}) · ${dateTime || ''}\nThe plan is paused until they update their card or resume. This Sunday's box will not go out unless they recover before meal lock.\n`;
  return { subject, html, text };
}

function renderPlanDiscontinuedEmail({
  firstName,
  planName,
  mealCount,
  deliveryLabel,
  pending = false,
  keptLockedSunday = false,
  refundedCents = 0,
} = {}) {
  const name = firstName || 'there';
  const planWeek = mealsAWeek(mealCount);
  const planLabel = String(planName || '').trim() || planWeek;
  const sunday = deliveryLabel || 'Sunday';
  const refundLine = refundedCents > 0
    ? ` A refund of ${formatDollars(refundedCents)} (plan and delivery, with tax) has been processed. Add-ons are not refunded.`
    : '';
  const subject = `Your ${planLabel} plan has been discontinued`;
  let introText;
  if (pending || keptLockedSunday) {
    introText = `We're discontinuing the ${planLabel} weekly plan. ${ThisSundayPhrase(sunday)} still goes out as already paid. Your subscription is cancelled after that — no further weeks will be charged.${refundLine}`;
  } else {
    introText = `We're discontinuing the ${planLabel} weekly plan. Your subscription has been cancelled and ${thisSundayPhrase(sunday)} will not go out.${refundLine}`;
  }
  const after = 'Questions? Email us at hello@earthtableco.ca. You are welcome to start a different plan any time from Subscribe & Save.';
  const html = wrapEmail(`
      ${eyebrow('Weekly subscription')}
      ${h1(`Plan discontinued, ${name}`)}
      ${intro(introText)}
      ${intro(after)}
      ${ctaLink(appUrl('/subscribe-and-save'), 'Subscribe & Save →')}
  `, {
    preheader: subject,
    replyOk: true,
    title: subject,
  });
  const text = `Plan discontinued, ${name}\n\n${introText}\n\n${after}\n\nSubscribe & Save: ${appUrl('/subscribe-and-save')}\n\n${MAILING_ADDRESS_TEXT}\n`;
  return { subject, html, text };
}

function renderOwnerPlanDiscontinuedEmail({
  planName,
  mealCount,
  cancelledCount = 0,
  refundedCount = 0,
  pendingCount = 0,
} = {}) {
  const planWeek = mealsAWeek(mealCount);
  const planLabel = String(planName || '').trim() || planWeek;
  const n = Number(cancelledCount) || 0;
  const subject = `Plan discontinued — ${planLabel} (${n} subscription${n === 1 ? '' : 's'})`;
  const html = wrapEmail(`
      ${eyebrow('Weekly subscription')}
      ${h1('Plan discontinued')}
      ${intro(`<strong>${planLabel}</strong> was discontinued in Admin.`)}
      ${card(kvTable(`
        ${kvRow('Subscriptions cancelled', String(n))}
        ${kvRow('Refunded this cycle', String(Number(refundedCount) || 0))}
        ${kvRow('Keeping this Sunday', String(Number(pendingCount) || 0), { last: true })}
      `))}
      ${intro('Affected customers were emailed. Discontinued plans stay in Admin history and cannot be reactivated.')}
      ${ctaLink(appUrl('/admin'), 'View Admin →')}
  `, {
    preheader: subject,
    replyOk: true,
    title: subject,
  });
  const text = `${subject}\n\n${planLabel} was discontinued.\nCancelled: ${n}\nRefunded this cycle: ${Number(refundedCount) || 0}\nKeeping this Sunday: ${Number(pendingCount) || 0}\n`;
  return { subject, html, text };
}

/**
 * One-time notice for Saturday, October 10, 2026.
 * Active plans only. Not a weekly reminder.
 */
function renderSubscriptionDeadlineEmail({ firstName } = {}) {
  const name = firstName || 'there';
  const manageHref = appUrl('/my-subscriptions');
  const subject = 'Subscription Plans - New weekly deadlines';
  const preheader = 'Starting next week, your weekly deadlines move one day earlier.';
  const lead = preheader;
  const charge = `Plan and delivery are charged ${CHARGE_DAY_TIME}. Pause or cancel before ${PAUSE_CANCEL_BY} to skip that Sunday (we refund if you already paid and the box is still open). No fees.`;
  const meals = `Change meals and add extras in My Subscriptions until ${MEAL_LOCK_BY}. Add-ons still on the box are charged then.`;
  const signoff = '— Selena & the Earth Table team';

  const html = wrapEmail(`
      ${eyebrow('Weekly subscription')}
      ${h1(`Hi ${name}`)}
      ${intro(lead)}
      ${intro(charge)}
      ${intro(meals)}
      ${intro(UNCHANGED_MEALS)}
      ${ctaLink(manageHref, 'Manage my subscription')}
      <p style="margin:0 0 24px; font-size:15px; line-height:1.55; color:${C_INK}; font-family:${FONT};">${signoff}</p>
  `, {
    preheader,
    replyOk: true,
    title: subject,
  });

  const text = `Hi ${name}

${lead}

${charge}

${meals}

${UNCHANGED_MEALS}

Manage my subscription: ${manageHref}

${signoff}

${MAILING_ADDRESS_TEXT}
Questions? Email us at hello@earthtableco.ca.`;

  return { subject, html, text };
}

function renderSubscriptionPriceEmail({
  firstName,
  mealCount,
  oldPriceCents,
  newPriceCents,
} = {}) {
  const name = firstName || 'there';
  const planWeek = mealsAWeek(mealCount);
  const charge = CHARGE_DAY_TIME;
  const subject = `Your ${planWeek} is now ${formatDollars(newPriceCents)}/week`;
  const introText = `Your ${planWeek} is changing from ${formatDollars(oldPriceCents)} to ${formatDollars(newPriceCents)} per week (before tax). The new price applies at the next ${charge} charge — this Sunday stays at the amount already billed if you already paid.`;
  const html = wrapEmail(`
      ${eyebrow("Weekly subscription")}
      ${h1(`Price update, ${name}`)}
      ${intro(introText)}
      ${ctaLink(appUrl('/my-subscriptions'), "My Subscriptions →")}
  `, {
    preheader: subject,
    replyOk: true,
    title: subject,
  });
  const text = `Price update, ${name}\n\n${introText}\n\nMy Subscriptions: ${appUrl('/my-subscriptions')}\n\n${MAILING_ADDRESS_TEXT}\nQuestions? Email us at hello@earthtableco.ca.\n`;
  return { subject, html, text };
}

/**
 * Wednesday lock: meal qty does not match the billed plan size.
 * Customer already paid — ask them to reply with the fix (extra meals or which to keep).
 */
function renderSubscriptionMealMismatchEmail({
  firstName,
  mealCount,
  selectedCount,
  deliveryLabel,
  meals,
  billed = true,
} = {}) {
  const name = firstName || 'there';
  const need = Number(mealCount) || 0;
  const got = Number(selectedCount) || 0;
  const sunday = deliveryLabel || 'this Sunday';
  const planWeek = mealsAWeek(need);
  const short = got < need;
  const diff = Math.abs(need - got);
  const subject = short
    ? `Action needed — only ${got} of ${need} meals locked for ${sunday}`
    : `Action needed — ${got} meals locked on a ${need}-meal plan for ${sunday}`;
  const heading = short
    ? `We need ${diff} more meal${diff === 1 ? '' : 's'}, ${name}`
    : `Too many meals on this box, ${name}`;
  const introText = short
    ? (billed
      ? `Your ${planWeek} is already charged, but ${sunday}'s box locked with only ${got} meal${got === 1 ? '' : 's'}. Email hello@earthtableco.ca with the ${diff} extra meal${diff === 1 ? '' : 's'} you want and we'll add them.`
      : `You're on ${planWeek}, but ${sunday}'s box locked with only ${got} meal${got === 1 ? '' : 's'}. Email hello@earthtableco.ca with the ${diff} extra meal${diff === 1 ? '' : 's'} you want and we'll add them.`)
    : (billed
      ? `Your ${planWeek} is already charged, but ${sunday}'s box locked with ${got} meals (${diff} over). Email hello@earthtableco.ca to confirm which ${need} meal${need === 1 ? '' : 's'} to keep and we'll fix the box.`
      : `You're on ${planWeek}, but ${sunday}'s box locked with ${got} meals (${diff} over). Email hello@earthtableco.ca to confirm which ${need} meal${need === 1 ? '' : 's'} to keep and we'll fix the box.`);

  const html = wrapEmail(`
      ${eyebrow("Weekly subscription")}
      ${h1(heading)}
      ${intro(introText)}
      ${card(kvTable(`${kvRow('Plan', planWeek)}${kvRow('Selected', `${got} meal${got === 1 ? '' : 's'}`, { last: true })}`))}
      ${h2("Meals on this box")}
      ${itemListHtml(meals, '—')}
      ${ctaLink(appUrl('/my-subscriptions'), "My Subscriptions →")}
  `, {
    preheader: introText,
    replyOk: true,
    title: subject,
  });

  const text = `${heading}

${introText}

Plan: ${planWeek}
Selected: ${got} meal${got === 1 ? '' : 's'}

Meals on this box
${itemLinesText(meals) || '—'}

My Subscriptions: ${appUrl('/my-subscriptions')}

${MAILING_ADDRESS_TEXT}
Questions? Email us at hello@earthtableco.ca.`;

  return { subject, html, text };
}

function renderOwnerMealMismatchEmail({
  customerName,
  email,
  phone,
  mealCount,
  selectedCount,
  deliveryLabel,
  orderId,
  meals,
  billed = true,
} = {}) {
  const name = String(customerName || '').trim() || 'Customer';
  const need = Number(mealCount) || 0;
  const got = Number(selectedCount) || 0;
  const sunday = deliveryLabel || 'Sunday';
  const short = got < need;
  const diff = Math.abs(need - got);
  const paidBit = billed ? ' and was charged for it' : '';
  const subject = short
    ? `Meal mismatch — ${name}: ${got} of ${need} for ${sunday}`
    : `Meal mismatch — ${name}: ${got} on ${need}-meal plan for ${sunday}`;
  const body = short
    ? `${name} is on a ${need}-meal plan${paidBit}, but ${sunday} locked with only ${got}. Ask them for the ${diff} extra meal${diff === 1 ? '' : 's'} (customer email asks them to reply).`
    : `${name} is on a ${need}-meal plan${paidBit}, but ${sunday} locked with ${got} (${diff} over). Confirm which ${need} to keep (customer email asks them to reply).`;

  const detailRows = `${kvRow('Customer', name)}${kvRow('Email', email || '—')}${kvRow('Phone', formatPhone(phone))}${kvRow('Sunday', sunday)}${kvRow('Plan', mealsAWeek(need))}${kvRow('Selected', `${got} meal${got === 1 ? '' : 's'}`)}${kvRow('Order', orderId ? `#${orderId}` : '—', { last: true })}`;
  const html = wrapEmail(`
      ${eyebrow("Kitchen")}
      ${h1(`Meal count mismatch`)}
      ${intro(body)}
      ${card(kvTable(detailRows))}
      ${h2("Meals on this box")}
      ${itemListHtml(meals, '—')}
  `, {
    preheader: subject,
    replyOk: true,
    title: subject,
  });

  const text = `${subject}

${body}

Customer: ${name}
Email: ${email || '—'}
Phone: ${formatPhone(phone)}
Sunday: ${sunday}
Plan: ${mealsAWeek(need)}
Selected: ${got}
${orderId ? `Order: #${orderId}` : ''}

Meals
${itemLinesText(meals) || '—'}`;

  return { subject, html, text };
}

function formatMarketingFirstName(firstName) {
  const raw = String(firstName || '').trim();
  if (!raw) return '';
  return raw
    .split(/\s+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
}

function wrapMarketingEmail(inner, { preheader, title, unsubscribeHref } = {}) {
  const unsub = String(unsubscribeHref || '').trim();
  const unsubHtml = unsub
    ? `<a href="${unsub.replace(/"/g, '&quot;')}" style="color:${C_AMBER}; text-decoration:underline;">Unsubscribe</a>`
    : 'Unsubscribe';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title || 'Earth Table'}</title>
</head>
<body style="margin:0; padding:0; background-color:${C_PAGE};">
  ${preheader
    ? `<div style="display:none; max-height:0; overflow:hidden; mso-hide:all; font-size:1px; line-height:1px; color:${C_PAGE};">${preheader}</div>`
    : ''}
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${C_PAGE};">
    <tr>
      <td align="center" style="padding:24px 12px;">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%; max-width:600px;">
          <tr>
            <td align="center" bgcolor="${C_WHITE}" style="padding:32px 24px 24px; background-color:${C_WHITE};">
              <img src="${getEmailLogoUrl()}" width="140" alt="Earth Table Co" style="display:block; margin:0 auto; width:140px; max-width:140px; height:auto; border:0;">
            </td>
          </tr>
          <tr>
            <td bgcolor="${C_WHITE}" style="padding:32px 28px 8px; background-color:${C_WHITE}; font-family:${FONT}; color:${C_INK};">
              ${inner}
            </td>
          </tr>
          <tr>
            <td bgcolor="${C_CREAM}" style="padding:22px 28px 28px; background-color:${C_CREAM}; font-family:${FONT};">
              <p style="margin:0 0 8px; font-size:12px; line-height:1.5; color:${C_MUTED};">You're receiving this email because you're an Earth Table customer.</p>
              <p style="margin:0; font-size:12px; line-height:1.5; color:${C_MUTED};">Earth Table Co., 77 Woodstream Blvd, Vaughan, ON | <a href="https://earthtableco.ca" style="color:${C_AMBER}; text-decoration:underline;">earthtableco.ca</a> | ${unsubHtml}</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function renderJanuaryPromoEmail({ firstName, unsubscribeHref } = {}) {
  const formatted = formatMarketingFirstName(firstName);
  const greeting = formatted ? `Hi ${formatted},` : 'Hi there,';
  const menuHref = 'https://earthtableco.ca/products/category';
  const subject = '15% off your January orders';
  const preheader = 'Use code JANUARY15 on orders of $50 or more, until January 31.';
  const unsub = String(unsubscribeHref || '').trim();

  const html = wrapMarketingEmail(`
      <p style="margin:0 0 16px; font-size:16px; line-height:1.55; color:${C_INK}; font-family:${FONT};">${greeting}</p>
      <p style="margin:0 0 16px; font-size:16px; line-height:1.55; color:${C_INK}; font-family:${FONT};">Happy New Year! We're back from our holiday break, and if cooking is the last thing on your mind, we can take a few meals off your plate this month.</p>
      <p style="margin:0 0 16px; font-size:16px; line-height:1.55; color:${C_INK}; font-family:${FONT};">As a thank you for being part of Earth Table, here's <strong>15% off regular menu orders of $50 or more, all January</strong>. Use it as many times as you like.</p>
      <p style="margin:0 0 16px; font-size:16px; line-height:1.55; color:${C_INK}; font-family:${FONT};"><strong>Your code: JANUARY15</strong></p>
      <p style="margin:0 0 16px; font-size:16px; line-height:1.55; color:${C_INK}; font-family:${FONT};">Sign in, add your meals to the cart and enter the code at checkout.</p>
      ${ctaLink(menuHref, 'Order now')}
      <p style="margin:0 0 8px; font-size:16px; line-height:1.55; color:${C_INK}; font-family:${FONT};">See you at the table,</p>
      <p style="margin:0 0 24px; font-size:16px; line-height:1.55; color:${C_INK}; font-family:${FONT};">The Earth Table team</p>
      <p style="margin:0 0 8px; font-size:13px; line-height:1.5; color:${C_MUTED}; font-family:${FONT};">Valid on orders placed January 1 to 31, 2027.</p>
      <p style="margin:0; font-size:13px; line-height:1.5; color:${C_MUTED}; font-family:${FONT};">Minimum order of $50 before discount, taxes and delivery. Can be used multiple times. Applies to regular menu orders only, not subscriptions or custom meals. Cannot be combined with referral codes.</p>
  `, { preheader, title: subject, unsubscribeHref: unsub });

  const text = `${greeting}

Happy New Year! We're back from our holiday break, and if cooking is the last thing on your mind, we can take a few meals off your plate this month.

As a thank you for being part of Earth Table, here's 15% off regular menu orders of $50 or more, all January. Use it as many times as you like.

Your code: JANUARY15

Sign in, add your meals to the cart and enter the code at checkout.

Order now: ${menuHref}

See you at the table,
The Earth Table team

Valid on orders placed January 1 to 31, 2027.
Minimum order of $50 before discount, taxes and delivery. Can be used multiple times. Applies to regular menu orders only, not subscriptions or custom meals. Cannot be combined with referral codes.

You're receiving this email because you're an Earth Table customer.
Earth Table Co., 77 Woodstream Blvd, Vaughan, ON | earthtableco.ca | Unsubscribe${unsub ? `: ${unsub}` : ''}`;

  return { subject, html, text, preheader };
}

module.exports = {
  renderCustomerOrderEmail,
  formatMoney,
  formatDollars,
  splitDeliverySpecialNote,
  renderOwnerOrderEmail,
  renderPartnerWelcomeEmail,
  renderAdminPartnerWelcomeEmail,
  renderPartnerCodeUsedEmail,
  renderPartnerMonthlyInvoiceEmail,
  renderAdminMonthlyInvoiceEmail,
  renderSubscriptionWelcomeEmail,
  renderOwnerSubscriptionEmail,
  renderSubscriptionUpdatedEmail,
  renderSubscriptionManageEmail,
  renderSubscriptionHolidaySkipEmail,
  renderSubscriptionHolidayBreakEmail,
  renderOwnerLockEmail,
  renderOwnerPaymentFailedEmail,
  renderOwnerRefundFailedEmail,
  renderOwnerFulfillmentEmail,
  renderOwnerSubscriptionEventEmail,
  renderSubscriptionChargeEmail,
  renderSubscriptionLockEmail,
  renderSubscriptionMealMismatchEmail,
  renderOwnerMealMismatchEmail,
  renderSubscriptionDeadlineEmail,
  renderSubscriptionPriceEmail,
  renderPlanDiscontinuedEmail,
  renderOwnerPlanDiscontinuedEmail,
  getEmailLogoUrl,
  wrapMarketingEmail,
  renderJanuaryPromoEmail,
  formatMarketingFirstName,
};
