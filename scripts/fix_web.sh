#!/usr/bin/env bash
# DEMO: start Nginx again so Nagios turns green
cd "$(dirname "$0")/../ansible"
ansible web -b -m ansible.builtin.service -a "name=nginx state=started"
echo "Nginx started. Nagios will turn OK again shortly."
