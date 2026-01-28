/**
 * MegaETH Wallet Indexer - ERC1155 Multi-Token Handler
 * Handles ERC1155 TransferSingle and TransferBatch events
 */

import { ERC1155 } from "../../generated/src/Handlers.gen";
import { ZERO_BI, ONE_BI } from "../constants";
import {
  normalizeAddress,
  isZeroAddress,
  isMint,
  isBurn,
  getWalletId,
  getNFTId,
  getNFTBalanceId,
  getTransactionId,
  safeAdd,
  safeSub,
  safeIncrement,
} from "../utils/helpers";
import {
  createWallet,
  createNFTCollection,
  createNFT,
  createNFTBalance,
} from "../utils/entityFactories";

// =============================================================================
// HELPER: Process single ERC1155 transfer
// =============================================================================

async function processERC1155Transfer(
  context: any,
  from: string,
  to: string,
  tokenId: bigint,
  value: bigint,
  collectionAddress: string,
  timestamp: bigint,
  blockNumber: bigint,
  txHash: string,
  logIndex: number,
  transferIndex: number = 0 // For batch transfers
) {
  // Skip zero-value transfers
  if (value === ZERO_BI) {
    return;
  }

  // Skip if both addresses are zero
  if (isZeroAddress(from) && isZeroAddress(to)) {
    return;
  }

  const uniqueId = `${txHash}-${logIndex}-${transferIndex}`;

  // =========================================================================
  // LOAD ENTITIES
  // =========================================================================
  const [
    fromWallet,
    toWallet,
    collection,
    nft,
    fromNFTBalance,
    toNFTBalance,
  ] = await Promise.all([
    !isZeroAddress(from) ? context.Wallet.get(getWalletId(from)) : null,
    !isZeroAddress(to) ? context.Wallet.get(getWalletId(to)) : null,
    context.NFTCollection.get(collectionAddress),
    context.NFT.get(getNFTId(collectionAddress, tokenId)),
    !isZeroAddress(from)
      ? context.NFTBalance.get(getNFTBalanceId(from, collectionAddress, tokenId))
      : null,
    !isZeroAddress(to)
      ? context.NFTBalance.get(getNFTBalanceId(to, collectionAddress, tokenId))
      : null,
  ]);

  // =========================================================================
  // CREATE/UPDATE NFT COLLECTION
  // =========================================================================
  let nftCollection = collection || createNFTCollection(collectionAddress, "ERC1155", timestamp);
  nftCollection.updatedAt = timestamp;
  context.NFTCollection.set(nftCollection);

  // =========================================================================
  // CREATE/UPDATE NFT
  // =========================================================================
  let nftEntity = nft || createNFT(collectionAddress, tokenId, timestamp);
  nftEntity.totalSupply = safeAdd(nftEntity.totalSupply, isMint(from) ? value : ZERO_BI);
  nftEntity.totalSupply = safeSub(nftEntity.totalSupply, isBurn(to) ? value : ZERO_BI);
  nftEntity.updatedAt = timestamp;
  context.NFT.set(nftEntity);

  // =========================================================================
  // HANDLE SENDER (FROM) - Skip if mint
  // =========================================================================
  if (!isMint(from)) {
    let senderWallet = fromWallet || createWallet(from, timestamp);
    senderWallet.transactionsOut = safeAdd(senderWallet.transactionsOut, ONE_BI);
    senderWallet.totalTransactions = safeAdd(senderWallet.totalTransactions, ONE_BI);
    senderWallet.lastActivityTimestamp = timestamp;
    senderWallet.updatedAt = timestamp;

    // Track first transaction
    if (!senderWallet.firstTransactionHash) {
      senderWallet.firstTransactionHash = txHash;
      senderWallet.firstTransactionTimestamp = timestamp;
      senderWallet.firstTransactionBlock = blockNumber;
    }

    context.Wallet.set(senderWallet);

    // Update NFT balance
    if (fromNFTBalance) {
      const hadBalance = fromNFTBalance.balance > ZERO_BI;
      fromNFTBalance.balance = safeSub(fromNFTBalance.balance, value);
      fromNFTBalance.updatedAt = timestamp;
      context.NFTBalance.set(fromNFTBalance);

      // Update wallet NFT count if balance went to zero
      if (hadBalance && fromNFTBalance.balance === ZERO_BI) {
        senderWallet.nftCount = Math.max(0, senderWallet.nftCount - 1);
        context.Wallet.set(senderWallet);
        
        nftCollection.holderCount = Math.max(0, nftCollection.holderCount - 1);
        context.NFTCollection.set(nftCollection);
      }
    }

    // Create transaction record
    context.Transaction.set({
      id: uniqueId,
      wallet_id: getWalletId(from),
      direction: "OUT",
      hash: txHash,
      blockNumber,
      blockTimestamp: timestamp,
      from,
      to,
      value: ZERO_BI,
      gasUsed: ZERO_BI,
      gasPrice: ZERO_BI,
      fee: ZERO_BI,
      tokenAddress: collectionAddress,
      tokenAmount: value,
      tokenType: "ERC1155",
      tokenId,
      transactionType: "NFT_TRANSFER",
      createdAt: timestamp,
    });
  }

  // =========================================================================
  // HANDLE RECEIVER (TO) - Skip if burn
  // =========================================================================
  if (!isBurn(to)) {
    let receiverWallet = toWallet || createWallet(to, timestamp);
    receiverWallet.transactionsIn = safeAdd(receiverWallet.transactionsIn, ONE_BI);
    receiverWallet.totalTransactions = safeAdd(receiverWallet.totalTransactions, ONE_BI);
    receiverWallet.lastActivityTimestamp = timestamp;
    receiverWallet.updatedAt = timestamp;

    // Track first transaction
    if (!receiverWallet.firstTransactionHash) {
      receiverWallet.firstTransactionHash = txHash;
      receiverWallet.firstTransactionTimestamp = timestamp;
      receiverWallet.firstTransactionBlock = blockNumber;
    }

    context.Wallet.set(receiverWallet);

    // Update or create NFT balance
    let toBalance = toNFTBalance || createNFTBalance(to, collectionAddress, tokenId, txHash, timestamp);
    const wasZero = toBalance.balance === ZERO_BI;
    toBalance.balance = safeAdd(toBalance.balance, value);
    toBalance.acquiredTimestamp = timestamp;
    toBalance.acquiredTxHash = txHash;
    toBalance.updatedAt = timestamp;
    context.NFTBalance.set(toBalance);

    // Update wallet NFT count if new holding
    if (wasZero && toBalance.balance > ZERO_BI) {
      receiverWallet.nftCount = safeIncrement(receiverWallet.nftCount);
      context.Wallet.set(receiverWallet);
      
      nftCollection.holderCount = safeIncrement(nftCollection.holderCount);
      context.NFTCollection.set(nftCollection);
    }

    // Create transaction record for receiver
    context.Transaction.set({
      id: uniqueId + "-in",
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
      tokenAddress: collectionAddress,
      tokenAmount: value,
      tokenType: "ERC1155",
      tokenId,
      transactionType: "NFT_TRANSFER",
      createdAt: timestamp,
    });
  }
}

