/**
 * MegaETH Wallet Indexer - Helper Utilities
 * Common utility functions for event processing
 */

import { SECONDS_PER_DAY, ZERO_ADDRESS, ZERO_BI } from "../constants";

// =============================================================================
// ADDRESS UTILITIES
// =============================================================================

/**
 * Normalize address to lowercase for consistent entity IDs
 */
export function normalizeAddress(address: string): string {
  return address.toLowerCase();
}

/**
 * Check if address is zero address (mint/burn)
 */
export function isZeroAddress(address: string): boolean {
  return normalizeAddress(address) === ZERO_ADDRESS;
}

/**
 * Check if this is a mint event (from zero address)
 */
export function isMint(from: string): boolean {
  return isZeroAddress(from);
}

/**
 * Check if this is a burn event (to zero address)
 */
export function isBurn(to: string): boolean {
  return isZeroAddress(to);
}

// =============================================================================
// ID GENERATORS
// =============================================================================

/**
 * Generate wallet entity ID
 */
export function getWalletId(address: string): string {
  return normalizeAddress(address);
}

/**
 * Generate transaction entity ID
 */
export function getTransactionId(txHash: string, logIndex: number): string {
  return `${txHash}-${logIndex}`;
}

/**
 * Generate token balance entity ID
 */
export function getTokenBalanceId(walletAddress: string, tokenAddress: string): string {
  return `${normalizeAddress(walletAddress)}-${normalizeAddress(tokenAddress)}`;
}

/**
 * Generate NFT entity ID
 */
export function getNFTId(collectionAddress: string, tokenId: bigint): string {
  return `${normalizeAddress(collectionAddress)}-${tokenId.toString()}`;
}

/**
 * Generate NFT balance entity ID
 */
export function getNFTBalanceId(
  walletAddress: string,
  collectionAddress: string,
  tokenId: bigint
): string {
  return `${normalizeAddress(walletAddress)}-${normalizeAddress(collectionAddress)}-${tokenId.toString()}`;
}

/**
 * Generate trade entity ID
 */
export function getTradeId(txHash: string, logIndex: number): string {
  return `${txHash}-${logIndex}`;
}

/**
 * Generate bridge transaction entity ID
 */
export function getBridgeTransactionId(txHash: string, logIndex: number): string {
  return `${txHash}-${logIndex}`;
}

// =============================================================================
// DATE/TIME UTILITIES
// =============================================================================

/**
 * Get date string from timestamp (YYYY-MM-DD)
 */
export function getDateString(timestamp: bigint): string {
  const date = new Date(Number(timestamp) * 1000);
  return date.toISOString().split("T")[0];
}

/**
 * Get start of day timestamp
 */
export function getStartOfDayTimestamp(timestamp: bigint): bigint {
  const ts = Number(timestamp);
  return BigInt(Math.floor(ts / SECONDS_PER_DAY) * SECONDS_PER_DAY);
}

/**
 * Get ISO week number and year
 */
export function getISOWeek(timestamp: bigint): { year: number; week: number } {
  const date = new Date(Number(timestamp) * 1000);
  
  // Get Thursday of this week (ISO weeks start Monday, week 1 contains Jan 4)
  const thursday = new Date(date);
  thursday.setDate(date.getDate() - ((date.getDay() + 6) % 7) + 3);
  
  // Get first Thursday of the year
  const firstThursday = new Date(thursday.getFullYear(), 0, 4);
  firstThursday.setDate(firstThursday.getDate() - ((firstThursday.getDay() + 6) % 7) + 3);
  
  // Calculate week number
  const weekNumber = Math.round((thursday.getTime() - firstThursday.getTime()) / (7 * 24 * 60 * 60 * 1000)) + 1;
  
  return {
    year: thursday.getFullYear(),
    week: weekNumber,
  };
}

/**
 * Get week start date string (Monday)
 */
export function getWeekStartString(timestamp: bigint): string {
  const date = new Date(Number(timestamp) * 1000);
  const day = date.getDay();
  const diff = date.getDate() - day + (day === 0 ? -6 : 1);
  const monday = new Date(date.setDate(diff));
  return monday.toISOString().split("T")[0];
}

/**
 * Get month and year from timestamp
 */
export function getMonthYear(timestamp: bigint): { year: number; month: number } {
  const date = new Date(Number(timestamp) * 1000);
  return {
    year: date.getFullYear(),
    month: date.getMonth() + 1, // 1-indexed
  };
}

/**
 * Get month start date string
 */
export function getMonthStartString(timestamp: bigint): string {
  const date = new Date(Number(timestamp) * 1000);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-01`;
}

// =============================================================================
// ACTIVITY ID GENERATORS
// =============================================================================

/**
 * Generate daily activity entity ID
 */
export function getDailyActivityId(walletAddress: string, timestamp: bigint): string {
  return `${normalizeAddress(walletAddress)}-${getDateString(timestamp)}`;
}

/**
 * Generate weekly activity entity ID
 */
export function getWeeklyActivityId(walletAddress: string, timestamp: bigint): string {
  const { year, week } = getISOWeek(timestamp);
  return `${normalizeAddress(walletAddress)}-${year}-${String(week).padStart(2, "0")}`;
}

/**
 * Generate monthly activity entity ID
 */
export function getMonthlyActivityId(walletAddress: string, timestamp: bigint): string {
  const { year, month } = getMonthYear(timestamp);
  return `${normalizeAddress(walletAddress)}-${year}-${String(month).padStart(2, "0")}`;
}

// =============================================================================
// BIGINT UTILITIES
// =============================================================================

/**
 * Safe bigint addition
 */
export function safeAdd(a: bigint | undefined | null, b: bigint): bigint {
  return (a ?? ZERO_BI) + b;
}

/**
 * Safe bigint subtraction (returns 0 if result would be negative)
 */
export function safeSub(a: bigint | undefined | null, b: bigint): bigint {
  const aVal = a ?? ZERO_BI;
  return aVal > b ? aVal - b : ZERO_BI;
}

/**
 * Safe integer increment
 */
export function safeIncrement(n: number | undefined | null): number {
  return (n ?? 0) + 1;
}

/**
 * Convert bigint to decimal string with decimals
 */
export function formatUnits(value: bigint, decimals: number): string {
  const divisor = 10n ** BigInt(decimals);
  const integerPart = value / divisor;
  const fractionalPart = value % divisor;
  
  if (fractionalPart === 0n) {
    return integerPart.toString();
  }
  
  const fractionalStr = fractionalPart.toString().padStart(decimals, "0").replace(/0+$/, "");
  return `${integerPart}.${fractionalStr}`;
}

/**
 * Calculate fee from gas used and gas price
 */
export function calculateFee(gasUsed: bigint, gasPrice: bigint): bigint {
  return gasUsed * gasPrice;
}

// =============================================================================
// VALIDATION UTILITIES
// =============================================================================

/**
 * Validate Ethereum address format
 */
export function isValidAddress(address: string): boolean {
  return /^0x[a-fA-F0-9]{40}$/.test(address);
}

/**
 * Validate transaction hash format
 */
export function isValidTxHash(hash: string): boolean {
  return /^0x[a-fA-F0-9]{64}$/.test(hash);
}

