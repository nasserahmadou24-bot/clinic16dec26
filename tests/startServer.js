const express = require('express');

// Runs the real server.js and returns the server it starts, so a test can close it.
async function startServer() {
  const { listen } = express.application;
  let server;
  express.application.listen = function (...args) {
    server = listen.apply(this, args);
    return server;
  };
  require('../server');
  express.application.listen = listen;
  if (!server.listening) await new Promise(resolve => server.once('listening', resolve));
  return server;
}

module.exports = { startServer };
