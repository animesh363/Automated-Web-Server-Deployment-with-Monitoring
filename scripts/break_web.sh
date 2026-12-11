#!/usr/bin/env bash
# DEMO: stop Nginx so Nagios turns HTTP red
cd "$(dirname "$0")/../ansible"
ansible web -b -m ansible.builtin.service -a "name=nginx state=stopped"
echo "Nginx stopped. Watch the Nagios dashboard turn CRITICAL in 1-5 minutes."
