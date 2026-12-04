import { applyNativeCors, returnUrl } from './_native.js'
import Stripe from 'stripe'
import { getSessionUser, isOrgAdmin, isPlatformAdmin, serviceSelect } from './_auth.js'

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY)

const STANDALONE_PRICES = {
  starter:     process.env.STRIPE_PRICE_ORG_STARTER,
  growth:      process.env.STRIPE_PRICE_ORG_GROWTH,
  established: process.env.STRIPE_PRICE_ORG_ESTABLISHED,
  large:       process.env.STRIPE_PRICE_ORG_LARGE,
}

const NATIONAL_PRICES = {
  national_starter:     process.env.STRIPE_PRICE_NATIONAL_STARTER,
  national_growth:      process.env.STRIPE_PRICE_NATIONAL_GROWTH,
  national_established: process.env.STRIPE_PRICE_NATIONAL_ESTABLISHED,
}

function getPriceId(billingTrack, tier) {
  if (billingTrack === 'national') return NATIONAL_PRICES[tier]
  return STANDALONE_PRICES[tier]
}

export default async function handler(req, res) {
  if (applyNativeCors(req, res)) return
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const caller = await getSessionUser(req)
  if (!caller) return res.status(401).json({ error: 'Please sign in again' })

  const { orgId, billingTrack = 'standalone', tier, action } = req.body || {}
  if (action === 'add-card') return addCard(req, res, caller, orgId)
  if (!orgId || !tier) {
    return res.status(400).json({ error: 'Missing required fields' })
  }
  if (!['standalone', 'national'].includes(billingTrack)) {
    return res.status(400).json({ error: 'Invalid billing track' })
  }
  if (!(await isOrgAdmin(caller.id, orgId)) && !(await isPlatformAdmin(caller.id))) {
    return res.status(403).json({ error: 'Only an admin of this organization can manage its billing' })
  }
  const adminUserId = caller.id
  const adminEmail  = caller.email

  // One plan and one free trial per organization (see the parish version)
  const [plan] = await serviceSelect(`org_subscriptions?org_id=eq.${encodeURIComponent(orgId)}&select=status`)
  if (['trialing', 'active', 'past_due', 'paused', 'unpaid'].includes(plan?.status)) {
    return res.status(409).json({ error: 'This organization already has a plan. You can manage it from the Billing section.' })
  }
  const returning = plan?.status === 'canceled'

  if (tier === 'national_network') {
    return res.status(400).json({
      error: 'National Network (51+ chapters) requires a custom contract. Please contact us at info@getinfold.app.'
    })
  }

  const priceId = getPriceId(billingTrack, tier)
  if (!priceId) {
    return res.status(400).json({ error: `Invalid tier: ${tier}` })
  }


  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      // Trials start without a card (like parish plans); a card is added
      // later from a computer, and a trial that ends without one pauses
      payment_method_collection: 'if_required',
      line_items: [{ price: priceId, quantity: 1 }],
      customer_email: adminEmail,
      metadata: {
        org_id: orgId,
        admin_user_id: adminUserId,
        billing_type: 'org_base',
        billing_track: billingTrack,
        tier,
      },
      subscription_data: {
        ...(returning ? {} : {
          trial_period_days: 90,
          trial_settings: { end_behavior: { missing_payment_method: 'pause' } },
        }),
        metadata: {
          org_id: orgId,
          admin_user_id: adminUserId,
          billing_type: 'org_base',
          billing_track: billingTrack,
          tier,
        },
      },
      success_url: returnUrl(req, `/org-admin/${orgId}?tab=billing&subscribed=true`),
      cancel_url:  returnUrl(req, `/org-admin/${orgId}?tab=billing`),
    })
    res.status(200).json({ url: session.url })
  } catch (err) {
    console.error('Org checkout error:', err)
    res.status(500).json({ error: err.message })
  }
}

/**
 * Save a card for autopay: a Checkout session in setup mode for the org's
 * existing Stripe customer. The webhook makes the card the default for the
 * subscription and resumes it if the trial ended without one (paused).
 */
async function addCard(req, res, caller, orgId) {
  if (!orgId) return res.status(400).json({ error: 'Missing organization' })
  if (!(await isOrgAdmin(caller.id, orgId)) && !(await isPlatformAdmin(caller.id))) {
    return res.status(403).json({ error: 'Only an admin of this organization can manage its billing' })
  }
  const [sub] = await serviceSelect(
    `org_subscriptions?org_id=eq.${encodeURIComponent(orgId)}&select=stripe_customer_id,stripe_subscription_id,status`
  )
  if (!sub?.stripe_customer_id || !sub?.stripe_subscription_id || !['trialing', 'paused', 'active', 'past_due'].includes(sub.status)) {
    return res.status(404).json({ error: 'No current plan for this organization' })
  }
  try {
    const meta = { purpose: 'org_add_card', org_id: orgId, subscription_id: sub.stripe_subscription_id }
    const session = await stripe.checkout.sessions.create({
      mode: 'setup',
      customer: sub.stripe_customer_id,
      currency: 'usd',
      metadata: meta,
      setup_intent_data: { metadata: meta },
      success_url: returnUrl(req, `/org-admin/${orgId}?tab=billing&card=added`),
      cancel_url:  returnUrl(req, `/org-admin/${orgId}?tab=billing`),
    })
    res.status(200).json({ url: session.url })
  } catch (err) {
    console.error('Org add-card error:', err)
    res.status(500).json({ error: err.message })
  }
}
