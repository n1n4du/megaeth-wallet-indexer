/**
 * MegaETH Wallet Indexer - Lending Position Handler
 * Handles Aave V3, Compound V3 style lending/borrowing events
 */

import {
  AaveV3Pool,
  CompoundV3Comet,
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
  LendingProtocol,
  LendingMarket,
  LendingPosition,
  LendingPositionHistory,
} from "../../generated/src/Types.gen";

// =============================================================================
// HELPER FUNCTIONS
// =============================================================================

const AAVE_V3_PROTOCOL_ID = "aave-v3-megaeth";
const COMPOUND_V3_PROTOCOL_ID = "compound-v3-megaeth";

function getLendingPositionId(wallet: string, market: string): string {
  return `${normalizeAddress(wallet)}-${normalizeAddress(market)}`;
}

function createLendingProtocol(
  id: string,
  name: string,
  poolAddress: string,
  timestamp: bigint
): LendingProtocol {
  return {
    id,
    name,
    version: undefined,
    poolAddress,
    comptrollerAddress: undefined,
    totalSupplyUSD: undefined,
    totalBorrowUSD: undefined,
    totalPositions: 0,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function createLendingMarket(
  marketAddress: string,
  protocolId: string,
  underlyingToken: string,
  timestamp: bigint
): LendingMarket {
  return {
    id: normalizeAddress(marketAddress),
    protocol_id: protocolId,
    underlyingToken: normalizeAddress(underlyingToken),
    underlyingSymbol: undefined,
    underlyingDecimals: undefined,
    marketToken: normalizeAddress(marketAddress),
    marketSymbol: undefined,
    supplyAPY: undefined,
    borrowAPY: undefined,
    totalSupply: undefined,
    totalBorrow: undefined,
    totalSupplyUSD: undefined,
    totalBorrowUSD: undefined,
    utilizationRate: undefined,
    collateralFactor: undefined,
    liquidationThreshold: undefined,
    liquidationPenalty: undefined,
    isCollateralEnabled: true,
    isBorrowEnabled: true,
    priceUSD: undefined,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function createLendingPosition(
  wallet: string,
  protocolId: string,
  marketAddress: string,
  timestamp: bigint
): LendingPosition {
  return {
    id: getLendingPositionId(wallet, marketAddress),
    wallet_id: getWalletId(wallet),
    protocol_id: protocolId,
    market_id: normalizeAddress(marketAddress),
    status: "ACTIVE",
    supplyBalance: ZERO_BI,
    supplyBalanceUSD: undefined,
    supplyShares: undefined,
    borrowBalance: ZERO_BI,
    borrowBalanceUSD: undefined,
    borrowShares: undefined,
    interestRateMode: undefined,
    isCollateral: false,
    unclaimedRewards: undefined,
    unclaimedRewardsUSD: undefined,
    entryTimestamp: timestamp,
    firstSupplyTxHash: undefined,
    firstBorrowTxHash: undefined,
    totalSupplied: ZERO_BI,
    totalWithdrawn: ZERO_BI,
    totalBorrowed: ZERO_BI,
    totalRepaid: ZERO_BI,
    interestEarned: undefined,
    interestEarnedUSD: undefined,
    interestPaid: undefined,
    interestPaidUSD: undefined,
    liquidationCount: 0,
    totalLiquidatedCollateral: undefined,
    totalLiquidatedDebt: undefined,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

// =============================================================================
// AAVE V3 SUPPLY
// =============================================================================

AaveV3Pool.Supply.handlerWithLoader({
  loader: async ({ event, context }) => {
    const user = normalizeAddress(event.params.onBehalfOf);
    const reserve = normalizeAddress(event.params.reserve);
    
    const [wallet, protocol, market, position] = await Promise.all([
      context.Wallet.get(getWalletId(user)),
      context.LendingProtocol.get(AAVE_V3_PROTOCOL_ID),
      context.LendingMarket.get(reserve),
      context.LendingPosition.get(getLendingPositionId(user, reserve)),
    ]);
    
    return { wallet, protocol, market, position };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const user = normalizeAddress(event.params.onBehalfOf);
    const reserve = normalizeAddress(event.params.reserve);
    const amount = event.params.amount;
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const { 
      wallet: existingWallet, 
      protocol: existingProtocol,
      market: existingMarket, 
      position: existingPosition 
    } = loaderReturn;

    // =========================================================================
    // CREATE/UPDATE PROTOCOL
    // =========================================================================
    let protocol = existingProtocol || createLendingProtocol(
      AAVE_V3_PROTOCOL_ID,
      "Aave V3",
      event.srcAddress,
      timestamp
    );
    
    if (!existingPosition) {
      protocol.totalPositions = safeIncrement(protocol.totalPositions);
    }
    protocol.updatedAt = timestamp;
    context.LendingProtocol.set(protocol);

    // =========================================================================
    // CREATE/UPDATE MARKET
    // =========================================================================
    let market = existingMarket || createLendingMarket(reserve, AAVE_V3_PROTOCOL_ID, reserve, timestamp);
    market.totalSupply = safeAdd(market.totalSupply, amount);
    market.updatedAt = timestamp;
    context.LendingMarket.set(market);

    // =========================================================================
    // CREATE/UPDATE WALLET
    // =========================================================================
    let wallet = existingWallet || createWallet(user, timestamp);
    
    if (!existingPosition) {
      wallet.activeLendingPositions = safeIncrement(wallet.activeLendingPositions);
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
    // CREATE/UPDATE POSITION
    // =========================================================================
    let position = existingPosition || createLendingPosition(user, AAVE_V3_PROTOCOL_ID, reserve, timestamp);
    
    position.status = "ACTIVE";
    position.supplyBalance = safeAdd(position.supplyBalance, amount);
    position.totalSupplied = safeAdd(position.totalSupplied, amount);
    
    if (!position.firstSupplyTxHash) {
      position.firstSupplyTxHash = txHash;
    }
    
    position.updatedAt = timestamp;
    context.LendingPosition.set(position);

    // =========================================================================
    // CREATE HISTORY
    // =========================================================================
    context.LendingPositionHistory.set({
      id: `${txHash}-${logIndex}`,
      position_id: position.id,
      action: "SUPPLY",
      txHash,
      blockNumber,
      timestamp,
      amount,
      amountUSD: undefined,
      supplyBalanceAfter: position.supplyBalance,
      borrowBalanceAfter: position.borrowBalance,
      createdAt: timestamp,
    });
  },
});

// =============================================================================
// AAVE V3 WITHDRAW
// =============================================================================

AaveV3Pool.Withdraw.handlerWithLoader({
  loader: async ({ event, context }) => {
    const user = normalizeAddress(event.params.user);
    const reserve = normalizeAddress(event.params.reserve);
    
    const [wallet, position] = await Promise.all([
      context.Wallet.get(getWalletId(user)),
      context.LendingPosition.get(getLendingPositionId(user, reserve)),
    ]);
    
    return { wallet, position };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const user = normalizeAddress(event.params.user);
    const reserve = normalizeAddress(event.params.reserve);
    const amount = event.params.amount;
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const { wallet, position } = loaderReturn;

    if (!position) return;

    position.supplyBalance = safeSub(position.supplyBalance, amount);
    position.totalWithdrawn = safeAdd(position.totalWithdrawn, amount);
    
    // Check if position is closed
    if (position.supplyBalance === ZERO_BI && position.borrowBalance === ZERO_BI) {
      position.status = "CLOSED";
      
      if (wallet) {
        wallet.activeLendingPositions = Math.max(0, wallet.activeLendingPositions - 1);
        wallet.totalDefiPositions = Math.max(0, wallet.totalDefiPositions - 1);
        wallet.updatedAt = timestamp;
        context.Wallet.set(wallet);
      }
    }
    
    position.updatedAt = timestamp;
    context.LendingPosition.set(position);

    context.LendingPositionHistory.set({
      id: `${txHash}-${logIndex}`,
      position_id: position.id,
      action: "WITHDRAW",
      txHash,
      blockNumber,
      timestamp,
      amount,
      amountUSD: undefined,
      supplyBalanceAfter: position.supplyBalance,
      borrowBalanceAfter: position.borrowBalance,
      createdAt: timestamp,
    });
  },
});

// =============================================================================
// AAVE V3 BORROW
// =============================================================================

AaveV3Pool.Borrow.handlerWithLoader({
  loader: async ({ event, context }) => {
    const user = normalizeAddress(event.params.onBehalfOf);
    const reserve = normalizeAddress(event.params.reserve);
    
    const [wallet, market, position] = await Promise.all([
      context.Wallet.get(getWalletId(user)),
      context.LendingMarket.get(reserve),
      context.LendingPosition.get(getLendingPositionId(user, reserve)),
    ]);
    
    return { wallet, market, position };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const user = normalizeAddress(event.params.onBehalfOf);
    const reserve = normalizeAddress(event.params.reserve);
    const amount = event.params.amount;
    const interestRateMode = event.params.interestRateMode;
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const { wallet: existingWallet, market, position: existingPosition } = loaderReturn;

    // Update market
    if (market) {
      market.totalBorrow = safeAdd(market.totalBorrow, amount);
      market.updatedAt = timestamp;
      context.LendingMarket.set(market);
    }

    // Update wallet
    let wallet = existingWallet || createWallet(user, timestamp);
    
    if (!existingPosition) {
      wallet.activeLendingPositions = safeIncrement(wallet.activeLendingPositions);
      wallet.totalDefiPositions = safeIncrement(wallet.totalDefiPositions);
    }
    
    wallet.lastActivityTimestamp = timestamp;
    wallet.updatedAt = timestamp;
    context.Wallet.set(wallet);

    // Update position
    let position = existingPosition || createLendingPosition(user, AAVE_V3_PROTOCOL_ID, reserve, timestamp);
    
    position.status = "ACTIVE";
    position.borrowBalance = safeAdd(position.borrowBalance, amount);
    position.totalBorrowed = safeAdd(position.totalBorrowed, amount);
    position.interestRateMode = interestRateMode === 1 ? "STABLE" : "VARIABLE";
    
    if (!position.firstBorrowTxHash) {
      position.firstBorrowTxHash = txHash;
    }
    
    position.updatedAt = timestamp;
    context.LendingPosition.set(position);

    context.LendingPositionHistory.set({
      id: `${txHash}-${logIndex}`,
      position_id: position.id,
      action: "BORROW",
      txHash,
      blockNumber,
      timestamp,
      amount,
      amountUSD: undefined,
      supplyBalanceAfter: position.supplyBalance,
      borrowBalanceAfter: position.borrowBalance,
      createdAt: timestamp,
    });
  },
});

// =============================================================================
// AAVE V3 REPAY
// =============================================================================

AaveV3Pool.Repay.handlerWithLoader({
  loader: async ({ event, context }) => {
    const user = normalizeAddress(event.params.user);
    const reserve = normalizeAddress(event.params.reserve);
    
    const [wallet, market, position] = await Promise.all([
      context.Wallet.get(getWalletId(user)),
      context.LendingMarket.get(reserve),
      context.LendingPosition.get(getLendingPositionId(user, reserve)),
    ]);
    
    return { wallet, market, position };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const user = normalizeAddress(event.params.user);
    const reserve = normalizeAddress(event.params.reserve);
    const amount = event.params.amount;
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const { wallet, market, position } = loaderReturn;

    if (!position) return;

    // Update market
    if (market) {
      market.totalBorrow = safeSub(market.totalBorrow, amount);
      market.updatedAt = timestamp;
      context.LendingMarket.set(market);
    }

    position.borrowBalance = safeSub(position.borrowBalance, amount);
    position.totalRepaid = safeAdd(position.totalRepaid, amount);
    
    // Check if position is closed
    if (position.supplyBalance === ZERO_BI && position.borrowBalance === ZERO_BI) {
      position.status = "CLOSED";
      
      if (wallet) {
        wallet.activeLendingPositions = Math.max(0, wallet.activeLendingPositions - 1);
        wallet.totalDefiPositions = Math.max(0, wallet.totalDefiPositions - 1);
        wallet.updatedAt = timestamp;
        context.Wallet.set(wallet);
      }
    }
    
    position.updatedAt = timestamp;
    context.LendingPosition.set(position);

    context.LendingPositionHistory.set({
      id: `${txHash}-${logIndex}`,
      position_id: position.id,
      action: "REPAY",
      txHash,
      blockNumber,
      timestamp,
      amount,
      amountUSD: undefined,
      supplyBalanceAfter: position.supplyBalance,
      borrowBalanceAfter: position.borrowBalance,
      createdAt: timestamp,
    });
  },
});

// =============================================================================
// AAVE V3 LIQUIDATION
// =============================================================================

AaveV3Pool.LiquidationCall.handlerWithLoader({
  loader: async ({ event, context }) => {
    const user = normalizeAddress(event.params.user);
    const collateralAsset = normalizeAddress(event.params.collateralAsset);
    const debtAsset = normalizeAddress(event.params.debtAsset);
    
    const [wallet, collateralPosition, debtPosition] = await Promise.all([
      context.Wallet.get(getWalletId(user)),
      context.LendingPosition.get(getLendingPositionId(user, collateralAsset)),
      context.LendingPosition.get(getLendingPositionId(user, debtAsset)),
    ]);
    
    return { wallet, collateralPosition, debtPosition };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const user = normalizeAddress(event.params.user);
    const debtToCover = event.params.debtToCover;
    const liquidatedCollateral = event.params.liquidatedCollateralAmount;
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const { wallet, collateralPosition, debtPosition } = loaderReturn;

    // Update collateral position
    if (collateralPosition) {
      collateralPosition.supplyBalance = safeSub(collateralPosition.supplyBalance, liquidatedCollateral);
      collateralPosition.totalLiquidatedCollateral = safeAdd(collateralPosition.totalLiquidatedCollateral, liquidatedCollateral);
      collateralPosition.liquidationCount = safeIncrement(collateralPosition.liquidationCount);
      collateralPosition.status = "LIQUIDATED";
      collateralPosition.updatedAt = timestamp;
      context.LendingPosition.set(collateralPosition);

      context.LendingPositionHistory.set({
        id: `${txHash}-${logIndex}-collateral`,
        position_id: collateralPosition.id,
        action: "LIQUIDATION",
        txHash,
        blockNumber,
        timestamp,
        amount: liquidatedCollateral,
        amountUSD: undefined,
        supplyBalanceAfter: collateralPosition.supplyBalance,
        borrowBalanceAfter: collateralPosition.borrowBalance,
        createdAt: timestamp,
      });
    }

    // Update debt position
    if (debtPosition) {
      debtPosition.borrowBalance = safeSub(debtPosition.borrowBalance, debtToCover);
      debtPosition.totalLiquidatedDebt = safeAdd(debtPosition.totalLiquidatedDebt, debtToCover);
      debtPosition.updatedAt = timestamp;
      context.LendingPosition.set(debtPosition);

      context.LendingPositionHistory.set({
        id: `${txHash}-${logIndex}-debt`,
        position_id: debtPosition.id,
        action: "LIQUIDATION",
        txHash,
        blockNumber,
        timestamp,
        amount: debtToCover,
        amountUSD: undefined,
        supplyBalanceAfter: debtPosition.supplyBalance,
        borrowBalanceAfter: debtPosition.borrowBalance,
        createdAt: timestamp,
      });
    }
  },
});

// =============================================================================
// AAVE V3 COLLATERAL ENABLE/DISABLE
// =============================================================================

AaveV3Pool.ReserveUsedAsCollateralEnabled.handlerWithLoader({
  loader: async ({ event, context }) => {
    const user = normalizeAddress(event.params.user);
    const reserve = normalizeAddress(event.params.reserve);
    
    const position = await context.LendingPosition.get(getLendingPositionId(user, reserve));
    return { position };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const timestamp = BigInt(event.block.timestamp);
    const { position } = loaderReturn;

    if (position) {
      position.isCollateral = true;
      position.updatedAt = timestamp;
      context.LendingPosition.set(position);
    }
  },
});

AaveV3Pool.ReserveUsedAsCollateralDisabled.handlerWithLoader({
  loader: async ({ event, context }) => {
    const user = normalizeAddress(event.params.user);
    const reserve = normalizeAddress(event.params.reserve);
    
    const position = await context.LendingPosition.get(getLendingPositionId(user, reserve));
    return { position };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const timestamp = BigInt(event.block.timestamp);
    const { position } = loaderReturn;

    if (position) {
      position.isCollateral = false;
      position.updatedAt = timestamp;
      context.LendingPosition.set(position);
    }
  },
});

// =============================================================================
// COMPOUND V3 (COMET) HANDLERS
// =============================================================================

CompoundV3Comet.Supply.handlerWithLoader({
  loader: async ({ event, context }) => {
    const user = normalizeAddress(event.params.dst);
    const marketAddress = normalizeAddress(event.srcAddress);
    
    const [wallet, protocol, position] = await Promise.all([
      context.Wallet.get(getWalletId(user)),
      context.LendingProtocol.get(COMPOUND_V3_PROTOCOL_ID),
      context.LendingPosition.get(getLendingPositionId(user, marketAddress)),
    ]);
    
    return { wallet, protocol, position };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const user = normalizeAddress(event.params.dst);
    const amount = event.params.amount;
    const marketAddress = normalizeAddress(event.srcAddress);
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const { wallet: existingWallet, protocol: existingProtocol, position: existingPosition } = loaderReturn;

    // Protocol
    let protocol = existingProtocol || createLendingProtocol(
      COMPOUND_V3_PROTOCOL_ID,
      "Compound V3",
      marketAddress,
      timestamp
    );
    if (!existingPosition) {
      protocol.totalPositions = safeIncrement(protocol.totalPositions);
    }
    protocol.updatedAt = timestamp;
    context.LendingProtocol.set(protocol);

    // Wallet
    let wallet = existingWallet || createWallet(user, timestamp);
    if (!existingPosition) {
      wallet.activeLendingPositions = safeIncrement(wallet.activeLendingPositions);
      wallet.totalDefiPositions = safeIncrement(wallet.totalDefiPositions);
    }
    wallet.lastActivityTimestamp = timestamp;
    wallet.updatedAt = timestamp;
    context.Wallet.set(wallet);

    // Position
    let position = existingPosition || createLendingPosition(user, COMPOUND_V3_PROTOCOL_ID, marketAddress, timestamp);
    position.status = "ACTIVE";
    position.supplyBalance = safeAdd(position.supplyBalance, amount);
    position.totalSupplied = safeAdd(position.totalSupplied, amount);
    if (!position.firstSupplyTxHash) {
      position.firstSupplyTxHash = txHash;
    }
    position.updatedAt = timestamp;
    context.LendingPosition.set(position);

    context.LendingPositionHistory.set({
      id: `${txHash}-${logIndex}`,
      position_id: position.id,
      action: "SUPPLY",
      txHash,
      blockNumber,
      timestamp,
      amount,
      amountUSD: undefined,
      supplyBalanceAfter: position.supplyBalance,
      borrowBalanceAfter: position.borrowBalance,
      createdAt: timestamp,
    });
  },
});

CompoundV3Comet.Withdraw.handlerWithLoader({
  loader: async ({ event, context }) => {
    const user = normalizeAddress(event.params.src);
    const marketAddress = normalizeAddress(event.srcAddress);
    
    const [wallet, position] = await Promise.all([
      context.Wallet.get(getWalletId(user)),
      context.LendingPosition.get(getLendingPositionId(user, marketAddress)),
    ]);
    
    return { wallet, position };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const user = normalizeAddress(event.params.src);
    const amount = event.params.amount;
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const { wallet, position } = loaderReturn;

    if (!position) return;

    position.supplyBalance = safeSub(position.supplyBalance, amount);
    position.totalWithdrawn = safeAdd(position.totalWithdrawn, amount);
    
    if (position.supplyBalance === ZERO_BI && position.borrowBalance === ZERO_BI) {
      position.status = "CLOSED";
      if (wallet) {
        wallet.activeLendingPositions = Math.max(0, wallet.activeLendingPositions - 1);
        wallet.totalDefiPositions = Math.max(0, wallet.totalDefiPositions - 1);
        wallet.updatedAt = timestamp;
        context.Wallet.set(wallet);
      }
    }
    
    position.updatedAt = timestamp;
    context.LendingPosition.set(position);

    context.LendingPositionHistory.set({
      id: `${txHash}-${logIndex}`,
      position_id: position.id,
      action: "WITHDRAW",
      txHash,
      blockNumber,
      timestamp,
      amount,
      amountUSD: undefined,
      supplyBalanceAfter: position.supplyBalance,
      borrowBalanceAfter: position.borrowBalance,
      createdAt: timestamp,
    });
  },
});

CompoundV3Comet.SupplyCollateral.handlerWithLoader({
  loader: async ({ event, context }) => {
    const user = normalizeAddress(event.params.dst);
    const asset = normalizeAddress(event.params.asset);
    
    const position = await context.LendingPosition.get(getLendingPositionId(user, asset));
    return { position };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const user = normalizeAddress(event.params.dst);
    const asset = normalizeAddress(event.params.asset);
    const amount = event.params.amount;
    const timestamp = BigInt(event.block.timestamp);

    let position = loaderReturn.position || createLendingPosition(user, COMPOUND_V3_PROTOCOL_ID, asset, timestamp);
    
    position.supplyBalance = safeAdd(position.supplyBalance, amount);
    position.isCollateral = true;
    position.updatedAt = timestamp;
    context.LendingPosition.set(position);
  },
});

CompoundV3Comet.WithdrawCollateral.handlerWithLoader({
  loader: async ({ event, context }) => {
    const user = normalizeAddress(event.params.src);
    const asset = normalizeAddress(event.params.asset);
    
    const position = await context.LendingPosition.get(getLendingPositionId(user, asset));
    return { position };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const amount = event.params.amount;
    const timestamp = BigInt(event.block.timestamp);

    const { position } = loaderReturn;
    if (!position) return;

    position.supplyBalance = safeSub(position.supplyBalance, amount);
    position.updatedAt = timestamp;
    context.LendingPosition.set(position);
  },
});

CompoundV3Comet.AbsorbCollateral.handlerWithLoader({
  loader: async ({ event, context }) => {
    const borrower = normalizeAddress(event.params.borrower);
    const asset = normalizeAddress(event.params.asset);
    
    const [wallet, position] = await Promise.all([
      context.Wallet.get(getWalletId(borrower)),
      context.LendingPosition.get(getLendingPositionId(borrower, asset)),
    ]);
    
    return { wallet, position };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const collateralAbsorbed = event.params.collateralAbsorbed;
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const { wallet, position } = loaderReturn;
    if (!position) return;

    position.supplyBalance = safeSub(position.supplyBalance, collateralAbsorbed);
    position.totalLiquidatedCollateral = safeAdd(position.totalLiquidatedCollateral, collateralAbsorbed);
    position.liquidationCount = safeIncrement(position.liquidationCount);
    position.status = "LIQUIDATED";
    position.updatedAt = timestamp;
    context.LendingPosition.set(position);

    context.LendingPositionHistory.set({
      id: `${txHash}-${logIndex}`,
      position_id: position.id,
      action: "LIQUIDATION",
      txHash,
      blockNumber,
      timestamp,
      amount: collateralAbsorbed,
      amountUSD: undefined,
      supplyBalanceAfter: position.supplyBalance,
      borrowBalanceAfter: position.borrowBalance,
      createdAt: timestamp,
    });
  },
});

