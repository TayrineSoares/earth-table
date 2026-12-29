/**
 * Promo code lookups and updates (Supabase `promo_codes` table).
 *
 * Used by:
 * - POST /promo/validate (cart "Apply")
 * - create-checkout-session (must match validate rules so users can't bypass the UI)
 *
 * `used_count` is bumped only after payment succeeds (webhook), not when validating.
 */

const supabase = require('../../supabase/db');

/** Trim user input so " SUMMER " matches the same code as "summer". */
const normalize = (code) => (code || '').trim();

/** Escape `%` / `_` so ilike is case-insensitive exact match, not a wildcard search. */
function escapeIlikeExact(value) {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/%/g, '\\%')
    .replace(/_/g, '\\_');
}

async function findPromoByCodeExact(rawCode) {
  const code = normalize(rawCode);
  if (!code) return null;

  const { data, error } = await supabase
    .from('promo_codes')
    .select('*')
    .ilike('code', escapeIlikeExact(code))
    .limit(10);

  if (error) throw error;
  const needle = code.toLowerCase();
  return (data || []).find((row) => String(row.code || '').toLowerCase() === needle) || null;
}

/** Max uses of 1 historically meant "one time". Treat that as once per customer. */
function isOncePerCustomer(promo) {
  return Boolean(promo?.once_per_customer) || Number(promo?.max_uses) === 1;
}

/** Global cap. A max of 1 is per customer, not a store-wide limit. */
function globalMaxUses(promo) {
  if (promo?.max_uses == null) return null;
  const maxUses = Number(promo.max_uses);
  if (!Number.isFinite(maxUses) || maxUses === 1) return null;
  return maxUses;
}

async function userHasRedeemedPromo(promoId, userId) {
  if (!promoId || !userId) return false;
  const { data, error } = await supabase
    .from('promo_redemptions')
    .select('id')
    .eq('promo_id', promoId)
    .eq('user_id', userId)
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return !!data;
}

const CUSTOM_MEALS_CATEGORY_ID = 28;

function isProductionRuntime() {
  return process.env.NODE_ENV === 'production' || process.env.VERCEL_ENV === 'production';
}

/** Local-only clock override. Ignored in production. */
function promoNowMs() {
  if (!isProductionRuntime() && process.env.PROMO_NOW_ISO) {
    const overrideMs = new Date(process.env.PROMO_NOW_ISO).getTime();
    if (Number.isFinite(overrideMs)) return overrideMs;
  }
  return Date.now();
}

async function cartHasCustomMeals(cartItems) {
  const ids = [...new Set(
    (Array.isArray(cartItems) ? cartItems : [])
      .map((item) => item?.id ?? item?.product_id)
      .filter((id) => id != null && String(id).trim() !== '')
      .map((id) => String(id))
  )];
  if (!ids.length) return false;
  const { data, error } = await supabase
    .from('products')
    .select('id, category_id')
    .in('id', ids);
  if (error) throw error;
  return (data || []).some((row) => Number(row.category_id) === CUSTOM_MEALS_CATEGORY_ID);
}

/**
 * Look up a promo by code and run all business rules.
 *
 * @param {string} rawCode - what the customer typed
 * @param {string|null|undefined} userId - Supabase Auth user id from the session (if logged in)
 * @param {{ checkoutKind?: string, subtotalCents?: number, cartItems?: array }} [context]
 * @returns {{ ok: true, promo: object } | { ok: false, message: string }}
 */
async function getActivePromoByCode(rawCode, userId = null, context = {}) {
  const code = normalize(rawCode);
  if (!code) {
    return { ok: false, message: 'Promo code is required.' };
  }

  const promo = await findPromoByCodeExact(code);
  if (!promo) {
    return { ok: false, message: 'Invalid promo code.' };
  }

  if (!promo.active) {
    return { ok: false, message: 'This promo code is inactive.' };
  }

  const nowMs = promoNowMs();

  if (promo.starts_at != null) {
    const startsMs = new Date(promo.starts_at).getTime();
    if (Number.isFinite(startsMs) && startsMs > nowMs) {
      return { ok: false, message: 'This promo code is not active yet.' };
    }
  }

  if (promo.expires_at != null) {
    const expiresMs = new Date(promo.expires_at).getTime();
    if (Number.isFinite(expiresMs) && expiresMs < nowMs) {
      return { ok: false, message: 'This promo code has expired.' };
    }
  }

  const maxUses = globalMaxUses(promo);
  if (maxUses != null && Number(promo.used_count || 0) >= maxUses) {
    return { ok: false, message: 'This promo code has reached its usage limit.' };
  }

  const oncePerCustomer = isOncePerCustomer(promo);
  // Per-customer, capped, first-order, and signed-in codes need an account.
  const needsLoggedInUser = oncePerCustomer
    || promo.signed_in_only
    || maxUses != null
    || promo.first_time_only;
  if (needsLoggedInUser && !userId) {
    return { ok: false, message: 'Sign up first to use this promo code.' };
  }

  const checkoutKind = String(context.checkoutKind || '').trim().toLowerCase();
  if (promo.applies_to === 'alacarte' && checkoutKind === 'subscription') {
    return { ok: false, message: 'This code is for regular menu orders only, not subscriptions.' };
  }

  if (promo.applies_to === 'alacarte' && checkoutKind !== 'subscription') {
    const hasCustomMeals = Array.isArray(context.resolvedItems)
      ? context.resolvedItems.some((item) => Number(item.category_id) === CUSTOM_MEALS_CATEGORY_ID)
      : await cartHasCustomMeals(context.cartItems);
    if (hasCustomMeals) {
      return { ok: false, message: 'This code is for regular menu orders only, not custom meals.' };
    }
  }

  if (promo.min_subtotal_cents != null) {
    const minCents = Number(promo.min_subtotal_cents);
    const subtotalCents = Number(context.subtotalCents);
    if (Number.isFinite(minCents) && minCents > 0) {
      if (!Number.isFinite(subtotalCents) || subtotalCents < minCents) {
        const dollars = (minCents / 100).toFixed(minCents % 100 === 0 ? 0 : 2);
        return {
          ok: false,
          message: `This code needs a $${dollars} minimum order before discount, taxes and delivery.`,
        };
      }
    }
  }

  if (promo.first_time_only) {
    const hasPriorOrder = await userHasNonCancelledOrder(userId);
    if (hasPriorOrder) {
      return { ok: false, message: 'This promo is only for first-time customers.' };
    }
  }

  if (oncePerCustomer) {
    const alreadyUsed = await userHasRedeemedPromo(promo.id, userId);
    if (alreadyUsed) {
      return { ok: false, message: 'You have already used this promo code.' };
    }
  }

  return { ok: true, promo };
}

