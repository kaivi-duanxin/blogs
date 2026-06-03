const crypto = require('node:crypto');

const CRYPTO_KEY = 'sarasarasarasara';

function normalizeCipherText(value) {
  return String(value || '').replace(/-/g, '+').replace(/_/g, '/');
}

function decryptText(value) {
  const input = normalizeCipherText(value);
  const decipher = crypto.createDecipheriv('aes-128-ecb', Buffer.from(CRYPTO_KEY, 'utf8'), null);
  decipher.setAutoPadding(true);
  return Buffer.concat([
    decipher.update(input, 'base64'),
    decipher.final()
  ]).toString('utf8');
}

function encryptText(value) {
  const cipher = crypto.createCipheriv('aes-128-ecb', Buffer.from(CRYPTO_KEY, 'utf8'), null);
  cipher.setAutoPadding(true);
  return Buffer.concat([
    cipher.update(String(value || ''), 'utf8'),
    cipher.final()
  ]).toString('base64').replace(/\//g, '_').replace(/\+/g, '-');
}

function md5Text(value) {
  return crypto.createHash('md5').update(String(value || ''), 'utf8').digest('hex');
}

module.exports = {
  CRYPTO_KEY,
  decryptText,
  encryptText,
  md5Text
};
