const os = require('os');
const express = require('express');
const cors = require('cors');
const { getDb } = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;
const HOST = '0.0.0.0';

const corsOptions = {
  origin: true,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  optionsSuccessStatus: 204,
};

app.use(cors(corsOptions));
app.options(/.*/, cors(corsOptions));
app.use(express.json());

app.get('/', (req, res) => {
  res.json({ status: 'ok', message: 'University Attendance API is running' });
});

app.use('/api/auth', require('./routes/auth'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/sessions', require('./routes/sessions'));
app.use('/api/attendance', require('./routes/attendance'));

function getLanAddresses() {
  const results = [];
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    for (const a of addrs || []) {
      if (a.family === 'IPv4' && !a.internal) results.push({ name, address: a.address });
    }
  }
  // Prefer typical private LAN ranges, de-prioritise virtual adapters
  const virtual = /vethernet|virtual|vmware|vbox|wsl|docker|hyper-v|loopback/i;
  const score = (r) =>
    (virtual.test(r.name) ? 10 : 0) +
    (/^192\.168\./.test(r.address) ? 0 : /^10\./.test(r.address) ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(r.address) ? 2 : 3);
  return results.sort((a, b) => score(a) - score(b));
}

getDb()
  .then(() => {
    app.listen(PORT, HOST, () => {
      const lan = getLanAddresses();
      console.log(`Server listening on ${HOST}:${PORT}`);
      console.log(`Local:   http://localhost:${PORT}`);
      if (lan.length === 0) {
        console.log('No LAN IPv4 address detected. Check your Wi-Fi/Hotspot connection.');
      } else {
        lan.forEach((r, i) =>
          console.log(`${i === 0 ? 'LAN URL (use this):' : 'Other:'} http://${r.address}:${PORT}  [${r.name}]`)
        );
      }
    });
  })
  .catch((err) => {
    console.error('Failed to initialise database:', err);
    process.exit(1);
  });
