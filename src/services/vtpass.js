const { vtpassLive, vtpassBase } = require('../config');

const SERVICE_ID = { MTN: 'mtn-data', AIRTEL: 'airtel-data', GLO: 'glo-data', '9MOBILE': 'etisalat-data' };

/**
 * Returns { status: 'successful' | 'failed' | 'pending', message }
 *  - successful: provider confirmed delivery
 *  - failed:     provider definitely did NOT deliver  -> caller refunds the wallet
 *  - pending:    outcome unknown (timeout / still processing) -> NOT refunded automatically,
 *                because refunding a purchase that actually went through would lose you money.
 *                An admin settles these from the admin panel after checking with the provider.
 */
async function buyData({ network, vendorCode, phone, amount, requestId }) {
  if (!vtpassLive) {
    // Development mock: any number ending in "00" simulates a failed delivery.
    await new Promise((r) => setTimeout(r, 800));
    return phone.endsWith('00')
      ? { status: 'failed', message: 'Mock vendor: simulated delivery failure' }
      : { status: 'successful', message: 'Mock vendor: delivered' };
  }
  try {
    const r = await fetch(`${vtpassBase}/pay`, {
      method: 'POST',
      signal: AbortSignal.timeout(45000),
      headers: {
        'Content-Type': 'application/json',
        'api-key': process.env.VTPASS_API_KEY,
        'secret-key': process.env.VTPASS_SECRET_KEY,
      },
      body: JSON.stringify({
        request_id: requestId, serviceID: SERVICE_ID[network], billersCode: phone,
        variation_code: vendorCode, amount, phone,
      }),
    });
    const j = await r.json();
    const st = String(j?.content?.transactions?.status || '').toLowerCase();
    if (j.code === '000') {
      if (st === 'delivered') return { status: 'successful', message: 'Delivered' };
      if (st === 'failed' || st === 'reversed') return { status: 'failed', message: j.response_description || 'Provider reported failure' };
      return { status: 'pending', message: 'Provider is still processing' };
    }
    if (j.code === '099') return { status: 'pending', message: 'Provider is still processing' };
    return { status: 'failed', message: j.response_description || 'Provider rejected the request' };
  } catch (e) {
    return { status: 'pending', message: 'No response from provider yet' };
  }
}

module.exports = { buyData };
