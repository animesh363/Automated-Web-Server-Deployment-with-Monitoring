output "web_public_ips" {
  value = aws_instance.web[*].public_ip
}

output "monitor_public_ip" {
  value = aws_instance.monitor.public_ip
}

output "website_urls" {
  value = [for ip in aws_instance.web[*].public_ip : "http://${ip}"]
}

output "nagios_url" {
  value = "http://${aws_instance.monitor.public_ip}/nagios4/"
}
