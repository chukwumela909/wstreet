import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

/**
 * Generate RS256 key pair for JWT signing
 * Run: npx ts-node scripts/generate-keys.ts
 */

function generateKeyPair() {
  console.log('🔐 Generating RS256 key pair...\n');

  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: {
      type: 'spki',
      format: 'pem',
    },
    privateKeyEncoding: {
      type: 'pkcs8',
      format: 'pem',
    },
  });

  // Convert to base64 for .env file
  const privateKeyBase64 = Buffer.from(privateKey).toString('base64');
  const publicKeyBase64 = Buffer.from(publicKey).toString('base64');

  console.log('✅ Keys generated successfully!\n');
  console.log('━'.repeat(60));
  console.log('\n📋 Add these to your .env file:\n');
  console.log(`JWT_PRIVATE_KEY=${privateKeyBase64}`);
  console.log('');
  console.log(`JWT_PUBLIC_KEY=${publicKeyBase64}`);
  console.log('\n' + '━'.repeat(60));

  // Optionally save to files
  const keysDir = path.resolve(__dirname, '../keys');
  
  if (!fs.existsSync(keysDir)) {
    fs.mkdirSync(keysDir, { recursive: true });
  }

  fs.writeFileSync(path.join(keysDir, 'private.pem'), privateKey);
  fs.writeFileSync(path.join(keysDir, 'public.pem'), publicKey);
  fs.writeFileSync(path.join(keysDir, 'private.key.base64'), privateKeyBase64);
  fs.writeFileSync(path.join(keysDir, 'public.key.base64'), publicKeyBase64);

  console.log('\n📁 Keys also saved to:');
  console.log(`   ${path.join(keysDir, 'private.pem')}`);
  console.log(`   ${path.join(keysDir, 'public.pem')}`);
  console.log(`   ${path.join(keysDir, 'private.key.base64')}`);
  console.log(`   ${path.join(keysDir, 'public.key.base64')}`);

  // Add to .gitignore
  const gitignorePath = path.resolve(__dirname, '../.gitignore');
  const gitignoreContent = fs.existsSync(gitignorePath) 
    ? fs.readFileSync(gitignorePath, 'utf-8') 
    : '';

  if (!gitignoreContent.includes('/keys/')) {
    fs.appendFileSync(gitignorePath, '\n# Generated keys - NEVER commit\n/keys/\n');
    console.log('\n⚠️  Added /keys/ to .gitignore');
  }

  console.log('\n🔒 IMPORTANT: Never commit private keys to version control!\n');
}

generateKeyPair();
