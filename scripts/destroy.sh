#!/usr/bin/env bash
# Deletes everything on AWS so you are not charged:  ./scripts/destroy.sh
set -euo pipefail
cd "$(dirname "$0")/../terraform"
terraform destroy -auto-approve