/**
 * True if this user already has at least one order we treat as "real"
 * (status is null, or anything other than cancelled).
 * Cancelled-only histories still count as "no prior order" for first-time promos.
 */
async function userHasNonCancelledOrder(userId) {
  const { data, error } = await supabase
    .from('orders')
    .select('id')
    .eq('user_id', userId)
    .or('status.is.null,status.neq.cancelled')
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  return !!data;
}

/**
 * Run after Stripe confirms payment (webhook). Do not call from /promo/validate.
 *
 * Prefer RPC `increment_promo_used_count` (atomic). Falls back to optimistic
 * used_count compare so concurrent webhooks cannot both bump past max_uses.
 */
async function incrementPromoUsedCount(id) {
  if (!id) return;

  const { data: currentRow, error: readErr } = await supabase
    .from('promo_codes')
    .select('used_count, max_uses')
    .eq('id', id)
    .maybeSingle();
  if (readErr) throw readErr;
  if (!currentRow) return;

  // The SQL RPC still treats max_uses=1 as a store-wide cap. Skip it for those codes.
  const skipRpc = Number(currentRow.max_uses) === 1;
  if (!skipRpc) {
    const { data: rpcData, error: rpcErr } = await supabase.rpc('increment_promo_used_count', {
      p_id: id,
    });
    if (!rpcErr) return rpcData;

    // Undefined function / not migrated yet — fall back.
    if (rpcErr.code !== 'PGRST202' && !/increment_promo_used_count/i.test(rpcErr.message || '')) {
      throw rpcErr;
    }
  }

  const current = Number(currentRow.used_count || 0);
  const maxUses = globalMaxUses(currentRow);
  if (maxUses != null && current >= maxUses) return;

  let q = supabase
    .from('promo_codes')
    .update({ used_count: current + 1 })
    .eq('id', id)
    .eq('used_count', current);
  if (maxUses != null) q = q.lt('used_count', maxUses);

  const { error } = await q;
  if (error) throw error;
}

/**
 * Record that this signed-in customer paid with the promo.
 * Unique (promo_id, user_id) makes a second webhook a no-op.
 */
async function recordPromoRedemption({ promoId, userId, orderId = null } = {}) {
  if (!promoId || !userId) return;
  const { error } = await supabase
    .from('promo_redemptions')
    .insert([{
      promo_id: promoId,
      user_id: userId,
      order_id: orderId,
    }]);
  if (!error) return;
  if (error.code === '23505' || /duplicate|unique/i.test(error.message || '')) return;
  throw error;
}

async function listPromoCodes() {
  const { data, error } = await supabase
    .from('promo_codes')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

async function createPromoCode(payload) {
  const { data, error } = await supabase
    .from('promo_codes')
    .insert([payload])
    .select()
    .single();
  if (error) {
    const err = new Error(error.message || 'Failed to create promo code.');
    err.status = 400;
    throw err;
  }
  return data;
}

async function updatePromoCode(id, patch) {
  const { data, error } = await supabase
    .from('promo_codes')
    .update(patch)
    .eq('id', id)
    .select()
    .maybeSingle();
  if (error) throw error;
  if (!data) {
    const err = new Error('Promo code not found.');
    err.status = 404;
    throw err;
  }
  return data;
}

async function deletePromoCode(id) {
  const { error } = await supabase
    .from('promo_codes')
    .delete()
    .eq('id', id);
  if (error) throw error;
  return { ok: true };
}

module.exports = {
  getActivePromoByCode,
  normalize,
  escapeIlikeExact,
  findPromoByCodeExact,
  incrementPromoUsedCount,
  recordPromoRedemption,
  isOncePerCustomer,
  globalMaxUses,
  promoNowMs,
  cartHasCustomMeals,
  listPromoCodes,
  createPromoCode,
  updatePromoCode,
  deletePromoCode,
};
