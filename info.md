# Project Information: Automated Web Server Deployment with Monitoring

**Stack:** Terraform + Ansible + MERN Stack (MongoDB, Express, React, Node.js) + Nginx + Nagios Core (NRPE) on AWS

---

## 1. Problem Statement (What Problem This Project Solves)

In traditional cloud deployments, setting up and maintaining web applications manually causes several critical issues:

1. **Slow & Error-Prone Manual Provisioning:** Creating EC2 instances, configuring security groups, installing web servers, databases, and monitoring tools by hand takes hours and frequently introduces human configuration errors.
2. **Environment Inconsistency ("Works on My Machine"):** Manual setups are hard to reproduce identically across development, testing, and production environments.
3. **Lack of Scalability:** Adding more web servers requires repeating every setup step and manually registering each new server in a monitoring system.
4. **Silent Failures & Downtime:** Without automated health checks, an application server, REST API, or database can crash or experience CPU/disk exhaustion without anyone noticing until users report an outage.
5. **Cloud Cost Waste:** Test and demo cloud resources left running without an automated teardown process result in unnecessary AWS charges.

### How This Project Solves It
This project automates the **entire infrastructure, application deployment, and monitoring lifecycle** as code:
- **One-command provisioning & deployment** (`./scripts/deploy.sh`) builds the cloud servers, deploys a full-stack MERN application, and configures live monitoring in minutes.
- **One-command teardown** (`./scripts/destroy.sh`) deletes all AWS resources cleanly to prevent unnecessary billing.
- **Real-time observability** combines a live React telemetry dashboard with Nagios Core alerting.

---

## 2. Architecture Overview

```text
+-----------------------------------------------------------------------+
|  Local Control Machine (Windows + WSL2 Ubuntu)                        |
|   ├── Terraform  --provisions-->  AWS EC2 + Security Group + Key Pair |
|   └── Ansible    --configures-->  Web Server(s) & Monitoring Server   |
+-----------------------------------------------------------------------+
                  |                                    |
                  v                                    v
+----------------------------------+    +-------------------------------+
|  WEB SERVER (web1, web2, ...)    |    |  MONITORING SERVER (monitor)  |
|  - Nginx (Port 80 reverse proxy) |<---|  - Apache2 + Nagios 4 UI      |
|  - React Dashboard (dist/)       |    |  - Checks every minute over   |
|  - Express + Node.js (Port 5000) |    |    private IP (HTTP + NRPE    |
|  - MongoDB 7.0 (Port 27017)      |    |    on Port 5666)              |
|  - Nagios NRPE Agent (Port 5666) |    +-------------------------------+
+----------------------------------+
```

---

## 3. Core Layers & Technologies

### Layer 1: Infrastructure as Code — Terraform (`terraform/`)
- **`main.tf`**:
  - Uploads the SSH public key (`~/.ssh/devops-key.pub`) as an AWS Key Pair.
  - Selects the latest official **Ubuntu 22.04 LTS** AMI from Canonical.
  - Creates a Security Group (`devops-sg-`) allowing:
    - **Port 22 (SSH)** from `my_ip_cidr`
    - **Port 80 (HTTP)** from `0.0.0.0/0` (Website & Nagios Dashboard)
    - **Port 5666 (NRPE)** and **ICMP Ping** only between servers inside the same security group (`self = true`)
  - Launches `web_count` web server EC2 instances (default `1`, `t3.micro`, `16 GB` EBS) and `1` Nagios monitoring EC2 instance.
  - Auto-generates `ansible/inventory.ini` using `inventory.tpl` with public and private IPs.
- **`variables.tf`**: Parameterizes `region` (`ap-south-1`), `instance_type` (`t3.micro`), `web_count`, `key_name`, and `my_ip_cidr`.
- **`outputs.tf`**: Outputs `web_public_ips`, `monitor_public_ip`, `website_urls`, and `nagios_url`.

