/**
 * MegaETH Wallet Indexer - Activity Aggregator
 * Utility functions for updating weekly and monthly aggregations
 * 
 * Note: Daily aggregations are updated inline in handlers.
 * Weekly and monthly can be aggregated via batch jobs or inline depending on performance needs.
 */

import { ZERO_BI } from "../constants";
import {
  getWeeklyActivityId,
  getMonthlyActivityId,
  getWeeklyActivityId as getWeeklyUSDMActivityId,
  getMonthlyActivityId as getMonthlyUSDMActivityId,
  safeAdd,
  safeIncrement,
  getISOWeek,
  getMonthYear,
  getWeekStartString,
  getMonthStartString,
  getWalletId,
} from "./helpers";

import type {
  WeeklyActivity,
  MonthlyActivity,
  WeeklyUSDMActivity,
  MonthlyUSDMActivity,
} from "../../generated/src/Types.gen";

// =============================================================================
// ACTIVITY UPDATE TYPES
// =============================================================================

export interface ActivityUpdate {
  transactionCount?: number;
  transactionsIn?: number;
  transactionsOut?: number;
  volumeETH?: string;
  volumeUSD?: string;
  gasUsed?: bigint;
  feesSpent?: bigint;
  tradeCount?: number;
  tradeVolumeUSD?: string;
}

export interface USDMActivityUpdate {
  transactionCount?: number;
  transfersIn?: number;
  transfersOut?: number;
  amountIn?: bigint;
  amountOut?: bigint;
  volumeUSDM?: string;
}

// =============================================================================
// WEEKLY ACTIVITY
// =============================================================================

export function createEmptyWeeklyActivity(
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

export function updateWeeklyActivity(
  existing: WeeklyActivity | null,
  walletAddress: string,
  timestamp: bigint,
  update: ActivityUpdate
): WeeklyActivity {
  const activity = existing || createEmptyWeeklyActivity(walletAddress, timestamp);

  if (update.transactionCount !== undefined) {
    activity.transactionCount += update.transactionCount;
  }
  if (update.transactionsIn !== undefined) {
    activity.transactionsIn += update.transactionsIn;
  }
  if (update.transactionsOut !== undefined) {
    activity.transactionsOut += update.transactionsOut;
  }
  if (update.gasUsed !== undefined) {
    activity.gasUsed = safeAdd(activity.gasUsed, update.gasUsed);
  }
  if (update.feesSpent !== undefined) {
    activity.feesSpent = safeAdd(activity.feesSpent, update.feesSpent);
  }
  if (update.tradeCount !== undefined) {
    activity.tradeCount += update.tradeCount;
  }

  activity.updatedAt = timestamp;
  return activity;
}

// =============================================================================
// MONTHLY ACTIVITY
// =============================================================================

export function createEmptyMonthlyActivity(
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

export function updateMonthlyActivity(
  existing: MonthlyActivity | null,
  walletAddress: string,
  timestamp: bigint,
  update: ActivityUpdate
): MonthlyActivity {
  const activity = existing || createEmptyMonthlyActivity(walletAddress, timestamp);

  if (update.transactionCount !== undefined) {
    activity.transactionCount += update.transactionCount;
  }
  if (update.transactionsIn !== undefined) {
    activity.transactionsIn += update.transactionsIn;
  }
  if (update.transactionsOut !== undefined) {
    activity.transactionsOut += update.transactionsOut;
  }
  if (update.gasUsed !== undefined) {
    activity.gasUsed = safeAdd(activity.gasUsed, update.gasUsed);
  }
  if (update.feesSpent !== undefined) {
    activity.feesSpent = safeAdd(activity.feesSpent, update.feesSpent);
  }
  if (update.tradeCount !== undefined) {
    activity.tradeCount += update.tradeCount;
  }

  activity.updatedAt = timestamp;
  return activity;
}

// =============================================================================
// WEEKLY USDM ACTIVITY
// =============================================================================

export function createEmptyWeeklyUSDMActivity(
  walletAddress: string,
  timestamp: bigint
): WeeklyUSDMActivity {
  const { year, week } = getISOWeek(timestamp);
  return {
    id: getWeeklyUSDMActivityId(walletAddress, timestamp),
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

export function updateWeeklyUSDMActivity(
  existing: WeeklyUSDMActivity | null,
  walletAddress: string,
  timestamp: bigint,
  update: USDMActivityUpdate
): WeeklyUSDMActivity {
  const activity = existing || createEmptyWeeklyUSDMActivity(walletAddress, timestamp);

  if (update.transactionCount !== undefined) {
    activity.transactionCount += update.transactionCount;
  }
  if (update.transfersIn !== undefined) {
    activity.transfersIn += update.transfersIn;
  }
  if (update.transfersOut !== undefined) {
    activity.transfersOut += update.transfersOut;
  }
  if (update.amountIn !== undefined) {
    activity.amountIn = safeAdd(activity.amountIn, update.amountIn);
  }
  if (update.amountOut !== undefined) {
    activity.amountOut = safeAdd(activity.amountOut, update.amountOut);
  }

  activity.updatedAt = timestamp;
  return activity;
}

// =============================================================================
// MONTHLY USDM ACTIVITY
// =============================================================================

export function createEmptyMonthlyUSDMActivity(
  walletAddress: string,
  timestamp: bigint
): MonthlyUSDMActivity {
  const { year, month } = getMonthYear(timestamp);
  return {
    id: getMonthlyUSDMActivityId(walletAddress, timestamp),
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

export function updateMonthlyUSDMActivity(
  existing: MonthlyUSDMActivity | null,
  walletAddress: string,
  timestamp: bigint,
  update: USDMActivityUpdate
): MonthlyUSDMActivity {
  const activity = existing || createEmptyMonthlyUSDMActivity(walletAddress, timestamp);

  if (update.transactionCount !== undefined) {
    activity.transactionCount += update.transactionCount;
  }
  if (update.transfersIn !== undefined) {
    activity.transfersIn += update.transfersIn;
  }
  if (update.transfersOut !== undefined) {
    activity.transfersOut += update.transfersOut;
  }
  if (update.amountIn !== undefined) {
    activity.amountIn = safeAdd(activity.amountIn, update.amountIn);
  }
  if (update.amountOut !== undefined) {
    activity.amountOut = safeAdd(activity.amountOut, update.amountOut);
  }

  activity.updatedAt = timestamp;
  return activity;
}

