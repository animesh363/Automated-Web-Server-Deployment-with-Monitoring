provider "aws" {
  region = var.region
}

# ---------- SSH key ----------
resource "aws_key_pair" "deployer" {
  key_name   = var.key_name
  public_key = file(pathexpand(var.public_key_path))
}

# ---------- Latest Ubuntu 22.04 image ----------
data "aws_ami" "ubuntu" {
  most_recent = true
  owners      = ["099720109477"] # Canonical

  filter {
    name   = "name"
    values = ["ubuntu/images/hvm-ssd/ubuntu-jammy-22.04-amd64-server-*"]
  }
}

# ---------- Firewall (security group) ----------
resource "aws_security_group" "devops_sg" {
  name_prefix = "devops-sg-"
  description = "SSH, HTTP, and internal monitoring traffic"

  ingress {
    description = "SSH"
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = [var.my_ip_cidr]
  }

  ingress {
    description = "HTTP (website and Nagios dashboard)"
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  ingress {
    description = "NRPE - only between servers in this group"
    from_port   = 5666
    to_port     = 5666
    protocol    = "tcp"
    self        = true
  }

  ingress {
    description = "Ping - only between servers in this group"
    from_port   = -1
    to_port     = -1
    protocol    = "icmp"
    self        = true
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = { Name = "devops-sg" }
}

# ---------- Web server(s) ----------
resource "aws_instance" "web" {
  count                  = var.web_count
  ami                    = data.aws_ami.ubuntu.id
  instance_type          = var.instance_type
  key_name               = aws_key_pair.deployer.key_name
  vpc_security_group_ids = [aws_security_group.devops_sg.id]

  root_block_device {
    volume_size = 16
  }

  tags = { Name = "web-server-${count.index + 1}" }
}

# ---------- Monitoring server (Nagios) ----------
resource "aws_instance" "monitor" {
  ami                    = data.aws_ami.ubuntu.id
  instance_type          = var.instance_type
  key_name               = aws_key_pair.deployer.key_name
  vpc_security_group_ids = [aws_security_group.devops_sg.id]

  root_block_device {
    volume_size = 16
  }

  tags = { Name = "nagios-server" }
}

# ---------- Auto-generate the Ansible inventory ----------
resource "local_file" "ansible_inventory" {
  filename = "${path.module}/../ansible/inventory.ini"
  content = templatefile("${path.module}/inventory.tpl", {
    web_public_ips     = aws_instance.web[*].public_ip
    web_private_ips    = aws_instance.web[*].private_ip
    monitor_public_ip  = aws_instance.monitor.public_ip
    monitor_private_ip = aws_instance.monitor.private_ip
    private_key_path   = var.private_key_path
  })
}
