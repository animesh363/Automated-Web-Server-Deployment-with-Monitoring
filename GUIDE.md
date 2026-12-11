# Beginner's Guide: Automated Web Server Deployment with Monitoring
**Tools:** Terraform + Ansible + Nagios  |  **Cloud:** AWS  |  **Your PC:** Windows + WSL2 (Ubuntu)

---
## 0. What you are building

```
 Windows laptop (WSL2 Ubuntu terminal)
   |-- Terraform ---creates---> AWS: 2 Ubuntu servers + firewall + SSH key
   |-- Ansible   ---configures->
                                  +-------------------+     +----------------------+
                                  | WEB SERVER        |<----| MONITORING SERVER    |
                                  | Nginx + website   |     | Nagios + dashboard   |
                                  | NRPE agent        |     | checks every minute  |
                                  +-------------------+     +----------------------+
```
1. **Terraform** creates the servers (infrastructure as code).
2. **Ansible** installs and configures the software on them (configuration management).
3. **Nagios** watches the web server (ping, HTTP, SSH, CPU, disk, processes) and shows a dashboard.

Rule for this whole guide: **every command is typed in the Ubuntu (WSL) terminal**, not in CMD or PowerShell, unless it says "PowerShell".

---
## 1. Create the accounts (one time)

### 1.1 AWS account
1. Go to https://aws.amazon.com and click **Create an AWS account**. A debit/credit card is needed.
2. Sign in to the console and pick the region **Asia Pacific (Mumbai) ap-south-1** (top right).

### 1.2 Set a billing alert (protects your money)
Console -> search **Budgets** -> **Create budget** -> "Zero spend budget" (or a 5 USD budget) -> enter your email.

### 1.3 Create an IAM user and access keys (never use the root account for this)
1. Console -> search **IAM** -> **Users** -> **Create user** -> name `terraform-user`.
2. **Attach policies directly** -> tick **AdministratorAccess** (fine for a student project) -> Create user.
3. Open the user -> **Security credentials** tab -> **Create access key** -> choose **Command Line Interface (CLI)** -> tick the confirmation -> Create.
4. **Copy the Access key ID and Secret access key** (or download the CSV). The secret is shown only once.

---
## 2. Install WSL2 + Ubuntu on Windows (one time)
1. Click Start, type **PowerShell**, right-click -> **Run as administrator**, then run:
   ```powershell
   wsl --install -d Ubuntu
   ```
2. **Restart the PC** when asked.
3. Open **Ubuntu** from the Start menu. It asks you to create a Linux **username and password**. (When you type the password nothing appears on screen. That is normal.)
4. Update it:
   ```bash
   sudo apt update && sudo apt upgrade -y
   ```
