'use strict';

const {
  createResponseHandler,
  sendJson,
  setSecurityHeaders,
} = require('../response-api');

const handleResponse = createResponseHandler();

module.exports = async function response(request, response) {
  setSecurityHeaders(response);

  try {
    await handleResponse(request, response);
  } catch {
    if (!response.headersSent) {
      sendJson(response, 500, { ok: false, error: 'server_error' });
    } else {
      response.end();
    }
  }
};
