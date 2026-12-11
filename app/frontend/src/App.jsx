import React, { useEffect, useState } from 'react';

const PIPELINE_STAGES = [
  {
    id: 'terraform',
    step: 'Stage 1 • IaC',
    title: 'Terraform (AWS)',
    detail:
      'Provisions Ubuntu 22.04 EC2 instances, SSH key pair, security groups (ports 22, 80, 5666 NRPE, ICMP), and auto-generates ansible/inventory.ini.',
  },
  {
    id: 'ansible',
    step: 'Stage 2 • Config',
    title: 'Ansible Playbook',
    detail:
      'Runs roles/common, roles/webserver, roles/nrpe_agent, and roles/nagios_server idempotently to deploy the MERN stack and monitoring.',
  },
  {
    id: 'mern',
    step: 'Stage 3 • App + DB',
    title: 'MERN Stack',
    detail:
      'Nginx serves the compiled React dashboard and proxies /api/* to Node.js + Express, backed by MongoDB for persistent incident & deployment logs.',
  },
  {
    id: 'nagios',
    step: 'Stage 4 • Monitor',
    title: 'Nagios + NRPE',
    detail:
      'Nagios Core polls HTTP, SSH, Ping, CPU Load, Disk, Total Processes, Express /api/health, and MongoDB over private IP every minute.',
  },
];

