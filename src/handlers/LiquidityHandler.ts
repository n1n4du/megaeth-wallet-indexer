/**
 * MegaETH Wallet Indexer - Liquidity Position Handler
 * Handles Uniswap V2/V3 style liquidity provision events
 */

import {
  UniswapV2Pair_LP,
  UniswapV3PositionManager,
} from "../../generated/src/Handlers.gen";
import { ZERO_BI, ONE_BI } from "../constants";
import {
  normalizeAddress,
  isZeroAddress,
  getWalletId,
  safeAdd,
  safeSub,
  safeIncrement,
} from "../utils/helpers";
import { createWallet } from "../utils/entityFactories";

import type {
  LiquidityPool,
  LiquidityPosition,
  LiquidityPositionSnapshot,
} from "../../generated/src/Types.gen";

// =============================================================================
// HELPER: Create/Update Pool
// =============================================================================

function createLiquidityPool(
  address: string,
  protocol: string,
  poolType: "UNISWAP_V2" | "UNISWAP_V3" | "CURVE" | "BALANCER" | "OTHER",
  timestamp: bigint
): LiquidityPool {
  return {
    id: normalizeAddress(address),
    protocol,
    poolType,
    token0: "",
    token1: "",
    token0Symbol: undefined,
    token1Symbol: undefined,
    token0Decimals: undefined,
    token1Decimals: undefined,
    fee: undefined,
    tickSpacing: undefined,
    reserve0: undefined,
    reserve1: undefined,
    totalLiquidity: undefined,
    token0PriceUSD: undefined,
    token1PriceUSD: undefined,
    tvlUSD: undefined,
    totalPositions: 0,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function getLiquidityPositionId(wallet: string, pool: string): string {
  return `${normalizeAddress(wallet)}-${normalizeAddress(pool)}`;
}

function getV3PositionId(wallet: string, tokenId: bigint): string {
  return `${normalizeAddress(wallet)}-${tokenId.toString()}`;
}

function createLiquidityPosition(
  wallet: string,
  poolAddress: string,
  txHash: string,
  timestamp: bigint,
  tokenId?: bigint
): LiquidityPosition {
  const id = tokenId 
    ? getV3PositionId(wallet, tokenId)
    : getLiquidityPositionId(wallet, poolAddress);
    
  return {
    id,
    wallet_id: getWalletId(wallet),
    pool_id: normalizeAddress(poolAddress),
    status: "ACTIVE",
    lpTokenBalance: undefined,
    tokenId: tokenId,
    tickLower: undefined,
    tickUpper: undefined,
    liquidity: undefined,
    amount0: undefined,
    amount1: undefined,
    feeAmount0: undefined,
    feeAmount1: undefined,
    valueUSD: undefined,
    entryTimestamp: timestamp,
    entryTxHash: txHash,
    entryAmount0: undefined,
    entryAmount1: undefined,
    entryValueUSD: undefined,
    exitTimestamp: undefined,
    exitTxHash: undefined,
    exitAmount0: undefined,
    exitAmount1: undefined,
    exitValueUSD: undefined,
    realizedPnLUSD: undefined,
    unrealizedPnLUSD: undefined,
    feesEarnedUSD: undefined,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

// =============================================================================
// UNISWAP V2 MINT (Add Liquidity)
// =============================================================================

UniswapV2Pair_LP.Mint.handlerWithLoader({
  loader: async ({ event, context }) => {
    const sender = normalizeAddress(event.params.sender);
    const poolAddress = normalizeAddress(event.srcAddress);
    
    const [wallet, pool, position] = await Promise.all([
      context.Wallet.get(getWalletId(sender)),
      context.LiquidityPool.get(poolAddress),
      context.LiquidityPosition.get(getLiquidityPositionId(sender, poolAddress)),
    ]);
    
    return { wallet, pool, position };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const sender = normalizeAddress(event.params.sender);
    const amount0 = event.params.amount0;
    const amount1 = event.params.amount1;
    const poolAddress = normalizeAddress(event.srcAddress);
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const { wallet: existingWallet, pool: existingPool, position: existingPosition } = loaderReturn;

    // =========================================================================
    // UPDATE/CREATE POOL
    // =========================================================================
    let pool = existingPool || createLiquidityPool(poolAddress, "UniswapV2", "UNISWAP_V2", timestamp);
    pool.reserve0 = safeAdd(pool.reserve0, amount0);
    pool.reserve1 = safeAdd(pool.reserve1, amount1);
    pool.updatedAt = timestamp;
    
    if (!existingPosition) {
      pool.totalPositions = safeIncrement(pool.totalPositions);
    }
    
    context.LiquidityPool.set(pool);

    // =========================================================================
    // UPDATE/CREATE WALLET
    // =========================================================================
    let wallet = existingWallet || createWallet(sender, timestamp);
    
    if (!existingPosition) {
      wallet.activeLiquidityPositions = safeIncrement(wallet.activeLiquidityPositions);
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
    let position = existingPosition || createLiquidityPosition(sender, poolAddress, txHash, timestamp);
    
    position.status = "ACTIVE";
    position.amount0 = safeAdd(position.amount0, amount0);
    position.amount1 = safeAdd(position.amount1, amount1);
    
    if (!existingPosition) {
      position.entryAmount0 = amount0;
      position.entryAmount1 = amount1;
    }
    
    position.updatedAt = timestamp;
    context.LiquidityPosition.set(position);

    // =========================================================================
    // CREATE HISTORY ENTRY
    // =========================================================================
    context.LiquidityPositionSnapshot.set({
      id: `${position.id}-${timestamp}`,
      position_id: position.id,
      timestamp,
      blockNumber,
      lpTokenBalance: position.lpTokenBalance,
      liquidity: position.liquidity,
      amount0: position.amount0,
      amount1: position.amount1,
      valueUSD: position.valueUSD,
      cumulativeFees0: position.feeAmount0,
      cumulativeFees1: position.feeAmount1,
      cumulativeFeesUSD: position.feesEarnedUSD,
    });
  },
});

// =============================================================================
// UNISWAP V2 BURN (Remove Liquidity)
// =============================================================================

UniswapV2Pair_LP.Burn.handlerWithLoader({
  loader: async ({ event, context }) => {
    const sender = normalizeAddress(event.params.sender);
    const poolAddress = normalizeAddress(event.srcAddress);
    
    const [wallet, pool, position] = await Promise.all([
      context.Wallet.get(getWalletId(sender)),
      context.LiquidityPool.get(poolAddress),
      context.LiquidityPosition.get(getLiquidityPositionId(sender, poolAddress)),
    ]);
    
    return { wallet, pool, position };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const sender = normalizeAddress(event.params.sender);
    const to = normalizeAddress(event.params.to);
    const amount0 = event.params.amount0;
    const amount1 = event.params.amount1;
    const poolAddress = normalizeAddress(event.srcAddress);
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;

    const { wallet: existingWallet, pool: existingPool, position: existingPosition } = loaderReturn;

    // =========================================================================
    // UPDATE POOL
    // =========================================================================
    let pool = existingPool || createLiquidityPool(poolAddress, "UniswapV2", "UNISWAP_V2", timestamp);
    pool.reserve0 = safeSub(pool.reserve0, amount0);
    pool.reserve1 = safeSub(pool.reserve1, amount1);
    pool.updatedAt = timestamp;
    context.LiquidityPool.set(pool);

    // =========================================================================
    // UPDATE POSITION
    // =========================================================================
    if (existingPosition) {
      existingPosition.amount0 = safeSub(existingPosition.amount0, amount0);
      existingPosition.amount1 = safeSub(existingPosition.amount1, amount1);
      
      // Check if position is fully closed
      const isClosed = (existingPosition.amount0 ?? ZERO_BI) === ZERO_BI && 
                       (existingPosition.amount1 ?? ZERO_BI) === ZERO_BI &&
                       (existingPosition.lpTokenBalance ?? ZERO_BI) === ZERO_BI;
      
      if (isClosed) {
        existingPosition.status = "CLOSED";
        existingPosition.exitTimestamp = timestamp;
        existingPosition.exitTxHash = txHash;
        existingPosition.exitAmount0 = amount0;
        existingPosition.exitAmount1 = amount1;
        
        // Update wallet counters
        if (existingWallet) {
          existingWallet.activeLiquidityPositions = Math.max(0, existingWallet.activeLiquidityPositions - 1);
          existingWallet.totalDefiPositions = Math.max(0, existingWallet.totalDefiPositions - 1);
          existingWallet.updatedAt = timestamp;
          context.Wallet.set(existingWallet);
        }
        
        // Update pool counter
        pool.totalPositions = Math.max(0, pool.totalPositions - 1);
        context.LiquidityPool.set(pool);
      }
      
      existingPosition.updatedAt = timestamp;
      context.LiquidityPosition.set(existingPosition);

      // Create snapshot
      context.LiquidityPositionSnapshot.set({
        id: `${existingPosition.id}-${timestamp}`,
        position_id: existingPosition.id,
        timestamp,
        blockNumber,
        lpTokenBalance: existingPosition.lpTokenBalance,
        liquidity: existingPosition.liquidity,
        amount0: existingPosition.amount0,
        amount1: existingPosition.amount1,
        valueUSD: existingPosition.valueUSD,
        cumulativeFees0: existingPosition.feeAmount0,
        cumulativeFees1: existingPosition.feeAmount1,
        cumulativeFeesUSD: existingPosition.feesEarnedUSD,
      });
    }
  },
});

// =============================================================================
// UNISWAP V2 SYNC (Reserve Update)
// =============================================================================

UniswapV2Pair_LP.Sync.handler(async ({ event, context }) => {
  const poolAddress = normalizeAddress(event.srcAddress);
  const reserve0 = event.params.reserve0;
  const reserve1 = event.params.reserve1;
  const timestamp = BigInt(event.block.timestamp);

  const existingPool = await context.LiquidityPool.get(poolAddress);
  
  if (existingPool) {
    existingPool.reserve0 = reserve0;
    existingPool.reserve1 = reserve1;
    existingPool.updatedAt = timestamp;
    context.LiquidityPool.set(existingPool);
  }
});

// =============================================================================
// UNISWAP V3 INCREASE LIQUIDITY
// =============================================================================

UniswapV3PositionManager.IncreaseLiquidity.handlerWithLoader({
  loader: async ({ event, context }) => {
    const tokenId = event.params.tokenId;
    
    // For V3, we need to track by tokenId - get all positions with this tokenId
    // In practice, you'd have a mapping from tokenId to owner
    // For simplicity, we'll use txn sender as owner
    const sender = event.transaction.from 
      ? normalizeAddress(event.transaction.from) 
      : "";
    
    const [wallet, position] = await Promise.all([
      sender ? context.Wallet.get(getWalletId(sender)) : null,
      sender ? context.LiquidityPosition.get(getV3PositionId(sender, tokenId)) : null,
    ]);
    
    return { wallet, position, sender };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const tokenId = event.params.tokenId;
    const liquidity = event.params.liquidity;
    const amount0 = event.params.amount0;
    const amount1 = event.params.amount1;
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;

    const { wallet: existingWallet, position: existingPosition, sender } = loaderReturn;

    if (!sender) return;

    // =========================================================================
    // UPDATE/CREATE WALLET
    // =========================================================================
    let wallet = existingWallet || createWallet(sender, timestamp);
    
    if (!existingPosition) {
      wallet.activeLiquidityPositions = safeIncrement(wallet.activeLiquidityPositions);
      wallet.totalDefiPositions = safeIncrement(wallet.totalDefiPositions);
    }
    
    wallet.lastActivityTimestamp = timestamp;
    wallet.updatedAt = timestamp;
    context.Wallet.set(wallet);

    // =========================================================================
    // UPDATE/CREATE POSITION
    // =========================================================================
    // Note: For V3, pool address would come from the NFT position data
    // We'd need to call getPosition on the NFT to get pool details
    const poolAddress = event.srcAddress; // Position manager address as proxy
    
    let position = existingPosition || createLiquidityPosition(sender, poolAddress, txHash, timestamp, tokenId);
    
    position.status = "ACTIVE";
    position.tokenId = tokenId;
    position.liquidity = safeAdd(position.liquidity, liquidity);
    position.amount0 = safeAdd(position.amount0, amount0);
    position.amount1 = safeAdd(position.amount1, amount1);
    
    if (!existingPosition) {
      position.entryAmount0 = amount0;
      position.entryAmount1 = amount1;
    }
    
    position.updatedAt = timestamp;
    context.LiquidityPosition.set(position);
  },
});

// =============================================================================
// UNISWAP V3 DECREASE LIQUIDITY
// =============================================================================

UniswapV3PositionManager.DecreaseLiquidity.handlerWithLoader({
  loader: async ({ event, context }) => {
    const tokenId = event.params.tokenId;
    const sender = event.transaction.from 
      ? normalizeAddress(event.transaction.from) 
      : "";
    
    const [wallet, position] = await Promise.all([
      sender ? context.Wallet.get(getWalletId(sender)) : null,
      sender ? context.LiquidityPosition.get(getV3PositionId(sender, tokenId)) : null,
    ]);
    
    return { wallet, position, sender };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const tokenId = event.params.tokenId;
    const liquidity = event.params.liquidity;
    const amount0 = event.params.amount0;
    const amount1 = event.params.amount1;
    const timestamp = BigInt(event.block.timestamp);
    const txHash = event.transaction.hash;

    const { wallet: existingWallet, position: existingPosition, sender } = loaderReturn;

    if (!existingPosition) return;

    existingPosition.liquidity = safeSub(existingPosition.liquidity, liquidity);
    existingPosition.amount0 = safeSub(existingPosition.amount0, amount0);
    existingPosition.amount1 = safeSub(existingPosition.amount1, amount1);
    
    // Check if fully closed
    if ((existingPosition.liquidity ?? ZERO_BI) === ZERO_BI) {
      existingPosition.status = "CLOSED";
      existingPosition.exitTimestamp = timestamp;
      existingPosition.exitTxHash = txHash;
      existingPosition.exitAmount0 = amount0;
      existingPosition.exitAmount1 = amount1;
      
      if (existingWallet) {
        existingWallet.activeLiquidityPositions = Math.max(0, existingWallet.activeLiquidityPositions - 1);
        existingWallet.totalDefiPositions = Math.max(0, existingWallet.totalDefiPositions - 1);
        existingWallet.updatedAt = timestamp;
        context.Wallet.set(existingWallet);
      }
    }
    
    existingPosition.updatedAt = timestamp;
    context.LiquidityPosition.set(existingPosition);
  },
});

// =============================================================================
// UNISWAP V3 COLLECT FEES
// =============================================================================

UniswapV3PositionManager.Collect.handlerWithLoader({
  loader: async ({ event, context }) => {
    const tokenId = event.params.tokenId;
    const recipient = normalizeAddress(event.params.recipient);
    
    const position = await context.LiquidityPosition.get(getV3PositionId(recipient, tokenId));
    
    return { position };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const amount0 = event.params.amount0;
    const amount1 = event.params.amount1;
    const timestamp = BigInt(event.block.timestamp);

    const { position } = loaderReturn;

    if (position) {
      position.feeAmount0 = safeAdd(position.feeAmount0, amount0);
      position.feeAmount1 = safeAdd(position.feeAmount1, amount1);
      position.updatedAt = timestamp;
      context.LiquidityPosition.set(position);
    }
  },
});

// =============================================================================
// UNISWAP V3 POSITION NFT TRANSFER
// =============================================================================

UniswapV3PositionManager.Transfer.handlerWithLoader({
  loader: async ({ event, context }) => {
    const from = normalizeAddress(event.params.from);
    const to = normalizeAddress(event.params.to);
    const tokenId = event.params.tokenId;
    
    const [fromPosition, toWallet] = await Promise.all([
      !isZeroAddress(from) ? context.LiquidityPosition.get(getV3PositionId(from, tokenId)) : null,
      !isZeroAddress(to) ? context.Wallet.get(getWalletId(to)) : null,
    ]);
    
    return { fromPosition, toWallet };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const from = normalizeAddress(event.params.from);
    const to = normalizeAddress(event.params.to);
    const tokenId = event.params.tokenId;
    const timestamp = BigInt(event.block.timestamp);
    const txHash = event.transaction.hash;
    const blockNumber = BigInt(event.block.number);

    const { fromPosition, toWallet: existingToWallet } = loaderReturn;

    // Skip mints (from zero address)
    if (isZeroAddress(from)) return;

    // Handle burn (to zero address) - position closed
    if (isZeroAddress(to)) {
      if (fromPosition) {
        fromPosition.status = "CLOSED";
        fromPosition.exitTimestamp = timestamp;
        fromPosition.exitTxHash = txHash;
        fromPosition.updatedAt = timestamp;
        context.LiquidityPosition.set(fromPosition);
      }
      return;
    }

    // Transfer to new owner
    if (fromPosition) {
      // Close old position
      fromPosition.status = "CLOSED";
      fromPosition.exitTimestamp = timestamp;
      fromPosition.exitTxHash = txHash;
      fromPosition.updatedAt = timestamp;
      context.LiquidityPosition.set(fromPosition);

      // Create new position for recipient
      let toWallet = existingToWallet || createWallet(to, timestamp);
      toWallet.activeLiquidityPositions = safeIncrement(toWallet.activeLiquidityPositions);
      toWallet.totalDefiPositions = safeIncrement(toWallet.totalDefiPositions);
      toWallet.lastActivityTimestamp = timestamp;
      toWallet.updatedAt = timestamp;
      
      if (!toWallet.firstTransactionHash) {
        toWallet.firstTransactionHash = txHash;
        toWallet.firstTransactionTimestamp = timestamp;
        toWallet.firstTransactionBlock = blockNumber;
      }
      
      context.Wallet.set(toWallet);

      // Create new position with transferred data
      const newPosition: LiquidityPosition = {
        ...fromPosition,
        id: getV3PositionId(to, tokenId),
        wallet_id: getWalletId(to),
        status: "ACTIVE",
        entryTimestamp: timestamp,
        entryTxHash: txHash,
        exitTimestamp: undefined,
        exitTxHash: undefined,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      
      context.LiquidityPosition.set(newPosition);
    }
  },
});

