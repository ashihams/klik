# network

Stage 1. One VPC, two public subnets in two availability zones, an internet gateway, and a public route table.

By default there is no NAT gateway and there are no private subnets. Tasks that need the internet get public IPs (set on the voice service in Stage 2).

`enable_nat_gateway = true` adds two private subnets, one Elastic IP, one NAT gateway in the first public subnet, and a private route table that sends `0.0.0.0/0` through it. The voice task then runs in the private subnets with no public IP, and its outbound traffic leaves from the NAT's fixed IP (`nat_public_ip`). The NAT gateway is billed per hour for as long as it exists, even when the voice service is at 0 tasks. Set the variable back to false and apply to remove it.

Security groups:

- ALB: TCP 443 from anywhere, all egress
- Task: TCP 8080 from the ALB security group only, all egress