function formatUptime(sec = 0) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${h}h ${m}m ${s}s`;
}

function barColor(pct) {
  if (pct >= 80) return '#ef4444';
  if (pct >= 55) return '#eab308';
  return '#22c55e';
}

export default function App() {
  const [metrics, setMetrics] = useState(null);
  const [online, setOnline] = useState(true);
  const [selectedStage, setSelectedStage] = useState('terraform');
  const [incidents, setIncidents] = useState([]);
  const [title, setTitle] = useState('');
  const [severity, setSeverity] = useState('INFO');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function fetchMetrics() {
    try {
      const res = await fetch('/api/metrics');
      if (!res.ok) throw new Error('API error');
      const data = await res.json();
      setMetrics(data);
      setOnline(true);
    } catch {
      setOnline(false);
    }
  }

  async function fetchIncidents() {
    try {
      const res = await fetch('/api/incidents');
      if (res.ok) {
        setIncidents(await res.json());
      }
    } catch {
      // ignore transient poll errors
    }
  }

  useEffect(() => {
    fetchMetrics();
    fetchIncidents();
    const timer = setInterval(fetchMetrics, 2000);
    return () => clearInterval(timer);
  }, []);

  async function handleAddIncident(e) {
    e.preventDefault();
    if (!title.trim() || !message.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/incidents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, severity, message }),
      });
      if (res.ok) {
        setTitle('');
        setMessage('');
        setSeverity('INFO');
        await fetchIncidents();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteIncident(id) {
    await fetch(`/api/incidents/${id}`, { method: 'DELETE' });
    await fetchIncidents();
  }

  const activeStage = PIPELINE_STAGES.find((s) => s.id === selectedStage);

  return (
    <div className="container">
      <header className="header">
        <div className="title-group">
          <h1>DevOps Command Center</h1>
          <p className="subtitle">
            Automated AWS Web Server (MERN Stack) • Provisioned by Terraform &amp; Ansible • Monitored by Nagios
          </p>
        </div>

        <div className="header-actions">
          <span className={`live-badge ${online ? '' : 'offline'}`}>
            <span className="dot" />
            {online ? 'LIVE • Polling 2s' : 'API UNREACHABLE'}
          </span>

          {metrics?.nagiosUrl && (
            <a
              className="btn btn-primary"
              href={metrics.nagiosUrl}
              target="_blank"
              rel="noreferrer"
            >
              Open Nagios Dashboard ↗
            </a>
          )}
        </div>
      </header>

      {/* Live Vitals */}
      <section className="grid-4">
        <div className="card">
          <div className="card-label">CPU Load ({metrics?.cpu?.cores ?? 1} vCPU)</div>
          <div className="metric-value">{metrics ? `${metrics.cpu.usagePercent}%` : '--'}</div>
          <div className="metric-sub">
            1m: {metrics?.cpu?.load1m ?? '--'} • 5m: {metrics?.cpu?.load5m ?? '--'} • 15m:{' '}
            {metrics?.cpu?.load15m ?? '--'}
          </div>
          <div className="progress-track">
            <div
              className="progress-fill"
              style={{
                width: `${metrics?.cpu?.usagePercent ?? 0}%`,
                backgroundColor: barColor(metrics?.cpu?.usagePercent ?? 0),
              }}
            />
          </div>
        </div>

        <div className="card">
          <div className="card-label">Memory Usage</div>
          <div className="metric-value">{metrics ? `${metrics.memory.usedPercent}%` : '--'}</div>
          <div className="metric-sub">
            {metrics ? `${metrics.memory.usedMb} MB / ${metrics.memory.totalMb} MB` : 'Loading...'}
          </div>
          <div className="progress-track">
            <div
              className="progress-fill"
              style={{
                width: `${metrics?.memory?.usedPercent ?? 0}%`,
                backgroundColor: barColor(metrics?.memory?.usedPercent ?? 0),
              }}
            />
          </div>
        </div>

        <div className="card">
          <div className="card-label">Root Disk (/)</div>
          <div className="metric-value">{metrics ? `${metrics.disk.usedPercent}%` : '--'}</div>
          <div className="metric-sub">
            {metrics ? `${metrics.disk.usedGb} GB / ${metrics.disk.totalGb} GB` : 'Loading...'}
          </div>
          <div className="progress-track">
            <div
              className="progress-fill"
              style={{
                width: `${metrics?.disk?.usedPercent ?? 0}%`,
                backgroundColor: barColor(metrics?.disk?.usedPercent ?? 0),
              }}
            />
          </div>
        </div>

        <div className="card">
          <div className="card-label">Host &amp; Uptime</div>
          <div className="metric-value" style={{ fontSize: '1.4rem' }}>
            {metrics?.serverName ?? 'web1'}
          </div>
          <div className="metric-sub">Uptime: {formatUptime(metrics?.uptimeSeconds)}</div>
          <div className="metric-sub">Node {metrics?.nodeVersion ?? '--'}</div>
        </div>
      </section>

      {/* Service Health Strip */}
      <section className="services-strip">
        {[
          { key: 'nginx', label: 'Nginx Reverse Proxy' },
          { key: 'api', label: 'Express REST API' },
          { key: 'mongodb', label: 'MongoDB Database' },
          { key: 'nrpe', label: 'Nagios NRPE Agent' },
        ].map((svc) => {
          const state = metrics?.services?.[svc.key] || 'inactive';
          return (
            <div className="service-pill" key={svc.key}>
              <span>{svc.label}</span>
              <span className={`status-tag status-${state}`}>{state}</span>
            </div>
          );
        })}
      </section>

      {/* Interactive Architecture Pipeline */}
      <section className="card">
        <div className="card-label">Interactive DevOps Pipeline (Click a stage)</div>
        <div className="pipeline">
          {PIPELINE_STAGES.map((stage) => (
            <button
              key={stage.id}
              type="button"
              className={`stage-btn ${selectedStage === stage.id ? 'selected' : ''}`}
              onClick={() => setSelectedStage(stage.id)}
            >
              <div className="stage-step">{stage.step}</div>
              <div className="stage-title">{stage.title}</div>
            </button>
          ))}
        </div>
        {activeStage && (
          <div className="stage-detail">
            <strong>{activeStage.title}:</strong> {activeStage.detail}
          </div>
        )}
      </section>

      {/* MongoDB CRUD Form + Incident Feed */}
      <section className="grid-2">
        <div className="card">
          <div className="card-label">Log Incident / Deployment Note (MongoDB)</div>
          <form onSubmit={handleAddIncident}>
            <div className="form-group">
              <label>Event Title</label>
              <input
                className="input"
                placeholder="e.g., Simulated Nginx Outage"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label>Severity</label>
              <select
                className="select"
                value={severity}
                onChange={(e) => setSeverity(e.target.value)}
              >
                <option value="INFO">INFO</option>
                <option value="WARNING">WARNING</option>
                <option value="CRITICAL">CRITICAL</option>
              </select>
            </div>

            <div className="form-group">
              <label>Details</label>
              <textarea
                className="textarea"
                rows="3"
                placeholder="Describe what happened or what was verified..."
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                required
              />
            </div>

            <button className="btn btn-primary" type="submit" disabled={submitting}>
              {submitting ? 'Saving...' : 'Save to MongoDB'}
            </button>
          </form>
        </div>

        <div className="card">
          <div className="card-label">Recent MongoDB Event Logs ({incidents.length})</div>
          <div className="incident-list">
            {incidents.map((item) => (
              <div className="incident-item" key={item._id}>
                <div className="incident-top">
                  <div>
                    <span className={`sev sev-${item.severity}`}>{item.severity}</span>{' '}
                    <strong>{item.title}</strong>
                  </div>
                  <button
                    type="button"
                    className="btn btn-danger-ghost"
                    onClick={() => handleDeleteIncident(item._id)}
                  >
                    Delete
                  </button>
                </div>
                <div className="incident-msg">{item.message}</div>
                <div className="incident-meta">
                  Host: {item.host} • {new Date(item.createdAt).toLocaleString()}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
