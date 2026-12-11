[web]
%{ for i, ip in web_public_ips ~}
web${i + 1} ansible_host=${ip} private_ip=${web_private_ips[i]}
%{ endfor ~}

[monitor]
nagios1 ansible_host=${monitor_public_ip} private_ip=${monitor_private_ip}

[all:vars]
ansible_user=ubuntu
ansible_ssh_private_key_file=${private_key_path}
ansible_python_interpreter=/usr/bin/python3
