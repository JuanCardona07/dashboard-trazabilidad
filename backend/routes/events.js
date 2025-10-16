const express = require('express');
const router = express.Router();

const { authenticateToken } = require('../middleware/auth');
const { addClient, removeClient } = require('../eventsHub');

router.get('/stream', authenticateToken, (req, res) => {
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
  });

  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }

  if (res.socket && typeof res.socket.setKeepAlive === 'function') {
    res.socket.setKeepAlive(true);
  }

  addClient(res);

  const ping = setInterval(() => {
    try {
      res.write(`event: ping\ndata: ${Date.now()}\n\n`);
    } catch (e) {
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(ping);
    removeClient(res);
  });

  res.write(`event: hello\ndata: "connected"\n\n`);
});

module.exports = router;
