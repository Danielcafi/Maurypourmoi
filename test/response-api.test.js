'use strict';

const assert = require('node:assert/strict');
const { Readable } = require('node:stream');
const test = require('node:test');
const vercelHandler = require('../api/response');
const { createResponseHandler } = require('../response-api');

const validEnvironment = {
  PUBLIC_ORIGIN: '',
  RESPONSE_TO: 'daniel@example.com',
  RESEND_API_KEY: 're_test_key_123456',
  RESEND_FROM: 'lettre@example.com',
};

class MockResponse {
  constructor() {
    this.headers = {};
    this.headersSent = false;
    this.statusCode = 0;
    this.body = '';
  }

  setHeader(name, value) {
    this.headers[name.toLowerCase()] = value;
  }

  writeHead(status, headers = {}) {
    this.statusCode = status;
    for (const [name, value] of Object.entries(headers)) this.setHeader(name, value);
  }

  end(body = '') {
    this.body = Buffer.isBuffer(body) ? body.toString('utf8') : String(body);
    this.headersSent = true;
  }
}

function makeRequest({
  method = 'POST',
  origin = 'http://localhost:3000',
  host = 'localhost:3000',
  contentType = 'application/json',
  body = '{"choice":"oui"}',
  headers = {},
  parsedBody = false,
  remoteAddress = '127.0.0.1',
} = {}) {
  const request = Readable.from(parsedBody ? [] : [body]);
  request.method = method;
  request.headers = {
    host,
    origin,
    'content-type': contentType,
    ...headers,
  };
  request.socket = { remoteAddress, encrypted: false };
  if (parsedBody) request.body = body;
  return request;
}

function responseJson(response) {
  return JSON.parse(response.body);
}

test('exports a Vercel Node.js function', () => {
  assert.equal(typeof vercelHandler, 'function');
});

test('rejects an origin that does not match the local site', async () => {
  const handler = createResponseHandler({ env: {} });
  const response = new MockResponse();

  await handler(makeRequest({ origin: 'https://attacker.invalid' }), response);

  assert.equal(response.statusCode, 403);
  assert.equal(responseJson(response).error, 'origin_not_allowed');
});

test('rejects a choice other than oui or non', async () => {
  const handler = createResponseHandler({ env: {} });
  const response = new MockResponse();

  await handler(makeRequest({ body: '{"choice":"maybe"}' }), response);

  assert.equal(response.statusCode, 400);
  assert.equal(responseJson(response).error, 'invalid_request');
});

test('allows the exact HTTPS origin of a Vercel preview deployment', async () => {
  const handler = createResponseHandler({
    env: { VERCEL: '1', PUBLIC_ORIGIN: 'https://maury.vercel.app' },
  });
  const response = new MockResponse();
  const request = makeRequest({
    origin: 'https://maury-git-feature-team.vercel.app',
    host: 'maury-git-feature-team.vercel.app',
    headers: { 'x-forwarded-proto': 'https' },
    body: { choice: 'oui' },
    parsedBody: true,
  });

  await handler(request, response);

  assert.equal(response.statusCode, 503);
  assert.equal(responseJson(response).error, 'email_not_configured');
});

test('returns an explicit not-configured response without calling Resend', async () => {
  const handler = createResponseHandler({
    env: { RESPONSE_TO: 'daniel@example.com' },
    fetchImpl: async () => assert.fail('Resend must not be called without configuration'),
  });
  const response = new MockResponse();

  await handler(makeRequest(), response);

  assert.equal(response.statusCode, 503);
  assert.equal(responseJson(response).error, 'email_not_configured');
});

test('sends the selected answer through the configured Resend endpoint', async () => {
  let sentRequest;
  const handler = createResponseHandler({
    env: validEnvironment,
    fetchImpl: async (url, options) => {
      sentRequest = { url, options };
      return { ok: true, status: 200 };
    },
  });
  const response = new MockResponse();

  await handler(makeRequest({ body: { choice: 'non' }, parsedBody: true }), response);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(responseJson(response), { ok: true, choice: 'non' });
  assert.equal(sentRequest.url, 'https://api.resend.com/emails');
  assert.equal(sentRequest.options.headers.Authorization, `Bearer ${validEnvironment.RESEND_API_KEY}`);
  assert.deepEqual(JSON.parse(sentRequest.options.body).to, [validEnvironment.RESPONSE_TO]);
  assert.equal(JSON.parse(sentRequest.options.body).from, validEnvironment.RESEND_FROM);
  assert.match(JSON.parse(sentRequest.options.body).text, /NON/);
});

test('rate limits repeated responses in one running instance', async () => {
  const handler = createResponseHandler({
    env: validEnvironment,
    rateLimitMax: 1,
    fetchImpl: async () => ({ ok: true, status: 200 }),
  });
  const firstResponse = new MockResponse();
  const secondResponse = new MockResponse();

  await handler(makeRequest(), firstResponse);
  await handler(makeRequest(), secondResponse);

  assert.equal(firstResponse.statusCode, 200);
  assert.equal(secondResponse.statusCode, 429);
  assert.equal(responseJson(secondResponse).error, 'rate_limited');
});
