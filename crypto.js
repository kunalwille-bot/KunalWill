/**
 * Crypto Module - Zero-knowledge encryption using WebCrypto API
 * Implements AES-GCM encryption with PBKDF2 key derivation
 */

// Crypto configuration constants
const CRYPTO_CONFIG = {
  // PBKDF2 configuration
  PBKDF2_ITERATIONS: 200000, // High iteration count for security
  PBKDF2_HASH: 'SHA-256',
  SALT_LENGTH: 32, // 256 bits
  
  // AES-GCM configuration
  AES_KEY_LENGTH: 256, // 256-bit key
  AES_IV_LENGTH: 12, // 96-bit IV for GCM
  AES_TAG_LENGTH: 128, // 128-bit authentication tag
  
  // Key derivation
  KEY_USAGE: ['encrypt', 'decrypt'],
  KEY_EXTRACTABLE: false // Keys cannot be extracted
};

/**
 * Crypto utility class for all encryption/decryption operations
 */
class CryptoManager {
  constructor() {
    this.masterKey = null;
    this.keyDerivationSalt = null;
    this.isUnlocked = false;
  }

  /**
   * Generate a cryptographically secure random salt
   * @returns {Uint8Array} Random salt bytes
   */
  generateSalt() {
    return crypto.getRandomValues(new Uint8Array(CRYPTO_CONFIG.SALT_LENGTH));
  }

  /**
   * Generate a random IV for AES-GCM
   * @returns {Uint8Array} Random IV bytes
   */
  generateIV() {
    return crypto.getRandomValues(new Uint8Array(CRYPTO_CONFIG.AES_IV_LENGTH));
  }

  /**
   * Derive encryption key from passphrase using PBKDF2
   * @param {string} passphrase - User's master passphrase
   * @param {Uint8Array} salt - Salt for key derivation
   * @returns {Promise<CryptoKey>} Derived encryption key
   */
  async deriveKey(passphrase, salt) {
    try {
      // Convert passphrase to ArrayBuffer
      const passphraseBuffer = new TextEncoder().encode(passphrase);
      
      // Import passphrase as key material
      const keyMaterial = await crypto.subtle.importKey(
        'raw',
        passphraseBuffer,
        'PBKDF2',
        false,
        ['deriveKey']
      );
      
      // Derive the actual encryption key
      const derivedKey = await crypto.subtle.deriveKey(
        {
          name: 'PBKDF2',
          salt: salt,
          iterations: CRYPTO_CONFIG.PBKDF2_ITERATIONS,
          hash: CRYPTO_CONFIG.PBKDF2_HASH
        },
        keyMaterial,
        {
          name: 'AES-GCM',
          length: CRYPTO_CONFIG.AES_KEY_LENGTH
        },
        CRYPTO_CONFIG.KEY_EXTRACTABLE,
        CRYPTO_CONFIG.KEY_USAGE
      );
      
      return derivedKey;
    } catch (error) {
      console.error('Key derivation failed:', error);
      throw new Error('Failed to derive encryption key');
    }
  }

  /**
   * Initialize crypto system with master passphrase
   * @param {string} passphrase - Master passphrase
   * @param {Uint8Array|null} existingSalt - Existing salt or null for new setup
   * @returns {Promise<{salt: Uint8Array, success: boolean}>}
   */
  async initialize(passphrase, existingSalt = null) {
    try {
      // Generate new salt if not provided (first-time setup)
      const salt = existingSalt || this.generateSalt();
      
      // Derive master key
      this.masterKey = await this.deriveKey(passphrase, salt);
      this.keyDerivationSalt = salt;
      this.isUnlocked = true;
      
      return { salt, success: true };
    } catch (error) {
      console.error('Crypto initialization failed:', error);
      this.lock();
      return { salt: null, success: false };
    }
  }

