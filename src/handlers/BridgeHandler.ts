/**
 * MegaETH Wallet Indexer - Bridge Event Handler
 * Handles L2 bridge deposit and withdrawal events for tracking bridged ETH
 */

import { L2Bridge, ETHBridge } from "../../generated/src/Handlers.gen";
import { ZERO_BI, ONE_BI, ZERO_ADDRESS } from "../constants";
import {
  normalizeAddress,
  isZeroAddress,
  getWalletId,
  getBridgeTransactionId,
  safeAdd,
  safeIncrement,
} from "../utils/helpers";
import { createWallet } from "../utils/entityFactories";

// =============================================================================
// L2 BRIDGE - DEPOSIT FINALIZED (L1 -> L2)
// =============================================================================

L2Bridge.DepositFinalized.handlerWithLoader({
  loader: async ({ event, context }) => {
    const from = normalizeAddress(event.params.from);
    const to = normalizeAddress(event.params.to);

    const [fromWallet, toWallet] = await Promise.all([
      context.Wallet.get(getWalletId(from)),
      context.Wallet.get(getWalletId(to)),
    ]);

    return { fromWallet, toWallet };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const from = normalizeAddress(event.params.from);
    const to = normalizeAddress(event.params.to);
    const l1Token = normalizeAddress(event.params.l1Token);
    const l2Token = normalizeAddress(event.params.l2Token);
    const amount = event.params.amount;
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const { fromWallet: existingFromWallet, toWallet: existingToWallet } = loaderReturn;

    // Check if this is a native ETH bridge (zero address for l1Token)
    const isETHBridge = l1Token === ZERO_ADDRESS || l1Token === normalizeAddress(ZERO_ADDRESS);

    // =========================================================================
    // UPDATE RECIPIENT WALLET (to)
    // =========================================================================
    let toWallet = existingToWallet || createWallet(to, timestamp);
    toWallet.bridgeTransactionCount = safeAdd(toWallet.bridgeTransactionCount, ONE_BI);
    toWallet.transactionsIn = safeAdd(toWallet.transactionsIn, ONE_BI);
    toWallet.totalTransactions = safeAdd(toWallet.totalTransactions, ONE_BI);
    toWallet.lastActivityTimestamp = timestamp;
    toWallet.updatedAt = timestamp;

    if (isETHBridge) {
      toWallet.totalBridgedETH = safeAdd(toWallet.totalBridgedETH, amount);
    }

    if (!toWallet.firstTransactionHash) {
      toWallet.firstTransactionHash = txHash;
      toWallet.firstTransactionTimestamp = timestamp;
      toWallet.firstTransactionBlock = blockNumber;
    }

    context.Wallet.set(toWallet);

    // =========================================================================
    // UPDATE SENDER WALLET (from) - if different from recipient
    // =========================================================================
    if (from !== to && !isZeroAddress(from)) {
      let fromWallet = existingFromWallet || createWallet(from, timestamp);
      fromWallet.bridgeTransactionCount = safeAdd(fromWallet.bridgeTransactionCount, ONE_BI);
      fromWallet.lastActivityTimestamp = timestamp;
      fromWallet.updatedAt = timestamp;
      context.Wallet.set(fromWallet);
    }

    // =========================================================================
    // CREATE BRIDGE TRANSACTION RECORD
    // =========================================================================
    context.BridgeTransaction.set({
      id: getBridgeTransactionId(txHash, logIndex),
      wallet_id: getWalletId(to),
      txHash,
      blockNumber,
      blockTimestamp: timestamp,
      direction: "DEPOSIT",
      l1Token: l1Token === ZERO_ADDRESS ? undefined : l1Token,
      l2Token: l2Token === ZERO_ADDRESS ? undefined : l2Token,
      amount,
      status: "FINALIZED",
      valueUSD: undefined,
      valueETH: isETHBridge ? amount.toString() : undefined,
      createdAt: timestamp,
    });
  },
});

// =============================================================================
// L2 BRIDGE - WITHDRAWAL INITIATED (L2 -> L1)
// =============================================================================

