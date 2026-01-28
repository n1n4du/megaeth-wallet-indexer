/**
 * MegaETH Wallet Indexer - Vault Position Handler
 * Handles ERC4626 and Yearn-style vault deposits/withdrawals
 */

import {
  ERC4626Vault,
  YearnVault,
} from "../../generated/src/Handlers.gen";
import { ZERO_BI, ONE_BI } from "../constants";
import {
  normalizeAddress,
  getWalletId,
  safeAdd,
  safeSub,
  safeIncrement,
} from "../utils/helpers";
import { createWallet } from "../utils/entityFactories";

import type {
  Vault,
  VaultPosition,
  VaultPositionHistory,
} from "../../generated/src/Types.gen";

// =============================================================================
// HELPER FUNCTIONS
// =============================================================================

function getVaultPositionId(wallet: string, vault: string): string {
  return `${normalizeAddress(wallet)}-${normalizeAddress(vault)}`;
}

function createVault(
  address: string,
  protocol: string,
  vaultType: "SINGLE_ASSET" | "LP_VAULT" | "MULTI_ASSET" | "LEVERAGED" | "OTHER",
  timestamp: bigint
): Vault {
  return {
    id: normalizeAddress(address),
    name: undefined,
    symbol: undefined,
    protocol,
    vaultType,
    underlyingToken: "",
    underlyingSymbol: undefined,
    underlyingDecimals: undefined,
    vaultToken: normalizeAddress(address),
    vaultDecimals: undefined,
    apy: undefined,
    apr: undefined,
    pricePerShare: undefined,
    totalAssets: undefined,
    totalAssetsUSD: undefined,
    totalShares: undefined,
    depositFee: undefined,
    withdrawalFee: undefined,
    performanceFee: undefined,
    managementFee: undefined,
    isActive: true,
    strategyAddress: undefined,
    strategyName: undefined,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function createVaultPosition(
  wallet: string,
  vaultAddress: string,
  txHash: string,
  timestamp: bigint
): VaultPosition {
  return {
    id: getVaultPositionId(wallet, vaultAddress),
    wallet_id: getWalletId(wallet),
    vault_id: normalizeAddress(vaultAddress),
    status: "ACTIVE",
    shareBalance: ZERO_BI,
    underlyingBalance: undefined,
    underlyingBalanceUSD: undefined,
    entryTimestamp: timestamp,
    entryTxHash: txHash,
    entryShares: undefined,
    entryUnderlyingAmount: undefined,
    entryPricePerShare: undefined,
    entryValueUSD: undefined,
    exitTimestamp: undefined,
    exitTxHash: undefined,
    exitShares: undefined,
    exitUnderlyingAmount: undefined,
    exitValueUSD: undefined,
    totalDeposited: ZERO_BI,
    totalWithdrawn: ZERO_BI,
    totalSharesMinted: ZERO_BI,
    totalSharesBurned: ZERO_BI,
    realizedPnLUSD: undefined,
    unrealizedPnLUSD: undefined,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

// =============================================================================
// ERC4626 VAULT - DEPOSIT
// =============================================================================

ERC4626Vault.Deposit.handlerWithLoader({
  loader: async ({ event, context }) => {
    const owner = normalizeAddress(event.params.owner);
    const vaultAddress = normalizeAddress(event.srcAddress);
    
    const [wallet, vault, position] = await Promise.all([
      context.Wallet.get(getWalletId(owner)),
      context.Vault.get(vaultAddress),
      context.VaultPosition.get(getVaultPositionId(owner, vaultAddress)),
    ]);
    
    return { wallet, vault, position };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const owner = normalizeAddress(event.params.owner);
    const assets = event.params.assets;
    const shares = event.params.shares;
    const vaultAddress = normalizeAddress(event.srcAddress);
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const { wallet: existingWallet, vault: existingVault, position: existingPosition } = loaderReturn;

    // =========================================================================
    // UPDATE/CREATE VAULT
    // =========================================================================
    let vault = existingVault || createVault(vaultAddress, "ERC4626", "SINGLE_ASSET", timestamp);
    vault.totalAssets = safeAdd(vault.totalAssets, assets);
    vault.totalShares = safeAdd(vault.totalShares, shares);
    
    // Calculate price per share
    if (vault.totalShares && vault.totalShares > ZERO_BI && vault.totalAssets) {
      // pricePerShare = totalAssets * 1e18 / totalShares (scaled to 18 decimals)
      vault.pricePerShare = (vault.totalAssets * (10n ** 18n)) / vault.totalShares;
    }
    
    vault.updatedAt = timestamp;
    context.Vault.set(vault);

    // =========================================================================
    // UPDATE/CREATE WALLET
    // =========================================================================
    let wallet = existingWallet || createWallet(owner, timestamp);
    
    if (!existingPosition) {
      wallet.activeVaultPositions = safeIncrement(wallet.activeVaultPositions);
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
    let position = existingPosition || createVaultPosition(owner, vaultAddress, txHash, timestamp);
    
    position.status = "ACTIVE";
    position.shareBalance = safeAdd(position.shareBalance, shares);
    position.totalDeposited = safeAdd(position.totalDeposited, assets);
    position.totalSharesMinted = safeAdd(position.totalSharesMinted, shares);
    
    // Update underlying balance estimate
    if (vault.pricePerShare) {
      position.underlyingBalance = (position.shareBalance * vault.pricePerShare) / (10n ** 18n);
    }
    
    if (!existingPosition) {
      position.entryShares = shares;
      position.entryUnderlyingAmount = assets;
      position.entryPricePerShare = vault.pricePerShare;
    }
    
    position.updatedAt = timestamp;
    context.VaultPosition.set(position);

    // =========================================================================
    // CREATE HISTORY
    // =========================================================================
    context.VaultPositionHistory.set({
      id: `${txHash}-${logIndex}`,
      position_id: position.id,
      action: "DEPOSIT",
      txHash,
      blockNumber,
      timestamp,
      shareAmount: shares,
      underlyingAmount: assets,
      underlyingAmountUSD: undefined,
      pricePerShare: vault.pricePerShare,
      createdAt: timestamp,
    });
  },
});

// =============================================================================
// ERC4626 VAULT - WITHDRAW
// =============================================================================

ERC4626Vault.Withdraw.handlerWithLoader({
  loader: async ({ event, context }) => {
    const owner = normalizeAddress(event.params.owner);
    const vaultAddress = normalizeAddress(event.srcAddress);
    
    const [wallet, vault, position] = await Promise.all([
      context.Wallet.get(getWalletId(owner)),
      context.Vault.get(vaultAddress),
      context.VaultPosition.get(getVaultPositionId(owner, vaultAddress)),
    ]);
    
    return { wallet, vault, position };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const owner = normalizeAddress(event.params.owner);
    const assets = event.params.assets;
    const shares = event.params.shares;
    const vaultAddress = normalizeAddress(event.srcAddress);
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const { wallet, vault, position } = loaderReturn;

    if (!position) return;

    // Update vault
    if (vault) {
      vault.totalAssets = safeSub(vault.totalAssets, assets);
      vault.totalShares = safeSub(vault.totalShares, shares);
      
      if (vault.totalShares && vault.totalShares > ZERO_BI && vault.totalAssets) {
        vault.pricePerShare = (vault.totalAssets * (10n ** 18n)) / vault.totalShares;
      }
      
      vault.updatedAt = timestamp;
      context.Vault.set(vault);
    }

    // Update position
    position.shareBalance = safeSub(position.shareBalance, shares);
    position.totalWithdrawn = safeAdd(position.totalWithdrawn, assets);
    position.totalSharesBurned = safeAdd(position.totalSharesBurned, shares);
    
    // Update underlying balance estimate
    if (vault?.pricePerShare) {
      position.underlyingBalance = (position.shareBalance * vault.pricePerShare) / (10n ** 18n);
    }
    
    // Check if fully withdrawn
    if (position.shareBalance === ZERO_BI) {
      position.status = "CLOSED";
      position.exitTimestamp = timestamp;
      position.exitTxHash = txHash;
      position.exitShares = shares;
      position.exitUnderlyingAmount = assets;
      
      if (wallet) {
        wallet.activeVaultPositions = Math.max(0, wallet.activeVaultPositions - 1);
        wallet.totalDefiPositions = Math.max(0, wallet.totalDefiPositions - 1);
        wallet.updatedAt = timestamp;
        context.Wallet.set(wallet);
      }
    }
    
    position.updatedAt = timestamp;
    context.VaultPosition.set(position);

    context.VaultPositionHistory.set({
      id: `${txHash}-${logIndex}`,
      position_id: position.id,
      action: "WITHDRAW",
      txHash,
      blockNumber,
      timestamp,
      shareAmount: shares,
      underlyingAmount: assets,
      underlyingAmountUSD: undefined,
      pricePerShare: vault?.pricePerShare,
      createdAt: timestamp,
    });
  },
});

// =============================================================================
// YEARN VAULT - DEPOSIT
// =============================================================================

YearnVault.Deposit.handlerWithLoader({
  loader: async ({ event, context }) => {
    const recipient = normalizeAddress(event.params.recipient);
    const vaultAddress = normalizeAddress(event.srcAddress);
    
    const [wallet, vault, position] = await Promise.all([
      context.Wallet.get(getWalletId(recipient)),
      context.Vault.get(vaultAddress),
      context.VaultPosition.get(getVaultPositionId(recipient, vaultAddress)),
    ]);
    
    return { wallet, vault, position };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const recipient = normalizeAddress(event.params.recipient);
    const shares = event.params.shares;
    const amount = event.params.amount;
    const vaultAddress = normalizeAddress(event.srcAddress);
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const { wallet: existingWallet, vault: existingVault, position: existingPosition } = loaderReturn;

    // Vault
    let vault = existingVault || createVault(vaultAddress, "Yearn", "SINGLE_ASSET", timestamp);
    vault.totalAssets = safeAdd(vault.totalAssets, amount);
    vault.totalShares = safeAdd(vault.totalShares, shares);
    
    if (vault.totalShares && vault.totalShares > ZERO_BI && vault.totalAssets) {
      vault.pricePerShare = (vault.totalAssets * (10n ** 18n)) / vault.totalShares;
    }
    
    vault.updatedAt = timestamp;
    context.Vault.set(vault);

    // Wallet
    let wallet = existingWallet || createWallet(recipient, timestamp);
    if (!existingPosition) {
      wallet.activeVaultPositions = safeIncrement(wallet.activeVaultPositions);
      wallet.totalDefiPositions = safeIncrement(wallet.totalDefiPositions);
    }
    wallet.lastActivityTimestamp = timestamp;
    wallet.updatedAt = timestamp;
    context.Wallet.set(wallet);

    // Position
    let position = existingPosition || createVaultPosition(recipient, vaultAddress, txHash, timestamp);
    position.status = "ACTIVE";
    position.shareBalance = safeAdd(position.shareBalance, shares);
    position.totalDeposited = safeAdd(position.totalDeposited, amount);
    position.totalSharesMinted = safeAdd(position.totalSharesMinted, shares);
    
    if (vault.pricePerShare) {
      position.underlyingBalance = (position.shareBalance * vault.pricePerShare) / (10n ** 18n);
    }
    
    if (!existingPosition) {
      position.entryShares = shares;
      position.entryUnderlyingAmount = amount;
      position.entryPricePerShare = vault.pricePerShare;
    }
    
    position.updatedAt = timestamp;
    context.VaultPosition.set(position);

    context.VaultPositionHistory.set({
      id: `${txHash}-${logIndex}`,
      position_id: position.id,
      action: "DEPOSIT",
      txHash,
      blockNumber,
      timestamp,
      shareAmount: shares,
      underlyingAmount: amount,
      underlyingAmountUSD: undefined,
      pricePerShare: vault.pricePerShare,
      createdAt: timestamp,
    });
  },
});

// =============================================================================
// YEARN VAULT - WITHDRAW
// =============================================================================

YearnVault.Withdraw.handlerWithLoader({
  loader: async ({ event, context }) => {
    const recipient = normalizeAddress(event.params.recipient);
    const vaultAddress = normalizeAddress(event.srcAddress);
    
    const [wallet, vault, position] = await Promise.all([
      context.Wallet.get(getWalletId(recipient)),
      context.Vault.get(vaultAddress),
      context.VaultPosition.get(getVaultPositionId(recipient, vaultAddress)),
    ]);
    
    return { wallet, vault, position };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const shares = event.params.shares;
    const amount = event.params.amount;
    const vaultAddress = normalizeAddress(event.srcAddress);
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const { wallet, vault, position } = loaderReturn;

    if (!position) return;

    // Update vault
    if (vault) {
      vault.totalAssets = safeSub(vault.totalAssets, amount);
      vault.totalShares = safeSub(vault.totalShares, shares);
      
      if (vault.totalShares && vault.totalShares > ZERO_BI && vault.totalAssets) {
        vault.pricePerShare = (vault.totalAssets * (10n ** 18n)) / vault.totalShares;
      }
      
      vault.updatedAt = timestamp;
      context.Vault.set(vault);
    }

    // Update position
    position.shareBalance = safeSub(position.shareBalance, shares);
    position.totalWithdrawn = safeAdd(position.totalWithdrawn, amount);
    position.totalSharesBurned = safeAdd(position.totalSharesBurned, shares);
    
    if (vault?.pricePerShare) {
      position.underlyingBalance = (position.shareBalance * vault.pricePerShare) / (10n ** 18n);
    }
    
    if (position.shareBalance === ZERO_BI) {
      position.status = "CLOSED";
      position.exitTimestamp = timestamp;
      position.exitTxHash = txHash;
      position.exitShares = shares;
      position.exitUnderlyingAmount = amount;
      
      if (wallet) {
        wallet.activeVaultPositions = Math.max(0, wallet.activeVaultPositions - 1);
        wallet.totalDefiPositions = Math.max(0, wallet.totalDefiPositions - 1);
        wallet.updatedAt = timestamp;
        context.Wallet.set(wallet);
      }
    }
    
    position.updatedAt = timestamp;
    context.VaultPosition.set(position);

    context.VaultPositionHistory.set({
      id: `${txHash}-${logIndex}`,
      position_id: position.id,
      action: "WITHDRAW",
      txHash,
      blockNumber,
      timestamp,
      shareAmount: shares,
      underlyingAmount: amount,
      underlyingAmountUSD: undefined,
      pricePerShare: vault?.pricePerShare,
      createdAt: timestamp,
    });
  },
});

// =============================================================================
// YEARN VAULT - STRATEGY REPORTED (for APY updates)
// =============================================================================

YearnVault.StrategyReported.handler(async ({ event, context }) => {
  const vaultAddress = normalizeAddress(event.srcAddress);
  const gain = event.params.gain;
  const loss = event.params.loss;
  const totalGain = event.params.totalGain;
  const totalLoss = event.params.totalLoss;
  const timestamp = BigInt(event.block.timestamp);

  const vault = await context.Vault.get(vaultAddress);
  
  if (vault) {
    // Update total assets based on gain/loss
    if (gain > ZERO_BI) {
      vault.totalAssets = safeAdd(vault.totalAssets, gain);
    }
    if (loss > ZERO_BI) {
      vault.totalAssets = safeSub(vault.totalAssets, loss);
    }
    
    // Recalculate price per share
    if (vault.totalShares && vault.totalShares > ZERO_BI && vault.totalAssets) {
      vault.pricePerShare = (vault.totalAssets * (10n ** 18n)) / vault.totalShares;
    }
    
    vault.updatedAt = timestamp;
    context.Vault.set(vault);
  }
});

