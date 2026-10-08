/**
 * Bot Protection Middleware
 * 1. Honeypot check: detects bots that fill invisible fields (_hp, bot_check, fax_number).
 * 2. Cloudflare Turnstile / hCaptcha optional verification if TURNSTILE_SECRET_KEY is configured.
 */

export async function verifyBotProtection(req, res, next) {
  const { _hp, bot_check, fax_number } = req.body || {};

  // 1. Honeypot verification
  if (_hp || bot_check || fax_number) {
    // Return mock success for inquiries and reviews to prevent bot retries while rejecting DB write
    if (req.originalUrl.includes('inquir') || req.originalUrl.includes('review')) {
      return res.json({
        ok: true,
        message: 'Thank you. Your inquiry or review has been submitted successfully.'
      });
    }
    return res.status(400).json({ error: 'Automated spam submission detected.' });
  }

  // 2. Turnstile verification if secret key is configured in environment
  const turnstileSecret = process.env.TURNSTILE_SECRET_KEY;
  if (turnstileSecret) {
    const turnstileToken = req.body?.turnstile_token || req.body?.['cf-turnstile-response'] || req.headers['cf-turnstile-response'];

    // Reject immediately if Turnstile is enabled but no token was provided (M4 / SEC-21)
    if (!turnstileToken) {
      return res.status(400).json({
        error: 'Bot verification token is required. Please complete the security challenge.',
        code: 'BOT_VERIFICATION_TOKEN_REQUIRED'
      });
    }

    try {
      const formData = new URLSearchParams();
      formData.append('secret', turnstileSecret);
      formData.append('response', turnstileToken);
      if (req.ip) formData.append('remoteip', req.ip);

      const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        body: formData
      });
      const result = await response.json();
      if (!result.success) {
        return res.status(403).json({
          error: 'Bot verification challenge failed. Please reload and try again.',
          code: 'BOT_VERIFICATION_FAILED'
        });
      }
    } catch (err) {
      console.error('Turnstile verification service error:', err.message);
      // Fail closed: reject request rather than allowing unverified automated submission through
      return res.status(503).json({
        error: 'Security verification service temporarily unavailable. Please try again shortly.',
        code: 'BOT_VERIFICATION_UNAVAILABLE'
      });
    }
  }

  next();
}
