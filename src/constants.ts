/**
 * MegaETH Wallet Indexer - Constants
 * Production configuration and contract addresses
 */

// =============================================================================
// CHAIN CONFIGURATION
// =============================================================================

export const MEGAETH_CHAIN_ID = 6342; // Verify correct chain ID

// Zero address for minting/burning detection
export const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

// =============================================================================
// TOKEN ADDRESSES (Update with actual MegaETH addresses)
// =============================================================================

// USDM Stablecoin - UPDATE WITH ACTUAL ADDRESS
export const USDM_ADDRESS = "0x0000000000000000000000000000000000000000"; // TODO: Set actual USDM address

// Wrapped ETH
export const WETH_ADDRESS = "0x0000000000000000000000000000000000000000"; // TODO: Set actual WETH address

// Known stablecoins for USD value calculations
export const STABLECOINS: Set<string> = new Set([
  USDM_ADDRESS.toLowerCase(),
  // Add other stablecoins as needed
]);

// =============================================================================
// DEX ADDRESSES
// =============================================================================

// Known DEX factory addresses for trade identification
export const DEX_FACTORIES: Record<string, string> = {
  // "0xfactory...": "MegaSwap",
  // Add known DEX addresses
};

// Known DEX router addresses
export const DEX_ROUTERS: Set<string> = new Set([
  // Add known DEX router addresses
]);

// =============================================================================
// BRIDGE ADDRESSES
// =============================================================================

// L2 Bridge contract
export const L2_BRIDGE_ADDRESS = "0x0000000000000000000000000000000000000000"; // TODO: Set actual bridge address

// ETH Bridge contract
export const ETH_BRIDGE_ADDRESS = "0x0000000000000000000000000000000000000000"; // TODO: Set actual ETH bridge address

// =============================================================================
// TOKEN METADATA DEFAULTS
// =============================================================================

export const DEFAULT_TOKEN_DECIMALS = 18;

// Known token metadata (for faster lookups without RPC calls)
export const KNOWN_TOKENS: Record<string, { name: string; symbol: string; decimals: number }> = {
  [USDM_ADDRESS.toLowerCase()]: { name: "USDM", symbol: "USDM", decimals: 18 },
  [WETH_ADDRESS.toLowerCase()]: { name: "Wrapped Ether", symbol: "WETH", decimals: 18 },
};

// =============================================================================
// INDEXER CONFIGURATION
// =============================================================================

// Batch sizes for processing
export const BATCH_SIZE = 100;

// Retry configuration
export const MAX_RETRIES = 3;
export const RETRY_DELAY_MS = 1000;

// Cache TTLs (in seconds) - for external price data
export const PRICE_CACHE_TTL = 300; // 5 minutes
export const METADATA_CACHE_TTL = 86400; // 24 hours

// =============================================================================
// TIME CONSTANTS
// =============================================================================

export const SECONDS_PER_DAY = 86400;
export const SECONDS_PER_WEEK = 604800;
export const SECONDS_PER_HOUR = 3600;

// =============================================================================
// BIGINT HELPERS
// =============================================================================

export const ZERO_BI = 0n;
export const ONE_BI = 1n;
export const DECIMALS_18 = 10n ** 18n;
export const DECIMALS_6 = 10n ** 6n;

