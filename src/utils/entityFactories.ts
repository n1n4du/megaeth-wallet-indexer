/**
 * MegaETH Wallet Indexer - Entity Factories
 * Factory functions for creating new entities with default values
 */

import { ZERO_BI } from "../constants";
import {
  getWalletId,
  getTokenBalanceId,
  getNFTId,
  getNFTBalanceId,
  getDateString,
  getStartOfDayTimestamp,
  getISOWeek,
  getWeekStartString,
  getMonthYear,
  getMonthStartString,
  getDailyActivityId,
  getWeeklyActivityId,
  getMonthlyActivityId,
  normalizeAddress,
} from "./helpers";

// Import generated types (after codegen)
import type {
  Wallet,
  Token,
  TokenBalance,
  NFTCollection,
  NFT,
  NFTBalance,
  DailyActivity,
  WeeklyActivity,
  MonthlyActivity,
  DailyUSDMActivity,
  WeeklyUSDMActivity,
  MonthlyUSDMActivity,
  GlobalStats,
} from "../../generated/src/Types.gen";

// =============================================================================
// WALLET FACTORY
// =============================================================================

export function createWallet(address: string, timestamp: bigint): Wallet {
  return {
    id: getWalletId(address),
    transactionsIn: ZERO_BI,
    transactionsOut: ZERO_BI,
    totalTransactions: ZERO_BI,
    firstTransactionHash: undefined,
    firstTransactionTimestamp: undefined,
    firstTransactionBlock: undefined,
    totalGasUsed: ZERO_BI,
    totalFeesSpent: ZERO_BI,
    tokenCount: 0,
    nftCount: 0,
    tradeCount: ZERO_BI,
    totalBridgedETH: ZERO_BI,
    bridgeTransactionCount: ZERO_BI,
    // DeFi Positions
    activeLiquidityPositions: 0,
    activeLendingPositions: 0,
    activeStakingPositions: 0,
    activeVaultPositions: 0,
    activePerpPositions: 0,
    totalDefiPositions: 0,
    // DeFi Values (require external price feeds)
    totalLiquidityValueUSD: undefined,
    totalLendingSupplyUSD: undefined,
    totalLendingBorrowUSD: undefined,
    totalStakingValueUSD: undefined,
    totalVaultValueUSD: undefined,
    totalDefiValueUSD: undefined,
    // Perpetual Trading Stats
    totalPerpVolumeUSD: undefined,
    totalPerpPnLUSD: undefined,
    totalPerpFeesUSD: undefined,
    totalPerpLiquidations: 0,
    // Timestamps
    lastActivityTimestamp: timestamp,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

// =============================================================================
// TOKEN FACTORIES
// =============================================================================

export function createToken(
  address: string,
  timestamp: bigint,
  isUSDM: boolean = false
): Token {
  return {
    id: normalizeAddress(address),
    name: undefined,
    symbol: undefined,
    decimals: undefined,
    priceUSD: undefined,
    priceETH: undefined,
    lastPriceUpdate: undefined,
    totalHolders: 0,
    totalTransfers: ZERO_BI,
    isUSDM,
    isVerified: false,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

export function createTokenBalance(
  walletAddress: string,
  tokenAddress: string,
  timestamp: bigint
): TokenBalance {
  return {
    id: getTokenBalanceId(walletAddress, tokenAddress),
    wallet_id: getWalletId(walletAddress),
    token_id: normalizeAddress(tokenAddress),
    balance: ZERO_BI,
    balanceFormatted: undefined,
    valueUSD: undefined,
    valueETH: undefined,
    transferCount: ZERO_BI,
    lastTransferTimestamp: timestamp,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

// =============================================================================
// NFT FACTORIES
// =============================================================================

export function createNFTCollection(
  address: string,
  tokenStandard: "ERC721" | "ERC1155",
  timestamp: bigint
): NFTCollection {
  return {
    id: normalizeAddress(address),
    name: undefined,
    symbol: undefined,
    tokenStandard,
    floorPriceETH: undefined,
    floorPriceUSD: undefined,
    lastPriceUpdate: undefined,
    totalSupply: undefined,
    holderCount: 0,
    imageUrl: undefined,
    externalUrl: undefined,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

export function createNFT(
  collectionAddress: string,
  tokenId: bigint,
  timestamp: bigint
): NFT {
  return {
    id: getNFTId(collectionAddress, tokenId),
    collection_id: normalizeAddress(collectionAddress),
    tokenId,
    name: undefined,
    description: undefined,
    imageUrl: undefined,
    animationUrl: undefined,
    externalUrl: undefined,
    attributes: undefined,
    lastSalePriceETH: undefined,
    lastSalePriceUSD: undefined,
    lastSaleTimestamp: undefined,
    owner: undefined,
    totalSupply: undefined,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

export function createNFTBalance(
  walletAddress: string,
  collectionAddress: string,
  tokenId: bigint,
  txHash: string,
  timestamp: bigint
): NFTBalance {
  return {
    id: getNFTBalanceId(walletAddress, collectionAddress, tokenId),
    wallet_id: getWalletId(walletAddress),
    collection_id: normalizeAddress(collectionAddress),
    nft_id: getNFTId(collectionAddress, tokenId),
    balance: ZERO_BI,
    estimatedValueETH: undefined,
    estimatedValueUSD: undefined,
    acquiredTimestamp: timestamp,
    acquiredTxHash: txHash,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

// =============================================================================
// ACTIVITY FACTORIES
// =============================================================================

export function createDailyActivity(
  walletAddress: string,
  timestamp: bigint
): DailyActivity {
  return {
    id: getDailyActivityId(walletAddress, timestamp),
    wallet_id: getWalletId(walletAddress),
    date: getDateString(timestamp),
    timestamp: getStartOfDayTimestamp(timestamp),
    transactionCount: 0,
    transactionsIn: 0,
    transactionsOut: 0,
    volumeETH: "0",
    volumeUSD: "0",
    gasUsed: ZERO_BI,
    feesSpent: ZERO_BI,
    tradeCount: 0,
    tradeVolumeUSD: "0",
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

export function createWeeklyActivity(
  walletAddress: string,
  timestamp: bigint
): WeeklyActivity {
  const { year, week } = getISOWeek(timestamp);
  return {
    id: getWeeklyActivityId(walletAddress, timestamp),
    wallet_id: getWalletId(walletAddress),
    weekStart: getWeekStartString(timestamp),
    year,
    week,
    transactionCount: 0,
    transactionsIn: 0,
    transactionsOut: 0,
    volumeETH: "0",
    volumeUSD: "0",
    gasUsed: ZERO_BI,
    feesSpent: ZERO_BI,
    tradeCount: 0,
    tradeVolumeUSD: "0",
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

export function createMonthlyActivity(
  walletAddress: string,
  timestamp: bigint
): MonthlyActivity {
  const { year, month } = getMonthYear(timestamp);
  return {
    id: getMonthlyActivityId(walletAddress, timestamp),
    wallet_id: getWalletId(walletAddress),
    monthStart: getMonthStartString(timestamp),
    year,
    month,
    transactionCount: 0,
    transactionsIn: 0,
    transactionsOut: 0,
    volumeETH: "0",
    volumeUSD: "0",
    gasUsed: ZERO_BI,
    feesSpent: ZERO_BI,
    tradeCount: 0,
    tradeVolumeUSD: "0",
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

// =============================================================================
// USDM ACTIVITY FACTORIES
// =============================================================================

export function createDailyUSDMActivity(
  walletAddress: string,
  timestamp: bigint
): DailyUSDMActivity {
  return {
    id: getDailyActivityId(walletAddress, timestamp),
    wallet_id: getWalletId(walletAddress),
    date: getDateString(timestamp),
    timestamp: getStartOfDayTimestamp(timestamp),
    transactionCount: 0,
    volumeUSDM: "0",
    transfersIn: 0,
    transfersOut: 0,
    amountIn: ZERO_BI,
    amountOut: ZERO_BI,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

export function createWeeklyUSDMActivity(
  walletAddress: string,
  timestamp: bigint
): WeeklyUSDMActivity {
  const { year, week } = getISOWeek(timestamp);
  return {
    id: getWeeklyActivityId(walletAddress, timestamp),
    wallet_id: getWalletId(walletAddress),
    weekStart: getWeekStartString(timestamp),
    year,
    week,
    transactionCount: 0,
    volumeUSDM: "0",
    transfersIn: 0,
    transfersOut: 0,
    amountIn: ZERO_BI,
    amountOut: ZERO_BI,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

export function createMonthlyUSDMActivity(
  walletAddress: string,
  timestamp: bigint
): MonthlyUSDMActivity {
  const { year, month } = getMonthYear(timestamp);
  return {
    id: getMonthlyActivityId(walletAddress, timestamp),
    wallet_id: getWalletId(walletAddress),
    monthStart: getMonthStartString(timestamp),
    year,
    month,
    transactionCount: 0,
    volumeUSDM: "0",
    transfersIn: 0,
    transfersOut: 0,
    amountIn: ZERO_BI,
    amountOut: ZERO_BI,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

// =============================================================================
// GLOBAL STATS FACTORY
// =============================================================================

export function createGlobalStats(timestamp: bigint): GlobalStats {
  return {
    id: "global",
    totalWallets: ZERO_BI,
    totalTransactions: ZERO_BI,
    totalTrades: ZERO_BI,
    totalBridgeTransactions: ZERO_BI,
    totalVolumeETH: "0",
    totalVolumeUSD: "0",
    totalGasUsed: ZERO_BI,
    totalFeesSpent: ZERO_BI,
    updatedAt: timestamp,
  };
}

