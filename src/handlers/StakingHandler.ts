/**
 * MegaETH Wallet Indexer - Staking Position Handler
 * Handles various staking protocols: MasterChef, single staking, liquid staking
 */

import {
  StakingPool as StakingPoolContract,
  SingleStakingPool,
  LiquidStaking,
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
  StakingPool,
  StakingPosition,
  StakingPositionHistory,
} from "../../generated/src/Types.gen";

// =============================================================================
// HELPER FUNCTIONS
// =============================================================================

function getStakingPoolId(poolAddress: string, pid?: bigint): string {
  if (pid !== undefined) {
    return `${normalizeAddress(poolAddress)}-${pid.toString()}`;
  }
  return normalizeAddress(poolAddress);
}

function getStakingPositionId(wallet: string, poolAddress: string, pid?: bigint): string {
  const poolId = getStakingPoolId(poolAddress, pid);
  return `${normalizeAddress(wallet)}-${poolId}`;
}

function createStakingPool(
  poolAddress: string,
  protocol: string,
  stakingType: "LIQUID_STAKING" | "LOCKED_STAKING" | "FLEXIBLE_STAKING" | "LP_STAKING" | "GAUGE" | "MASTERCHEF" | "OTHER",
  timestamp: bigint,
  pid?: bigint
): StakingPool {
  return {
    id: getStakingPoolId(poolAddress, pid),
    name: undefined,
    protocol,
    stakingType,
    stakingToken: "",
    stakingTokenSymbol: undefined,
    stakingTokenDecimals: undefined,
    rewardToken: undefined,
    rewardTokenSymbol: undefined,
    rewardTokenDecimals: undefined,
    receiptToken: undefined,
    receiptTokenSymbol: undefined,
    apy: undefined,
    exchangeRate: undefined,
    totalStaked: undefined,
    totalStakedUSD: undefined,
    totalStakers: 0,
    lockPeriod: undefined,
    cooldownPeriod: undefined,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function createStakingPosition(
  wallet: string,
  poolAddress: string,
  txHash: string,
  timestamp: bigint,
  pid?: bigint
): StakingPosition {
  return {
    id: getStakingPositionId(wallet, poolAddress, pid),
    wallet_id: getWalletId(wallet),
    pool_id: getStakingPoolId(poolAddress, pid),
    status: "ACTIVE",
    stakedBalance: ZERO_BI,
    stakedBalanceUSD: undefined,
    receiptTokenBalance: undefined,
    unclaimedRewards: undefined,
    unclaimedRewardsUSD: undefined,
    lockExpiry: undefined,
    cooldownStart: undefined,
    entryTimestamp: timestamp,
    entryTxHash: txHash,
    entryAmount: undefined,
    entryAmountUSD: undefined,
    totalStaked: ZERO_BI,
    totalUnstaked: ZERO_BI,
    totalRewardsClaimed: ZERO_BI,
    totalRewardsClaimedUSD: undefined,
    stakingRewardsUSD: undefined,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

// =============================================================================
// MASTERCHEF STYLE - DEPOSIT
// =============================================================================

StakingPoolContract.Deposit.handlerWithLoader({
  loader: async ({ event, context }) => {
    const user = normalizeAddress(event.params.user);
    const pid = event.params.pid;
    const poolAddress = normalizeAddress(event.srcAddress);
    
    const [wallet, pool, position] = await Promise.all([
      context.Wallet.get(getWalletId(user)),
      context.StakingPool.get(getStakingPoolId(poolAddress, pid)),
      context.StakingPosition.get(getStakingPositionId(user, poolAddress, pid)),
    ]);
    
    return { wallet, pool, position };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const user = normalizeAddress(event.params.user);
    const pid = event.params.pid;
    const amount = event.params.amount;
    const poolAddress = normalizeAddress(event.srcAddress);
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const { wallet: existingWallet, pool: existingPool, position: existingPosition } = loaderReturn;

    // Skip zero deposits (often used for harvesting)
    if (amount === ZERO_BI) return;

    // =========================================================================
    // UPDATE/CREATE POOL
    // =========================================================================
    let pool = existingPool || createStakingPool(poolAddress, "MasterChef", "MASTERCHEF", timestamp, pid);
    pool.totalStaked = safeAdd(pool.totalStaked, amount);
    
    if (!existingPosition) {
      pool.totalStakers = safeIncrement(pool.totalStakers);
    }
    
    pool.updatedAt = timestamp;
    context.StakingPool.set(pool);

    // =========================================================================
    // UPDATE/CREATE WALLET
    // =========================================================================
    let wallet = existingWallet || createWallet(user, timestamp);
    
    if (!existingPosition) {
      wallet.activeStakingPositions = safeIncrement(wallet.activeStakingPositions);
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
    let position = existingPosition || createStakingPosition(user, poolAddress, txHash, timestamp, pid);
    
    position.status = "ACTIVE";
    position.stakedBalance = safeAdd(position.stakedBalance, amount);
    position.totalStaked = safeAdd(position.totalStaked, amount);
    
    if (!existingPosition) {
      position.entryAmount = amount;
    }
    
    position.updatedAt = timestamp;
    context.StakingPosition.set(position);

    // =========================================================================
    // CREATE HISTORY
    // =========================================================================
    context.StakingPositionHistory.set({
      id: `${txHash}-${logIndex}`,
      position_id: position.id,
      action: "STAKE",
      txHash,
      blockNumber,
      timestamp,
      amount,
      amountUSD: undefined,
      rewardAmount: undefined,
      rewardAmountUSD: undefined,
      createdAt: timestamp,
    });
  },
});

// =============================================================================
// MASTERCHEF STYLE - WITHDRAW
// =============================================================================

StakingPoolContract.Withdraw.handlerWithLoader({
  loader: async ({ event, context }) => {
    const user = normalizeAddress(event.params.user);
    const pid = event.params.pid;
    const poolAddress = normalizeAddress(event.srcAddress);
    
    const [wallet, pool, position] = await Promise.all([
      context.Wallet.get(getWalletId(user)),
      context.StakingPool.get(getStakingPoolId(poolAddress, pid)),
      context.StakingPosition.get(getStakingPositionId(user, poolAddress, pid)),
    ]);
    
    return { wallet, pool, position };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const user = normalizeAddress(event.params.user);
    const pid = event.params.pid;
    const amount = event.params.amount;
    const poolAddress = normalizeAddress(event.srcAddress);
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const { wallet, pool, position } = loaderReturn;

    if (!position) return;
    if (amount === ZERO_BI) return;

    // Update pool
    if (pool) {
      pool.totalStaked = safeSub(pool.totalStaked, amount);
      pool.updatedAt = timestamp;
      context.StakingPool.set(pool);
    }

    // Update position
    position.stakedBalance = safeSub(position.stakedBalance, amount);
    position.totalUnstaked = safeAdd(position.totalUnstaked, amount);
    
    // Check if fully unstaked
    if (position.stakedBalance === ZERO_BI) {
      position.status = "CLOSED";
      
      if (wallet) {
        wallet.activeStakingPositions = Math.max(0, wallet.activeStakingPositions - 1);
        wallet.totalDefiPositions = Math.max(0, wallet.totalDefiPositions - 1);
        wallet.updatedAt = timestamp;
        context.Wallet.set(wallet);
      }
      
      if (pool) {
        pool.totalStakers = Math.max(0, pool.totalStakers - 1);
        context.StakingPool.set(pool);
      }
    }
    
    position.updatedAt = timestamp;
    context.StakingPosition.set(position);

    context.StakingPositionHistory.set({
      id: `${txHash}-${logIndex}`,
      position_id: position.id,
      action: "UNSTAKE",
      txHash,
      blockNumber,
      timestamp,
      amount,
      amountUSD: undefined,
      rewardAmount: undefined,
      rewardAmountUSD: undefined,
      createdAt: timestamp,
    });
  },
});

// =============================================================================
// MASTERCHEF STYLE - EMERGENCY WITHDRAW
// =============================================================================

StakingPoolContract.EmergencyWithdraw.handlerWithLoader({
  loader: async ({ event, context }) => {
    const user = normalizeAddress(event.params.user);
    const pid = event.params.pid;
    const poolAddress = normalizeAddress(event.srcAddress);
    
    const [wallet, pool, position] = await Promise.all([
      context.Wallet.get(getWalletId(user)),
      context.StakingPool.get(getStakingPoolId(poolAddress, pid)),
      context.StakingPosition.get(getStakingPositionId(user, poolAddress, pid)),
    ]);
    
    return { wallet, pool, position };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const amount = event.params.amount;
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const { wallet, pool, position } = loaderReturn;

    if (!position) return;

    // Emergency withdraw closes entire position
    const fullAmount = position.stakedBalance;
    
    if (pool) {
      pool.totalStaked = safeSub(pool.totalStaked, fullAmount);
      pool.totalStakers = Math.max(0, pool.totalStakers - 1);
      pool.updatedAt = timestamp;
      context.StakingPool.set(pool);
    }

    position.stakedBalance = ZERO_BI;
    position.totalUnstaked = safeAdd(position.totalUnstaked, fullAmount);
    position.status = "CLOSED";
    position.updatedAt = timestamp;
    context.StakingPosition.set(position);

    if (wallet) {
      wallet.activeStakingPositions = Math.max(0, wallet.activeStakingPositions - 1);
      wallet.totalDefiPositions = Math.max(0, wallet.totalDefiPositions - 1);
      wallet.updatedAt = timestamp;
      context.Wallet.set(wallet);
    }

    context.StakingPositionHistory.set({
      id: `${txHash}-${logIndex}`,
      position_id: position.id,
      action: "UNSTAKE",
      txHash,
      blockNumber,
      timestamp,
      amount: fullAmount,
      amountUSD: undefined,
      rewardAmount: undefined,
      rewardAmountUSD: undefined,
      createdAt: timestamp,
    });
  },
});

// =============================================================================
// SINGLE STAKING POOL - STAKED
// =============================================================================

SingleStakingPool.Staked.handlerWithLoader({
  loader: async ({ event, context }) => {
    const user = normalizeAddress(event.params.user);
    const poolAddress = normalizeAddress(event.srcAddress);
    
    const [wallet, pool, position] = await Promise.all([
      context.Wallet.get(getWalletId(user)),
      context.StakingPool.get(getStakingPoolId(poolAddress)),
      context.StakingPosition.get(getStakingPositionId(user, poolAddress)),
    ]);
    
    return { wallet, pool, position };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const user = normalizeAddress(event.params.user);
    const amount = event.params.amount;
    const poolAddress = normalizeAddress(event.srcAddress);
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const { wallet: existingWallet, pool: existingPool, position: existingPosition } = loaderReturn;

    // Pool
    let pool = existingPool || createStakingPool(poolAddress, "Generic", "FLEXIBLE_STAKING", timestamp);
    pool.totalStaked = safeAdd(pool.totalStaked, amount);
    if (!existingPosition) {
      pool.totalStakers = safeIncrement(pool.totalStakers);
    }
    pool.updatedAt = timestamp;
    context.StakingPool.set(pool);

    // Wallet
    let wallet = existingWallet || createWallet(user, timestamp);
    if (!existingPosition) {
      wallet.activeStakingPositions = safeIncrement(wallet.activeStakingPositions);
      wallet.totalDefiPositions = safeIncrement(wallet.totalDefiPositions);
    }
    wallet.lastActivityTimestamp = timestamp;
    wallet.updatedAt = timestamp;
    context.Wallet.set(wallet);

    // Position
    let position = existingPosition || createStakingPosition(user, poolAddress, txHash, timestamp);
    position.status = "ACTIVE";
    position.stakedBalance = safeAdd(position.stakedBalance, amount);
    position.totalStaked = safeAdd(position.totalStaked, amount);
    if (!existingPosition) {
      position.entryAmount = amount;
    }
    position.updatedAt = timestamp;
    context.StakingPosition.set(position);

    context.StakingPositionHistory.set({
      id: `${txHash}-${logIndex}`,
      position_id: position.id,
      action: "STAKE",
      txHash,
      blockNumber,
      timestamp,
      amount,
      amountUSD: undefined,
      rewardAmount: undefined,
      rewardAmountUSD: undefined,
      createdAt: timestamp,
    });
  },
});

// =============================================================================
// SINGLE STAKING POOL - WITHDRAWN
// =============================================================================

SingleStakingPool.Withdrawn.handlerWithLoader({
  loader: async ({ event, context }) => {
    const user = normalizeAddress(event.params.user);
    const poolAddress = normalizeAddress(event.srcAddress);
    
    const [wallet, pool, position] = await Promise.all([
      context.Wallet.get(getWalletId(user)),
      context.StakingPool.get(getStakingPoolId(poolAddress)),
      context.StakingPosition.get(getStakingPositionId(user, poolAddress)),
    ]);
    
    return { wallet, pool, position };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const amount = event.params.amount;
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const { wallet, pool, position } = loaderReturn;

    if (!position) return;

    if (pool) {
      pool.totalStaked = safeSub(pool.totalStaked, amount);
      pool.updatedAt = timestamp;
      context.StakingPool.set(pool);
    }

    position.stakedBalance = safeSub(position.stakedBalance, amount);
    position.totalUnstaked = safeAdd(position.totalUnstaked, amount);
    
    if (position.stakedBalance === ZERO_BI) {
      position.status = "CLOSED";
      if (wallet) {
        wallet.activeStakingPositions = Math.max(0, wallet.activeStakingPositions - 1);
        wallet.totalDefiPositions = Math.max(0, wallet.totalDefiPositions - 1);
        wallet.updatedAt = timestamp;
        context.Wallet.set(wallet);
      }
      if (pool) {
        pool.totalStakers = Math.max(0, pool.totalStakers - 1);
        context.StakingPool.set(pool);
      }
    }
    
    position.updatedAt = timestamp;
    context.StakingPosition.set(position);

    context.StakingPositionHistory.set({
      id: `${txHash}-${logIndex}`,
      position_id: position.id,
      action: "UNSTAKE",
      txHash,
      blockNumber,
      timestamp,
      amount,
      amountUSD: undefined,
      rewardAmount: undefined,
      rewardAmountUSD: undefined,
      createdAt: timestamp,
    });
  },
});

// =============================================================================
// SINGLE STAKING POOL - REWARD PAID
// =============================================================================

SingleStakingPool.RewardPaid.handlerWithLoader({
  loader: async ({ event, context }) => {
    const user = normalizeAddress(event.params.user);
    const poolAddress = normalizeAddress(event.srcAddress);
    
    const position = await context.StakingPosition.get(getStakingPositionId(user, poolAddress));
    return { position };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const reward = event.params.reward;
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const { position } = loaderReturn;

    if (!position) return;

    position.totalRewardsClaimed = safeAdd(position.totalRewardsClaimed, reward);
    position.unclaimedRewards = ZERO_BI; // Reset unclaimed after claim
    position.updatedAt = timestamp;
    context.StakingPosition.set(position);

    context.StakingPositionHistory.set({
      id: `${txHash}-${logIndex}`,
      position_id: position.id,
      action: "CLAIM_REWARDS",
      txHash,
      blockNumber,
      timestamp,
      amount: ZERO_BI,
      amountUSD: undefined,
      rewardAmount: reward,
      rewardAmountUSD: undefined,
      createdAt: timestamp,
    });
  },
});

// =============================================================================
// LIQUID STAKING - SUBMITTED (Lido style)
// =============================================================================

LiquidStaking.Submitted.handlerWithLoader({
  loader: async ({ event, context }) => {
    const sender = normalizeAddress(event.params.sender);
    const poolAddress = normalizeAddress(event.srcAddress);
    
    const [wallet, pool, position] = await Promise.all([
      context.Wallet.get(getWalletId(sender)),
      context.StakingPool.get(getStakingPoolId(poolAddress)),
      context.StakingPosition.get(getStakingPositionId(sender, poolAddress)),
    ]);
    
    return { wallet, pool, position };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const sender = normalizeAddress(event.params.sender);
    const amount = event.params.amount;
    const poolAddress = normalizeAddress(event.srcAddress);
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const { wallet: existingWallet, pool: existingPool, position: existingPosition } = loaderReturn;

    // Pool
    let pool = existingPool || createStakingPool(poolAddress, "LiquidStaking", "LIQUID_STAKING", timestamp);
    pool.totalStaked = safeAdd(pool.totalStaked, amount);
    if (!existingPosition) {
      pool.totalStakers = safeIncrement(pool.totalStakers);
    }
    pool.updatedAt = timestamp;
    context.StakingPool.set(pool);

    // Wallet
    let wallet = existingWallet || createWallet(sender, timestamp);
    if (!existingPosition) {
      wallet.activeStakingPositions = safeIncrement(wallet.activeStakingPositions);
      wallet.totalDefiPositions = safeIncrement(wallet.totalDefiPositions);
    }
    wallet.lastActivityTimestamp = timestamp;
    wallet.updatedAt = timestamp;
    context.Wallet.set(wallet);

    // Position
    let position = existingPosition || createStakingPosition(sender, poolAddress, txHash, timestamp);
    position.status = "ACTIVE";
    position.stakedBalance = safeAdd(position.stakedBalance, amount);
    position.totalStaked = safeAdd(position.totalStaked, amount);
    // For liquid staking, the receipt token balance would be tracked via ERC20 transfer events
    if (!existingPosition) {
      position.entryAmount = amount;
    }
    position.updatedAt = timestamp;
    context.StakingPosition.set(position);

    context.StakingPositionHistory.set({
      id: `${txHash}-${logIndex}`,
      position_id: position.id,
      action: "STAKE",
      txHash,
      blockNumber,
      timestamp,
      amount,
      amountUSD: undefined,
      rewardAmount: undefined,
      rewardAmountUSD: undefined,
      createdAt: timestamp,
    });
  },
});

// =============================================================================
// LIQUID STAKING - TRANSFER (stETH/receipt token)
// This tracks receipt token transfers for liquid staking positions
// =============================================================================

LiquidStaking.Transfer.handlerWithLoader({
  loader: async ({ event, context }) => {
    const from = normalizeAddress(event.params.from);
    const to = normalizeAddress(event.params.to);
    const poolAddress = normalizeAddress(event.srcAddress);
    
    const [fromPosition, toPosition, toWallet] = await Promise.all([
      !isZeroAddress(from) ? context.StakingPosition.get(getStakingPositionId(from, poolAddress)) : null,
      !isZeroAddress(to) ? context.StakingPosition.get(getStakingPositionId(to, poolAddress)) : null,
      !isZeroAddress(to) ? context.Wallet.get(getWalletId(to)) : null,
    ]);
    
    return { fromPosition, toPosition, toWallet };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const from = normalizeAddress(event.params.from);
    const to = normalizeAddress(event.params.to);
    const value = event.params.value;
    const poolAddress = normalizeAddress(event.srcAddress);
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;

    const { fromPosition, toPosition: existingToPosition, toWallet: existingToWallet } = loaderReturn;

    // Update sender's receipt token balance
    if (fromPosition && !isZeroAddress(from)) {
      fromPosition.receiptTokenBalance = safeSub(fromPosition.receiptTokenBalance, value);
      fromPosition.updatedAt = timestamp;
      context.StakingPosition.set(fromPosition);
    }

    // Update receiver's receipt token balance
    if (!isZeroAddress(to)) {
      let toPosition = existingToPosition || createStakingPosition(to, poolAddress, txHash, timestamp);
      toPosition.receiptTokenBalance = safeAdd(toPosition.receiptTokenBalance, value);
      toPosition.status = "ACTIVE";
      toPosition.updatedAt = timestamp;
      context.StakingPosition.set(toPosition);

      // Create wallet if needed
      if (!existingToPosition && !existingToWallet) {
        let toWallet = createWallet(to, timestamp);
        toWallet.activeStakingPositions = 1;
        toWallet.totalDefiPositions = 1;
        toWallet.lastActivityTimestamp = timestamp;
        
        if (!toWallet.firstTransactionHash) {
          toWallet.firstTransactionHash = txHash;
          toWallet.firstTransactionTimestamp = timestamp;
          toWallet.firstTransactionBlock = blockNumber;
        }
        
        context.Wallet.set(toWallet);
      }
    }
  },
});

