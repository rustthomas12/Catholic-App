import { applyNativeCors, returnUrl } from './_native.js'
import Stripe from 'stripe'
import { getSessionUser, isParishAdmin, hasParishRole, parishHasAdmin, isPlatformAdmin, serviceSelect } from './_auth.js'

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY)
const LIVE_PLAN = ['trialing', 'active', 'past_due', 'paused', 'unpaid']

export default async function handler(req, res) {
  if (applyNativeCors(req, res)) return
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const caller = await getSessionUser(req)
  if (!caller) return res.status(401).json({ error: 'Please sign in again' })

  const { parishId, tierKey, action } = req.body || {}
  if (!parishId) return res.status(400).json({ error: 'Missing required fields' })

  // Free for life (parishes.premium_sponsored, migration 143): never a
  // trial, a card or a charge. The inFold team adds its admins directly.
  const [parishRow] = await serviceSelect(`parishes?id=eq.${encodeURIComponent(parishId)}&select=premium_sponsored`)
  if (parishRow?.premium_sponsored) {
    if (action === 'admin-start-trial') return res.status(200).json({ ok: true, already: 'free_for_life' })
    return res.status(409).json({ error: 'This parish has inFold free for life, so there is nothing to pay. Email info@getinfold.app and we will set up your access.' })
  }
  if (action === 'add-card') return addCard(req, res, caller, parishId)
  if (action === 'admin-start-trial') return adminStartTrial(req, res, caller, parishId, tierKey)

  // The caller subscribes for themselves: an existing admin of the parish, or
  // a pastor claiming a parish that has no admin yet (verified after payment)
  // (a provisional pastor restarting checkout has a 'pending' row of their own)
  const callerIsAdmin = await isParishAdmin(caller.id, parishId)
  const allowed = callerIsAdmin
    || await hasParishRole(caller.id, parishId)
    || !(await parishHasAdmin(parishId))
    || await isPlatformAdmin(caller.id)
  if (!allowed) return res.status(403).json({ error: 'This parish is already managed by another admin' })
  const adminUserId = caller.id
  const adminEmail  = caller.email

  // One plan per parish (a second checkout used to mean paying twice), and
  // one free trial: restarting a cancelled plan bills from the first day
  const [plan] = await serviceSelect(`parish_subscriptions?parish_id=eq.${encodeURIComponent(parishId)}&select=status`)
  if (LIVE_PLAN.includes(plan?.status)) {
    return res.status(409).json({ error: 'This parish already has a plan. You can manage it from the Billing section.' })
  }
  const returning = plan?.status === 'canceled'

  // Who is signing up (step 1 "What's your role?"); staff name their pastor,
  // who gets an email invite from the webhook
  const clip = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '')
  const applicantRole = ['pastor', 'staff', 'clergy'].includes(req.body?.applicantRole) ? req.body.applicantRole : 'pastor'
  const staffTitle  = applicantRole === 'staff' ? clip(req.body?.staffTitle, 80) : ''
  const pastorName  = applicantRole === 'staff' ? clip(req.body?.pastorName, 120) : ''
  const pastorEmail = applicantRole === 'staff' ? clip(req.body?.pastorEmail, 254).toLowerCase() : ''
  if (pastorEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(pastorEmail)) {
    return res.status(400).json({ error: "Please check your pastor's email address" })
  }

  const TIER_PRICES = {
    small:     process.env.STRIPE_PRICE_PARISH_SMALL,
    medium:    process.env.STRIPE_PRICE_PARISH_MEDIUM,
    large:     process.env.STRIPE_PRICE_PARISH_LARGE,
    cathedral: process.env.STRIPE_PRICE_PARISH_CATHEDRAL,
  }
  const priceId = TIER_PRICES[tierKey] || TIER_PRICES.medium

  if (!priceId) {
    return res.status(500).json({ error: 'Stripe price not configured for tier: ' + (tierKey || 'medium') })
  }

  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      // No card needed to start the 90-day trial. If none is added by the
      // end, Stripe pauses the subscription (trial_settings below); adding a
      // card later (action 'add-card') resumes it on autopay.
      payment_method_collection: 'if_required',
      line_items: [{
        price: priceId,
        quantity: 1,
      }],
      customer_email: adminEmail,
      metadata: {
        parish_id: parishId,
        admin_user_id: adminUserId,
        billing_type: 'parish_' + (tierKey || 'medium'),
        applicant_role: applicantRole,
        staff_title: staffTitle,
        pastor_name: pastorName,
        pastor_email: pastorEmail,
      },
      subscription_data: {
        ...(returning ? {} : {
          trial_period_days: parseInt(process.env.STRIPE_PARISH_TRIAL_DAYS || '90'),
          trial_settings: { end_behavior: { missing_payment_method: 'pause' } },
        }),
        metadata: {
          parish_id: parishId,
          admin_user_id: adminUserId,
          billing_type: 'parish_' + (tierKey || 'medium'),
        },
      },
      // Existing admins go back to their dashboard; new pastors await verification
      success_url: returnUrl(req, callerIsAdmin
        ? `/parish-admin/${parishId}?tab=billing`
        : `/pastor-verification-pending?parish_id=${parishId}`),
      cancel_url:  returnUrl(req, `/parish/${parishId}`),
    })

    res.status(200).json({ url: session.url })
  } catch (err) {
    console.error('Parish checkout error:', err)
    res.status(500).json({ error: err.message })
  }
}