// =============================================================================
// ERC1155 TRANSFER SINGLE EVENT HANDLER
// =============================================================================

ERC1155.TransferSingle.handler(async ({ event, context }) => {
  const from = normalizeAddress(event.params.from);
  const to = normalizeAddress(event.params.to);
  const tokenId = event.params.id;
  const value = event.params.value;
  const collectionAddress = normalizeAddress(event.srcAddress);
  const timestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  const logIndex = event.logIndex;

  await processERC1155Transfer(
    context,
    from,
    to,
    tokenId,
    value,
    collectionAddress,
    timestamp,
    blockNumber,
    txHash,
    logIndex
  );
});

// =============================================================================
// ERC1155 TRANSFER BATCH EVENT HANDLER
// =============================================================================

ERC1155.TransferBatch.handler(async ({ event, context }) => {
  const from = normalizeAddress(event.params.from);
  const to = normalizeAddress(event.params.to);
  const ids = event.params.ids;
  const values = event.params.values;
  const collectionAddress = normalizeAddress(event.srcAddress);
  const timestamp = BigInt(event.block.timestamp);
  const blockNumber = BigInt(event.block.number);
  const txHash = event.transaction.hash;
  const logIndex = event.logIndex;

  // Process each transfer in the batch
  for (let i = 0; i < ids.length; i++) {
    const tokenId = ids[i];
    const value = values[i];

    await processERC1155Transfer(
      context,
      from,
      to,
      tokenId,
      value,
      collectionAddress,
      timestamp,
      blockNumber,
      txHash,
      logIndex,
      i // Transfer index for unique IDs
    );
  }
});