L2Bridge.WithdrawalInitiated.handlerWithLoader({
  loader: async ({ event, context }) => {
    const from = normalizeAddress(event.params.from);
    const wallet = await context.Wallet.get(getWalletId(from));
    return { wallet };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const from = normalizeAddress(event.params.from);
    const to = normalizeAddress(event.params.to);
    const l1Token = normalizeAddress(event.params.l1Token);
    const l2Token = normalizeAddress(event.params.l2Token);
    const amount = event.params.amount;
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const { wallet: existingWallet } = loaderReturn;

    const isETHBridge = l1Token === ZERO_ADDRESS || l1Token === normalizeAddress(ZERO_ADDRESS);

    // =========================================================================
    // UPDATE SENDER WALLET
    // =========================================================================
    let wallet = existingWallet || createWallet(from, timestamp);
    wallet.bridgeTransactionCount = safeAdd(wallet.bridgeTransactionCount, ONE_BI);
    wallet.transactionsOut = safeAdd(wallet.transactionsOut, ONE_BI);
    wallet.totalTransactions = safeAdd(wallet.totalTransactions, ONE_BI);
    wallet.lastActivityTimestamp = timestamp;
    wallet.updatedAt = timestamp;

    // Track gas fees
    if (event.transaction.from?.toLowerCase() === from) {
      const gasUsed = BigInt(event.transaction.gas || 0);
      const gasPrice = BigInt(event.transaction.gasPrice || 0);
      wallet.totalGasUsed = safeAdd(wallet.totalGasUsed, gasUsed);
      wallet.totalFeesSpent = safeAdd(wallet.totalFeesSpent, gasUsed * gasPrice);
    }

    if (!wallet.firstTransactionHash) {
      wallet.firstTransactionHash = txHash;
      wallet.firstTransactionTimestamp = timestamp;
      wallet.firstTransactionBlock = blockNumber;
    }

    context.Wallet.set(wallet);

    // =========================================================================
    // CREATE BRIDGE TRANSACTION RECORD
    // =========================================================================
    context.BridgeTransaction.set({
      id: getBridgeTransactionId(txHash, logIndex),
      wallet_id: getWalletId(from),
      txHash,
      blockNumber,
      blockTimestamp: timestamp,
      direction: "WITHDRAWAL",
      l1Token: l1Token === ZERO_ADDRESS ? undefined : l1Token,
      l2Token: l2Token === ZERO_ADDRESS ? undefined : l2Token,
      amount,
      status: "PENDING", // Withdrawals start as pending
      valueUSD: undefined,
      valueETH: isETHBridge ? amount.toString() : undefined,
      createdAt: timestamp,
    });
  },
});

// =============================================================================
// ETH BRIDGE - DEPOSIT INITIATED (for tracking ETH specifically)
// =============================================================================

ETHBridge.ETHDepositInitiated.handlerWithLoader({
  loader: async ({ event, context }) => {
    const from = normalizeAddress(event.params.from);
    const wallet = await context.Wallet.get(getWalletId(from));
    return { wallet };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const from = normalizeAddress(event.params.from);
    const to = normalizeAddress(event.params.to);
    const amount = event.params.amount;
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const { wallet: existingWallet } = loaderReturn;

    // =========================================================================
    // UPDATE WALLET
    // =========================================================================
    let wallet = existingWallet || createWallet(from, timestamp);
    wallet.bridgeTransactionCount = safeAdd(wallet.bridgeTransactionCount, ONE_BI);
    wallet.totalBridgedETH = safeAdd(wallet.totalBridgedETH, amount);
    wallet.lastActivityTimestamp = timestamp;
    wallet.updatedAt = timestamp;

    if (!wallet.firstTransactionHash) {
      wallet.firstTransactionHash = txHash;
      wallet.firstTransactionTimestamp = timestamp;
      wallet.firstTransactionBlock = blockNumber;
    }

    context.Wallet.set(wallet);

    // =========================================================================
    // CREATE BRIDGE TRANSACTION RECORD
    // =========================================================================
    context.BridgeTransaction.set({
      id: getBridgeTransactionId(txHash, logIndex),
      wallet_id: getWalletId(from),
      txHash,
      blockNumber,
      blockTimestamp: timestamp,
      direction: "DEPOSIT",
      l1Token: undefined, // Native ETH
      l2Token: undefined,
      amount,
      status: "PENDING",
      valueUSD: undefined,
      valueETH: amount.toString(),
      createdAt: timestamp,
    });
  },
});

// =============================================================================
// ETH BRIDGE - FINALIZED (deposit completed on L2)
// =============================================================================

ETHBridge.ETHBridgeFinalized.handlerWithLoader({
  loader: async ({ event, context }) => {
    const to = normalizeAddress(event.params.to);
    const wallet = await context.Wallet.get(getWalletId(to));
    return { wallet };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const from = normalizeAddress(event.params.from);
    const to = normalizeAddress(event.params.to);
    const amount = event.params.amount;
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const { wallet: existingWallet } = loaderReturn;

    // =========================================================================
    // UPDATE RECIPIENT WALLET
    // =========================================================================
    let wallet = existingWallet || createWallet(to, timestamp);
    wallet.bridgeTransactionCount = safeAdd(wallet.bridgeTransactionCount, ONE_BI);
    wallet.totalBridgedETH = safeAdd(wallet.totalBridgedETH, amount);
    wallet.transactionsIn = safeAdd(wallet.transactionsIn, ONE_BI);
    wallet.totalTransactions = safeAdd(wallet.totalTransactions, ONE_BI);
    wallet.lastActivityTimestamp = timestamp;
    wallet.updatedAt = timestamp;

    if (!wallet.firstTransactionHash) {
      wallet.firstTransactionHash = txHash;
      wallet.firstTransactionTimestamp = timestamp;
      wallet.firstTransactionBlock = blockNumber;
    }

    context.Wallet.set(wallet);

    // =========================================================================
    // CREATE BRIDGE TRANSACTION RECORD
    // =========================================================================
    context.BridgeTransaction.set({
      id: getBridgeTransactionId(txHash, logIndex),
      wallet_id: getWalletId(to),
      txHash,
      blockNumber,
      blockTimestamp: timestamp,
      direction: "DEPOSIT",
      l1Token: undefined,
      l2Token: undefined,
      amount,
      status: "FINALIZED",
      valueUSD: undefined,
      valueETH: amount.toString(),
      createdAt: timestamp,
    });
  },
});