/**
 * Save a card for autopay: a Checkout session in setup mode for the parish's
 * existing Stripe customer. The webhook makes the card the default for the
 * subscription and resumes it if the trial ended without one (paused).
 */
async function addCard(req, res, caller, parishId) {
  // Provisional pastors can add a card during their trial too
  const allowed = await hasParishRole(caller.id, parishId) || await isPlatformAdmin(caller.id)
  if (!allowed) return res.status(403).json({ error: 'Not an admin of this parish' })

  const [sub] = await serviceSelect(
    `parish_subscriptions?parish_id=eq.${encodeURIComponent(parishId)}&select=stripe_customer_id,stripe_subscription_id,status`
  )
  if (!sub?.stripe_customer_id || !sub?.stripe_subscription_id || !['trialing', 'paused', 'active', 'past_due'].includes(sub.status)) {
    return res.status(404).json({ error: 'No current plan for this parish' })
  }

  try {
    const meta = { purpose: 'parish_add_card', parish_id: parishId, subscription_id: sub.stripe_subscription_id }
    const session = await stripe.checkout.sessions.create({
      mode: 'setup',
      customer: sub.stripe_customer_id,
      currency: 'usd',
      metadata: meta,
      setup_intent_data: { metadata: meta },
      success_url: returnUrl(req, `/parish-admin/${parishId}?tab=billing&card=added`),
      cancel_url:  returnUrl(req, `/parish-admin/${parishId}?tab=billing`),
    })
    res.status(200).json({ url: session.url })
  } catch (err) {
    console.error('Parish add-card error:', err)
    res.status(500).json({ error: err.message })
  }
}

/**
 * Platform admin → Admin → Parishes, after inviting a parish's admin: start
 * the parish's free trial for them (no card, no checkout page), so the
 * invited pastor lands on a working dashboard instead of "Start Free Trial".
 * Same subscription as checkout: 90 days, pauses if no card by the end.
 * Body: { action: 'admin-start-trial', parishId, tierKey, adminUserId, email }
 */
async function adminStartTrial(req, res, caller, parishId, tierKey) {
  if (!(await isPlatformAdmin(caller.id))) return res.status(403).json({ error: 'Platform admins only' })
  const [existing] = await serviceSelect(`parish_subscriptions?parish_id=eq.${encodeURIComponent(parishId)}&select=status`)
  if (existing && ['trialing', 'active', 'past_due', 'paused'].includes(existing.status)) {
    return res.status(200).json({ ok: true, already: existing.status })
  }
  const TIER_PRICES = {
    small: process.env.STRIPE_PRICE_PARISH_SMALL, medium: process.env.STRIPE_PRICE_PARISH_MEDIUM,
    large: process.env.STRIPE_PRICE_PARISH_LARGE, cathedral: process.env.STRIPE_PRICE_PARISH_CATHEDRAL,
  }
  const tier = TIER_PRICES[tierKey] ? tierKey : 'medium'
  const adminUserId = typeof req.body?.adminUserId === 'string' ? req.body.adminUserId : ''
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 254) : ''
  try {
    const meta = { parish_id: parishId, admin_user_id: adminUserId, billing_type: 'parish_' + tier, started_by: 'platform_admin' }
    const customer = await stripe.customers.create({ email: email || undefined, metadata: meta })
    const sub = await stripe.subscriptions.create({
      customer: customer.id,
      items: [{ price: TIER_PRICES[tier] }],
      trial_period_days: parseInt(process.env.STRIPE_PARISH_TRIAL_DAYS || '90'),
      trial_settings: { end_behavior: { missing_payment_method: 'pause' } },
      metadata: meta,
    })
    // The webhook records it too; writing now opens the dashboard right away
    const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
    const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY
    await fetch(`${SUPABASE_URL}/rest/v1/parish_subscriptions?on_conflict=parish_id`, {
      method: 'POST',
      headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' },
      body: JSON.stringify({
        parish_id: parishId, stripe_customer_id: customer.id, stripe_subscription_id: sub.id, status: sub.status,
        trial_ends_at: sub.trial_end ? new Date(sub.trial_end * 1000).toISOString() : null,
        tier_key: tier, has_payment_method: false,
        updated_at: new Date().toISOString(),
      }),
    })
    res.status(200).json({ ok: true, status: sub.status })
  } catch (err) {
    console.error('Admin start trial error:', err)
    res.status(500).json({ error: err.message })
  }
}
