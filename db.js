/**
 * IndexedDB Database Manager for Vault Application
 * Handles all local storage operations with encryption support
 */

import { CryptoManager, CryptoUtils } from './crypto.js';
import { EncryptedRecord } from './models.js';

// Database configuration
const DB_CONFIG = {
  name: 'VaultDB',
  version: 1,
  stores: {
    records: 'records', // Encrypted data records
    settings: 'settings', // App settings and metadata
    auth: 'auth' // Authentication data (salt, test payload)
  }
};

/**
 * Database manager class
 */
class DatabaseManager {
  constructor() {
    this.db = null;
    this.crypto = new CryptoManager();
    this.isInitialized = false;
  }

  /**
   * Initialize the database
   * @returns {Promise<boolean>} Success status
   */
  async initialize() {
    try {
      this.db = await this.openDatabase();
      this.isInitialized = true;
      return true;
    } catch (error) {
      console.error('Database initialization failed:', error);
      return false;
    }
  }

  /**
   * Open IndexedDB database
   * @returns {Promise<IDBDatabase>}
   */
  openDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_CONFIG.name, DB_CONFIG.version);

      request.onerror = () => {
        reject(new Error('Failed to open database'));
      };

      request.onsuccess = () => {
        resolve(request.result);
      };

      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        
        // Create records store for encrypted data
        if (!db.objectStoreNames.contains(DB_CONFIG.stores.records)) {
          const recordsStore = db.createObjectStore(DB_CONFIG.stores.records, {
            keyPath: 'id'
          });
          
          // Create indexes for efficient querying
          recordsStore.createIndex('type', 'type', { unique: false });
          recordsStore.createIndex('createdAt', 'createdAt', { unique: false });
          recordsStore.createIndex('updatedAt', 'updatedAt', { unique: false });
        }

        // Create settings store for app configuration
        if (!db.objectStoreNames.contains(DB_CONFIG.stores.settings)) {
          db.createObjectStore(DB_CONFIG.stores.settings, {
            keyPath: 'key'
          });
        }

        // Create auth store for authentication data
        if (!db.objectStoreNames.contains(DB_CONFIG.stores.auth)) {
          db.createObjectStore(DB_CONFIG.stores.auth, {
            keyPath: 'key'
          });
        }
      };
    });
  }

  /**
   * Check if this is the first time setup
   * @returns {Promise<boolean>}
   */
  async isFirstTimeSetup() {
    try {
      const authData = await this.getAuthData();
      return !authData || !authData.salt;
    } catch (error) {
      return true;
    }
  }

  /**
   * Setup authentication data for first time
   * @param {string} passphrase - Master passphrase
   * @returns {Promise<boolean>} Success status
   */
  async setupAuth(passphrase) {
    try {
      // Initialize crypto system
      const initResult = await this.crypto.initialize(passphrase);
      if (!initResult.success) {
        throw new Error('Failed to initialize crypto system');
      }

      // Create test payload for passphrase verification
      const testPayload = await this.crypto.createTestPayload();

      // Store authentication data
      const authData = {
        key: 'auth',
        salt: CryptoUtils.uint8ArrayToBase64(initResult.salt),
        testCiphertext: CryptoUtils.arrayBufferToBase64(testPayload.ciphertext),
        testIV: CryptoUtils.uint8ArrayToBase64(testPayload.iv),
        createdAt: new Date().toISOString()
      };

      await this.putData(DB_CONFIG.stores.auth, authData);
      return true;
    } catch (error) {
      console.error('Auth setup failed:', error);
      return false;
    }
  }

  /**
   * Authenticate with passphrase
   * @param {string} passphrase - Master passphrase
   * @returns {Promise<boolean>} Success status
   */
  async authenticate(passphrase) {
    try {
      const authData = await this.getAuthData();
      if (!authData) {
        throw new Error('No authentication data found');
      }

      // Convert stored data back to binary
      const salt = CryptoUtils.base64ToUint8Array(authData.salt);
      const testCiphertext = CryptoUtils.base64ToArrayBuffer(authData.testCiphertext);
      const testIV = CryptoUtils.base64ToUint8Array(authData.testIV);

      // Verify passphrase
      const isValid = await this.crypto.verifyPassphrase(
        passphrase,
        salt,
        testCiphertext,
        testIV
      );

      if (isValid) {
        // Initialize crypto system with correct passphrase
        const initResult = await this.crypto.initialize(passphrase, salt);
        return initResult.success;
      }

      return false;
    } catch (error) {
      console.error('Authentication failed:', error);
      return false;
    }
  }

  /**
   * Get authentication data
   * @returns {Promise<Object|null>}
   */
  async getAuthData() {
    return await this.getData(DB_CONFIG.stores.auth, 'auth');
  }

  /**
   * Lock the vault (clear crypto keys)
   */
  lock() {
    this.crypto.lock();
  }

  /**
   * Check if vault is unlocked
   * @returns {boolean}
   */
  isUnlocked() {
    return this.crypto.isSystemUnlocked();
  }

  /**
   * Save encrypted record
   * @param {string} type - Record type (card, bank, document, tag, settings)
   * @param {Object} data - Data to encrypt and store
   * @returns {Promise<string|null>} Record ID or null on failure
   */
  async saveRecord(type, data) {
    if (!this.isUnlocked()) {
      throw new Error('Vault is locked');
    }

    try {
      // Encrypt the data
      const encryptResult = await this.crypto.encrypt(data);
      if (!encryptResult.success) {
        throw new Error('Failed to encrypt data');
      }

      // Create encrypted record
      const record = new EncryptedRecord({
        id: data.id,
        type: type,
        ciphertext: CryptoUtils.arrayBufferToBase64(encryptResult.ciphertext),
        iv: CryptoUtils.uint8ArrayToBase64(encryptResult.iv),
        metadata: this.extractMetadata(type, data)
      });

      // Store in database
      await this.putData(DB_CONFIG.stores.records, record.toJSON());
      return record.id;
    } catch (error) {
      console.error('Failed to save record:', error);
      return null;
    }
  }

  /**
   * Load and decrypt record
   * @param {string} id - Record ID
   * @returns {Promise<Object|null>} Decrypted data or null
   */
  async loadRecord(id) {
    if (!this.isUnlocked()) {
      throw new Error('Vault is locked');
    }

    try {
      const record = await this.getData(DB_CONFIG.stores.records, id);
      if (!record) {
        return null;
      }

      // Convert stored data back to binary
      const ciphertext = CryptoUtils.base64ToArrayBuffer(record.ciphertext);
      const iv = CryptoUtils.base64ToUint8Array(record.iv);

      // Decrypt the data
      const decryptResult = await this.crypto.decrypt(ciphertext, iv);
      if (!decryptResult.success) {
        throw new Error('Failed to decrypt data');
      }

      return decryptResult.data;
    } catch (error) {
      console.error('Failed to load record:', error);
      return null;
    }
  }

  /**
   * Get all records of a specific type
   * @param {string} type - Record type
   * @returns {Promise<Array>} Array of decrypted records
   */
  async getRecordsByType(type) {
    if (!this.isUnlocked()) {
      throw new Error('Vault is locked');
    }

    try {
      const records = await this.getDataByIndex(DB_CONFIG.stores.records, 'type', type);
      const decryptedRecords = [];

      for (const record of records) {
        const decryptedData = await this.loadRecord(record.id);
        if (decryptedData) {
          decryptedRecords.push(decryptedData);
        }
      }

      return decryptedRecords;
    } catch (error) {
      console.error('Failed to get records by type:', error);
      return [];
    }
  }

  /**
   * Delete record
   * @param {string} id - Record ID
   * @returns {Promise<boolean>} Success status
   */
  async deleteRecord(id) {
    try {
      await this.deleteData(DB_CONFIG.stores.records, id);
      return true;
    } catch (error) {
      console.error('Failed to delete record:', error);
      return false;
    }
  }

  /**
   * Get record count by type
   * @param {string} type - Record type
   * @returns {Promise<number>} Count of records
   */
  async getRecordCount(type) {
    try {
      const records = await this.getDataByIndex(DB_CONFIG.stores.records, 'type', type);
      return records.length;
    } catch (error) {
      console.error('Failed to get record count:', error);
      return 0;
    }
  }

  /**
   * Search records by metadata
   * @param {string} query - Search query
   * @param {string|null} type - Optional type filter
   * @returns {Promise<Array>} Array of matching record IDs
   */
  async searchRecords(query, type = null) {
    try {
      const allRecords = type 
        ? await this.getDataByIndex(DB_CONFIG.stores.records, 'type', type)
        : await this.getAllData(DB_CONFIG.stores.records);

      const matchingIds = [];
      const queryLower = query.toLowerCase();

      for (const record of allRecords) {
        // Search in metadata
        const metadata = record.metadata || {};
        const metadataString = JSON.stringify(metadata).toLowerCase();
        
        if (metadataString.includes(queryLower)) {
          matchingIds.push(record.id);
        }
      }

      return matchingIds;
    } catch (error) {
      console.error('Search failed:', error);
      return [];
    }
  }

  /**
   * Export all data for backup
   * @returns {Promise<Object|null>} Backup data or null
   */
  async exportData() {
    if (!this.isUnlocked()) {
      throw new Error('Vault is locked');
    }

    try {
      const allRecords = await this.getAllData(DB_CONFIG.stores.records);
      const settings = await this.getAllData(DB_CONFIG.stores.settings);
      const authData = await this.getAuthData();

      return {
        version: DB_CONFIG.version,
        exportDate: new Date().toISOString(),
        records: allRecords,
        settings: settings,
        auth: authData
      };
    } catch (error) {
      console.error('Export failed:', error);
      return null;
    }
  }

  /**
   * Import data from backup
   * @param {Object} backupData - Backup data to import
   * @returns {Promise<boolean>} Success status
   */
  async importData(backupData) {
    if (!this.isUnlocked()) {
      throw new Error('Vault is locked');
    }

    try {
      // Clear existing data
      await this.clearStore(DB_CONFIG.stores.records);
      await this.clearStore(DB_CONFIG.stores.settings);

      // Import records
      if (backupData.records) {
        for (const record of backupData.records) {
          await this.putData(DB_CONFIG.stores.records, record);
        }
      }

      // Import settings
      if (backupData.settings) {
        for (const setting of backupData.settings) {
          await this.putData(DB_CONFIG.stores.settings, setting);
        }
      }

      return true;
    } catch (error) {
      console.error('Import failed:', error);
      return false;
    }
  }

  /**
   * Extract searchable metadata from data
   * @param {string} type - Record type
   * @param {Object} data - Record data
   * @returns {Object} Metadata object
   */
  extractMetadata(type, data) {
    const metadata = {
      type: type,
      createdAt: data.createdAt,
      updatedAt: data.updatedAt
    };

    switch (type) {
      case 'card':
        metadata.name = data.name;
        metadata.brand = data.brand;
        metadata.maskedNumber = data.maskedNumber;
        metadata.tags = data.tags;
        break;
      case 'bank':
        metadata.accountName = data.accountName;
        metadata.bankName = data.bankName;
        metadata.accountType = data.accountType;
        metadata.tags = data.tags;
        break;
      case 'document':
        metadata.title = data.title;
        metadata.originalFileName = data.originalFileName;
        metadata.fileSize = data.fileSize;
        metadata.tags = data.tags;
        break;
      case 'tag':
        metadata.label = data.label;
        metadata.color = data.color;
        break;
    }

    return metadata;
  }

  // Low-level database operations

  /**
   * Put data into store
   * @param {string} storeName - Store name
   * @param {Object} data - Data to store
   * @returns {Promise<void>}
   */
  putData(storeName, data) {
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction([storeName], 'readwrite');
      const store = transaction.objectStore(storeName);
      const request = store.put(data);

      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  /**
   * Get data from store
   * @param {string} storeName - Store name
   * @param {string} key - Key to retrieve
   * @returns {Promise<Object|null>}
   */
  getData(storeName, key) {
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction([storeName], 'readonly');
      const store = transaction.objectStore(storeName);
      const request = store.get(key);

      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
  }

  /**
   * Get all data from store
   * @param {string} storeName - Store name
   * @returns {Promise<Array>}
   */
  getAllData(storeName) {
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction([storeName], 'readonly');
      const store = transaction.objectStore(storeName);
      const request = store.getAll();

      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  }

  /**
   * Get data by index
   * @param {string} storeName - Store name
   * @param {string} indexName - Index name
   * @param {any} value - Value to search for
   * @returns {Promise<Array>}
   */
  getDataByIndex(storeName, indexName, value) {
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction([storeName], 'readonly');
      const store = transaction.objectStore(storeName);
      const index = store.index(indexName);
      const request = index.getAll(value);

      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  }

  /**
   * Delete data from store
   * @param {string} storeName - Store name
   * @param {string} key - Key to delete
   * @returns {Promise<void>}
   */
  deleteData(storeName, key) {
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction([storeName], 'readwrite');
      const store = transaction.objectStore(storeName);
      const request = store.delete(key);

      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  /**
   * Clear entire store
   * @param {string} storeName - Store name
   * @returns {Promise<void>}
   */
  clearStore(storeName) {
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction([storeName], 'readwrite');
      const store = transaction.objectStore(storeName);
      const request = store.clear();

      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  /**
   * Close database connection
   */
  close() {
    if (this.db) {
      this.db.close();
      this.db = null;
      this.isInitialized = false;
    }
  }
}

// Export the database manager
export { DatabaseManager, DB_CONFIG };