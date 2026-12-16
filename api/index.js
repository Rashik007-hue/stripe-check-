// GET /api?cc=number|month|year|cvc
// returns JSON: { status, message, source }

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') return res.status(204).end();

  const raw = (req.query.cc || '').toString().trim();
  if (!raw) {
    return res.status(400).json({ status: 'error', message: 'missing cc=number|month|year|cvc' });
  }

  const parts = raw.split('|').map(s => s.trim());
  if (parts.length !== 4) {
    return res.status(400).json({ status: 'error', message: 'format must be number|month|year|cvc' });
  }

  const [number, month, year, cvc] = parts;

  if (!/^\d{12,19}$/.test(number)) {
    return res.status(400).json({ status: 'error', message: 'invalid card number' });
  }
  const m = parseInt(month, 10);
  if (isNaN(m) || m < 1 || m > 12) {
    return res.status(400).json({ status: 'error', message: 'invalid expiry month' });
  }
  if (!/^\d{3,4}$/.test(cvc)) {
    return res.status(400).json({ status: 'error', message: 'invalid cvc' });
  }

  const key = process.env.STRIPE_PK || 'pk_live_h5ocNWNpicLCfBJvLialXsb900SaJnJscz';

  const body = new URLSearchParams({
    type: 'card',
    'card[number]': number,
    'card[exp_month]': String(m).padStart(2, '0'),
    'card[exp_year]': String(year).slice(-2).padStart(2, '0'),
    'card[cvc]': cvc,
    key,
  });

  try {
    const upstream = await fetch('https://api.stripe.com/v1/sources', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${key}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
    });

    const data = await upstream.json();

    if (!upstream.ok) {
      return res.status(upstream.status).json({
        status: 'error',
        message: data?.error?.message || `stripe returned ${upstream.status}`,
      });
    }

    return res.status(200).json({
      status: data.status || 'unknown',
      chargeable: data.status === 'chargeable',
      source: data.id || null,
      message: data.status === 'chargeable' ? 'approved' : `card ${data.status}`,
    });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message || 'upstream failed' });
  }
}
