/**
 * Re-export the Codama-generated program client that lives with the Anchor
 * workspace, so the relayer/keeper and the app share one source of truth.
 */
export * from '../../../app/anchor/src/client/js'