5. Install **VS Code** on Windows (https://code.visualstudio.com) and add the extension **WSL** (by Microsoft).

---
## 3. Install the tools inside Ubuntu (one time)

```bash
# Basic helpers
sudo apt install -y curl unzip wget gnupg software-properties-common lsb-release git

# Ansible
sudo apt install -y ansible

# Terraform (official HashiCorp repository)
wget -O- https://apt.releases.hashicorp.com/gpg | sudo gpg --dearmor -o /usr/share/keyrings/hashicorp-archive-keyring.gpg
echo "deb [signed-by=/usr/share/keyrings/hashicorp-archive-keyring.gpg] https://apt.releases.hashicorp.com $(lsb_release -cs) main" | sudo tee /etc/apt/sources.list.d/hashicorp.list
sudo apt update && sudo apt install -y terraform

# AWS CLI v2
curl "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o awscliv2.zip
unzip -q awscliv2.zip && sudo ./aws/install && rm -rf aws awscliv2.zip
```

Check that everything installed (each should print a version):
```bash
terraform -version
ansible --version
aws --version
```

Connect the AWS CLI to your account:
```bash
aws configure
```
It asks 4 questions:
```
AWS Access Key ID:     <paste your access key>
AWS Secret Access Key: <paste your secret key>
Default region name:   ap-south-1
Default output format: json
```
Test it (should print your user details):
```bash
aws sts get-caller-identity
```

---
## 4. Create your SSH key (one time)
This key is your "password file" for logging in to the servers.
```bash
ssh-keygen -t rsa -b 4096 -f ~/.ssh/devops-key -N ""
chmod 600 ~/.ssh/devops-key
ls ~/.ssh/devops-key*      # you should see devops-key and devops-key.pub
```

---
## 5. Put the project on your machine

The project is a zip file `devops-project.zip` that you downloaded to Windows.
**Keep the project inside the Linux home folder (`~`), NOT in `C:\`**, otherwise file permissions break.

```bash
# Replace YOUR_WINDOWS_NAME with your Windows user name (look at C:\Users\)
cp /mnt/c/Users/YOUR_WINDOWS_NAME/Downloads/devops-project.zip ~/
cd ~
unzip devops-project.zip
cd devops-project
chmod +x scripts/*.sh
code .          # opens the project in VS Code
```

### What each file is (where things live)

```
devops-project/
|-- GUIDE.md                      <- this guide
|-- terraform/                    <- STEP 1: creates the servers
|   |-- versions.tf               (which Terraform/provider versions)
|   |-- variables.tf              (settings: region, size, number of web servers)
|   |-- main.tf                   (the servers, firewall, key pair)
|   |-- outputs.tf                (prints the IPs and URLs)
|   `-- inventory.tpl             (template used to auto-write the Ansible inventory)
|-- ansible/                      <- STEP 2: configures the servers
|   |-- ansible.cfg               (Ansible settings)
|   |-- inventory.ini.example     (example only; the real one is generated by Terraform)
|   |-- site.yml                  (master playbook: runs the roles in order)
|   |-- group_vars/all.yml        (variables: Nagios login password, site title)
|   `-- roles/
|       |-- common/               (waits for boot, updates apt, installs tools)
|       |-- webserver/            (installs Nginx, deploys the website)
|       |-- nrpe_agent/           (installs the Nagios agent on the web server)
|       `-- nagios_server/        (installs Nagios + dashboard, adds the web server to monitor)
`-- scripts/                      <- shortcuts
    |-- deploy.sh                 (builds everything with one command)
    |-- destroy.sh                (deletes everything)
    |-- break_web.sh / fix_web.sh (demo: stop / start Nginx)
    `-- stress_cpu.sh             (demo: load the CPU)
```

### Things YOU should edit before running
1. **`ansible/group_vars/all.yml`** -> change `nagios_admin_password` to your own password.
2. **`terraform/variables.tf`** (optional):
   - `region` - default `ap-south-1`
   - `instance_type` - default `t3.micro`. In the AWS console go to EC2 -> Launch instance and look for the **"Free tier eligible"** label. If it says `t2.micro`, change the default to that.
   - `my_ip_cidr` - better security: put your public IP, e.g. `"103.25.10.5/32"`. Find it by running `curl ifconfig.me`. (If your IP changes you will get "connection timed out" and must update it.)
   - `web_count` - set to `2` or `3` to monitor several web servers.

---
## 6. Run it

### Option A: one command
```bash
./scripts/deploy.sh
```

### Option B: step by step (recommended the first time, so you understand each part and can take screenshots)

**Step 1 - Terraform**
```bash
cd ~/devops-project/terraform
terraform init       # downloads the AWS plugin
terraform validate   # checks your code ("Success! The configuration is valid.")
terraform plan       # preview of what will be created (about 6 resources)
terraform apply      # type: yes
```
When done it prints the IPs and the Nagios URL. It also creates `ansible/inventory.ini` automatically. Look at it:
```bash
cat ../ansible/inventory.ini
```
(Screenshot: `terraform apply` finishing, and the EC2 instances in the AWS console.)

**Step 2 - Wait about 1 minute** for the servers to boot, then test the connection:
```bash
cd ~/devops-project/ansible
ansible all -m ping
```
Expected: green `SUCCESS ... "ping": "pong"` for both servers.

**Step 3 - Ansible configures everything**
```bash
ansible-playbook site.yml
```
This takes about 5-10 minutes. At the end you should see `failed=0` for all hosts.
(Screenshot: the PLAY RECAP.)

---
## 7. Check that it works
Get the URLs again any time:
```bash
cd ~/devops-project/terraform
terraform output
```
1. **Website:** open `http://<web_public_ip>` in your browser. You see the project page.
2. **Nagios:** open `http://<monitor_public_ip>/nagios4/` and log in with
   - user: `nagiosadmin`
   - password: the one you put in `group_vars/all.yml`
3. Click **Hosts** and **Services** on the left. After 2-5 minutes all services for `web1` should be **green (OK)**.

If the Nagios home page looks odd, use the direct link `http://<monitor_public_ip>/nagios4/cgi-bin/status.cgi?host=all`.

---
## 8. The demo that impresses examiners (failure detection)
```bash
cd ~/devops-project
./scripts/break_web.sh      # stops Nginx
```
- Refresh `http://<web_public_ip>`: the site is down.
- In Nagios -> Services: the **HTTP** line turns **red (CRITICAL)** within 1-5 minutes. (Screenshot.)

```bash
./scripts/fix_web.sh        # starts Nginx again
```
- The HTTP line turns green again. (Screenshot.)

CPU alert:
```bash
./scripts/stress_cpu.sh     # 5 minutes of CPU load
```
- **CPU Load** turns yellow/red after a few minutes. (Screenshot.)

Tip: to see the change faster, open the service in Nagios and click **Re-schedule the next check of this service**.

---
## 9. Destroy everything (IMPORTANT, do this when you finish working)
```bash
cd ~/devops-project
./scripts/destroy.sh
```
All AWS servers are deleted. To rebuild later just run `./scripts/deploy.sh` again. Rebuilding in minutes is itself a good demo of automation.

Check the AWS console (EC2 -> Instances) to confirm there are no running instances.

---
## 10. Troubleshooting

| Problem | Fix |
|---|---|
| `terraform: command not found` | You are in PowerShell/CMD. Open the **Ubuntu** app. |
| `NoCredentialProviders` / `No valid credential sources` | Run `aws configure` again. |
| `UnauthorizedOperation` | The IAM user lacks permissions. Attach **AdministratorAccess**. |
| `InvalidParameterCombination ... not eligible for Free Tier` | Change `instance_type` in `variables.tf` to the free-tier type shown in the console. |
| `InvalidKeyPair.Duplicate` | A key with that name exists in AWS. Change `key_name` in `variables.tf`, or delete the old key in EC2 -> Key Pairs. |
| Ansible: `UNREACHABLE` / timeout | Servers are still booting (wait 1-2 minutes), or your `my_ip_cidr` no longer matches your IP. |
| `Permission denied (publickey)` | Run `chmod 600 ~/.ssh/devops-key`, and keep the project in `~`, not `/mnt/c`. |
| Ansible: `WARNING: UNPROTECTED PRIVATE KEY` or ignores `chmod` | Project/key is on `C:\`. Move it to your Linux home folder. |
| Nagios page asks for login again and again | Wrong password. Change it in `group_vars/all.yml` and re-run `ansible-playbook site.yml`. |
| Nagios shows `CHECK_NRPE: Socket timeout` | The agent isn't ready yet, or its `allowed_hosts` is wrong. Re-run `ansible-playbook site.yml`. |
| Nagios services stay "PENDING" | Wait a few minutes. Nagios runs checks one after another. |
| Need to see Nagios config errors | `ssh -i ~/.ssh/devops-key ubuntu@<monitor_ip>` then `sudo nagios4 -v /etc/nagios4/nagios.cfg` |
| Want to re-run only Ansible | `cd ansible && ansible-playbook site.yml` (it is safe to repeat). |
| Want only the web part | `ansible-playbook site.yml --limit web` |
| `apt` errors about "lock" | Wait a minute and re-run the playbook. |

Log in to a server manually:
```bash
ssh -i ~/.ssh/devops-key ubuntu@<public_ip>
```

---
## 11. Screenshots to put in your report
1. Tool versions (`terraform -version`, `ansible --version`)
2. Project folder structure in VS Code
3. `terraform plan` and `terraform apply` output
4. EC2 console showing both instances
5. `ansible all -m ping` result
6. `ansible-playbook` PLAY RECAP
7. The website in the browser
8. Nagios **Hosts** and **Services** pages (all green)
9. Nagios with HTTP **CRITICAL** after `break_web.sh`, then recovered
10. CPU load alert (optional)
11. `terraform destroy` finishing

---
## 12. Extra marks (optional, do only after the basics work)
- `web_count = 3` in `variables.tf`, run `terraform apply` then `ansible-playbook site.yml` - Nagios monitors all of them (scalability).
- Encrypt the password: `cd ansible && ansible-vault encrypt group_vars/all.yml`, then run with `ansible-playbook site.yml --ask-vault-pass`.
- Restrict SSH to your own IP (`my_ip_cidr`).
- Email alerts from Nagios (SMTP) and HTTPS with a self-signed certificate.
- Upload the project to GitHub (`.gitignore` already excludes secrets and state files).
- Add MySQL on the web server through a new Ansible role and monitor it with `check_mysql`.

## 13. Important notes for your report
- Terraform keeps its record in `terraform.tfstate`. Never share it publicly, because it can contain sensitive data.
- Nagios and NRPE talk over the servers' **private IPs**, and port 5666 is open only between the project's own servers. This is a security best practice.
- Nagios Core has no built-in "fix it automatically" feature. Detection and alerting is what this project demonstrates. (Auto-remediation is a possible future enhancement using Nagios event handlers + Ansible.)
- AWS free-tier rules change, so confirm eligibility and always run `destroy`.
