# network

Stage 1. VPC, two public subnets, internet gateway. No NAT and no private subnets.

Stage 0 leaves this module empty so `terraform validate` can see the layout. Resources are added in the stage named above.