### Layer 2: Configuration Management — Ansible (`ansible/`)
- **`site.yml`** runs 4 idempotent roles in sequence:
  1. **`common`** (all hosts): Waits for `cloud-init`, creates a `1 GB` swapfile for `t3.micro` stability, updates `apt`, and installs base utilities (`curl`, `gnupg`, `ca-certificates`, `htop`, `stress`).
  2. **`webserver`** (`web` group): Installs **Node.js 20 LTS**, **MongoDB 7.0**, and **Nginx**; builds the React frontend (`npm run build`); runs the Express API as a `systemd` service (`devops-backend`); and configures Nginx to serve React at `/` and proxy `/api/` to `127.0.0.1:5000`.
  3. **`nrpe_agent`** (`web` group): Installs `nagios-nrpe-server` and Nagios plugins, restricts `allowed_hosts` to the Nagios server's private IP, and configures custom NRPE checks.
  4. **`nagios_server`** (`monitor` group): Installs Apache2, PHP, Nagios 4, and NRPE plugins; configures `nagiosadmin` authentication; validates `nagios.cfg`; and generates `monitored_hosts.cfg` for all web servers.

### Layer 3: Full-Stack Application — MERN (`app/`)
- **Backend (`app/backend/server.js`)**:
  - **Express + Mongoose** connecting to `mongodb://127.0.0.1:27017/devops_monitor`.
  - `GET /api/metrics`: Returns live OS metrics (CPU cores & load average, RAM usage, root disk usage, uptime, Node version) and `systemd` status of `nginx`, `api`, `mongodb`, and `nagios-nrpe-server`.
  - `GET /api/health`: Returns HTTP `200` when Express and MongoDB are healthy (`503` if DB is disconnected) for Nagios HTTP monitoring.
  - `GET / POST / DELETE /api/incidents`: Full MongoDB CRUD API for logging and managing deployment/incident notes.
- **Frontend (`app/frontend/src/App.jsx`)**:
  - **React + Vite** "DevOps Command Center" dashboard.
  - Polls `/api/metrics` every 2 seconds with color-coded progress bars (green/yellow/red).
  - Displays live service health pills, an interactive 4-stage DevOps pipeline explorer, a MongoDB incident logging form & feed, and a direct button to open the Nagios Dashboard.

### Layer 4: Monitoring & Alerting — Nagios Core + NRPE
Monitors **8 services** for each web server:
1. **PING** (reachability)
2. **HTTP** (Nginx web frontend on port 80)
3. **SSH** (port 22)
4. **CPU Load** (via NRPE `check_load`)
5. **Disk Usage** (via NRPE `check_disk` on `/`)
6. **Total Processes** (via NRPE `check_procs`)
7. **MongoDB Database** (via NRPE `check_procs -C mongod`)
8. **MERN Express API** (via NRPE `check_http` on `127.0.0.1:5000/api/health`)

---

## 4. Automation & Demo Scripts (`scripts/`)

| Script | Purpose |
|---|---|
| `./scripts/deploy.sh` | Runs `terraform init`, `terraform apply`, waits 60s, verifies `ansible all -m ping`, runs `ansible-playbook site.yml`, and prints URLs. |
| `./scripts/stress_cpu.sh` | Runs `stress --cpu 4 --timeout 300` on the web server to demonstrate real-time CPU spikes on the React dashboard and Nagios alerts. |
| `./scripts/break_web.sh` | Stops Nginx on the web server so the site goes down and Nagios flags `HTTP` as `CRITICAL`. |
| `./scripts/fix_web.sh` | Starts Nginx again so the website and Nagios recover to `OK`. |
| `./scripts/destroy.sh` | Runs `terraform destroy -auto-approve` to delete all AWS resources and stop charges. |

---

## 5. Security & Scalability Highlights

- **Private Network Monitoring:** Nagios communicates with NRPE agents over AWS **private IPs**; port `5666` is closed to the public internet (`self = true` in the security group).
- **Least-Privilege Access:** SSH key permissions (`chmod 600`) and optional IP restriction via `my_ip_cidr`.
- **Horizontal Scalability:** Increasing `web_count` (e.g., `web_count = 3` in `terraform/variables.tf`) automatically provisions additional web servers, deploys the MERN stack to each, and registers all of them in Nagios.

---

## 6. Quick Viva / Q&A Summary

- **Why use both Terraform and Ansible?**
  Terraform handles **Infrastructure as Code** (creating VMs, security groups, and key pairs), while Ansible handles **Configuration Management** (installing software, building the MERN app, and configuring Nagios).
- **How does Nagios detect database or API failures?**
  Through custom NRPE checks (`check_mongo` and `check_node_api` hitting `/api/health`) defined in `ansible/roles/nrpe_agent/templates/custom_checks.cfg.j2`.
- **How do you prevent AWS billing after a demo?**
  By running `./scripts/destroy.sh`, which destroys all provisioned AWS resources.