  /**
   * Encrypt data using AES-GCM
   * @param {any} data - Data to encrypt (will be JSON serialized)
   * @returns {Promise<{ciphertext: ArrayBuffer, iv: Uint8Array, success: boolean}>}
   */
  async encrypt(data) {
    if (!this.isUnlocked || !this.masterKey) {
      throw new Error('Crypto system is locked');
    }

    try {
      // Serialize data to JSON string then to ArrayBuffer
      const jsonString = JSON.stringify(data);
      const plaintext = new TextEncoder().encode(jsonString);
      
      // Generate random IV
      const iv = this.generateIV();
      
      // Encrypt using AES-GCM
      const ciphertext = await crypto.subtle.encrypt(
        {
          name: 'AES-GCM',
          iv: iv,
          tagLength: CRYPTO_CONFIG.AES_TAG_LENGTH
        },
        this.masterKey,
        plaintext
      );
      
      return {
        ciphertext,
        iv,
        success: true
      };
    } catch (error) {
      console.error('Encryption failed:', error);
      return {
        ciphertext: null,
        iv: null,
        success: false
      };
    }
  }

  /**
   * Decrypt data using AES-GCM
   * @param {ArrayBuffer} ciphertext - Encrypted data
   * @param {Uint8Array} iv - Initialization vector used for encryption
   * @returns {Promise<{data: any, success: boolean}>}
   */
  async decrypt(ciphertext, iv) {
    if (!this.isUnlocked || !this.masterKey) {
      throw new Error('Crypto system is locked');
    }

    try {
      // Decrypt using AES-GCM
      const decryptedBuffer = await crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: iv,
          tagLength: CRYPTO_CONFIG.AES_TAG_LENGTH
        },
        this.masterKey,
        ciphertext
      );
      
      // Convert back to string and parse JSON
      const jsonString = new TextDecoder().decode(decryptedBuffer);
      const data = JSON.parse(jsonString);
      
