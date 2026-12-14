'use strict';

const BODY_LIMIT = 128;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX = 5;

function setSecurityHeaders(response) {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('X-Frame-Options', 'DENY');
  response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  response.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'",
  );
  response.setHeader('Cache-Control', 'no-store');
}

function sendJson(response, status, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  response.end(body);
}

function sendHtmlResult(response, status, message) {
  const body = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Ta réponse — Daniel</title></head><body><main><h1>Ta réponse</h1><p>${message}</p><p><a href="/">Revenir à la lettre</a></p></main></body></html>`;
  response.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  response.end(body);
}

function reply(request, response, status, payload) {
  const acceptsHtml = (request.headers.accept || '').includes('text/html');
  const contentType = (request.headers['content-type'] || '').toLowerCase();
  const isForm = contentType.startsWith('application/x-www-form-urlencoded');

  if (acceptsHtml || isForm) {
    const messages = {
      sent: payload.choice === 'oui'
        ? 'Merci, Mauricette 💗 Tu as dit oui, et mon cœur déborde de bonheur. Je t’aime plus que les mots peuvent le dire, et je suis tellement heureux de commencer cette nouvelle aventure avec toi. Alors, découvrons-nous… doucement, tendrement, un moment à la fois.'
        : 'Merci, Mauricette, pour ta sincérité. Je t’aime — sincèrement, profondément — et je voulais que tu le saches, sans aucune pression. Je respecte ton choix et je te respecte, toi. Tu resteras toujours précieuse pour moi, et quoi qu’il arrive, je garderai toujours une place tendre pour toi dans mon cœur.',
      email_not_configured: 'Le service d’envoi n’est pas configuré. Ta réponse n’a pas été transmise.',
      delivery_failed: 'Ta réponse n’a pas pu être transmise. Tu peux réessayer plus tard, sans obligation.',
      rate_limited: 'Une réponse vient peut-être d’être envoyée récemment. Réessaie un peu plus tard si tu le souhaites.',
      invalid_request: 'La réponse n’a pas pu être reconnue et n’a pas été transmise.',
      origin_not_allowed: 'Cette demande n’a pas été acceptée. Ta réponse n’a pas été transmise.',
      unsupported_media_type: 'Cette demande n’a pas été acceptée. Ta réponse n’a pas été transmise.',
      request_too_large: 'Cette demande est trop volumineuse. Ta réponse n’a pas été transmise.',
      method_not_allowed: 'Cette action n’est pas disponible de cette façon.',
      not_found: 'Cette page n’a pas été trouvée.',
      server_error: 'Une erreur est survenue. Ta réponse n’a pas été transmise.',
    };
    sendHtmlResult(response, status, messages[payload.error || 'sent'] || messages.server_error);
    return;
  }

  sendJson(response, status, payload);
}

function getHeader(request, name) {
  const value = request.headers?.[name.toLowerCase()];
  if (Array.isArray(value)) return value.join(', ');
  return typeof value === 'string' ? value : '';
}

function getRequestProtocol(request, env) {
  const forwardedProtocol = getHeader(request, 'x-forwarded-proto')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (forwardedProtocol === 'http' || forwardedProtocol === 'https') {
    return `${forwardedProtocol}:`;
  }
  if (env.VERCEL === '1') return 'https:';
  return request.socket?.encrypted ? 'https:' : 'http:';
}

function isSameOrigin(request, env = process.env) {
  const originHeader = getHeader(request, 'origin');
  const hostHeader = getHeader(request, 'host').trim().toLowerCase();
  if (!originHeader || !hostHeader) return false;

  let origin;
  try {
    origin = new URL(originHeader);
  } catch {
    return false;
  }
  if (origin.username || origin.password || (origin.protocol !== 'http:' && origin.protocol !== 'https:')) {
    return false;
  }

  const protocol = getRequestProtocol(request, env);
  if (origin.protocol !== protocol || origin.host.toLowerCase() !== hostHeader) return false;

  const configuredOrigin = String(env.PUBLIC_ORIGIN || '').trim();
  if (!configuredOrigin) return true;

  let expectedOrigin;
  try {
    expectedOrigin = new URL(configuredOrigin);
  } catch {
    return env.VERCEL === '1' && origin.protocol === 'https:';
  }
  if (expectedOrigin.username || expectedOrigin.password || !['http:', 'https:'].includes(expectedOrigin.protocol)) {
    return env.VERCEL === '1' && origin.protocol === 'https:';
  }

  if (origin.origin === expectedOrigin.origin) return true;

  // Vercel preview deployments have a unique HTTPS hostname. Accept the exact
  // request host there, while still rejecting cross-origin browser requests.
  return env.VERCEL === '1' && origin.protocol === 'https:';
}

function readRequestBody(request) {
  // Vercel's Node.js runtime may provide the parsed body before invoking the
  // function. The local Node server instead exposes the raw request stream.
  if (request.body !== undefined) return Promise.resolve(request.body);
  if (typeof request.on !== 'function') return Promise.resolve('');

  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let oversized = false;

    request.on('data', (chunk) => {
      if (oversized) return;
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
      size += buffer.length;
      if (size > BODY_LIMIT) {
        oversized = true;
        const error = new Error('request_too_large');
        error.status = 413;
        reject(error);
        if (typeof request.resume === 'function') request.resume();
        return;
      }
      chunks.push(buffer);
    });

    request.on('end', () => {
      if (!oversized) resolve(Buffer.concat(chunks).toString('utf8'));
    });
    request.on('error', reject);
    request.on('aborted', () => reject(new Error('request_aborted')));
  });
}

function bodyLength(body) {
  if (Buffer.isBuffer(body)) return body.length;
  if (typeof body === 'string') return Buffer.byteLength(body);
  if (body === undefined || body === null) return 0;
  try {
    return Buffer.byteLength(JSON.stringify(body));
  } catch {
    return BODY_LIMIT + 1;
  }
}

function parseChoice(body, contentType) {
  if (contentType.startsWith('application/json')) {
    let parsed = body;
    if (Buffer.isBuffer(parsed)) parsed = parsed.toString('utf8');
    if (typeof parsed === 'string') {
      try {
        parsed = JSON.parse(parsed);
      } catch {
        return null;
      }
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    if (Object.keys(parsed).length !== 1 || !Object.hasOwn(parsed, 'choice')) return null;
    return parsed.choice === 'oui' || parsed.choice === 'non' ? parsed.choice : null;
  }

  if (!contentType.startsWith('application/x-www-form-urlencoded')) return null;
  let fields;
  if (Buffer.isBuffer(body)) body = body.toString('utf8');
  if (typeof body === 'string') {
    const form = new URLSearchParams(body);
    if ([...form.keys()].length !== 1 || !form.has('choice')) return null;
    fields = form.getAll('choice');
  } else if (body && typeof body === 'object' && !Array.isArray(body)) {
    if (Object.keys(body).length !== 1 || !Object.hasOwn(body, 'choice')) return null;
    fields = Array.isArray(body.choice) ? body.choice : [body.choice];
  } else {
    return null;
  }

  if (fields.length !== 1 || (fields[0] !== 'oui' && fields[0] !== 'non')) return null;
  return fields[0];
}

function getEnvValue(env, key) {
  return typeof env[key] === 'string' ? env[key].trim() : '';
}

function hasEmailConfiguration(env = process.env) {
  const recipient = getEnvValue(env, 'RESPONSE_TO');
  const sender = getEnvValue(env, 'RESEND_FROM');
  const apiKey = getEnvValue(env, 'RESEND_API_KEY');
  const emailPattern = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
  return emailPattern.test(recipient)
    && emailPattern.test(sender)
    && apiKey.startsWith('re_')
    && apiKey.length > 8;
}

function getClientAddress(request, env) {
  if (env.VERCEL === '1') {
    const realAddress = getHeader(request, 'x-real-ip').trim();
    const forwardedAddress = getHeader(request, 'x-forwarded-for').split(',')[0].trim();
    if (realAddress || forwardedAddress) return realAddress || forwardedAddress;
  }
  return request.socket?.remoteAddress || 'unknown';
}

function allowAttempt(request, attemptsByAddress, env, limit, windowMs) {
  const address = getClientAddress(request, env);
  const now = Date.now();
  const previous = attemptsByAddress.get(address);

  if (!previous || now - previous.startedAt >= windowMs) {
    attemptsByAddress.set(address, { startedAt: now, count: 1 });
  } else if (previous.count >= limit) {
    return false;
  } else {
    previous.count += 1;
  }

  if (attemptsByAddress.size > 2000) {
    for (const [key, record] of attemptsByAddress) {
      if (now - record.startedAt >= windowMs) attemptsByAddress.delete(key);
    }
    while (attemptsByAddress.size > 2000) {
      attemptsByAddress.delete(attemptsByAddress.keys().next().value);
    }
  }

  return true;
}

async function sendNotification(choice, env, fetchImpl) {
  const label = choice === 'oui' ? 'OUI' : 'NON';
  const message = {
    from: getEnvValue(env, 'RESEND_FROM'),
    to: [getEnvValue(env, 'RESPONSE_TO')],
    subject: 'Mauricette a répondu à ton invitation',
    text: `Mauricette a choisi : ${label}.\n\nCette réponse a été transmise depuis la page de ta lettre. Elle ne constitue pas une promesse ni un engagement.`,
  };

  const result = await fetchImpl('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${getEnvValue(env, 'RESEND_API_KEY')}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(message),
    signal: AbortSignal.timeout(10000),
  });

  if (!result.ok) {
    console.warn(`Resend refused the email request (HTTP ${result.status || 'unknown'}).`);
  }
  return result.ok;
}

function createResponseHandler({
  env = process.env,
  fetchImpl = globalThis.fetch,
  rateLimitMax = RATE_LIMIT_MAX,
  rateLimitWindowMs = RATE_LIMIT_WINDOW_MS,
} = {}) {
  const attemptsByAddress = new Map();

  return async function handleResponse(request, response) {
    if (request.method !== 'POST') {
      response.setHeader('Allow', 'POST');
      reply(request, response, 405, { ok: false, error: 'method_not_allowed' });
      return;
    }

    if (!isSameOrigin(request, env)) {
      reply(request, response, 403, { ok: false, error: 'origin_not_allowed' });
      return;
    }

    const contentType = getHeader(request, 'content-type').toLowerCase().split(';')[0].trim();
    if (contentType !== 'application/json' && contentType !== 'application/x-www-form-urlencoded') {
      reply(request, response, 415, { ok: false, error: 'unsupported_media_type' });
      return;
    }

    const contentLength = Number(getHeader(request, 'content-length'));
    if (Number.isFinite(contentLength) && contentLength > BODY_LIMIT) {
      if (typeof request.resume === 'function') request.resume();
      reply(request, response, 413, { ok: false, error: 'request_too_large' });
      return;
    }

    let body;
    try {
      body = await readRequestBody(request);
    } catch (error) {
      const status = error.status || 400;
      reply(request, response, status, { ok: false, error: status === 413 ? 'request_too_large' : 'invalid_request' });
      return;
    }

    if (bodyLength(body) > BODY_LIMIT) {
      reply(request, response, 413, { ok: false, error: 'request_too_large' });
      return;
    }

    const choice = parseChoice(body, contentType);
    if (!choice) {
      reply(request, response, 400, { ok: false, error: 'invalid_request' });
      return;
    }

    if (!hasEmailConfiguration(env)) {
      reply(request, response, 503, { ok: false, error: 'email_not_configured' });
      return;
    }

    if (!allowAttempt(request, attemptsByAddress, env, rateLimitMax, rateLimitWindowMs)) {
      reply(request, response, 429, { ok: false, error: 'rate_limited' });
      return;
    }

    try {
      const sent = await sendNotification(choice, env, fetchImpl);
      if (!sent) {
        reply(request, response, 502, { ok: false, error: 'delivery_failed' });
        return;
      }
    } catch {
      console.error('Resend delivery failed because of a network error or timeout.');
      reply(request, response, 502, { ok: false, error: 'delivery_failed' });
      return;
    }

    reply(request, response, 200, { ok: true, choice });
  };
}

module.exports = {
  createResponseHandler,
  hasEmailConfiguration,
  isSameOrigin,
  parseChoice,
  reply,
  sendJson,
  setSecurityHeaders,
};
