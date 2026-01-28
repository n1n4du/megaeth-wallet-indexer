/**
 * MegaETH Wallet Indexer - ERC20 Transfer Handler
 * Handles all ERC20 token transfers including USDM tracking
 */

import { ERC20 } from "../../generated/src/Handlers.gen";
import { USDM_ADDRESS, ZERO_BI, ONE_BI } from "../constants";
import {
  normalizeAddress,
  isZeroAddress,
  isMint,
  isBurn,
  getWalletId,
  getTokenBalanceId,
  getTransactionId,
  getDailyActivityId,
  getWeeklyActivityId,
  getMonthlyActivityId,
  safeAdd,
  safeSub,
  safeIncrement,
  formatUnits,
} from "../utils/helpers";
import {
  createWallet,
  createToken,
  createTokenBalance,
  createDailyActivity,
  createWeeklyActivity,
  createMonthlyActivity,
  createDailyUSDMActivity,
  createWeeklyUSDMActivity,
  createMonthlyUSDMActivity,
} from "../utils/entityFactories";

// =============================================================================
// ERC20 TRANSFER EVENT HANDLER
// =============================================================================

ERC20.Transfer.handlerWithLoader({
  loader: async ({ event, context }) => {
    const from = normalizeAddress(event.params.from);
    const to = normalizeAddress(event.params.to);
    const tokenAddress = normalizeAddress(event.srcAddress);
    const timestamp = BigInt(event.block.timestamp);

    // Load all required entities in parallel
    const [
      fromWallet,
      toWallet,
      token,
      fromTokenBalance,
      toTokenBalance,
      fromDailyActivity,
      toDailyActivity,
    ] = await Promise.all([
      !isZeroAddress(from) ? context.Wallet.get(getWalletId(from)) : null,
      !isZeroAddress(to) ? context.Wallet.get(getWalletId(to)) : null,
      context.Token.get(tokenAddress),
      !isZeroAddress(from) ? context.TokenBalance.get(getTokenBalanceId(from, tokenAddress)) : null,
      !isZeroAddress(to) ? context.TokenBalance.get(getTokenBalanceId(to, tokenAddress)) : null,
      !isZeroAddress(from) ? context.DailyActivity.get(getDailyActivityId(from, timestamp)) : null,
      !isZeroAddress(to) ? context.DailyActivity.get(getDailyActivityId(to, timestamp)) : null,
    ]);

    // Load USDM-specific activities if this is a USDM transfer
    const isUSDM = tokenAddress === normalizeAddress(USDM_ADDRESS);
    let fromDailyUSDM = null;
    let toDailyUSDM = null;

    if (isUSDM) {
      [fromDailyUSDM, toDailyUSDM] = await Promise.all([
        !isZeroAddress(from) ? context.DailyUSDMActivity.get(getDailyActivityId(from, timestamp)) : null,
        !isZeroAddress(to) ? context.DailyUSDMActivity.get(getDailyActivityId(to, timestamp)) : null,
      ]);
    }

    return {
      fromWallet,
      toWallet,
      token,
      fromTokenBalance,
      toTokenBalance,
      fromDailyActivity,
      toDailyActivity,
      fromDailyUSDM,
      toDailyUSDM,
      isUSDM,
    };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const from = normalizeAddress(event.params.from);
    const to = normalizeAddress(event.params.to);
    const value = event.params.value;
    const tokenAddress = normalizeAddress(event.srcAddress);
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const {
      fromWallet: existingFromWallet,
      toWallet: existingToWallet,
      token: existingToken,
      fromTokenBalance: existingFromBalance,
      toTokenBalance: existingToBalance,
      fromDailyActivity: existingFromDaily,
      toDailyActivity: existingToDaily,
      fromDailyUSDM: existingFromUSDM,
      toDailyUSDM: existingToUSDM,
      isUSDM,
    } = loaderReturn;

    // Skip if both addresses are zero (shouldn't happen but be safe)
    if (isZeroAddress(from) && isZeroAddress(to)) {
      return;
    }

    // =========================================================================
    // CREATE/UPDATE TOKEN
    // =========================================================================
    const token = existingToken || createToken(tokenAddress, timestamp, isUSDM);
    token.totalTransfers = safeAdd(token.totalTransfers, ONE_BI);
    token.updatedAt = timestamp;
    context.Token.set(token);

    // =========================================================================
    // HANDLE SENDER (FROM) - Skip if mint
    // =========================================================================
    if (!isMint(from)) {
      // Update or create wallet
      let fromWallet = existingFromWallet || createWallet(from, timestamp);
      fromWallet.transactionsOut = safeAdd(fromWallet.transactionsOut, ONE_BI);
      fromWallet.totalTransactions = safeAdd(fromWallet.totalTransactions, ONE_BI);
      fromWallet.lastActivityTimestamp = timestamp;
      fromWallet.updatedAt = timestamp;

      // Track first transaction
      if (!fromWallet.firstTransactionHash) {
        fromWallet.firstTransactionHash = txHash;
        fromWallet.firstTransactionTimestamp = timestamp;
        fromWallet.firstTransactionBlock = blockNumber;
      }

      // Update gas/fees from transaction (if available)
      if (event.transaction.from?.toLowerCase() === from) {
        const gasUsed = BigInt(event.transaction.gas || 0);
        const gasPrice = BigInt(event.transaction.gasPrice || 0);
        fromWallet.totalGasUsed = safeAdd(fromWallet.totalGasUsed, gasUsed);
        fromWallet.totalFeesSpent = safeAdd(fromWallet.totalFeesSpent, gasUsed * gasPrice);
      }

      context.Wallet.set(fromWallet);

      // Update token balance
      let fromBalance = existingFromBalance || createTokenBalance(from, tokenAddress, timestamp);
      fromBalance.balance = safeSub(fromBalance.balance, value);
      fromBalance.transferCount = safeAdd(fromBalance.transferCount, ONE_BI);
      fromBalance.lastTransferTimestamp = timestamp;
      fromBalance.updatedAt = timestamp;

      // Update wallet token count if balance goes to zero
      if (fromBalance.balance === ZERO_BI && existingFromBalance && existingFromBalance.balance > ZERO_BI) {
        fromWallet.tokenCount = Math.max(0, fromWallet.tokenCount - 1);
        context.Wallet.set(fromWallet);
        
        // Update token holder count
        token.totalHolders = Math.max(0, token.totalHolders - 1);
        context.Token.set(token);
      }

      context.TokenBalance.set(fromBalance);

      // Create transaction record
      context.Transaction.set({
        id: getTransactionId(txHash, logIndex),
        wallet_id: getWalletId(from),
        direction: "OUT",
        hash: txHash,
        blockNumber,
        blockTimestamp: timestamp,
        from,
        to,
        value: ZERO_BI, // Native ETH value
        gasUsed: BigInt(event.transaction.gas || 0),
        gasPrice: BigInt(event.transaction.gasPrice || 0),
        fee: BigInt(event.transaction.gas || 0) * BigInt(event.transaction.gasPrice || 0),
        tokenAddress,
        tokenAmount: value,
        tokenType: "ERC20",
        tokenId: undefined,
        transactionType: "TOKEN_TRANSFER",
        createdAt: timestamp,
      });

      // Update daily activity
      let fromDaily = existingFromDaily || createDailyActivity(from, timestamp);
      fromDaily.transactionCount = safeIncrement(fromDaily.transactionCount);
      fromDaily.transactionsOut = safeIncrement(fromDaily.transactionsOut);
      fromDaily.updatedAt = timestamp;
      context.DailyActivity.set(fromDaily);

      // Update USDM activity if applicable
      if (isUSDM) {
        let fromUSDM = existingFromUSDM || createDailyUSDMActivity(from, timestamp);
        fromUSDM.transactionCount = safeIncrement(fromUSDM.transactionCount);
        fromUSDM.transfersOut = safeIncrement(fromUSDM.transfersOut);
        fromUSDM.amountOut = safeAdd(fromUSDM.amountOut, value);
        fromUSDM.updatedAt = timestamp;
        context.DailyUSDMActivity.set(fromUSDM);
      }
    }

    // =========================================================================
    // HANDLE RECEIVER (TO) - Skip if burn
    // =========================================================================
    if (!isBurn(to)) {
      // Update or create wallet
      let toWallet = existingToWallet || createWallet(to, timestamp);
      toWallet.transactionsIn = safeAdd(toWallet.transactionsIn, ONE_BI);
      toWallet.totalTransactions = safeAdd(toWallet.totalTransactions, ONE_BI);
      toWallet.lastActivityTimestamp = timestamp;
      toWallet.updatedAt = timestamp;

      // Track first transaction
      if (!toWallet.firstTransactionHash) {
        toWallet.firstTransactionHash = txHash;
        toWallet.firstTransactionTimestamp = timestamp;
        toWallet.firstTransactionBlock = blockNumber;
      }

      context.Wallet.set(toWallet);

      // Update token balance
      let toBalance = existingToBalance || createTokenBalance(to, tokenAddress, timestamp);
      const wasZero = toBalance.balance === ZERO_BI;
      toBalance.balance = safeAdd(toBalance.balance, value);
      toBalance.transferCount = safeAdd(toBalance.transferCount, ONE_BI);
      toBalance.lastTransferTimestamp = timestamp;
      toBalance.updatedAt = timestamp;

      // Update wallet token count if this is a new token
      if (wasZero && toBalance.balance > ZERO_BI) {
        toWallet.tokenCount = safeIncrement(toWallet.tokenCount);
        context.Wallet.set(toWallet);
        
        // Update token holder count
        token.totalHolders = safeIncrement(token.totalHolders);
        context.Token.set(token);
      }

      context.TokenBalance.set(toBalance);

      // Create transaction record for receiver
      context.Transaction.set({
        id: getTransactionId(txHash, logIndex) + "-in",
        wallet_id: getWalletId(to),
        direction: "IN",
        hash: txHash,
        blockNumber,
        blockTimestamp: timestamp,
        from,
        to,
        value: ZERO_BI,
        gasUsed: ZERO_BI,
        gasPrice: ZERO_BI,
        fee: ZERO_BI,
        tokenAddress,
        tokenAmount: value,
        tokenType: "ERC20",
        tokenId: undefined,
        transactionType: "TOKEN_TRANSFER",
        createdAt: timestamp,
      });

      // Update daily activity
      let toDaily = existingToDaily || createDailyActivity(to, timestamp);
      toDaily.transactionCount = safeIncrement(toDaily.transactionCount);
      toDaily.transactionsIn = safeIncrement(toDaily.transactionsIn);
      toDaily.updatedAt = timestamp;
      context.DailyActivity.set(toDaily);

      // Update USDM activity if applicable
      if (isUSDM) {
        let toUSDM = existingToUSDM || createDailyUSDMActivity(to, timestamp);
        toUSDM.transactionCount = safeIncrement(toUSDM.transactionCount);
        toUSDM.transfersIn = safeIncrement(toUSDM.transfersIn);
        toUSDM.amountIn = safeAdd(toUSDM.amountIn, value);
        toUSDM.updatedAt = timestamp;
        context.DailyUSDMActivity.set(toUSDM);
      }
    }
  },
});

