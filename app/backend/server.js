const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const os = require('os');
const { execSync } = require('child_process');

const app = express();
const PORT = process.env.PORT || 5000;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/devops_monitor';
const NAGIOS_URL = process.env.NAGIOS_URL || '';
const SERVER_NAME = process.env.SERVER_NAME || os.hostname();

app.use(cors());
app.use(express.json());

// MongoDB Schema for Incident & Deployment Logs
const incidentSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    severity: {
      type: String,
      enum: ['INFO', 'WARNING', 'CRITICAL'],
      default: 'INFO',
    },
    message: { type: String, required: true, trim: true, maxlength: 500 },
    host: { type: String, default: SERVER_NAME },
  },
  { timestamps: true }
);

const Incident = mongoose.model('Incident', incidentSchema);

function safeExec(cmd, fallback = 'unknown') {
  try {
    return execSync(cmd, { encoding: 'utf8', timeout: 2000 }).trim();
  } catch {
    return fallback;
  }
}

function getDiskUsage() {
  try {
    const out = execSync("df -k / | awk 'NR==2 {print $2, $3, $4, $5}'", {
      encoding: 'utf8',
      timeout: 2000,
    }).trim();
    const [totalKb, usedKb, availKb, pct] = out.split(/\s+/);
    return {
      totalGb: +(Number(totalKb) / (1024 * 1024)).toFixed(2),
      usedGb: +(Number(usedKb) / (1024 * 1024)).toFixed(2),
      availGb: +(Number(availKb) / (1024 * 1024)).toFixed(2),
      usedPercent: Number(pct.replace('%', '')),
    };
  } catch {
    return { totalGb: 0, usedGb: 0, availGb: 0, usedPercent: 0 };
  }
}

function getServiceStatus(serviceName) {
  const status = safeExec(`systemctl is-active ${serviceName}`, 'inactive');
  return status === 'active' ? 'active' : 'inactive';
}

// Health check endpoint (used by Nagios check_http)
app.get('/api/health', (req, res) => {
  const dbReady = mongoose.connection.readyState === 1;
  if (!dbReady) {
    return res.status(503).json({
      status: 'degraded',
      db: 'disconnected',
      host: SERVER_NAME,
    });
  }
  return res.json({
    status: 'ok',
    db: 'connected',
    host: SERVER_NAME,
    timestamp: new Date().toISOString(),
  });
});

// Live server vitals & stack metadata
app.get('/api/metrics', (req, res) => {
  const totalMemMb = Math.round(os.totalmem() / (1024 * 1024));
  const freeMemMb = Math.round(os.freemem() / (1024 * 1024));
  const usedMemMb = totalMemMb - freeMemMb;
  const loadAvg = os.loadavg();
  const cpuCores = os.cpus().length || 1;
  const cpuLoadPercent = Math.min(100, Math.round((loadAvg[0] / cpuCores) * 100));

  res.json({
    serverName: SERVER_NAME,
    hostname: os.hostname(),
    platform: `${os.type()} ${os.release()} (${os.arch()})`,
    nodeVersion: process.version,
    uptimeSeconds: Math.floor(os.uptime()),
    nagiosUrl: NAGIOS_URL,
    cpu: {
      cores: cpuCores,
      load1m: Number(loadAvg[0].toFixed(2)),
      load5m: Number(loadAvg[1].toFixed(2)),
      load15m: Number(loadAvg[2].toFixed(2)),
      usagePercent: cpuLoadPercent,
    },
    memory: {
      totalMb: totalMemMb,
      usedMb: usedMemMb,
      freeMb: freeMemMb,
      usedPercent: Math.round((usedMemMb / totalMemMb) * 100),
    },
    disk: getDiskUsage(),
    services: {
      nginx: getServiceStatus('nginx'),
      api: 'active',
      mongodb: mongoose.connection.readyState === 1 ? 'active' : 'inactive',
      nrpe: getServiceStatus('nagios-nrpe-server'),
    },
    timestamp: new Date().toISOString(),
  });
});

// List incident/event logs from MongoDB
app.get('/api/incidents', async (req, res) => {
  try {
    const items = await Incident.find().sort({ createdAt: -1 }).limit(25);
    res.json(items);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch incidents', details: err.message });
  }
});

// Create a new incident/event log in MongoDB
app.post('/api/incidents', async (req, res) => {
  try {
    const { title, severity, message } = req.body;
    if (!title || !message) {
      return res.status(400).json({ error: 'Title and message are required.' });
    }
    const created = await Incident.create({
      title,
      severity: ['INFO', 'WARNING', 'CRITICAL'].includes(severity) ? severity : 'INFO',
      message,
      host: SERVER_NAME,
    });
    res.status(201).json(created);
  } catch (err) {
    res.status(500).json({ error: 'Failed to save incident', details: err.message });
  }
});

// Delete an incident log
app.delete('/api/incidents/:id', async (req, res) => {
  try {
    await Incident.findByIdAndDelete(req.params.id);
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete incident', details: err.message });
  }
});

async function start() {
  try {
    await mongoose.connect(MONGO_URI);
    console.log('Connected to MongoDB');

    const count = await Incident.countDocuments();
    if (count === 0) {
      await Incident.create({
        title: 'Stack Provisioned via Terraform & Ansible',
        severity: 'INFO',
        message: `Node ${SERVER_NAME} deployed with MERN stack (MongoDB, Express, React, Node) and registered with Nagios NRPE.`,
        host: SERVER_NAME,
      });
    }
  } catch (err) {
    console.error('MongoDB initial connection error:', err.message);
  }

  app.listen(PORT, '127.0.0.1', () => {
    console.log(`DevOps Monitor API listening on http://127.0.0.1:${PORT}`);
  });
}

start();
