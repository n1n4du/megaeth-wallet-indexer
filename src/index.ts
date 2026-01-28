/**
 * MegaETH Wallet Indexer
 * 
 * Main entry point - exports all handlers for Envio
 * 
 * This file re-exports all event handlers that will be used by Envio
 * to process blockchain events.
 */

// =============================================================================
// HANDLER EXPORTS
// =============================================================================

// ERC20 Token Transfer Handler
export * from "./handlers/ERC20Handler";

// ERC721 NFT Transfer Handler
export * from "./handlers/ERC721Handler";

// ERC1155 Multi-Token Transfer Handler
export * from "./handlers/ERC1155Handler";

// DEX Swap Handler (Uniswap V2/V3)
export * from "./handlers/DEXHandler";

// Bridge Event Handler
export * from "./handlers/BridgeHandler";

// =============================================================================
// DEFI POSITION HANDLERS
// =============================================================================

// Liquidity Position Handler (Uniswap V2/V3 LP)
export * from "./handlers/LiquidityHandler";

// Lending Position Handler (Aave, Compound)
export * from "./handlers/LendingHandler";

// Staking Position Handler (MasterChef, Liquid Staking)
export * from "./handlers/StakingHandler";

// Vault Position Handler (ERC4626, Yearn)
export * from "./handlers/VaultHandler";

// Perpetual/Derivatives Position Handler (GMX, Perp Protocol)
export * from "./handlers/PerpHandler";

// =============================================================================
// UTILITY EXPORTS (for external use if needed)
// =============================================================================

export * from "./constants";
export * from "./utils/helpers";
export * from "./utils/entityFactories";
export * from "./utils/activityAggregator";

