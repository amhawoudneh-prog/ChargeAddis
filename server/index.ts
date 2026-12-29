import 'dotenv/config';
import express from 'express';
import {createClient} from '@supabase/supabase-js';

/**
 * ChargeAddis Lightweight Express Backend
 * ---------------------------------------------------------------------------
 * Responsibilities (kept separate from the React frontend because they hold
 * server-only secrets like SUPABASE_SECRET_KEY / Telebirr merchant keys):
 *   1. GET  /api/health
 *   2. POST /api/payments/telebirr/initiate   (prepares Telebirr deep-link / order)
 *   3. POST /api/payments/telebirr/callback   (Telebirr webhook -> marks payment PAID)
 *   4. Phase 2 placeholder for OCPP 1.6J / 2.0.1 WebSocket Charge Point Gateway
 */

const PORT = Number(process.env.PORT || 4000);
const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN || 'http://localhost:3000';
const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
const SUPABASE_SECRET_KEY =
  process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';

const TELEBIRR_APP_ID = process.env.TELEBIRR_APP_ID || '';
const TELEBIRR_MERCHANT_CODE = process.env.TELEBIRR_MERCHANT_CODE || '';
const TELEBIRR_LIVE_ENABLED = Boolean(TELEBIRR_APP_ID && TELEBIRR_MERCHANT_CODE);

const supabaseAdmin =
  SUPABASE_URL && SUPABASE_SECRET_KEY
    ? createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
        auth: {persistSession: false, autoRefreshToken: false},
      })
    : null;

const app = express();
app.use(express.json());

// Basic CORS for local Vite frontend
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', FRONTEND_ORIGIN);
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'chargeaddis-api',
    supabaseAdminConfigured: Boolean(supabaseAdmin),
    telebirrMode: TELEBIRR_LIVE_ENABLED ? 'live' : 'manual_reconciliation',
    ocppGateway: 'phase_2_stub',
  });
});

/**
 * Initiates a Telebirr payment intent for a finalized CDR.
 * When TELEBIRR_APP_ID / TELEBIRR_MERCHANT_CODE are not set, returns a clean
 * manual reconciliation payload with a pre-filled reference & instructions.
 */
app.post('/api/payments/telebirr/initiate', async (req, res) => {
  const {paymentId, telebirrTxRef, amountEtb, merchantCode} = req.body ?? {};
  if (!paymentId || !telebirrTxRef || typeof amountEtb !== 'number') {
    res.status(400).json({error: 'paymentId, telebirrTxRef, and numeric amountEtb are required.'});
    return;
  }

  const effectiveMerchant = merchantCode || TELEBIRR_MERCHANT_CODE || 'TB-EV-MANUAL';
  const deepLinkUrl = `telebirr://pay?merchant=${encodeURIComponent(effectiveMerchant)}&ref=${encodeURIComponent(telebirrTxRef)}&amount=${encodeURIComponent(amountEtb.toFixed(2))}`;

  if (!TELEBIRR_LIVE_ENABLED) {
    res.json({
      mode: 'manual_reconciliation',
      paymentId,
      telebirrTxRef,
      amountEtb,
      merchantCode: effectiveMerchant,
      deepLinkUrl,
      message:
        'Telebirr merchant credentials are not configured. Use the Telebirr SuperApp/QR reference above and confirm manually via the attendant console.',
    });
    return;
  }

  // Phase 2: Call official Ethio telecom Telebirr H5/SuperApp pre-order API here,
  // sign with merchant private key, and return the real payment redirect URL.
  res.status(501).json({
    mode: 'live',
    error: 'Live Telebirr signing adapter is ready for Ethio telecom merchant SDK credentials.',
    deepLinkUrl,
  });
});

/**
 * Telebirr asynchronous payment callback / webhook (FR-11).
 * Updates public.payment_records via server-only Supabase secret key so the
 * charger port remains free while payment reconciliation completes asynchronously.
 */
app.post('/api/payments/telebirr/callback', async (req, res) => {
  const {telebirrTxRef, status, providerTransactionId} = req.body ?? {};
  if (!telebirrTxRef || !status) {
    res.status(400).json({error: 'telebirrTxRef and status are required.'});
    return;
  }

  if (!supabaseAdmin) {
    res.status(503).json({
      error: 'SUPABASE_URL and SUPABASE_SECRET_KEY are not configured on the backend server.',
    });
    return;
  }

  // TODO (Phase 2 live Telebirr): Verify Ethio telecom RSA/HMAC webhook signature
  // header BEFORE trusting the payload.
  const normalizedStatus =
    String(status).toUpperCase() === 'PAID' || String(status).toUpperCase() === 'SUCCESS'
      ? 'PAID'
      : String(status).toUpperCase() === 'FLAGGED_UNPAID'
        ? 'FLAGGED_UNPAID'
        : 'UNPAID';

  const {data, error} = await supabaseAdmin
    .from('payment_records')
    .update({
      payment_status: normalizedStatus,
      telebirr_tx_ref: providerTransactionId || telebirrTxRef,
      confirmed_at: normalizedStatus === 'PAID' ? new Date().toISOString() : null,
    })
    .eq('telebirr_tx_ref', telebirrTxRef)
    .select()
    .maybeSingle();

  if (error) {
    res.status(500).json({error: error.message});
    return;
  }
  if (!data) {
    res.status(404).json({error: 'No payment record found for that Telebirr reference.'});
    return;
  }

  res.json({ok: true, payment: data});
});

/**
 * Phase 2 placeholder: OCPP 1.6J / 2.0.1 Central System (CSMS) endpoint info.
 * Real chargers connect via ws(s)://<host>/ocpp/:ocppIdentityKey and send:
 * BootNotification, StatusNotification, MeterValues, RemoteStart/StopTransaction.
 */
app.get('/api/ocpp/status', (_req, res) => {
  res.json({
    enabled: false,
    phase: 'Phase 1 (Manual attendant-verified source of truth)',
    supportedPlannedProtocols: ['OCPP_1_6J', 'OCPP_2_0_1'],
    plannedMessages: [
      'BootNotification',
      'StatusNotification',
      'MeterValues',
      'RemoteStartTransaction',
      'RemoteStopTransaction',
    ],
  });
});

app.listen(PORT, () => {
  console.log(`ChargeAddis Express API listening on http://localhost:${PORT}`);
  console.log(`Telebirr mode: ${TELEBIRR_LIVE_ENABLED ? 'live' : 'manual_reconciliation'}`);
  console.log(`Supabase admin client: ${supabaseAdmin ? 'configured' : 'not configured'}`);
});
