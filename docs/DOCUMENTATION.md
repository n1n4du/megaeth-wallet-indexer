# MegaETH Wallet Indexer - Complete Documentation

> Production-ready blockchain indexer for comprehensive wallet analytics on MegaETH L2 using Envio HyperIndex.

---

## Table of Contents

1. [Overview](#overview)
2. [Architecture](#architecture)
3. [Installation & Setup](#installation--setup)
4. [Configuration](#configuration)
5. [Schema Reference](#schema-reference)
6. [Event Handlers](#event-handlers)
7. [GraphQL API](#graphql-api)
8. [Token Prices & Icons](#token-prices--icons)
9. [Deployment](#deployment)
10. [Production Considerations](#production-considerations)
11. [Extending the Indexer](#extending-the-indexer)

---

## Overview

### What This Indexer Tracks

| Category | Features |
|----------|----------|
| **Wallet Activity** | Transactions IN/OUT, first transaction, gas usage, fees |
| **Token Holdings** | ERC20 balances, token metadata, transfer history |
| **NFT Holdings** | ERC721/1155 balances, collection data, ownership history |
| **DEX Trading** | Uniswap V2/V3 swaps, trade volume |
| **Bridge Activity** | L1↔L2 deposits/withdrawals, bridged ETH |
| **Liquidity Positions** | Uniswap V2/V3 LP positions, fees earned, PnL |
| **Lending Positions** | Aave V3, Compound V3 supply/borrow, liquidations |
| **Staking Positions** | MasterChef, single staking, liquid staking |
| **Vault Positions** | ERC4626, Yearn vault deposits |
| **Perpetual Positions** | GMX, Perp Protocol positions, orders, liquidations |
| **Activity Charts** | Daily/weekly/monthly aggregations, USDM tracking |

### Technology Stack

- **Envio HyperIndex** - High-performance blockchain indexer
- **TypeScript** - Type-safe event handlers
- **GraphQL** - Query API
- **PostgreSQL** - Data storage (managed by Envio)
- **viem** - Ethereum utilities

---

## Architecture

### Project Structure

```
megaeth-wallet-indexer/
├── config.yaml                    # Envio configuration
├── schema.graphql                 # GraphQL schema (60+ entities)
├── package.json                   # Dependencies
├── tsconfig.json                  # TypeScript config
├── .env.example                   # Environment template
├── .gitignore                     # Git ignore rules
├── README.md                      # Quick start guide
├── docs/
│   └── DOCUMENTATION.md           # This file
├── src/
│   ├── index.ts                   # Main exports
│   ├── constants.ts               # Addresses & config
│   ├── handlers/
│   │   ├── ERC20Handler.ts        # Token transfers
│   │   ├── ERC721Handler.ts       # NFT transfers
│   │   ├── ERC1155Handler.ts      # Multi-token transfers
│   │   ├── DEXHandler.ts          # DEX swaps
│   │   ├── BridgeHandler.ts       # Bridge events
│   │   ├── LiquidityHandler.ts    # LP positions
│   │   ├── LendingHandler.ts      # Lending positions
│   │   ├── StakingHandler.ts      # Staking positions
│   │   ├── VaultHandler.ts        # Vault positions
│   │   └── PerpHandler.ts         # Perpetual positions
│   └── utils/
│       ├── helpers.ts             # Utility functions
│       ├── entityFactories.ts     # Entity creation
│       └── activityAggregator.ts  # Activity rollups
└── generated/                     # Auto-generated (after codegen)
    └── src/
        ├── Handlers.gen.ts        # Handler types
        └── Types.gen.ts           # Entity types
```

### Data Flow

```
Blockchain Events → Envio Indexer → Event Handlers → PostgreSQL → GraphQL API
```

1. **Event Emission**: Smart contracts emit events on MegaETH
2. **Event Capture**: Envio captures events via HyperSync/RPC
3. **Handler Execution**: TypeScript handlers process events
4. **Entity Updates**: Handlers create/update entities in database
5. **Query Access**: GraphQL API serves indexed data

---

## Installation & Setup

### Prerequisites

- Node.js >= 20.0.0
- pnpm >= 9.10.0
- Envio CLI

### Quick Start

```bash
# 1. Install Envio CLI
pnpm add -g envio

# 2. Clone/enter project
cd megaeth-wallet-indexer

# 3. Install dependencies
pnpm install

# 4. Configure environment
cp .env.example .env
# Edit .env with your values

# 5. Generate types
pnpm codegen

# 6. Start local development
pnpm dev
```

### Available Scripts

| Script | Description |
|--------|-------------|
| `pnpm codegen` | Generate TypeScript types from schema |
| `pnpm dev` | Start local development indexer |
| `pnpm start` | Start production indexer |
| `pnpm test` | Run tests |
| `pnpm lint` | Lint code |
| `pnpm format` | Format code |

---

## Configuration

### Environment Variables

Create `.env` from `.env.example`:

```bash
# =============================================================================
# NETWORK
# =============================================================================
MEGAETH_RPC_URL=https://rpc.megaeth.network
MEGAETH_HYPERSYNC_URL=                        # Optional, for faster indexing

# =============================================================================
# TOKEN ADDRESSES
# =============================================================================
USDM_ADDRESS=0x...                            # USDM stablecoin
WETH_ADDRESS=0x...                            # Wrapped ETH

# =============================================================================
# BRIDGE ADDRESSES
# =============================================================================
MEGAETH_L2_BRIDGE_ADDRESS=0x...               # L2 standard bridge
MEGAETH_ETH_BRIDGE_ADDRESS=0x...              # ETH bridge

# =============================================================================
# DEFI PROTOCOL ADDRESSES
# =============================================================================
UNISWAP_V3_POSITION_MANAGER=0x...             # V3 NFT positions
AAVE_V3_POOL_ADDRESS=0x...                    # Aave lending pool
COMPOUND_V3_COMET_ADDRESS=0x...               # Compound market
LIQUID_STAKING_ADDRESS=0x...                  # Liquid staking

# =============================================================================
# PERPETUAL ADDRESSES
# =============================================================================
GMX_POSITION_ROUTER=0x...                     # GMX V1 router
GMX_EVENT_EMITTER=0x...                       # GMX V2 emitter
PERP_CLEARING_HOUSE=0x...                     # Perp Protocol
PERP_ORDER_BOOK=0x...                         # Order book
```

### config.yaml

Key configuration options:

```yaml
name: megaeth-wallet-indexer

networks:
  - id: 6342                    # MegaETH chain ID
    start_block: 0              # Starting block
    rpc_config:
      url: ${MEGAETH_RPC_URL}
      sync_config:
        initial_block_interval: 1000
        backoff_multiplicative: 0.8
        query_timeout_millis: 30000

# Event selection
field_selection:
  transaction_fields:
    - hash
    - from
    - to
    - value
    - gas
    - gasPrice

# L2 reorg handling
rollback_enabled: true
```

---

## Schema Reference

### Core Entities

#### Wallet

The central entity tracking all wallet-level metrics.

```graphql
type Wallet {
  id: ID!                           # Address (lowercase)
  
  # Transactions
  transactionsIn: BigInt!
  transactionsOut: BigInt!
  totalTransactions: BigInt!
  
  # First Activity
  firstTransactionHash: String
  firstTransactionTimestamp: BigInt
  
  # Gas & Fees
  totalGasUsed: BigInt!
  totalFeesSpent: BigInt!
  
  # Holdings
  tokenCount: Int!
  nftCount: Int!
  
  # Trading
  tradeCount: BigInt!
  
  # Bridge
  totalBridgedETH: BigInt!
  
  # DeFi Positions
  activeLiquidityPositions: Int!
  activeLendingPositions: Int!
  activeStakingPositions: Int!
  activeVaultPositions: Int!
  activePerpPositions: Int!
  totalDefiPositions: Int!
  
  # DeFi Values
  totalDefiValueUSD: BigDecimal
  
  # Perp Stats
  totalPerpVolumeUSD: BigDecimal
  totalPerpPnLUSD: BigDecimal
  totalPerpLiquidations: Int!
  
  # Timestamps
  lastActivityTimestamp: BigInt!
  createdAt: BigInt!
  updatedAt: BigInt!
  
  # Relations
  transactions: [Transaction!]!
  tokenBalances: [TokenBalance!]!
  nftBalances: [NFTBalance!]!
  trades: [Trade!]!
  liquidityPositions: [LiquidityPosition!]!
  lendingPositions: [LendingPosition!]!
  stakingPositions: [StakingPosition!]!
  vaultPositions: [VaultPosition!]!
  perpPositions: [PerpPosition!]!
}
```

### Token Entities

| Entity | Description |
|--------|-------------|
| `Token` | ERC20 metadata (name, symbol, decimals, price) |
| `TokenBalance` | Wallet's token balance with USD value |
| `NFTCollection` | Collection metadata, floor price |
| `NFT` | Individual NFT metadata |
| `NFTBalance` | Wallet's NFT holdings |

### DeFi Position Entities

#### Liquidity Positions

| Entity | Description |
|--------|-------------|
| `LiquidityPool` | Pool metadata (reserves, TVL, fees) |
| `LiquidityPosition` | User's LP position with fees/PnL |
| `LiquidityPositionSnapshot` | Historical position states |

#### Lending Positions

| Entity | Description |
|--------|-------------|
| `LendingProtocol` | Protocol metadata |
| `LendingMarket` | Market rates, collateral settings |
| `LendingPosition` | Supply/borrow position |
| `LendingPositionHistory` | Action history |

#### Staking Positions

| Entity | Description |
|--------|-------------|
| `StakingPool` | Pool APY, lock periods |
| `StakingPosition` | Staked amount, rewards |
| `StakingPositionHistory` | Stake/unstake/claim history |

#### Vault Positions

| Entity | Description |
|--------|-------------|
| `Vault` | Vault APY, price per share |
| `VaultPosition` | Shares and underlying balance |
| `VaultPositionHistory` | Deposit/withdraw history |

#### Perpetual Positions

| Entity | Description |
|--------|-------------|
| `PerpMarket` | Market parameters, open interest |
| `PerpPosition` | Position size, leverage, PnL |
| `PerpTrade` | Individual trade executions |
| `PerpOrder` | Pending limit/trigger orders |
| `PerpFundingPayment` | Funding rate payments |
| `PerpLiquidation` | Liquidation records |
| `PerpDailyStats` | Daily perp trading stats |

### Activity Entities

| Entity | Description |
|--------|-------------|
| `DailyActivity` | Daily tx count, volume, fees |
| `WeeklyActivity` | Weekly aggregations |
| `MonthlyActivity` | Monthly aggregations |
| `DailyUSDMActivity` | Daily USDM-specific stats |

### Enums

```graphql
enum TransactionDirection { IN, OUT }
enum TransactionType { NATIVE_TRANSFER, TOKEN_TRANSFER, NFT_TRANSFER, SWAP, BRIDGE, CONTRACT_CALL, OTHER }
enum TokenType { ERC20, ERC721, ERC1155 }
enum PositionStatus { ACTIVE, CLOSED, LIQUIDATED }
enum PositionSide { LONG, SHORT }
enum LiquidityPoolType { UNISWAP_V2, UNISWAP_V3, CURVE, BALANCER, OTHER }
enum StakingType { LIQUID_STAKING, LOCKED_STAKING, FLEXIBLE_STAKING, LP_STAKING, GAUGE, MASTERCHEF, OTHER }
enum VaultType { SINGLE_ASSET, LP_VAULT, MULTI_ASSET, LEVERAGED, OTHER }
enum PerpTradeType { OPEN_LONG, OPEN_SHORT, CLOSE_LONG, CLOSE_SHORT, INCREASE_LONG, INCREASE_SHORT, DECREASE_LONG, DECREASE_SHORT, LIQUIDATION }
enum PerpOrderType { MARKET, LIMIT, STOP_LOSS, TAKE_PROFIT, STOP_LIMIT, TRAILING_STOP }
enum OrderStatus { PENDING, EXECUTED, CANCELLED, EXPIRED }
```

---

## Event Handlers

### Handler Pattern

All handlers follow the `handlerWithLoader` pattern for efficient entity loading:

```typescript
ContractName.EventName.handlerWithLoader({
  // 1. Load required entities in parallel
  loader: async ({ event, context }) => {
    const [entity1, entity2] = await Promise.all([
      context.Entity1.get(id1),
      context.Entity2.get(id2),
    ]);
    return { entity1, entity2 };
  },

  // 2. Process event and update entities
  handler: async ({ event, context, loaderReturn }) => {
    const { entity1, entity2 } = loaderReturn;
    
    // Update or create entities
    entity1.field = newValue;
    context.Entity1.set(entity1);
  },
});
```

### Handler Summary

| Handler | Events | Entities Updated |
|---------|--------|------------------|
| `ERC20Handler` | `Transfer` | Wallet, Token, TokenBalance, Transaction, DailyActivity, DailyUSDMActivity |
| `ERC721Handler` | `Transfer` | Wallet, NFTCollection, NFT, NFTBalance, Transaction |
| `ERC1155Handler` | `TransferSingle`, `TransferBatch` | Wallet, NFTCollection, NFT, NFTBalance, Transaction |
| `DEXHandler` | `Swap` (V2/V3) | Wallet, Trade, DailyActivity |
| `BridgeHandler` | `DepositFinalized`, `WithdrawalInitiated`, `ETHBridgeFinalized` | Wallet, BridgeTransaction |
| `LiquidityHandler` | `Mint`, `Burn`, `Sync`, `IncreaseLiquidity`, `DecreaseLiquidity`, `Collect` | Wallet, LiquidityPool, LiquidityPosition, LiquidityPositionSnapshot |
| `LendingHandler` | `Supply`, `Withdraw`, `Borrow`, `Repay`, `LiquidationCall` | Wallet, LendingProtocol, LendingMarket, LendingPosition, LendingPositionHistory |
| `StakingHandler` | `Deposit`, `Withdraw`, `Staked`, `Withdrawn`, `RewardPaid`, `Submitted` | Wallet, StakingPool, StakingPosition, StakingPositionHistory |
| `VaultHandler` | `Deposit`, `Withdraw`, `StrategyReported` | Wallet, Vault, VaultPosition, VaultPositionHistory |
| `PerpHandler` | `IncreasePosition`, `DecreasePosition`, `LiquidatePosition`, `PositionChanged`, `FundingPaymentSettled`, `OrderCreated/Executed/Cancelled` | Wallet, PerpMarket, PerpPosition, PerpTrade, PerpOrder, PerpLiquidation, PerpFundingPayment, PerpDailyStats |

---

## GraphQL API

### Query Examples

#### Get Complete Wallet Overview

```graphql
query GetWalletOverview($address: ID!) {
  wallet(id: $address) {
    # Basics
    transactionsIn
    transactionsOut
    totalTransactions
    firstTransactionTimestamp
    lastActivityTimestamp
    
    # Holdings
    tokenCount
    nftCount
    
    # Gas
    totalGasUsed
    totalFeesSpent
    
    # DeFi Summary
    totalDefiPositions
    activeLiquidityPositions
    activeLendingPositions
    activeStakingPositions
    activeVaultPositions
    activePerpPositions
    
    # Perp Stats
    totalPerpVolumeUSD
    totalPerpPnLUSD
    totalPerpLiquidations
  }
}
```

#### Get Token Portfolio

```graphql
query GetTokenPortfolio($walletId: ID!) {
  tokenBalances(
    where: { wallet_id: $walletId, balance_gt: "0" }
    orderBy: valueUSD
    orderDirection: desc
  ) {
    token {
      id
      symbol
      name
      decimals
      priceUSD
    }
    balance
    balanceFormatted
    valueUSD
    transferCount
    lastTransferTimestamp
  }
}
```

#### Get NFT Collection

```graphql
query GetNFTHoldings($walletId: ID!) {
  nftBalances(
    where: { wallet_id: $walletId, balance_gt: "0" }
  ) {
    nft {
      tokenId
      name
      imageUrl
      lastSalePriceETH
    }
    collection {
      name
      floorPriceETH
    }
    balance
    estimatedValueETH
    acquiredTimestamp
  }
}
```

#### Get All DeFi Positions

```graphql
query GetAllDefiPositions($walletId: ID!) {
  # Liquidity
  liquidityPositions(where: { wallet_id: $walletId, status: "ACTIVE" }) {
    pool { protocol, token0Symbol, token1Symbol }
    valueUSD
    feesEarnedUSD
  }
  
  # Lending
  lendingPositions(where: { wallet_id: $walletId, status: "ACTIVE" }) {
    market { underlyingSymbol, supplyAPY, borrowAPY }
    supplyBalanceUSD
    borrowBalanceUSD
    isCollateral
  }
  
  # Staking
  stakingPositions(where: { wallet_id: $walletId, status: "ACTIVE" }) {
    pool { name, apy }
    stakedBalanceUSD
    unclaimedRewardsUSD
  }
  
  # Vaults
  vaultPositions(where: { wallet_id: $walletId, status: "ACTIVE" }) {
    vault { name, protocol, apy }
    underlyingBalanceUSD
    unrealizedPnLUSD
  }
  
  # Perpetuals
  perpPositions(where: { wallet_id: $walletId, status: "ACTIVE" }) {
    market { indexTokenSymbol, protocol }
    side
    sizeUSD
    leverage
    unrealizedPnLUSD
    entryPrice
    liquidationPrice
  }
}
```

#### Get Perpetual Trading History

```graphql
query GetPerpTradingHistory($walletId: ID!, $first: Int = 50) {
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
    fee
    isLiquidation
    txHash
    blockTimestamp
  }
}
```

#### Get Activity Chart Data

```graphql
query GetActivityChart($walletId: ID!, $startDate: String!) {
  dailyActivities(
    where: { wallet_id: $walletId, date_gte: $startDate }
    orderBy: date
  ) {
    date
    transactionCount
    volumeUSD
    tradeCount
    feesSpent
  }
}
```

#### Get Perp Daily Stats

```graphql
query GetPerpDailyStats($walletId: ID!, $days: Int = 30) {
  perpDailyStats(
    where: { wallet_id: $walletId }
    orderBy: date
    orderDirection: desc
    first: $days
  ) {
    date
    tradeCount
    volumeUSD
    realizedPnLUSD
    feesPaidUSD
    netFundingUSD
    liquidationCount
  }
}
```

---

## Token Prices & Icons

The indexer stores on-chain data but **does not natively fetch token prices or icons**. These fields exist in the schema but must be populated externally.

### Schema Fields

```graphql
type Token {
  priceUSD: BigDecimal      # Populated externally
  priceETH: BigDecimal      # Populated externally
  lastPriceUpdate: BigInt   # Timestamp of last price update
}

type NFT {
  imageUrl: String          # From token metadata
}

type NFTCollection {
  imageUrl: String          # Collection image
}
```

### Option 1: Client-Side Enrichment (Recommended)

Fetch prices and icons on-the-fly when querying the indexer. This keeps the indexer deterministic and avoids rate limiting issues.

#### Price Fetching

```typescript
// Price sources (DeFiLlama is free, no API key required)
const DEFILLAMA_API = 'https://coins.llama.fi';

// Fetch single token price
async function fetchTokenPrice(tokenAddress: string): Promise<number | null> {
  try {
    const coinId = `megaeth:${tokenAddress.toLowerCase()}`;
    const response = await fetch(
      `${DEFILLAMA_API}/prices/current/${coinId}`,
      { signal: AbortSignal.timeout(5000) }
    );
    const data = await response.json();
    return data.coins?.[coinId]?.price ?? null;
  } catch (error) {
    console.warn(`Price fetch failed for ${tokenAddress}:`, error);
    return null;
  }
}

// Batch fetch prices for multiple tokens (more efficient)
async function fetchTokenPrices(
  tokenAddresses: string[]
): Promise<Map<string, number>> {
  const prices = new Map<string, number>();
  
  const coinIds = tokenAddresses
    .map((addr) => `megaeth:${addr.toLowerCase()}`)
    .join(',');
  
  try {
    const response = await fetch(
      `${DEFILLAMA_API}/prices/current/${coinIds}`,
      { signal: AbortSignal.timeout(10000) }
    );
    const data = await response.json();
    
    for (const [coinId, info] of Object.entries(data.coins || {})) {
      const address = coinId.split(':')[1];
      prices.set(address, (info as any).price);
    }
  } catch (error) {
    console.warn('Batch price fetch failed:', error);
  }
  
  return prices;
}
```

#### Token Icons

```typescript
// Get token icon URL with fallback chain
function getTokenIconUrl(tokenAddress: string, symbol?: string): string {
  const addr = tokenAddress.toLowerCase();
  
  // Priority order of icon sources
  const sources = [
    // 1. MegaETH token list (if available)
    `https://tokens.megaeth.network/icons/${addr}.png`,
    
    // 2. DeFiLlama icons
    `https://icons.llamao.fi/icons/tokens/megaeth/${addr}`,
    
    // 3. Generic identicon fallback (always works)
    `https://effigy.im/a/${addr}.svg`,
  ];
  
  return sources[0];
}

// With fallback handling in UI
function TokenIcon({ address, symbol }: { address: string; symbol?: string }) {
  const [src, setSrc] = useState(getTokenIconUrl(address, symbol));
  const [fallbackIndex, setFallbackIndex] = useState(0);
  
  const fallbacks = [
    `https://icons.llamao.fi/icons/tokens/megaeth/${address.toLowerCase()}`,
    `https://effigy.im/a/${address.toLowerCase()}.svg`,
  ];
  
  const handleError = () => {
    if (fallbackIndex < fallbacks.length) {
      setSrc(fallbacks[fallbackIndex]);
      setFallbackIndex(fallbackIndex + 1);
    }
  };
  
  return <img src={src} onError={handleError} alt={symbol || 'Token'} />;
}
```

#### Complete Enrichment Example

```typescript
interface EnrichedToken {
  address: string;
  symbol: string;
  name: string;
  decimals: number;
  priceUSD: number | null;
  iconUrl: string;
}

async function enrichTokenPortfolio(
  indexerTokens: Array<{ id: string; symbol: string; name: string; decimals: number }>
): Promise<EnrichedToken[]> {
  const addresses = indexerTokens.map((t) => t.id);
  const prices = await fetchTokenPrices(addresses);
  
  return indexerTokens.map((token) => ({
    address: token.id,
    symbol: token.symbol,
    name: token.name,
    decimals: token.decimals,
    priceUSD: prices.get(token.id) ?? null,
    iconUrl: getTokenIconUrl(token.id, token.symbol),
  }));
}

// Usage with GraphQL query result
const { data } = await graphqlClient.query({
  query: GET_TOKEN_PORTFOLIO,
  variables: { walletId: '0x...' },
});

const enrichedTokens = await enrichTokenPortfolio(
  data.tokenBalances.map((tb) => tb.token)
);
```

### Option 2: Indexer-Side Integration

For prices stored directly in the indexer, add a price update mechanism in handlers:

```typescript
// src/utils/priceService.ts
import { PRICE_CACHE_TTL } from '../constants';

const DEFILLAMA_API = 'https://coins.llama.fi';

export async function fetchPriceFromOracle(
  tokenAddress: string
): Promise<string | null> {
  try {
    const coinId = `megaeth:${tokenAddress.toLowerCase()}`;
    const response = await fetch(
      `${DEFILLAMA_API}/prices/current/${coinId}`,
      { signal: AbortSignal.timeout(5000) }
    );
    
    if (!response.ok) return null;
    
    const data = await response.json();
    const price = data.coins?.[coinId]?.price;
    
    return price ? price.toString() : null;
  } catch {
    return null;
  }
}
```

Then update prices in handlers when stale:

```typescript
// In ERC20Handler or similar
import { PRICE_CACHE_TTL } from '../constants';
import { fetchPriceFromOracle } from '../utils/priceService';

// Only update if price is missing or stale
const isPriceStale = !token.priceUSD || 
  !token.lastPriceUpdate || 
  timestamp - token.lastPriceUpdate > BigInt(PRICE_CACHE_TTL);

if (isPriceStale) {
  const priceUSD = await fetchPriceFromOracle(tokenAddress);
  if (priceUSD) {
    token.priceUSD = priceUSD;
    token.lastPriceUpdate = timestamp;
  }
}
```

> ⚠️ **Warning**: Making HTTP calls in indexer handlers can cause:
> - Slow indexing during initial sync (thousands of price calls)
> - Rate limiting from price APIs
> - Non-deterministic behavior (prices change between re-indexes)

### Option 3: Hybrid Architecture (Production Recommended)

For production deployments, use a separate price service:

```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│  Indexer    │     │   Database  │     │  GraphQL    │
│  (on-chain) │────▶│  PostgreSQL │◀────│   Gateway   │
└─────────────┘     └─────────────┘     └─────────────┘
                           ▲
                           │
                    ┌──────┴──────┐
                    │ Price Cron  │
                    │ (every 5m)  │
                    └─────────────┘
```

1. **Indexer**: Handles on-chain data only (deterministic)
2. **Price Cron Job**: Periodically updates prices in database
3. **API Gateway**: Merges indexed data with prices at query time

Example cron job:

```typescript
// price-updater.ts (run via cron every 5 minutes)
import { Pool } from 'pg';

const DEFILLAMA_API = 'https://coins.llama.fi';

async function updateTokenPrices() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  
  // Get all tokens from database
  const { rows: tokens } = await pool.query(
    'SELECT id FROM "Token" WHERE id IS NOT NULL'
  );
  
  if (tokens.length === 0) return;
  
  // Batch fetch prices
  const coinIds = tokens
    .map((t) => `megaeth:${t.id}`)
    .join(',');
  
  const response = await fetch(
    `${DEFILLAMA_API}/prices/current/${coinIds}`
  );
  const data = await response.json();
  
  // Update prices in database
  const now = Math.floor(Date.now() / 1000);
  
  for (const [coinId, info] of Object.entries(data.coins || {})) {
    const address = coinId.split(':')[1];
    const price = (info as any).price;
    
    await pool.query(
      `UPDATE "Token" 
       SET "priceUSD" = $1, "lastPriceUpdate" = $2, "updatedAt" = $2 
       WHERE id = $3`,
      [price.toString(), now, address]
    );
  }
  
  await pool.end();
  console.log(`Updated prices for ${Object.keys(data.coins || {}).length} tokens`);
}

updateTokenPrices().catch(console.error);
```

### Alternative Price Sources

| Source | Rate Limit | API Key | Notes |
|--------|------------|---------|-------|
| [DeFiLlama](https://defillama.com/docs/api) | Generous | No | Free, reliable, supports many chains |
| [CoinGecko](https://www.coingecko.com/api) | 10-50/min | Optional | Comprehensive, rate limited on free tier |
| [DexScreener](https://docs.dexscreener.com/) | Generous | No | DEX-focused, real-time |
| [1inch](https://portal.1inch.dev/) | Varies | Yes | Aggregated prices |

### NFT Metadata

For NFT images and metadata, fetch from the token URI:

```typescript
async function fetchNFTMetadata(
  collectionAddress: string,
  tokenId: bigint
): Promise<{ name: string; image: string; attributes: any[] } | null> {
  try {
    // 1. Get tokenURI from contract
    const tokenURI = await publicClient.readContract({
      address: collectionAddress as `0x${string}`,
      abi: [
        {
          name: 'tokenURI',
          type: 'function',
          inputs: [{ name: 'tokenId', type: 'uint256' }],
          outputs: [{ name: '', type: 'string' }],
          stateMutability: 'view',
        },
      ],
      functionName: 'tokenURI',
      args: [tokenId],
    });
    
    // 2. Handle IPFS URIs
    const url = tokenURI.startsWith('ipfs://')
      ? tokenURI.replace('ipfs://', 'https://ipfs.io/ipfs/')
      : tokenURI;
    
    // 3. Fetch metadata
    const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
    const metadata = await response.json();
    
    // 4. Resolve image IPFS URI
    const image = metadata.image?.startsWith('ipfs://')
      ? metadata.image.replace('ipfs://', 'https://ipfs.io/ipfs/')
      : metadata.image;
    
    return {
      name: metadata.name || `#${tokenId}`,
      image,
      attributes: metadata.attributes || [],
    };
  } catch (error) {
    console.warn(`Failed to fetch NFT metadata: ${collectionAddress}#${tokenId}`, error);
    return null;
  }
}
```

---

## Deployment

### Envio Hosted Service (Recommended)

1. **Push to GitHub**
   ```bash
   git init
   git add .
   git commit -m "Initial commit"
   git remote add origin https://github.com/your-org/megaeth-wallet-indexer.git
   git push -u origin main
   ```

2. **Connect Repository**
   - Go to [envio.dev/app](https://envio.dev/app)
   - Login with GitHub
   - Install Envio Deployments GitHub App
   - Select your repository

3. **Configure Deployment**
   - Set environment variables in dashboard
   - Choose deployment branch (e.g., `main`)
   - Configure alerts (Discord, Slack, Email)

4. **Deploy**
   - Push to deployment branch
   - Automatic build and deploy
   - Zero-downtime deployments

### Self-Hosting

```bash
# Build
pnpm codegen
pnpm build

# Run with Docker
docker-compose up -d

# Or run directly
pnpm start
```

### Deployment Requirements

| Requirement | Value |
|-------------|-------|
| Envio Version | ≥2.21.5 (not 2.29.x) |
| pnpm | ≥9.10.0 |
| Node.js | ≥20.0.0 |
| Repository Size | <100MB |

---

## Production Considerations

### MegaETH L2 Specifics

#### Reorg Handling
Enabled via `rollback_enabled: true`. The indexer automatically handles chain reorganizations.

#### Block Finality
MegaETH has faster finality than L1 Ethereum. Consider your application's finality requirements.

#### RPC Rate Limits
Configure appropriate backoff settings:
```yaml
sync_config:
  initial_block_interval: 1000
  backoff_multiplicative: 0.8
  backoff_millis: 5000
  query_timeout_millis: 30000
```

### Performance Optimization

1. **Use HyperSync** when available for 10-100x faster indexing
2. **Parallel Entity Loading** in handlers (already implemented)
3. **Wildcard Filtering** - Consider using specific addresses instead of `"*"` for high-volume contracts
4. **Index from Later Block** if historical data isn't needed

### Monitoring

Set up alerts in Envio dashboard for:
- Indexing lag (blocks behind)
- Error rates
- Storage usage
- Query latency

### Security

1. **Input Validation** - All addresses are normalized to lowercase
2. **Integer Overflow** - Using BigInt for all token amounts
3. **Price Oracle** - External price data should be validated
4. **RPC Trust** - Be aware of RPC spoofing risks

---

## Extending the Indexer

### Adding New Events

1. **Add event to config.yaml**:
   ```yaml
   - name: NewContract
     handler: src/handlers/NewHandler.ts
     events:
       - event: NewEvent(address indexed user, uint256 amount)
         requiredEntities:
           - name: Wallet
           - name: NewEntity
   ```

2. **Add entity to schema.graphql**:
   ```graphql
   type NewEntity {
     id: ID!
     wallet: Wallet!
     amount: BigInt!
     createdAt: BigInt!
   }
   ```

3. **Create handler**:
   ```typescript
   NewContract.NewEvent.handler(async ({ event, context }) => {
     context.NewEntity.set({
       id: `${event.transaction.hash}-${event.logIndex}`,
       wallet_id: normalizeAddress(event.params.user),
       amount: event.params.amount,
       createdAt: BigInt(event.block.timestamp),
     });
   });
   ```

4. **Run codegen**:
   ```bash
   pnpm codegen
   ```

### Adding Price Data

Integrate external price oracle:

```typescript
// In handler
const priceUSD = await fetchPriceFromOracle(tokenAddress);
token.priceUSD = priceUSD;
token.lastPriceUpdate = timestamp;
```

### Adding NFT Metadata

Integrate IPFS/metadata service:

```typescript
// After creating NFT entity
const metadata = await fetchMetadata(tokenURI);
nft.name = metadata.name;
nft.imageUrl = metadata.image;
nft.attributes = JSON.stringify(metadata.attributes);
```

### Adding New DeFi Protocols

1. Identify protocol's event signatures
2. Add contract configuration to config.yaml
3. Create handler following existing patterns
4. Update Wallet entity if new position type

---

## Support & Resources

- **Envio Documentation**: [docs.envio.dev](https://docs.envio.dev)
- **Envio Discord**: [discord.gg/envio](https://discord.gg/envio)
- **MegaETH Documentation**: [docs.megaeth.network](https://docs.megaeth.network)

---

## License

MIT

---

*Last Updated: January 2026*

