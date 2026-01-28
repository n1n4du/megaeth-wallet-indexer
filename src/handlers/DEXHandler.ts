/**
 * MegaETH Wallet Indexer - DEX Swap Handler
 * Handles Uniswap V2 and V3 style swap events for trade tracking
 */

import { UniswapV2Pair, UniswapV3Pool } from "../../generated/src/Handlers.gen";
import { ZERO_BI, ONE_BI } from "../constants";
import {
  normalizeAddress,
  getWalletId,
  getTradeId,
  getDailyActivityId,
  getWeeklyActivityId,
  getMonthlyActivityId,
  safeAdd,
  safeIncrement,
} from "../utils/helpers";
import {
  createWallet,
  createDailyActivity,
  createWeeklyActivity,
  createMonthlyActivity,
} from "../utils/entityFactories";

// =============================================================================
// UNISWAP V2 SWAP HANDLER
// =============================================================================

UniswapV2Pair.Swap.handlerWithLoader({
  loader: async ({ event, context }) => {
    // For V2 swaps, the sender is who initiated the swap
    // The 'to' is where tokens are sent (could be router or recipient)
    const sender = normalizeAddress(event.params.sender);
    const to = normalizeAddress(event.params.to);
    const timestamp = BigInt(event.block.timestamp);

    // Load wallet and activity data
    const [
      senderWallet,
      toWallet,
      senderDailyActivity,
      senderWeeklyActivity,
      senderMonthlyActivity,
    ] = await Promise.all([
      context.Wallet.get(getWalletId(sender)),
      context.Wallet.get(getWalletId(to)),
      context.DailyActivity.get(getDailyActivityId(sender, timestamp)),
      context.WeeklyActivity.get(getWeeklyActivityId(sender, timestamp)),
      context.MonthlyActivity.get(getMonthlyActivityId(sender, timestamp)),
    ]);

    return {
      senderWallet,
      toWallet,
      senderDailyActivity,
      senderWeeklyActivity,
      senderMonthlyActivity,
    };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const sender = normalizeAddress(event.params.sender);
    const to = normalizeAddress(event.params.to);
    const amount0In = event.params.amount0In;
    const amount1In = event.params.amount1In;
    const amount0Out = event.params.amount0Out;
    const amount1Out = event.params.amount1Out;
    const pairAddress = normalizeAddress(event.srcAddress);
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const {
      senderWallet: existingSenderWallet,
      toWallet: existingToWallet,
      senderDailyActivity: existingSenderDaily,
      senderWeeklyActivity: existingSenderWeekly,
      senderMonthlyActivity: existingSenderMonthly,
    } = loaderReturn;

    // Determine swap direction (which token in, which token out)
    const isToken0In = amount0In > ZERO_BI;
    const tokenIn = isToken0In ? "token0" : "token1";
    const tokenOut = isToken0In ? "token1" : "token0";
    const amountIn = isToken0In ? amount0In : amount1In;
    const amountOut = isToken0In ? amount1Out : amount0Out;

    // =========================================================================
    // UPDATE SENDER WALLET
    // =========================================================================
    let senderWallet = existingSenderWallet || createWallet(sender, timestamp);
    senderWallet.tradeCount = safeAdd(senderWallet.tradeCount, ONE_BI);
    senderWallet.totalTransactions = safeAdd(senderWallet.totalTransactions, ONE_BI);
    senderWallet.lastActivityTimestamp = timestamp;
    senderWallet.updatedAt = timestamp;

    // Track first transaction
    if (!senderWallet.firstTransactionHash) {
      senderWallet.firstTransactionHash = txHash;
      senderWallet.firstTransactionTimestamp = timestamp;
      senderWallet.firstTransactionBlock = blockNumber;
    }

    // Update gas if sender is tx originator
    if (event.transaction.from?.toLowerCase() === sender) {
      const gasUsed = BigInt(event.transaction.gas || 0);
      const gasPrice = BigInt(event.transaction.gasPrice || 0);
      senderWallet.totalGasUsed = safeAdd(senderWallet.totalGasUsed, gasUsed);
      senderWallet.totalFeesSpent = safeAdd(senderWallet.totalFeesSpent, gasUsed * gasPrice);
    }

    context.Wallet.set(senderWallet);

    // =========================================================================
    // CREATE TRADE RECORD
    // =========================================================================
    context.Trade.set({
      id: getTradeId(txHash, logIndex),
      wallet_id: getWalletId(sender),
      txHash,
      blockNumber,
      blockTimestamp: timestamp,
      dexName: "UniswapV2", // Or detect from pair address
      pairAddress,
      tokenIn: tokenIn, // We'd need to load pair to get actual token addresses
      tokenOut: tokenOut,
      amountIn,
      amountOut,
      valueUSD: undefined, // Would need price oracle
      valueETH: undefined,
      tradeType: "SWAP",
      createdAt: timestamp,
    });

    // =========================================================================
    // UPDATE ACTIVITY AGGREGATIONS
    // =========================================================================

    // Daily
    let senderDaily = existingSenderDaily || createDailyActivity(sender, timestamp);
    senderDaily.transactionCount = safeIncrement(senderDaily.transactionCount);
    senderDaily.tradeCount = safeIncrement(senderDaily.tradeCount);
    senderDaily.updatedAt = timestamp;
    context.DailyActivity.set(senderDaily);

    // Weekly
    let senderWeekly = existingSenderWeekly || createWeeklyActivity(sender, timestamp);
    senderWeekly.transactionCount = safeIncrement(senderWeekly.transactionCount);
    senderWeekly.tradeCount = safeIncrement(senderWeekly.tradeCount);
    senderWeekly.updatedAt = timestamp;
    context.WeeklyActivity.set(senderWeekly);

    // Monthly
    let senderMonthly = existingSenderMonthly || createMonthlyActivity(sender, timestamp);
    senderMonthly.transactionCount = safeIncrement(senderMonthly.transactionCount);
    senderMonthly.tradeCount = safeIncrement(senderMonthly.tradeCount);
    senderMonthly.updatedAt = timestamp;
    context.MonthlyActivity.set(senderMonthly);

    // =========================================================================
    // Also track 'to' address if different from sender (recipient of swap)
    // =========================================================================
    if (to !== sender) {
      let toWallet = existingToWallet || createWallet(to, timestamp);
      toWallet.lastActivityTimestamp = timestamp;
      toWallet.updatedAt = timestamp;

      if (!toWallet.firstTransactionHash) {
        toWallet.firstTransactionHash = txHash;
        toWallet.firstTransactionTimestamp = timestamp;
        toWallet.firstTransactionBlock = blockNumber;
      }

      context.Wallet.set(toWallet);
    }
  },
});