      return {
        data,
        success: true
      };
    } catch (error) {
      console.error('Decryption failed:', error);
      return {
        data: null,
        success: false
      };
    }
  }

  /**
   * Encrypt a file blob (for PDF documents)
   * @param {Blob} fileBlob - File to encrypt
   * @returns {Promise<{ciphertext: ArrayBuffer, iv: Uint8Array, success: boolean}>}
   */
  async encryptFile(fileBlob) {
    if (!this.isUnlocked || !this.masterKey) {
      throw new Error('Crypto system is locked');
    }

    try {
      // Convert blob to ArrayBuffer
      const fileBuffer = await fileBlob.arrayBuffer();
      
      // Generate random IV
      const iv = this.generateIV();
      
      // Encrypt file data
      const ciphertext = await crypto.subtle.encrypt(
        {
          name: 'AES-GCM',
          iv: iv,
          tagLength: CRYPTO_CONFIG.AES_TAG_LENGTH
        },
        this.masterKey,
        fileBuffer
      );
      
      return {
        ciphertext,
        iv,
        success: true
      };
    } catch (error) {
      console.error('File encryption failed:', error);
      return {
        ciphertext: null,
        iv: null,
        success: false
      };
    }
  }

  /**
   * Decrypt a file blob
   * @param {ArrayBuffer} ciphertext - Encrypted file data
   * @param {Uint8Array} iv - Initialization vector
   * @param {string} mimeType - Original file MIME type
   * @returns {Promise<{blob: Blob, success: boolean}>}
   */
  async decryptFile(ciphertext, iv, mimeType = 'application/pdf') {
    if (!this.isUnlocked || !this.masterKey) {
      throw new Error('Crypto system is locked');
    }

    try {
      // Decrypt file data
      const decryptedBuffer = await crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: iv,
          tagLength: CRYPTO_CONFIG.AES_TAG_LENGTH
        },
        this.masterKey,
        ciphertext
      );
      
      // Create blob from decrypted data
      const blob = new Blob([decryptedBuffer], { type: mimeType });
      
      return {
        blob,
        success: true
      };
    } catch (error) {
      console.error('File decryption failed:', error);
      return {
        blob: null,
        success: false
      };
    }
  }

  /**
   * Verify passphrase by attempting to decrypt a test payload
   * @param {string} passphrase - Passphrase to verify
   * @param {Uint8Array} salt - Stored salt
   * @param {ArrayBuffer} testCiphertext - Test encrypted data
   * @param {Uint8Array} testIV - Test IV
   * @returns {Promise<boolean>} True if passphrase is correct
   */
  async verifyPassphrase(passphrase, salt, testCiphertext, testIV) {
    try {
      // Derive key with provided passphrase
      const testKey = await this.deriveKey(passphrase, salt);
      
      // Try to decrypt test data
      await crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: testIV,
          tagLength: CRYPTO_CONFIG.AES_TAG_LENGTH
        },
        testKey,
        testCiphertext
      );
      
      return true;
    } catch (error) {
      return false;
    }
  }

  /**
   * Create a test payload for passphrase verification
   * @returns {Promise<{ciphertext: ArrayBuffer, iv: Uint8Array}>}
   */
  async createTestPayload() {
    const testData = { test: 'vault_auth_test', timestamp: Date.now() };
    const result = await this.encrypt(testData);
    
    if (!result.success) {
      throw new Error('Failed to create test payload');
    }
    
    return {
      ciphertext: result.ciphertext,
      iv: result.iv
    };
  }

  /**
   * Change master passphrase (requires re-encryption of all data)
   * @param {string} newPassphrase - New master passphrase
   * @returns {Promise<{salt: Uint8Array, success: boolean}>}
   */
  async changePassphrase(newPassphrase) {
    if (!this.isUnlocked) {
      throw new Error('Must be unlocked to change passphrase');
    }

    try {
      // Generate new salt
      const newSalt = this.generateSalt();
      
      // Derive new key
      const newKey = await this.deriveKey(newPassphrase, newSalt);
      
      // Store old key for re-encryption process
      const oldKey = this.masterKey;
      
      // Update to new key
      this.masterKey = newKey;
      this.keyDerivationSalt = newSalt;
      
      return {
        salt: newSalt,
        success: true,
        oldKey // Return old key for re-encryption process
      };
    } catch (error) {
      console.error('Passphrase change failed:', error);
      return {
        salt: null,
        success: false
      };
    }
  }

  /**
   * Lock the crypto system (clear keys from memory)
   */
  lock() {
    this.masterKey = null;
    this.keyDerivationSalt = null;
    this.isUnlocked = false;
  }

  /**
   * Check if crypto system is unlocked
   * @returns {boolean}
   */
  isSystemUnlocked() {
    return this.isUnlocked && this.masterKey !== null;
  }

  /**
   * Get current salt (for storage)
   * @returns {Uint8Array|null}
   */
  getCurrentSalt() {
    return this.keyDerivationSalt;
  }
}

// Utility functions for data conversion
const CryptoUtils = {
  /**
   * Convert ArrayBuffer to Base64 string for storage
   * @param {ArrayBuffer} buffer
   * @returns {string}
   */
  arrayBufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  },

  /**
   * Convert Base64 string to ArrayBuffer
   * @param {string} base64
   * @returns {ArrayBuffer}
   */
  base64ToArrayBuffer(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  },

  /**
   * Convert Uint8Array to Base64 string
   * @param {Uint8Array} uint8Array
   * @returns {string}
   */
  uint8ArrayToBase64(uint8Array) {
    let binary = '';
    for (let i = 0; i < uint8Array.byteLength; i++) {
      binary += String.fromCharCode(uint8Array[i]);
    }
    return btoa(binary);
  },

  /**
   * Convert Base64 string to Uint8Array
   * @param {string} base64
   * @returns {Uint8Array}
   */
  base64ToUint8Array(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }
};

// Export the crypto manager and utilities
export { CryptoManager, CryptoUtils, CRYPTO_CONFIG };