import { base, baseSepolia } from 'viem/chains'

export function fromViemNameToX402Network (chain) {
  switch (chain) {
    case base:
      return 'base'
    case baseSepolia:
      return 'base-sepolia'
    default:
      return chain.name.toLowerCase().replaceAll(' ', '-')
  }
}
