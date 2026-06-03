const fs = require('node:fs');
const path = require('node:path');

async function ensureDir(dirPath) {
  await fs.promises.mkdir(dirPath, { recursive: true });
}

async function storeFile(file, key) {
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const { put } = require('@vercel/blob');
    const stream = fs.createReadStream(file.filepath);
    const result = await put(key, stream, {
      access: 'public',
      addRandomSuffix: false,
      token: process.env.BLOB_READ_WRITE_TOKEN
    });
    return result.url;
  }

  if (process.env.VERCEL) {
    throw new Error('Vercel 环境请配置 BLOB_READ_WRITE_TOKEN，用于持久化上传文件。');
  }

  const normalizedKey = key.replace(/^\/+/, '').replace(/\\/g, '/');
  const targetDir = path.join(process.cwd(), 'public', 'uploads', path.dirname(normalizedKey));
  const targetPath = path.join(process.cwd(), 'public', 'uploads', normalizedKey);
  await ensureDir(targetDir);
  await fs.promises.copyFile(file.filepath, targetPath);
  return `/uploads/${normalizedKey}`;
}

module.exports = {
  storeFile
};
