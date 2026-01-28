/**
 * MegaETH Wallet Indexer - Perpetual/Derivatives Position Handler
 * Handles GMX, Perpetual Protocol, and similar perp protocol events
 */

import {
  GMXPositionRouter,
  GMXEventEmitter,
  PerpClearingHouse,
  PerpOrderBook,
} from "../../generated/src/Handlers.gen";
import { ZERO_BI, ONE_BI } from "../constants";
import {
  normalizeAddress,
  getWalletId,
  getDateString,
  getStartOfDayTimestamp,
  safeAdd,
  safeSub,
  safeIncrement,
} from "../utils/helpers";
import { createWallet } from "../utils/entityFactories";

import type {
  PerpMarket,
  PerpPosition,
  PerpTrade,
  PerpOrder,
  PerpFundingPayment,
  PerpLiquidation,
  PerpDailyStats,
} from "../../generated/src/Types.gen";

// =============================================================================
// HELPER FUNCTIONS
// =============================================================================

function getPerpMarketId(indexToken: string, collateralToken: string, protocol: string): string {
  return `${protocol}-${normalizeAddress(indexToken)}-${normalizeAddress(collateralToken)}`;
}

function getPerpPositionId(account: string, marketId: string): string {
  return `${normalizeAddress(account)}-${marketId}`;
}

function getPerpDailyStatsId(account: string, timestamp: bigint): string {
  return `${normalizeAddress(account)}-${getDateString(timestamp)}`;
}

