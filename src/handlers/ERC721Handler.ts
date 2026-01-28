/**
 * MegaETH Wallet Indexer - ERC721 NFT Handler
 * Handles all ERC721 (standard NFT) transfers
 */

import { ERC721 } from "../../generated/src/Handlers.gen";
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
// ERC721 TRANSFER EVENT HANDLER
// =============================================================================

ERC721.Transfer.handlerWithLoader({
  loader: async ({ event, context }) => {
    const from = normalizeAddress(event.params.from);
    const to = normalizeAddress(event.params.to);
    const collectionAddress = normalizeAddress(event.srcAddress);
    const tokenId = event.params.tokenId;
    const timestamp = BigInt(event.block.timestamp);

    // Load all required entities in parallel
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

    return {
      fromWallet,
      toWallet,
      collection,
      nft,
      fromNFTBalance,
      toNFTBalance,
    };
  },

  handler: async ({ event, context, loaderReturn }) => {
    const from = normalizeAddress(event.params.from);
    const to = normalizeAddress(event.params.to);
    const tokenId = event.params.tokenId;
    const collectionAddress = normalizeAddress(event.srcAddress);
    const timestamp = BigInt(event.block.timestamp);
    const blockNumber = BigInt(event.block.number);
    const txHash = event.transaction.hash;
    const logIndex = event.logIndex;

    const {
      fromWallet: existingFromWallet,
      toWallet: existingToWallet,
      collection: existingCollection,
      nft: existingNFT,
      fromNFTBalance: existingFromBalance,
      toNFTBalance: existingToBalance,
    } = loaderReturn;

    // Skip if both addresses are zero
    if (isZeroAddress(from) && isZeroAddress(to)) {
      return;
    }

    // =========================================================================
    // CREATE/UPDATE NFT COLLECTION
    // =========================================================================
    let collection = existingCollection || createNFTCollection(collectionAddress, "ERC721", timestamp);
    collection.updatedAt = timestamp;
    context.NFTCollection.set(collection);

    // =========================================================================
    // CREATE/UPDATE NFT
    // =========================================================================
    let nft = existingNFT || createNFT(collectionAddress, tokenId, timestamp);
    nft.owner = isBurn(to) ? undefined : to;
    nft.updatedAt = timestamp;
    context.NFT.set(nft);

    // =========================================================================
    // HANDLE SENDER (FROM) - Skip if mint
    // =========================================================================
    if (!isMint(from)) {
      // Update or create wallet
      let fromWallet = existingFromWallet || createWallet(from, timestamp);
      fromWallet.transactionsOut = safeAdd(fromWallet.transactionsOut, ONE_BI);
      fromWallet.totalTransactions = safeAdd(fromWallet.totalTransactions, ONE_BI);
      fromWallet.nftCount = Math.max(0, fromWallet.nftCount - 1);
      fromWallet.lastActivityTimestamp = timestamp;
      fromWallet.updatedAt = timestamp;

      // Track first transaction
      if (!fromWallet.firstTransactionHash) {
        fromWallet.firstTransactionHash = txHash;
        fromWallet.firstTransactionTimestamp = timestamp;
        fromWallet.firstTransactionBlock = blockNumber;
      }

      // Update gas/fees if sender is tx originator
      if (event.transaction.from?.toLowerCase() === from) {
        const gasUsed = BigInt(event.transaction.gas || 0);
        const gasPrice = BigInt(event.transaction.gasPrice || 0);
        fromWallet.totalGasUsed = safeAdd(fromWallet.totalGasUsed, gasUsed);
        fromWallet.totalFeesSpent = safeAdd(fromWallet.totalFeesSpent, gasUsed * gasPrice);
      }

      context.Wallet.set(fromWallet);

      // Delete or zero out the balance
      if (existingFromBalance) {
        // For ERC721, we set balance to 0 (they no longer own it)
        existingFromBalance.balance = ZERO_BI;
        existingFromBalance.updatedAt = timestamp;
        context.NFTBalance.set(existingFromBalance);
      }

      // Update collection holder count
      collection.holderCount = Math.max(0, collection.holderCount - 1);
      context.NFTCollection.set(collection);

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
        value: ZERO_BI,
        gasUsed: BigInt(event.transaction.gas || 0),
        gasPrice: BigInt(event.transaction.gasPrice || 0),
        fee: BigInt(event.transaction.gas || 0) * BigInt(event.transaction.gasPrice || 0),
        tokenAddress: collectionAddress,
        tokenAmount: ONE_BI, // 1 NFT
        tokenType: "ERC721",
        tokenId,
        transactionType: "NFT_TRANSFER",
        createdAt: timestamp,
      });
    }

    // =========================================================================
    // HANDLE RECEIVER (TO) - Skip if burn
    // =========================================================================
    if (!isBurn(to)) {
      // Update or create wallet
      let toWallet = existingToWallet || createWallet(to, timestamp);
      toWallet.transactionsIn = safeAdd(toWallet.transactionsIn, ONE_BI);
      toWallet.totalTransactions = safeAdd(toWallet.totalTransactions, ONE_BI);
      toWallet.nftCount = safeIncrement(toWallet.nftCount);
      toWallet.lastActivityTimestamp = timestamp;
      toWallet.updatedAt = timestamp;

      // Track first transaction
      if (!toWallet.firstTransactionHash) {
        toWallet.firstTransactionHash = txHash;
        toWallet.firstTransactionTimestamp = timestamp;
        toWallet.firstTransactionBlock = blockNumber;
      }

      context.Wallet.set(toWallet);

      // Create or update NFT balance
      let toBalance = existingToBalance || createNFTBalance(to, collectionAddress, tokenId, txHash, timestamp);
      toBalance.balance = ONE_BI; // ERC721 is always 1
      toBalance.acquiredTimestamp = timestamp;
      toBalance.acquiredTxHash = txHash;
      toBalance.updatedAt = timestamp;
      context.NFTBalance.set(toBalance);

      // Update collection holder count if new holder
      if (!existingToBalance || existingToBalance.balance === ZERO_BI) {
        collection.holderCount = safeIncrement(collection.holderCount);
        context.NFTCollection.set(collection);
      }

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
        tokenAddress: collectionAddress,
        tokenAmount: ONE_BI,
        tokenType: "ERC721",
        tokenId,
        transactionType: "NFT_TRANSFER",
        createdAt: timestamp,
      });
    }
  },
});

