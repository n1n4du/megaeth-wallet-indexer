# MegaETH Wallet Indexer

Production-ready blockchain indexer for tracking wallet activity on MegaETH L2 using [Envio HyperIndex](https://envio.dev).

## Features

### Wallet Tracking
- ✅ Transactions IN/OUT with direction tracking
- ✅ First transaction detection
- ✅ Total gas used & fees spent
- ✅ Last activity timestamp

### Token Tracking
- ✅ ERC20 token balances with count
- ✅ Token metadata (name, symbol, decimals)
- ✅ Price tracking (USD/ETH) - requires external oracle
- ✅ Transfer history

### NFT Tracking
- ✅ ERC721 & ERC1155 support
- ✅ NFT count per wallet
- ✅ Collection floor prices (requires external data)
- ✅ NFT metadata (fetched externally)
- ✅ Ownership history

### Trading Activity
- ✅ DEX swap tracking (Uniswap V2/V3 style)
- ✅ Trade count per wallet
- ✅ Trade volume tracking

### Bridge Activity
- ✅ Bridged ETH to MegaETH tracking
- ✅ Bridge transaction history
- ✅ Deposit/Withdrawal status

### DeFi Position Tracking
- ✅ **Liquidity Positions** - Uniswap V2/V3 LP tracking with entry/exit, fees earned, PnL
- ✅ **Lending Positions** - Aave V3, Compound V3 supply/borrow tracking with liquidations
- ✅ **Staking Positions** - MasterChef, single staking, liquid staking (Lido style)
- ✅ **Vault Positions** - ERC4626 and Yearn vault deposits with share/asset tracking
- ✅ **Perpetual Positions** - GMX V1/V2, Perpetual Protocol positions with leverage, PnL, liquidations
- ✅ Position history and snapshots
- ✅ Active position counts per wallet
- ✅ Total DeFi value aggregation (requires price feeds)

### Perpetual/Derivatives Tracking
- ✅ Long/Short positions with leverage and entry/exit prices
- ✅ Realized and unrealized PnL tracking
- ✅ Funding rate payments
- ✅ Liquidation records with collateral loss
- ✅ Pending orders (limit, stop-loss, take-profit)
- ✅ Daily perp trading stats

### Activity Charts
- ✅ Daily transaction counts
- ✅ Weekly transaction counts
- ✅ Monthly transaction counts
- ✅ USDM-specific activity charts

## Quick Start

### Prerequisites

- Node.js >= 20.0.0
- pnpm >= 9.10.0
- Envio CLI (`pnpm add -g envio`)

### Installation

```bash
# Clone and enter directory
cd megaeth-wallet-indexer

# Install dependencies
pnpm install

# Copy environment file
cp .env.example .env
# Edit .env with your MegaETH RPC URL and contract addresses

# Generate types from schema
pnpm codegen

# Start local development
pnpm dev
```

### Configuration

1. **Update `.env`** with:
   - `MEGAETH_RPC_URL` - Your MegaETH RPC endpoint
   - `USDM_ADDRESS` - USDM stablecoin contract
   - `MEGAETH_L2_BRIDGE_ADDRESS` - L2 bridge contract
   - `MEGAETH_ETH_BRIDGE_ADDRESS` - ETH bridge contract

2. **Update `src/constants.ts`** with actual contract addresses

3. **Update `config.yaml`** if you need to:
   - Add specific contract addresses instead of wildcards
   - Adjust RPC settings for your provider
   - Change the start block

## Project Structure

```
megaeth-wallet-indexer/
├── config.yaml              # Envio configuration
├── schema.graphql           # GraphQL schema (60+ entities)
├── src/
│   ├── index.ts             # Main exports
│   ├── constants.ts         # Contract addresses & config
│   ├── handlers/
│   │   ├── ERC20Handler.ts  # ERC20 transfer events
│   │   ├── ERC721Handler.ts # ERC721 NFT events
│   │   ├── ERC1155Handler.ts# ERC1155 multi-token events
│   │   ├── DEXHandler.ts    # Swap events
│   │   ├── BridgeHandler.ts # Bridge events
│   │   ├── LiquidityHandler.ts # Uniswap V2/V3 LP events
│   │   ├── LendingHandler.ts   # Aave/Compound lending events
│   │   ├── StakingHandler.ts   # Staking pool events
│   │   ├── VaultHandler.ts     # ERC4626/Yearn vault events
│   │   └── PerpHandler.ts      # GMX/Perp perpetual events
│   └── utils/
│       ├── helpers.ts       # Utility functions
│       ├── entityFactories.ts # Entity creation helpers
│       └── activityAggregator.ts # Activity rollups
├── docs/
│   └── DOCUMENTATION.md     # Complete documentation
├── generated/               # Auto-generated types (after codegen)
├── package.json
└── tsconfig.json
```

> 📖 **Full Documentation**: See [docs/DOCUMENTATION.md](docs/DOCUMENTATION.md) for complete schema reference, handler details, and deployment guide.

## GraphQL Queries

Once deployed, query your data via GraphQL:

### Get Wallet Summary

```graphql
query GetWallet($address: ID!) {
  wallet(id: $address) {
    transactionsIn
    transactionsOut
    totalTransactions
    tokenCount
    nftCount
    tradeCount
    totalBridgedETH
    totalGasUsed
    totalFeesSpent
    firstTransactionHash
    firstTransactionTimestamp
    lastActivityTimestamp
  }
}
```

### Get Wallet Token Balances

```graphql
query GetTokenBalances($walletId: ID!) {
  tokenBalances(where: { wallet_id: $walletId }) {
    token {
      id
      name
      symbol
      decimals
      priceUSD
    }
    balance
    balanceFormatted
    valueUSD
  }
}
```

### Get Activity Chart Data

```graphql
query GetDailyActivity($walletId: ID!, $startDate: String!) {
  dailyActivities(
    where: { wallet_id: $walletId, date_gte: $startDate }
    orderBy: date
    orderDirection: asc
  ) {
    date
    transactionCount
    tradeCount
    gasUsed
    feesSpent
  }
}
```

### Get DeFi Positions Summary

```graphql
query GetDefiSummary($walletId: ID!) {
  wallet(id: $walletId) {
    activeLiquidityPositions
    activeLendingPositions
    activeStakingPositions
    activeVaultPositions
    totalDefiPositions
    totalDefiValueUSD
  }
}
```

### Get Liquidity Positions

```graphql
query GetLiquidityPositions($walletId: ID!) {
  liquidityPositions(where: { wallet_id: $walletId, status: "ACTIVE" }) {
    id
    pool {
      protocol
      token0Symbol
      token1Symbol
      tvlUSD
    }
    amount0
    amount1
    valueUSD
    feesEarnedUSD
    entryTimestamp
  }
}
```

### Get Lending Positions

```graphql
query GetLendingPositions($walletId: ID!) {
  lendingPositions(where: { wallet_id: $walletId, status: "ACTIVE" }) {
    id
    protocol {
      name
    }
    market {
      underlyingSymbol
      supplyAPY
      borrowAPY
    }
    supplyBalance
    supplyBalanceUSD
    borrowBalance
    borrowBalanceUSD
    isCollateral
  }
}
```

### Get Staking Positions

```graphql
query GetStakingPositions($walletId: ID!) {
  stakingPositions(where: { wallet_id: $walletId, status: "ACTIVE" }) {
    id
    pool {
      name
      stakingType
      apy
    }
    stakedBalance
    stakedBalanceUSD
    unclaimedRewards
    totalRewardsClaimed
  }
}
```

### Get Vault Positions

```graphql
query GetVaultPositions($walletId: ID!) {
  vaultPositions(where: { wallet_id: $walletId, status: "ACTIVE" }) {
    id
    vault {
      name
      protocol
      apy
      pricePerShare
    }
    shareBalance
    underlyingBalance
    underlyingBalanceUSD
    unrealizedPnLUSD
  }
}
```

### Get Perpetual Positions

```graphql
query GetPerpPositions($walletId: ID!) {
  perpPositions(where: { wallet_id: $walletId, status: "ACTIVE" }) {
    id
    market {
      indexTokenSymbol
      protocol
    }
    side
    size
    sizeUSD
    leverage
    entryPrice
    markPrice
    liquidationPrice
    unrealizedPnLUSD
    realizedPnLUSD
    accumulatedFundingUSD
    entryTimestamp
  }
}
```

### Get Perp Trading History

```graphql
query GetPerpTrades($walletId: ID!, $first: Int = 20) {
  perpTrades(
    where: { wallet_id: $walletId }
    orderBy: blockTimestamp
    orderDirection: desc
    first: $first
  ) {
    tradeType
    side
    market { indexTokenSymbol }
    sizeUSD
    price
    realizedPnLUSD
    feeUSD
    isLiquidation
    blockTimestamp
    txHash
  }
}
```

### Get USDM Activity

```graphql
query GetUSDMActivity($walletId: ID!) {
  dailyUSDMActivities(
    where: { wallet_id: $walletId }
    orderBy: date
    orderDirection: desc
    first: 30
  ) {
    date
    transactionCount
    volumeUSDM
    transfersIn
    transfersOut
  }
}
```

## Deployment

### Hosted Service (Recommended)

1. Push your code to GitHub
2. Go to [envio.dev/app](https://envio.dev/app)
3. Connect your GitHub repository
4. Configure environment variables
5. Deploy!

### Self-Hosting

```bash
# Build for production
pnpm codegen

# Run with Docker
docker-compose up -d
```

## Production Considerations

### L2 Specifics (MegaETH)

- **Reorg Handling**: Enabled via `rollback_enabled: true` in config
- **Block Finality**: MegaETH has faster finality than L1
- **RPC Rate Limits**: Configured backoff in `config.yaml`

### Performance

- Uses Envio's HyperSync when available for faster indexing
- Parallel entity loading in handlers
- Efficient batch processing

### Monitoring

Set up alerts in Envio dashboard for:
- Indexing lag
- Error rates
- Storage usage

## Extending the Indexer

### Adding New Events

1. Add event signature to `config.yaml`
2. Create handler in `src/handlers/`
3. Update schema if needed
4. Run `pnpm codegen`

### Adding Price Data

Integrate an oracle or external API:

```typescript
// In handler, after loading token
if (!token.priceUSD || token.lastPriceUpdate < timestamp - PRICE_CACHE_TTL) {
  const price = await fetchPriceFromOracle(tokenAddress);
  token.priceUSD = price;
  token.lastPriceUpdate = timestamp;
}
```

### Adding NFT Metadata

Integrate IPFS or metadata API:

```typescript
// After creating NFT entity
const metadata = await fetchNFTMetadata(collectionAddress, tokenId);
nft.name = metadata.name;
nft.imageUrl = metadata.image;
nft.attributes = JSON.stringify(metadata.attributes);
```

## License

MIT