function createPerpMarket(
  marketId: string,
  protocol: string,
  indexToken: string,
  collateralToken: string,
  timestamp: bigint
): PerpMarket {
  return {
    id: marketId,
    protocol,
    marketType: "PERPETUAL",
    indexToken: normalizeAddress(indexToken),
    indexTokenSymbol: undefined,
    collateralToken: normalizeAddress(collateralToken),
    collateralTokenSymbol: undefined,
    collateralDecimals: undefined,
    maxLeverage: undefined,
    maintenanceMargin: undefined,
    fundingRate: undefined,
    lastFundingTimestamp: undefined,
    openInterestLong: undefined,
    openInterestShort: undefined,
    openInterestLongUSD: undefined,
    openInterestShortUSD: undefined,
    totalVolume: undefined,
    totalVolumeUSD: undefined,
    totalTrades: 0n,
    indexPrice: undefined,
    markPrice: undefined,
    lastPriceUpdate: undefined,
    isActive: true,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function createPerpPosition(
  positionId: string,
  walletAddress: string,
  marketId: string,
  isLong: boolean,
  entryPrice: string,
  txHash: string,
  timestamp: bigint
): PerpPosition {
  return {
    id: positionId,
    wallet_id: getWalletId(walletAddress),
    market_id: marketId,
    status: "ACTIVE",
    side: isLong ? "LONG" : "SHORT",
    size: ZERO_BI,
    sizeUSD: undefined,
    collateral: ZERO_BI,
    collateralUSD: undefined,
    leverage: undefined,
    entryPrice,
    markPrice: undefined,
    liquidationPrice: undefined,
    unrealizedPnL: undefined,
    unrealizedPnLUSD: undefined,
    realizedPnL: ZERO_BI,
    realizedPnLUSD: undefined,
    accumulatedFunding: ZERO_BI,
    accumulatedFundingUSD: undefined,
    totalFeesPaid: ZERO_BI,
    totalFeesPaidUSD: undefined,
    entryTimestamp: timestamp,
    entryTxHash: txHash,
    exitTimestamp: undefined,
    exitTxHash: undefined,
    exitPrice: undefined,
    closeReason: undefined,
    increaseCount: 0,
    decreaseCount: 0,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function createPerpDailyStats(walletAddress: string, timestamp: bigint): PerpDailyStats {
  return {
    id: getPerpDailyStatsId(walletAddress, timestamp),
    wallet_id: getWalletId(walletAddress),
    date: getDateString(timestamp),
    timestamp: getStartOfDayTimestamp(timestamp),
    tradeCount: 0,
    volumeUSD: "0",
    realizedPnLUSD: "0",
    feesPaidUSD: "0",
    fundingPaidUSD: "0",
    fundingReceivedUSD: "0",
    netFundingUSD: "0",
    liquidationCount: 0,
    liquidationLossUSD: "0",
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

// =============================================================================
// GMX V1 STYLE - INCREASE POSITION
// =============================================================================

GMXPositionRouter.IncreasePosition.handlerWithLoader({
  loader: async ({ event, context }) => {
    const account = normalizeAddress(event.params.account);
    const indexToken = normalizeAddress(event.params.indexToken);
    const collateralToken = normalizeAddress(event.params.collateralToken);
    const marketId = getPerpMarketId(indexToken, collateralToken, "GMX");
    const positionId = getPerpPositionId(account, marketId);
    
    const [wallet, market, position, dailyStats] = await Promise.all([
      context.Wallet.get(getWalletId(account)),
      context.PerpMarket.get(marketId),
      context.PerpPosition.get(positionId),
      context.PerpDailyStats.get(getPerpDailyStatsId(account, BigInt(event.block.timestamp))),
    ]);
    
    return { wallet, market, position, dailyStats };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const account = normalizeAddress(event.params.account);
    const indexToken = normalizeAddress(event.params.indexToken);
    const collateralToken = normalizeAddress(event.params.collateralToken);
    const collateralDelta = event.params.collateralDelta;
    const sizeDelta = event.params.sizeDelta;
    const isLong = event.params.isLong;
    const price = event.params.price;
    const fee = event.params.fee;
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const { 
      wallet: existingWallet, 
      market: existingMarket, 
      position: existingPosition,
      dailyStats: existingDailyStats 
    } = loaderReturn;

    const marketId = getPerpMarketId(indexToken, collateralToken, "GMX");
    const positionId = getPerpPositionId(account, marketId);
    const priceStr = price.toString();

    // =========================================================================
    // UPDATE/CREATE MARKET
    // =========================================================================
    let market = existingMarket || createPerpMarket(marketId, "GMX", indexToken, collateralToken, timestamp);
    market.totalTrades = safeAdd(market.totalTrades, ONE_BI);
    if (isLong) {
      market.openInterestLong = safeAdd(market.openInterestLong, sizeDelta);
    } else {
      market.openInterestShort = safeAdd(market.openInterestShort, sizeDelta);
    }
    market.markPrice = priceStr;
    market.lastPriceUpdate = timestamp;
    market.updatedAt = timestamp;
    context.PerpMarket.set(market);

    // =========================================================================
    // UPDATE/CREATE WALLET
    // =========================================================================
    let wallet = existingWallet || createWallet(account, timestamp);
    
    if (!existingPosition) {
      wallet.activePerpPositions = safeIncrement(wallet.activePerpPositions);
      wallet.totalDefiPositions = safeIncrement(wallet.totalDefiPositions);
    }
    
    wallet.lastActivityTimestamp = timestamp;
    wallet.updatedAt = timestamp;
    
    if (!wallet.firstTransactionHash) {
      wallet.firstTransactionHash = txHash;
      wallet.firstTransactionTimestamp = timestamp;
      wallet.firstTransactionBlock = blockNumber;
    }
    
    context.Wallet.set(wallet);

    // =========================================================================
    // UPDATE/CREATE POSITION
    // =========================================================================
    let position = existingPosition || createPerpPosition(positionId, account, marketId, isLong, priceStr, txHash, timestamp);
    
    position.status = "ACTIVE";
    position.size = safeAdd(position.size, sizeDelta);
    position.collateral = safeAdd(position.collateral, collateralDelta);
    position.totalFeesPaid = safeAdd(position.totalFeesPaid, fee);
    position.markPrice = priceStr;
    position.increaseCount = safeIncrement(position.increaseCount);
    
    // Calculate leverage: size / collateral
    if (position.collateral > ZERO_BI) {
      const leverageNum = Number(position.size) / Number(position.collateral);
      position.leverage = leverageNum.toFixed(2);
    }
    
    position.updatedAt = timestamp;
    context.PerpPosition.set(position);

    // =========================================================================
    // CREATE TRADE RECORD
    // =========================================================================
    const tradeType = existingPosition ? (isLong ? "INCREASE_LONG" : "INCREASE_SHORT") : (isLong ? "OPEN_LONG" : "OPEN_SHORT");
    
    context.PerpTrade.set({
      id: `${txHash}-${logIndex}`,
      wallet_id: getWalletId(account),
      market_id: marketId,
      position_id: positionId,
      tradeType,
      side: isLong ? "LONG" : "SHORT",
      size: sizeDelta,
      sizeUSD: undefined, // Would need price conversion
      price: priceStr,
      collateralDelta,
      collateralDeltaUSD: undefined,
      fee,
      feeUSD: undefined,
      realizedPnL: undefined,
      realizedPnLUSD: undefined,
      isLiquidation: false,
      liquidator: undefined,
      txHash,
      blockNumber,
      blockTimestamp: timestamp,
      createdAt: timestamp,
    });

    // =========================================================================
    // UPDATE DAILY STATS
    // =========================================================================
    let dailyStats = existingDailyStats || createPerpDailyStats(account, timestamp);
    dailyStats.tradeCount = safeIncrement(dailyStats.tradeCount);
    dailyStats.updatedAt = timestamp;
    context.PerpDailyStats.set(dailyStats);
  },
});

// =============================================================================
// GMX V1 STYLE - DECREASE POSITION
// =============================================================================

GMXPositionRouter.DecreasePosition.handlerWithLoader({
  loader: async ({ event, context }) => {
    const account = normalizeAddress(event.params.account);
    const indexToken = normalizeAddress(event.params.indexToken);
    const collateralToken = normalizeAddress(event.params.collateralToken);
    const marketId = getPerpMarketId(indexToken, collateralToken, "GMX");
    const positionId = getPerpPositionId(account, marketId);
    
    const [wallet, market, position, dailyStats] = await Promise.all([
      context.Wallet.get(getWalletId(account)),
      context.PerpMarket.get(marketId),
      context.PerpPosition.get(positionId),
      context.PerpDailyStats.get(getPerpDailyStatsId(account, BigInt(event.block.timestamp))),
    ]);
    
    return { wallet, market, position, dailyStats };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const account = normalizeAddress(event.params.account);
    const indexToken = normalizeAddress(event.params.indexToken);
    const collateralToken = normalizeAddress(event.params.collateralToken);
    const collateralDelta = event.params.collateralDelta;
    const sizeDelta = event.params.sizeDelta;
    const isLong = event.params.isLong;
    const price = event.params.price;
    const fee = event.params.fee;
    const realisedPnl = event.params.realisedPnl;
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const { wallet, market, position, dailyStats: existingDailyStats } = loaderReturn;

    if (!position) return;

    const marketId = getPerpMarketId(indexToken, collateralToken, "GMX");
    const priceStr = price.toString();

    // Update market
    if (market) {
      market.totalTrades = safeAdd(market.totalTrades, ONE_BI);
      if (isLong) {
        market.openInterestLong = safeSub(market.openInterestLong, sizeDelta);
      } else {
        market.openInterestShort = safeSub(market.openInterestShort, sizeDelta);
      }
      market.markPrice = priceStr;
      market.lastPriceUpdate = timestamp;
      market.updatedAt = timestamp;
      context.PerpMarket.set(market);
    }

    // Update position
    position.size = safeSub(position.size, sizeDelta);
    position.collateral = safeSub(position.collateral, collateralDelta);
    position.totalFeesPaid = safeAdd(position.totalFeesPaid, fee);
    position.realizedPnL = safeAdd(position.realizedPnL, realisedPnl);
    position.markPrice = priceStr;
    position.decreaseCount = safeIncrement(position.decreaseCount);
    
    // Check if position is fully closed
    if (position.size === ZERO_BI) {
      position.status = "CLOSED";
      position.exitTimestamp = timestamp;
      position.exitTxHash = txHash;
      position.exitPrice = priceStr;
      position.closeReason = "USER_CLOSE";
      
      if (wallet) {
        wallet.activePerpPositions = Math.max(0, wallet.activePerpPositions - 1);
        wallet.totalDefiPositions = Math.max(0, wallet.totalDefiPositions - 1);
        wallet.updatedAt = timestamp;
        context.Wallet.set(wallet);
      }
    }
    
    position.updatedAt = timestamp;
    context.PerpPosition.set(position);

    // Create trade record
    const isFullClose = position.size === ZERO_BI;
    const tradeType = isFullClose 
      ? (isLong ? "CLOSE_LONG" : "CLOSE_SHORT")
      : (isLong ? "DECREASE_LONG" : "DECREASE_SHORT");
    
    context.PerpTrade.set({
      id: `${txHash}-${logIndex}`,
      wallet_id: getWalletId(account),
      market_id: marketId,
      position_id: position.id,
      tradeType,
      side: isLong ? "LONG" : "SHORT",
      size: sizeDelta,
      sizeUSD: undefined,
      price: priceStr,
      collateralDelta: -collateralDelta, // Negative for decrease
      collateralDeltaUSD: undefined,
      fee,
      feeUSD: undefined,
      realizedPnL: realisedPnl,
      realizedPnLUSD: undefined,
      isLiquidation: false,
      liquidator: undefined,
      txHash,
      blockNumber,
      blockTimestamp: timestamp,
      createdAt: timestamp,
    });

    // Update daily stats
    let dailyStats = existingDailyStats || createPerpDailyStats(account, timestamp);
    dailyStats.tradeCount = safeIncrement(dailyStats.tradeCount);
    dailyStats.updatedAt = timestamp;
    context.PerpDailyStats.set(dailyStats);
  },
});

// =============================================================================
// GMX V1 STYLE - LIQUIDATION
// =============================================================================

GMXPositionRouter.LiquidatePosition.handlerWithLoader({
  loader: async ({ event, context }) => {
    const account = normalizeAddress(event.params.account);
    const indexToken = normalizeAddress(event.params.indexToken);
    const collateralToken = normalizeAddress(event.params.collateralToken);
    const marketId = getPerpMarketId(indexToken, collateralToken, "GMX");
    const positionId = getPerpPositionId(account, marketId);
    
    const [wallet, market, position] = await Promise.all([
      context.Wallet.get(getWalletId(account)),
      context.PerpMarket.get(marketId),
      context.PerpPosition.get(positionId),
    ]);
    
    return { wallet, market, position };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const account = normalizeAddress(event.params.account);
    const indexToken = normalizeAddress(event.params.indexToken);
    const collateralToken = normalizeAddress(event.params.collateralToken);
    const isLong = event.params.isLong;
    const size = event.params.size;
    const collateral = event.params.collateral;
    const realisedPnl = event.params.realisedPnl;
    const markPrice = event.params.markPrice;
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const { wallet, market, position } = loaderReturn;

    if (!position) return;

    const marketId = getPerpMarketId(indexToken, collateralToken, "GMX");
    const markPriceStr = markPrice.toString();

    // Update market
    if (market) {
      if (isLong) {
        market.openInterestLong = safeSub(market.openInterestLong, size);
      } else {
        market.openInterestShort = safeSub(market.openInterestShort, size);
      }
      market.updatedAt = timestamp;
      context.PerpMarket.set(market);
    }

    // Update position
    position.status = "LIQUIDATED";
    position.size = ZERO_BI;
    position.collateral = ZERO_BI;
    position.realizedPnL = safeAdd(position.realizedPnL, realisedPnl);
    position.exitTimestamp = timestamp;
    position.exitTxHash = txHash;
    position.exitPrice = markPriceStr;
    position.closeReason = "LIQUIDATION";
    position.updatedAt = timestamp;
    context.PerpPosition.set(position);

    // Update wallet
    if (wallet) {
      wallet.activePerpPositions = Math.max(0, wallet.activePerpPositions - 1);
      wallet.totalDefiPositions = Math.max(0, wallet.totalDefiPositions - 1);
      wallet.totalPerpLiquidations = safeIncrement(wallet.totalPerpLiquidations);
      wallet.updatedAt = timestamp;
      context.Wallet.set(wallet);
    }

    // Create liquidation record
    context.PerpLiquidation.set({
      id: `${txHash}-${logIndex}`,
      wallet_id: getWalletId(account),
      position_id: position.id,
      market_id: marketId,
      liquidator: event.transaction.from || "",
      sizeLiquidated: size,
      sizeLiquidatedUSD: undefined,
      markPriceAtLiquidation: markPriceStr,
      liquidationPrice: position.liquidationPrice || markPriceStr,
      collateralLost: collateral,
      collateralLostUSD: undefined,
      liquidationFee: undefined,
      liquidationFeeUSD: undefined,
      liquidatorReward: undefined,
      liquidatorRewardUSD: undefined,
      txHash,
      blockNumber,
      blockTimestamp: timestamp,
      createdAt: timestamp,
    });

    // Create trade record for liquidation
    context.PerpTrade.set({
      id: `${txHash}-${logIndex}-liq`,
      wallet_id: getWalletId(account),
      market_id: marketId,
      position_id: position.id,
      tradeType: "LIQUIDATION",
      side: isLong ? "LONG" : "SHORT",
      size,
      sizeUSD: undefined,
      price: markPriceStr,
      collateralDelta: -collateral,
      collateralDeltaUSD: undefined,
      fee: ZERO_BI,
      feeUSD: undefined,
      realizedPnL: realisedPnl,
      realizedPnLUSD: undefined,
      isLiquidation: true,
      liquidator: event.transaction.from,
      txHash,
      blockNumber,
      blockTimestamp: timestamp,
      createdAt: timestamp,
    });
  },
});

// =============================================================================
// GMX V2 STYLE - POSITION INCREASE
// =============================================================================

GMXEventEmitter.PositionIncrease.handlerWithLoader({
  loader: async ({ event, context }) => {
    const account = normalizeAddress(event.params.account);
    const marketAddress = normalizeAddress(event.params.market);
    const positionId = `${normalizeAddress(account)}-${marketAddress}`;
    
    const [wallet, market, position] = await Promise.all([
      context.Wallet.get(getWalletId(account)),
      context.PerpMarket.get(marketAddress),
      context.PerpPosition.get(positionId),
    ]);
    
    return { wallet, market, position };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const account = normalizeAddress(event.params.account);
    const marketAddress = normalizeAddress(event.params.market);
    const collateralToken = normalizeAddress(event.params.collateralToken);
    const isLong = event.params.isLong;
    const executionPrice = event.params.executionPrice;
    const sizeDeltaUsd = event.params.sizeDeltaUsd;
    const sizeDeltaInTokens = event.params.sizeDeltaInTokens;
    const collateralDeltaAmount = event.params.collateralDeltaAmount;
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const { wallet: existingWallet, market: existingMarket, position: existingPosition } = loaderReturn;

    const positionId = `${normalizeAddress(account)}-${marketAddress}`;
    const priceStr = executionPrice.toString();

    // Market
    let market = existingMarket || createPerpMarket(marketAddress, "GMX-V2", marketAddress, collateralToken, timestamp);
    market.totalTrades = safeAdd(market.totalTrades, ONE_BI);
    market.markPrice = priceStr;
    market.lastPriceUpdate = timestamp;
    market.updatedAt = timestamp;
    context.PerpMarket.set(market);

    // Wallet
    let wallet = existingWallet || createWallet(account, timestamp);
    if (!existingPosition) {
      wallet.activePerpPositions = safeIncrement(wallet.activePerpPositions);
      wallet.totalDefiPositions = safeIncrement(wallet.totalDefiPositions);
    }
    wallet.lastActivityTimestamp = timestamp;
    wallet.updatedAt = timestamp;
    context.Wallet.set(wallet);

    // Position
    let position = existingPosition || createPerpPosition(positionId, account, marketAddress, isLong, priceStr, txHash, timestamp);
    position.status = "ACTIVE";
    position.size = safeAdd(position.size, sizeDeltaInTokens);
    position.sizeUSD = sizeDeltaUsd.toString();
    position.collateral = safeAdd(position.collateral, collateralDeltaAmount > 0n ? collateralDeltaAmount : ZERO_BI);
    position.markPrice = priceStr;
    position.increaseCount = safeIncrement(position.increaseCount);
    position.updatedAt = timestamp;
    context.PerpPosition.set(position);

    // Trade
    const tradeType = existingPosition ? (isLong ? "INCREASE_LONG" : "INCREASE_SHORT") : (isLong ? "OPEN_LONG" : "OPEN_SHORT");
    
    context.PerpTrade.set({
      id: `${txHash}-${logIndex}`,
      wallet_id: getWalletId(account),
      market_id: marketAddress,
      position_id: positionId,
      tradeType,
      side: isLong ? "LONG" : "SHORT",
      size: sizeDeltaInTokens,
      sizeUSD: sizeDeltaUsd.toString(),
      price: priceStr,
      collateralDelta: collateralDeltaAmount,
      collateralDeltaUSD: undefined,
      fee: ZERO_BI,
      feeUSD: undefined,
      realizedPnL: undefined,
      realizedPnLUSD: undefined,
      isLiquidation: false,
      liquidator: undefined,
      txHash,
      blockNumber,
      blockTimestamp: timestamp,
      createdAt: timestamp,
    });
  },
});

// =============================================================================
// GMX V2 STYLE - POSITION DECREASE
// =============================================================================

GMXEventEmitter.PositionDecrease.handlerWithLoader({
  loader: async ({ event, context }) => {
    const account = normalizeAddress(event.params.account);
    const marketAddress = normalizeAddress(event.params.market);
    const positionId = `${normalizeAddress(account)}-${marketAddress}`;
    
    const [wallet, market, position] = await Promise.all([
      context.Wallet.get(getWalletId(account)),
      context.PerpMarket.get(marketAddress),
      context.PerpPosition.get(positionId),
    ]);
    
    return { wallet, market, position };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const account = normalizeAddress(event.params.account);
    const marketAddress = normalizeAddress(event.params.market);
    const isLong = event.params.isLong;
    const executionPrice = event.params.executionPrice;
    const sizeDeltaUsd = event.params.sizeDeltaUsd;
    const sizeDeltaInTokens = event.params.sizeDeltaInTokens;
    const collateralDeltaAmount = event.params.collateralDeltaAmount;
    const pnlUsd = event.params.pnlUsd;
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const { wallet, market, position } = loaderReturn;

    if (!position) return;

    const priceStr = executionPrice.toString();

    // Update market
    if (market) {
      market.totalTrades = safeAdd(market.totalTrades, ONE_BI);
      market.markPrice = priceStr;
      market.lastPriceUpdate = timestamp;
      market.updatedAt = timestamp;
      context.PerpMarket.set(market);
    }

    // Update position
    position.size = safeSub(position.size, sizeDeltaInTokens);
    position.collateral = collateralDeltaAmount < 0n 
      ? safeSub(position.collateral, -collateralDeltaAmount)
      : position.collateral;
    position.realizedPnL = safeAdd(position.realizedPnL, pnlUsd);
    position.realizedPnLUSD = (position.realizedPnL || ZERO_BI).toString();
    position.markPrice = priceStr;
    position.decreaseCount = safeIncrement(position.decreaseCount);
    
    if (position.size === ZERO_BI) {
      position.status = "CLOSED";
      position.exitTimestamp = timestamp;
      position.exitTxHash = txHash;
      position.exitPrice = priceStr;
      position.closeReason = "USER_CLOSE";
      
      if (wallet) {
        wallet.activePerpPositions = Math.max(0, wallet.activePerpPositions - 1);
        wallet.totalDefiPositions = Math.max(0, wallet.totalDefiPositions - 1);
        wallet.updatedAt = timestamp;
        context.Wallet.set(wallet);
      }
    }
    
    position.updatedAt = timestamp;
    context.PerpPosition.set(position);

    // Trade record
    const isFullClose = position.size === ZERO_BI;
    const tradeType = isFullClose 
      ? (isLong ? "CLOSE_LONG" : "CLOSE_SHORT")
      : (isLong ? "DECREASE_LONG" : "DECREASE_SHORT");
    
    context.PerpTrade.set({
      id: `${txHash}-${logIndex}`,
      wallet_id: getWalletId(account),
      market_id: marketAddress,
      position_id: position.id,
      tradeType,
      side: isLong ? "LONG" : "SHORT",
      size: sizeDeltaInTokens,
      sizeUSD: sizeDeltaUsd.toString(),
      price: priceStr,
      collateralDelta: collateralDeltaAmount,
      collateralDeltaUSD: undefined,
      fee: ZERO_BI,
      feeUSD: undefined,
      realizedPnL: pnlUsd,
      realizedPnLUSD: pnlUsd.toString(),
      isLiquidation: false,
      liquidator: undefined,
      txHash,
      blockNumber,
      blockTimestamp: timestamp,
      createdAt: timestamp,
    });
  },
});

// =============================================================================
// PERPETUAL PROTOCOL - POSITION CHANGED
// =============================================================================

PerpClearingHouse.PositionChanged.handlerWithLoader({
  loader: async ({ event, context }) => {
    const trader = normalizeAddress(event.params.trader);
    const baseToken = normalizeAddress(event.params.baseToken);
    const positionId = `${trader}-${baseToken}`;
    
    const [wallet, market, position] = await Promise.all([
      context.Wallet.get(getWalletId(trader)),
      context.PerpMarket.get(baseToken),
      context.PerpPosition.get(positionId),
    ]);
    
    return { wallet, market, position };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const trader = normalizeAddress(event.params.trader);
    const baseToken = normalizeAddress(event.params.baseToken);
    const exchangedPositionSize = event.params.exchangedPositionSize;
    const exchangedPositionNotional = event.params.exchangedPositionNotional;
    const fee = event.params.fee;
    const openNotional = event.params.openNotional;
    const realizedPnl = event.params.realizedPnl;
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const { wallet: existingWallet, market: existingMarket, position: existingPosition } = loaderReturn;

    const positionId = `${trader}-${baseToken}`;
    const isLong = exchangedPositionSize > 0n;
    const absSize = exchangedPositionSize > 0n ? exchangedPositionSize : -exchangedPositionSize;
    
    // Calculate price from notional/size
    const price = absSize > 0n 
      ? ((exchangedPositionNotional > 0n ? exchangedPositionNotional : -exchangedPositionNotional) * (10n ** 18n) / absSize).toString()
      : "0";

    // Market
    let market = existingMarket || createPerpMarket(baseToken, "Perpetual", baseToken, baseToken, timestamp);
    market.totalTrades = safeAdd(market.totalTrades, ONE_BI);
    market.updatedAt = timestamp;
    context.PerpMarket.set(market);

    // Wallet
    let wallet = existingWallet || createWallet(trader, timestamp);
    if (!existingPosition) {
      wallet.activePerpPositions = safeIncrement(wallet.activePerpPositions);
      wallet.totalDefiPositions = safeIncrement(wallet.totalDefiPositions);
    }
    wallet.lastActivityTimestamp = timestamp;
    wallet.updatedAt = timestamp;
    context.Wallet.set(wallet);

    // Position
    let position = existingPosition || createPerpPosition(positionId, trader, baseToken, isLong, price, txHash, timestamp);
    
    // Update position size
    const newSize = safeAdd(position.size, exchangedPositionSize);
    position.size = newSize > 0n ? newSize : -newSize;
    position.side = newSize > 0n ? "LONG" : "SHORT";
    position.totalFeesPaid = safeAdd(position.totalFeesPaid, fee);
    position.realizedPnL = safeAdd(position.realizedPnL, realizedPnl);
    
    // Check if closed
    if (position.size === ZERO_BI) {
      position.status = "CLOSED";
      position.exitTimestamp = timestamp;
      position.exitTxHash = txHash;
      position.closeReason = "USER_CLOSE";
      
      wallet.activePerpPositions = Math.max(0, wallet.activePerpPositions - 1);
      wallet.totalDefiPositions = Math.max(0, wallet.totalDefiPositions - 1);
      context.Wallet.set(wallet);
    } else {
      position.status = "ACTIVE";
    }
    
    position.updatedAt = timestamp;
    context.PerpPosition.set(position);

    // Trade record
    const isIncrease = (existingPosition?.size || ZERO_BI) < position.size;
    let tradeType: string;
    if (position.status === "CLOSED") {
      tradeType = position.side === "LONG" ? "CLOSE_LONG" : "CLOSE_SHORT";
    } else if (isIncrease) {
      tradeType = position.side === "LONG" ? "INCREASE_LONG" : "INCREASE_SHORT";
    } else {
      tradeType = position.side === "LONG" ? "DECREASE_LONG" : "DECREASE_SHORT";
    }

    context.PerpTrade.set({
      id: `${txHash}-${logIndex}`,
      wallet_id: getWalletId(trader),
      market_id: baseToken,
      position_id: positionId,
      tradeType: tradeType as any,
      side: position.side as any,
      size: absSize,
      sizeUSD: undefined,
      price,
      collateralDelta: undefined,
      collateralDeltaUSD: undefined,
      fee,
      feeUSD: undefined,
      realizedPnL: realizedPnl,
      realizedPnLUSD: undefined,
      isLiquidation: false,
      liquidator: undefined,
      txHash,
      blockNumber,
      blockTimestamp: timestamp,
      createdAt: timestamp,
    });
  },
});

// =============================================================================
// PERPETUAL PROTOCOL - LIQUIDATION
// =============================================================================

PerpClearingHouse.PositionLiquidated.handlerWithLoader({
  loader: async ({ event, context }) => {
    const trader = normalizeAddress(event.params.trader);
    const baseToken = normalizeAddress(event.params.baseToken);
    const positionId = `${trader}-${baseToken}`;
    
    const [wallet, position] = await Promise.all([
      context.Wallet.get(getWalletId(trader)),
      context.PerpPosition.get(positionId),
    ]);
    
    return { wallet, position };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const trader = normalizeAddress(event.params.trader);
    const baseToken = normalizeAddress(event.params.baseToken);
    const positionNotional = event.params.positionNotional;
    const positionSize = event.params.positionSize;
    const liquidationFee = event.params.liquidationFee;
    const liquidator = normalizeAddress(event.params.liquidator);
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const { wallet, position } = loaderReturn;

    if (!position) return;

    // Update position
    position.status = "LIQUIDATED";
    position.size = ZERO_BI;
    position.exitTimestamp = timestamp;
    position.exitTxHash = txHash;
    position.closeReason = "LIQUIDATION";
    position.updatedAt = timestamp;
    context.PerpPosition.set(position);

    // Update wallet
    if (wallet) {
      wallet.activePerpPositions = Math.max(0, wallet.activePerpPositions - 1);
      wallet.totalDefiPositions = Math.max(0, wallet.totalDefiPositions - 1);
      wallet.totalPerpLiquidations = safeIncrement(wallet.totalPerpLiquidations);
      wallet.updatedAt = timestamp;
      context.Wallet.set(wallet);
    }

    // Liquidation record
    context.PerpLiquidation.set({
      id: `${txHash}-${logIndex}`,
      wallet_id: getWalletId(trader),
      position_id: position.id,
      market_id: baseToken,
      liquidator,
      sizeLiquidated: positionSize,
      sizeLiquidatedUSD: positionNotional.toString(),
      markPriceAtLiquidation: position.markPrice || "0",
      liquidationPrice: position.liquidationPrice || "0",
      collateralLost: position.collateral,
      collateralLostUSD: undefined,
      liquidationFee,
      liquidationFeeUSD: undefined,
      liquidatorReward: undefined,
      liquidatorRewardUSD: undefined,
      txHash,
      blockNumber,
      blockTimestamp: timestamp,
      createdAt: timestamp,
    });
  },
});

// =============================================================================
// PERPETUAL PROTOCOL - FUNDING PAYMENT
// =============================================================================

PerpClearingHouse.FundingPaymentSettled.handlerWithLoader({
  loader: async ({ event, context }) => {
    const trader = normalizeAddress(event.params.trader);
    const baseToken = normalizeAddress(event.params.baseToken);
    const positionId = `${trader}-${baseToken}`;
    
    const [wallet, position, dailyStats] = await Promise.all([
      context.Wallet.get(getWalletId(trader)),
      context.PerpPosition.get(positionId),
      context.PerpDailyStats.get(getPerpDailyStatsId(trader, BigInt(event.block.timestamp))),
    ]);
    
    return { wallet, position, dailyStats };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const trader = normalizeAddress(event.params.trader);
    const baseToken = normalizeAddress(event.params.baseToken);
    const fundingPayment = event.params.fundingPayment;
    const timestamp = BigInt(event.block.timestamp);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const { wallet, position, dailyStats: existingDailyStats } = loaderReturn;

    if (!position) return;

    // Update position accumulated funding
    position.accumulatedFunding = safeAdd(position.accumulatedFunding, fundingPayment);
    position.updatedAt = timestamp;
    context.PerpPosition.set(position);

    // Create funding payment record
    context.PerpFundingPayment.set({
      id: `${txHash}-${logIndex}`,
      wallet_id: getWalletId(trader),
      position_id: position.id,
      market_id: baseToken,
      fundingRate: "0", // Would need to get from market
      payment: fundingPayment,
      paymentUSD: undefined,
      positionSize: position.size,
      timestamp,
      txHash,
      createdAt: timestamp,
    });

    // Update daily stats
    let dailyStats = existingDailyStats || createPerpDailyStats(trader, timestamp);
    if (fundingPayment > 0n) {
      // Received funding
      const currentReceived = BigInt(dailyStats.fundingReceivedUSD || "0");
      dailyStats.fundingReceivedUSD = (currentReceived + fundingPayment).toString();
    } else {
      // Paid funding
      const currentPaid = BigInt(dailyStats.fundingPaidUSD || "0");
      dailyStats.fundingPaidUSD = (currentPaid + (-fundingPayment)).toString();
    }
    const received = BigInt(dailyStats.fundingReceivedUSD || "0");
    const paid = BigInt(dailyStats.fundingPaidUSD || "0");
    dailyStats.netFundingUSD = (received - paid).toString();
    dailyStats.updatedAt = timestamp;
    context.PerpDailyStats.set(dailyStats);
  },
});

// =============================================================================
// ORDER BOOK - ORDER CREATED
// =============================================================================

PerpOrderBook.OrderCreated.handlerWithLoader({
  loader: async ({ event, context }) => {
    const account = normalizeAddress(event.params.account);
    const wallet = await context.Wallet.get(getWalletId(account));
    return { wallet };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const orderKey = event.params.orderKey;
    const account = normalizeAddress(event.params.account);
    const market = normalizeAddress(event.params.market);
    const sizeDelta = event.params.sizeDelta;
    const triggerPrice = event.params.triggerPrice;
    const isLong = event.params.isLong;
    const orderType = event.params.orderType;
    const timestamp = BigInt(event.block.timestamp);
    const txHash = event.transaction.hash;

    const { wallet: existingWallet } = loaderReturn;

    // Wallet
    let wallet = existingWallet || createWallet(account, timestamp);
    wallet.lastActivityTimestamp = timestamp;
    wallet.updatedAt = timestamp;
    context.Wallet.set(wallet);

    // Map order type
    const orderTypes = ["MARKET", "LIMIT", "STOP_LOSS", "TAKE_PROFIT", "STOP_LIMIT", "TRAILING_STOP"];
    const orderTypeStr = orderTypes[orderType] || "LIMIT";

    // Create order
    context.PerpOrder.set({
      id: orderKey,
      wallet_id: getWalletId(account),
      market_id: market,
      orderType: orderTypeStr as any,
      side: isLong ? "LONG" : "SHORT",
      size: sizeDelta,
      sizeUSD: undefined,
      triggerPrice: triggerPrice.toString(),
      acceptablePrice: undefined,
      collateral: undefined,
      status: "PENDING",
      executedPrice: undefined,
      executedTimestamp: undefined,
      executedTxHash: undefined,
      createdTimestamp: timestamp,
      createdTxHash: txHash,
      expiryTimestamp: undefined,
      cancelledTimestamp: undefined,
      cancelledTxHash: undefined,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
  },
});

// =============================================================================
// ORDER BOOK - ORDER EXECUTED
// =============================================================================

PerpOrderBook.OrderExecuted.handlerWithLoader({
  loader: async ({ event, context }) => {
    const orderKey = event.params.orderKey;
    const order = await context.PerpOrder.get(orderKey);
    return { order };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const orderKey = event.params.orderKey;
    const executionPrice = event.params.executionPrice;
    const timestamp = BigInt(event.block.timestamp);
    const txHash = event.transaction.hash;

    const { order } = loaderReturn;

    if (order) {
      order.status = "EXECUTED";
      order.executedPrice = executionPrice.toString();
      order.executedTimestamp = timestamp;
      order.executedTxHash = txHash;
      order.updatedAt = timestamp;
      context.PerpOrder.set(order);
    }
  },
});

// =============================================================================
// ORDER BOOK - ORDER CANCELLED
// =============================================================================

PerpOrderBook.OrderCancelled.handlerWithLoader({
  loader: async ({ event, context }) => {
    const orderKey = event.params.orderKey;
    const order = await context.PerpOrder.get(orderKey);
    return { order };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const orderKey = event.params.orderKey;
    const timestamp = BigInt(event.block.timestamp);
    const txHash = event.transaction.hash;

    const { order } = loaderReturn;

    if (order) {
      order.status = "CANCELLED";
      order.cancelledTimestamp = timestamp;
      order.cancelledTxHash = txHash;
      order.updatedAt = timestamp;
      context.PerpOrder.set(order);
    }
  },
});