// =============================================================================
// UNISWAP V3 SWAP HANDLER
// =============================================================================

UniswapV3Pool.Swap.handlerWithLoader({
  loader: async ({ event, context }) => {
    const sender = normalizeAddress(event.params.sender);
    const recipient = normalizeAddress(event.params.recipient);
    const timestamp = BigInt(event.block.timestamp);

    const [
      senderWallet,
      recipientWallet,
      senderDailyActivity,
      senderWeeklyActivity,
      senderMonthlyActivity,
    ] = await Promise.all([
      context.Wallet.get(getWalletId(sender)),
      context.Wallet.get(getWalletId(recipient)),
      context.DailyActivity.get(getDailyActivityId(sender, timestamp)),
      context.WeeklyActivity.get(getWeeklyActivityId(sender, timestamp)),
      context.MonthlyActivity.get(getMonthlyActivityId(sender, timestamp)),
    ]);

    return {
      senderWallet,
      recipientWallet,
      senderDailyActivity,
      senderWeeklyActivity,
      senderMonthlyActivity,
    };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const sender = normalizeAddress(event.params.sender);
    const recipient = normalizeAddress(event.params.recipient);
    const amount0 = event.params.amount0;
    const amount1 = event.params.amount1;
    const poolAddress = normalizeAddress(event.srcAddress);
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const {
      senderWallet: existingSenderWallet,
      recipientWallet: existingRecipientWallet,
      senderDailyActivity: existingSenderDaily,
      senderWeeklyActivity: existingSenderWeekly,
      senderMonthlyActivity: existingSenderMonthly,
    } = loaderReturn;

    // V3 uses signed amounts: negative = out, positive = in
    const isToken0In = amount0 > 0n;
    const amountIn = isToken0In ? amount0 : -amount1;
    const amountOut = isToken0In ? -amount1 : amount0;

    // =========================================================================
    // UPDATE SENDER WALLET
    // =========================================================================
    let senderWallet = existingSenderWallet || createWallet(sender, timestamp);
    senderWallet.tradeCount = safeAdd(senderWallet.tradeCount, ONE_BI);
    senderWallet.totalTransactions = safeAdd(senderWallet.totalTransactions, ONE_BI);
    senderWallet.lastActivityTimestamp = timestamp;
    senderWallet.updatedAt = timestamp;

    if (!senderWallet.firstTransactionHash) {
      senderWallet.firstTransactionHash = txHash;
      senderWallet.firstTransactionTimestamp = timestamp;
      senderWallet.firstTransactionBlock = blockNumber;
    }

    if (event.transaction.from?.toLowerCase() === sender) {
      const gasUsed = BigInt(event.transaction.gas || 0);
      const gasPrice = BigInt(event.transaction.gasPrice || 0);
      senderWallet.totalGasUsed = safeAdd(senderWallet.totalGasUsed, gasUsed);
      senderWallet.totalFeesSpent = safeAdd(senderWallet.totalFeesSpent, gasUsed * gasPrice);
    }

    context.Wallet.set(senderWallet);

    // =========================================================================
    // CREATE TRADE RECORD
    // =========================================================================
    context.Trade.set({
      id: getTradeId(txHash, logIndex),
      wallet_id: getWalletId(sender),
      txHash,
      blockNumber,
      blockTimestamp: timestamp,
      dexName: "UniswapV3",
      pairAddress: poolAddress,
      tokenIn: isToken0In ? "token0" : "token1",
      tokenOut: isToken0In ? "token1" : "token0",
      amountIn: amountIn > 0n ? amountIn : -amountIn,
      amountOut: amountOut > 0n ? amountOut : -amountOut,
      valueUSD: undefined,
      valueETH: undefined,
      tradeType: "SWAP",
      createdAt: timestamp,
    });

    // =========================================================================
    // UPDATE ACTIVITY AGGREGATIONS
    // =========================================================================

    let senderDaily = existingSenderDaily || createDailyActivity(sender, timestamp);
    senderDaily.transactionCount = safeIncrement(senderDaily.transactionCount);
    senderDaily.tradeCount = safeIncrement(senderDaily.tradeCount);
    senderDaily.updatedAt = timestamp;
    context.DailyActivity.set(senderDaily);

    let senderWeekly = existingSenderWeekly || createWeeklyActivity(sender, timestamp);
    senderWeekly.transactionCount = safeIncrement(senderWeekly.transactionCount);
    senderWeekly.tradeCount = safeIncrement(senderWeekly.tradeCount);
    senderWeekly.updatedAt = timestamp;
    context.WeeklyActivity.set(senderWeekly);

    let senderMonthly = existingSenderMonthly || createMonthlyActivity(sender, timestamp);
    senderMonthly.transactionCount = safeIncrement(senderMonthly.transactionCount);
    senderMonthly.tradeCount = safeIncrement(senderMonthly.tradeCount);
    senderMonthly.updatedAt = timestamp;
    context.MonthlyActivity.set(senderMonthly);

    // =========================================================================
    // Track recipient if different
    // =========================================================================
    if (recipient !== sender) {
      let recipientWallet = existingRecipientWallet || createWallet(recipient, timestamp);
      recipientWallet.lastActivityTimestamp = timestamp;
      recipientWallet.updatedAt = timestamp;

      if (!recipientWallet.firstTransactionHash) {
        recipientWallet.firstTransactionHash = txHash;
        recipientWallet.firstTransactionTimestamp = timestamp;
        recipientWallet.firstTransactionBlock = blockNumber;
      }

      context.Wallet.set(recipientWallet);
    }
  },
});

