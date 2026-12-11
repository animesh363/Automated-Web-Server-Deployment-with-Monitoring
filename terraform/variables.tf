variable "region" {
  description = "AWS region to deploy in"
  type        = string
  default     = "ap-south-1" # Mumbai
}

variable "instance_type" {
  description = "EC2 size. Check which type is free-tier eligible for your account/region (t3.micro or t2.micro)"
  type        = string
  default     = "t3.micro"
}


variable "web_count" {
  description = "How many web servers to create (Nagios will monitor all of them)"
  type        = number
  default     = 1
}

variable "key_name" {
  description = "Name of the key pair that will be created in AWS"
  type        = string
  default     = "devops-key"
}

variable "public_key_path" {
  description = "Path to your SSH PUBLIC key"
  type        = string
  default     = "~/.ssh/devops-key.pub"
}

variable "private_key_path" {
  description = "Path to your SSH PRIVATE key (used by Ansible)"
  type        = string
  default     = "~/.ssh/devops-key"
}

variable "my_ip_cidr" {
  description = "Who may SSH in. Best practice: your own IP, e.g. 103.25.10.5/32. Default is open to everyone (demo only)."
  type        = string
  default     = "0.0.0.0/0"
}
