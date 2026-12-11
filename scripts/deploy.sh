#!/usr/bin/env bash
# One command to build everything:  ./scripts/deploy.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

echo "==> [1/3] Terraform: creating servers on AWS"
cd "$ROOT/terraform"
terraform init -input=false
terraform apply -auto-approve

echo "==> Waiting 60 seconds for the servers to boot"
sleep 60

echo "==> [2/3] Ansible: testing connection"
cd "$ROOT/ansible"
ansible all -m ping

echo "==> [3/3] Ansible: configuring servers"
ansible-playbook site.yml

echo
echo "==================== DONE ===================="
cd "$ROOT/terraform"
terraform output
