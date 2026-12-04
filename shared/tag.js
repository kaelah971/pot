// ERC-8021 attribution for this entry. Every transaction we want counted
// must end with this suffix. See github.com/celo-org/attribution-tags.
const { toDataSuffix, fromDataSuffix } = require('@celo/attribution-tags');

const TAG = process.env.ATTRIBUTION_TAG || 'celo_ea3016c702c6';
const SUFFIX = toDataSuffix(TAG);

/** Append the attribution suffix to calldata. */
function withTag(data = '0x') {
  return data === '0x' ? SUFFIX : data + SUFFIX.slice(2);
}

/** Read the tag back out of a transaction's calldata. */
function readTag(data) {
  try { return fromDataSuffix(data); } catch { return null; }
}

module.exports = { TAG, SUFFIX, withTag, readTag };
