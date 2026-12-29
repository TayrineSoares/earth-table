const supabase = require('../../supabase/db');
const { sendEmail } = require('../utils/email');
const { getUserByAuthId } = require('../queries/user');
const { renderJanuaryPromoEmail } = require('../utils/emailTemplates');
const {
  marketingUnsubscribeUrl,
  marketingUnsubscribeApiUrl,
  assertMarketingUnsubscribeSecret,
  assertLiveMarketingLinks,
} = require('./unsubscribeToken');

const TEST_CAMPAIGN = 'january15-2027-test';
const LIVE_CAMPAIGN = 'january15-2027';
const LIVE_SEND_START_YMD = '2027-01-04';

function torontoYmd(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function assertCampaignSendAllowed(campaign, now = new Date()) {
  if (campaign !== LIVE_CAMPAIGN) return;
  if (torontoYmd(now) < LIVE_SEND_START_YMD) {
    throw new Error('The January customer send is blocked until Monday, January 4, 2027.');
  }
}

function marketingOptedOut(user) {
  const prefs = user?.email_prefs && typeof user.email_prefs === 'object' && !Array.isArray(user.email_prefs)
    ? user.email_prefs
    : {};
  return prefs.marketing === false;
}

async function loadSendRow(campaign, userId) {
  const { data, error } = await supabase
    .from('marketing_email_sends')
    .select('id, status')
    .eq('campaign', campaign)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function claimSend({ campaign, userId, email }) {
  const existing = await loadSendRow(campaign, userId);
  if (existing?.status === 'sent' || existing?.status === 'pending') {
    return { skip: true, reason: existing.status, row: existing };
  }
  if (existing?.status === 'failed') {
    const { data, error } = await supabase
      .from('marketing_email_sends')
      .update({
        status: 'pending',
        email,
        error: null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', existing.id)
      .eq('status', 'failed')
      .select('id, status')
      .maybeSingle();
    if (error) throw error;
    if (!data) return { skip: true, reason: 'retry_race', row: existing };
    return { skip: false, row: data };
  }

  const { data, error } = await supabase
    .from('marketing_email_sends')
    .insert([{
      campaign,
      user_id: userId,
      email,
      status: 'pending',
    }])
    .select('id, status')
    .single();
  if (error) {
    if (error.code === '23505' || /duplicate|unique/i.test(error.message || '')) {
      const raced = await loadSendRow(campaign, userId);
      return { skip: true, reason: raced?.status || 'duplicate', row: raced };
    }
    throw error;
  }
  return { skip: false, row: data };
}

async function markSend(id, patch) {
  const { error } = await supabase
    .from('marketing_email_sends')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
}

/**
 * Send one marketing email. Rechecks opt-out immediately before send.
 * Logs pending before Resend. Only failed rows can be retried.
 */
async function sendMarketingEmail({
  campaign,
  userId,
  to,
  subject,
  html,
  text,
  unsubscribeHref,
} = {}) {
  if (!campaign) throw new Error('Marketing campaign is required.');
  assertMarketingUnsubscribeSecret();
  assertLiveMarketingLinks();
  assertCampaignSendAllowed(campaign);
  if (!userId) throw new Error('Marketing userId is required.');
  const href = String(unsubscribeHref || marketingUnsubscribeUrl(userId) || '').trim();
  if (!href) throw new Error('Marketing emails require an unsubscribe link.');
  if (!String(html || '').includes(href) || !String(text || '').includes(href)) {
    throw new Error('Marketing emails require the unsubscribe link in both HTML and plain text.');
  }

  const user = await getUserByAuthId(userId);
  if (!user?.email) return { ok: false, skipped: true, reason: 'no_email' };
  if (marketingOptedOut(user)) return { ok: true, skipped: true, reason: 'opted_out' };

  const email = String(to || user.email).trim();
  const claimed = await claimSend({ campaign, userId, email });
  if (claimed.skip) return { ok: true, skipped: true, reason: claimed.reason };

  const fresh = await getUserByAuthId(userId);
  if (marketingOptedOut(fresh)) {
    await markSend(claimed.row.id, { status: 'failed', error: 'opted_out' });
    return { ok: true, skipped: true, reason: 'opted_out' };
  }

  const oneClick = marketingUnsubscribeApiUrl(userId);
  try {
    const response = await sendEmail({
      to: email,
      subject,
      html,
      text,
      replyTo: 'hello@earthtableco.ca',
      headers: {
        'List-Unsubscribe': `<${oneClick}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    });
    const resendId = response?.data?.id || response?.id || null;
    await markSend(claimed.row.id, { status: 'sent', resend_id: resendId, error: null });
    return { ok: true, skipped: false, resendId };
  } catch (err) {
    await markSend(claimed.row.id, {
      status: 'failed',
      error: String(err.message || err).slice(0, 500),
    });
    throw err;
  }
}

async function sendJanuaryPromoEmail({ campaign, userId } = {}) {
  const user = await getUserByAuthId(userId);
  if (!user?.email) return { ok: false, skipped: true, reason: 'no_email' };
  const unsubscribeHref = marketingUnsubscribeUrl(userId);
  const msg = renderJanuaryPromoEmail({
    firstName: user.first_name,
    unsubscribeHref,
  });
  return sendMarketingEmail({
    campaign,
    userId,
    to: user.email,
    subject: msg.subject,
    html: msg.html,
    text: msg.text,
    unsubscribeHref,
  });
}

module.exports = {
  sendMarketingEmail,
  sendJanuaryPromoEmail,
  marketingOptedOut,
  TEST_CAMPAIGN,
  LIVE_CAMPAIGN,
  LIVE_SEND_START_YMD,
  torontoYmd,
  assertCampaignSendAllowed,
};
