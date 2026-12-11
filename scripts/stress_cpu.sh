#!/usr/bin/env bash
# DEMO: load the CPU for 5 minutes so the CPU Load check goes WARNING/CRITICAL
cd "$(dirname "$0")/../ansible"
ansible web -b -m ansible.builtin.shell -a "nohup stress --cpu 4 --timeout 300 >/dev/null 2>&1 &"
echo "CPU stress started for 5 minutes."
