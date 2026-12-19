# network

Stage 1. One VPC, two public subnets in two availability zones, an internet gateway, and a public route table.

There is no NAT gateway and there are no private subnets. Tasks that need the internet get public IPs (set on the voice service in Stage 2).

Security groups:

- ALB: TCP 443 from anywhere, all egress
- Task: TCP 8080 from the ALB security group only, all egress
