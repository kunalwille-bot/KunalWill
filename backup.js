/**
 * Vault - Backup and Restore Module
 * Handles encrypted backup export and import functionality
 */

import { CryptoManager, CryptoUtils } from './crypto.js';
import { DatabaseManager } from './db.js';

/**
 * Backup Manager class for handling backup and restore operations
 */
export class BackupManager {
  constructor(databaseManager, cryptoManager) {
    this.db = databaseManager;
    this.crypto = cryptoManager;
    this.backupVersion = '1.0.0';
    this.backupMagicBytes = 'VAULT_BACKUP';
  }

  /**
   * Create encrypted backup of all vault data
   */
  async createBackup(options = {}) {
    const {
      includeSettings = true,
      includeDocuments = true,
      compressionLevel = 'medium'
    } = options;

    try {
      // Collect all data from database
      const backupData = await this.collectBackupData({
        includeSettings,
        includeDocuments
      });

      // Create backup metadata
      const metadata = {
        version: this.backupVersion,
        timestamp: new Date().toISOString(),
        itemCount: this.calculateItemCount(backupData),
        includeSettings,
        includeDocuments,
        appVersion: '1.0.0'
      };

      // Create backup payload
      const payload = {
        magic: this.backupMagicBytes,
        metadata,
        data: backupData
      };

      // Serialize and optionally compress
      let serializedData = JSON.stringify(payload);
      
      if (compressionLevel !== 'none') {
        serializedData = await this.compressData(serializedData, compressionLevel);
      }

      // Encrypt the backup
      const encryptedBackup = await this.crypto.encryptData(serializedData);

      // Create final backup structure
      const finalBackup = {
        magic: this.backupMagicBytes,
        version: this.backupVersion,
        timestamp: metadata.timestamp,
        encrypted: true,
        compressed: compressionLevel !== 'none',
        ciphertext: CryptoUtils.arrayBufferToBase64(encryptedBackup.ciphertext),
        iv: CryptoUtils.arrayBufferToBase64(encryptedBackup.iv),
        metadata: {
          itemCount: metadata.itemCount,
          includeSettings,
          includeDocuments
        }
      };

      return finalBackup;

    } catch (error) {
      console.error('Backup creation failed:', error);
      throw new Error('Failed to create backup: ' + error.message);
    }
  }

  /**
   * Collect all data from database for backup
   */
  async collectBackupData(options) {
    const { includeSettings, includeDocuments } = options;
    const data = {};

    try {
      // Get all records by type
      data.cards = await this.db.getRecordsByType('card');
      data.banks = await this.db.getRecordsByType('bank');
      data.tags = await this.db.getRecordsByType('tag');

      if (includeDocuments) {
        data.documents = await this.db.getRecordsByType('document');
      }

      if (includeSettings) {
        data.settings = await this.db.getRecordsByType('settings');
      }

      // Get authentication data (salt, etc.)
      data.auth = await this.db.getAuthData();

      return data;

    } catch (error) {
      console.error('Failed to collect backup data:', error);
      throw error;
    }
  }

  /**
   * Calculate total item count for metadata
   */
  calculateItemCount(data) {
    let count = 0;
    
    if (data.cards) count += data.cards.length;
    if (data.banks) count += data.banks.length;
    if (data.documents) count += data.documents.length;
    if (data.tags) count += data.tags.length;
    if (data.settings) count += data.settings.length;
    
    return count;
  }

  /**
   * Compress data using built-in compression
   */
  async compressData(data, level) {
    // For now, return data as-is
    // In a full implementation, you could use CompressionStream API
    // or a library like pako for gzip compression
    return data;
  }

  /**
   * Decompress data
   */
  async decompressData(data) {
    // For now, return data as-is
    // This would decompress data compressed by compressData
    return data;
  }

  /**
   * Export backup as downloadable file
   */
  async exportBackup(backup, filename = null) {
    try {
      const timestamp = new Date().toISOString().split('T')[0];
      const defaultFilename = `vault_backup_${timestamp}.vlt`;
      const finalFilename = filename || defaultFilename;

      // Convert backup to JSON string
      const backupJson = JSON.stringify(backup, null, 2);
      
      // Create blob and download
      const blob = new Blob([backupJson], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      
      const a = document.createElement('a');
      a.href = url;
      a.download = finalFilename;
      a.style.display = 'none';
      
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      
      // Clean up
      setTimeout(() => URL.revokeObjectURL(url), 100);
      
      return {
        success: true,
        filename: finalFilename,
        size: blob.size
      };

    } catch (error) {
      console.error('Backup export failed:', error);
      throw new Error('Failed to export backup: ' + error.message);
    }
  }

  /**
   * Import backup from file
   */
  async importBackupFromFile(file) {
    try {
      // Validate file
      if (!file.name.endsWith('.vlt')) {
        throw new Error('Invalid backup file format. Expected .vlt file.');
      }

      // Read file content
      const fileContent = await this.readFileAsText(file);
      
      // Parse backup
      const backup = JSON.parse(fileContent);
      
      // Validate and restore
      return await this.restoreFromBackup(backup);

    } catch (error) {
      console.error('Backup import failed:', error);
      throw new Error('Failed to import backup: ' + error.message);
    }
  }

  /**
   * Read file as text
   */
  readFileAsText(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      
      reader.onload = (e) => resolve(e.target.result);
      reader.onerror = () => reject(new Error('Failed to read file'));
      
      reader.readAsText(file);
    });
  }

  /**
   * Restore vault from backup
   */
  async restoreFromBackup(backup, options = {}) {
    const {
      overwriteExisting = false,
      skipSettings = false,
      skipDocuments = false
    } = options;

    try {
      // Validate backup structure
      this.validateBackupStructure(backup);

      // Decrypt backup data
      const decryptedData = await this.decryptBackup(backup);
      
      // Validate decrypted data
      this.validateBackupData(decryptedData);

      // Prepare for restore
      if (overwriteExisting) {
        await this.clearExistingData();
      }

      // Restore data
      const restoreResults = await this.restoreData(decryptedData, {
        skipSettings,
        skipDocuments
      });

      return {
        success: true,
        restored: restoreResults,
        metadata: backup.metadata
      };

    } catch (error) {
      console.error('Backup restore failed:', error);
      throw new Error('Failed to restore backup: ' + error.message);
    }
  }

  /**
   * Validate backup file structure
   */
  validateBackupStructure(backup) {
    if (!backup || typeof backup !== 'object') {
      throw new Error('Invalid backup file format');
    }

    if (backup.magic !== this.backupMagicBytes) {
      throw new Error('Invalid backup file - missing magic bytes');
    }

    if (!backup.version) {
      throw new Error('Invalid backup file - missing version');
    }

    if (!backup.ciphertext || !backup.iv) {
      throw new Error('Invalid backup file - missing encrypted data');
    }

    // Check version compatibility
    if (!this.isVersionCompatible(backup.version)) {
      throw new Error(`Incompatible backup version: ${backup.version}`);
    }
  }

  /**
   * Check if backup version is compatible
   */
  isVersionCompatible(version) {
    // For now, only support exact version match
    // In the future, you could implement version migration
    return version === this.backupVersion;
  }

  /**
   * Decrypt backup data
   */
  async decryptBackup(backup) {
    try {
      const ciphertext = CryptoUtils.base64ToArrayBuffer(backup.ciphertext);
      const iv = CryptoUtils.base64ToArrayBuffer(backup.iv);
      
      const decryptedData = await this.crypto.decryptData({ ciphertext, iv });
      
      // Decompress if needed
      let finalData = decryptedData;
      if (backup.compressed) {
        finalData = await this.decompressData(decryptedData);
      }
      
      return JSON.parse(finalData);

    } catch (error) {
      if (error.name === 'OperationError') {
        throw new Error('Invalid passphrase or corrupted backup');
      }
      throw error;
    }
  }

  /**
   * Validate decrypted backup data
   */
  validateBackupData(data) {
    if (!data || typeof data !== 'object') {
      throw new Error('Invalid backup data structure');
    }

    if (data.magic !== this.backupMagicBytes) {
      throw new Error('Invalid decrypted backup data');
    }

    if (!data.data || typeof data.data !== 'object') {
      throw new Error('Missing backup data section');
    }
  }

  /**
   * Clear existing data before restore
   */
  async clearExistingData() {
    try {
      // Clear all record types
      const recordTypes = ['card', 'bank', 'document', 'tag', 'settings'];
      
      for (const type of recordTypes) {
        const records = await this.db.getRecordsByType(type);
        for (const record of records) {
          await this.db.deleteRecord(record.id);
        }
      }

    } catch (error) {
      console.error('Failed to clear existing data:', error);
      throw error;
    }
  }

  /**
   * Restore data to database
   */
  async restoreData(backupData, options) {
    const { skipSettings, skipDocuments } = options;
    const results = {
      cards: 0,
      banks: 0,
      documents: 0,
      tags: 0,
      settings: 0,
      errors: []
    };

    try {
      const data = backupData.data;

      // Restore tags first (other items may reference them)
      if (data.tags) {
        for (const tag of data.tags) {
          try {
            await this.db.saveRecord('tag', tag);
            results.tags++;
          } catch (error) {
            results.errors.push(`Failed to restore tag ${tag.id}: ${error.message}`);
          }
        }
      }

      // Restore cards
      if (data.cards) {
        for (const card of data.cards) {
          try {
            await this.db.saveRecord('card', card);
            results.cards++;
          } catch (error) {
            results.errors.push(`Failed to restore card ${card.id}: ${error.message}`);
          }
        }
      }

      // Restore banks
      if (data.banks) {
        for (const bank of data.banks) {
          try {
            await this.db.saveRecord('bank', bank);
            results.banks++;
          } catch (error) {
            results.errors.push(`Failed to restore bank ${bank.id}: ${error.message}`);
          }
        }
      }

      // Restore documents (if not skipped)
      if (data.documents && !skipDocuments) {
        for (const document of data.documents) {
          try {
            await this.db.saveRecord('document', document);
            results.documents++;
          } catch (error) {
            results.errors.push(`Failed to restore document ${document.id}: ${error.message}`);
          }
        }
      }

      // Restore settings (if not skipped)
      if (data.settings && !skipSettings) {
        for (const setting of data.settings) {
          try {
            await this.db.saveRecord('settings', setting);
            results.settings++;
          } catch (error) {
            results.errors.push(`Failed to restore settings: ${error.message}`);
          }
        }
      }

      return results;

    } catch (error) {
      console.error('Data restore failed:', error);
      throw error;
    }
  }

  /**
   * Get backup statistics
   */
  async getBackupStats() {
    try {
      const data = await this.collectBackupData({
        includeSettings: true,
        includeDocuments: true
      });

      const stats = {
        totalItems: this.calculateItemCount(data),
        cards: data.cards?.length || 0,
        banks: data.banks?.length || 0,
        documents: data.documents?.length || 0,
        tags: data.tags?.length || 0,
        settings: data.settings?.length || 0,
        estimatedSize: this.estimateBackupSize(data)
      };

      return stats;

    } catch (error) {
      console.error('Failed to get backup stats:', error);
      throw error;
    }
  }

  /**
   * Estimate backup file size
   */
  estimateBackupSize(data) {
    try {
      const jsonString = JSON.stringify(data);
      const baseSize = new Blob([jsonString]).size;
      
      // Account for encryption overhead (roughly 20-30% increase)
      const encryptedSize = Math.ceil(baseSize * 1.25);
      
      return encryptedSize;

    } catch (error) {
      return 0;
    }
  }

  /**
   * Format file size for display
   */
  formatFileSize(bytes) {
    if (bytes === 0) return '0 Bytes';
    
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  /**
   * Verify backup integrity
   */
  async verifyBackup(backup) {
    try {
      // Basic structure validation
      this.validateBackupStructure(backup);
      
      // Try to decrypt (without restoring)
      const decryptedData = await this.decryptBackup(backup);
      
      // Validate decrypted data
      this.validateBackupData(decryptedData);
      
      return {
        valid: true,
        metadata: backup.metadata,
        itemCount: decryptedData.metadata.itemCount
      };

    } catch (error) {
      return {
        valid: false,
        error: error.message
      };
    }
  }

  /**
   * Create backup preview (metadata only)
   */
  getBackupPreview(backup) {
    try {
      return {
        version: backup.version,
        timestamp: backup.timestamp,
        encrypted: backup.encrypted,
        compressed: backup.compressed,
        metadata: backup.metadata
      };
    } catch (error) {
      throw new Error('Failed to read backup preview');
    }
  }
}

/**
 * Backup UI Helper class
 */
export class BackupUI {
  constructor(backupManager) {
    this.backupManager = backupManager;
  }

  /**
   * Show backup creation dialog
   */
  showCreateBackupDialog() {
    return new Promise((resolve) => {
      const modal = this.createBackupModal();
      document.body.appendChild(modal);
      
      // Handle form submission
      const form = modal.querySelector('#backup-form');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const formData = new FormData(form);
        const options = {
          includeSettings: formData.get('include-settings') === 'on',
          includeDocuments: formData.get('include-documents') === 'on',
          compressionLevel: formData.get('compression') || 'medium'
        };
        
        try {
          const backup = await this.backupManager.createBackup(options);
          await this.backupManager.exportBackup(backup);
          
          modal.remove();
          resolve({ success: true });
          
        } catch (error) {
          this.showError(modal, error.message);
        }
      });
      
      // Handle cancel
      modal.querySelector('.cancel-btn').addEventListener('click', () => {
        modal.remove();
        resolve({ success: false, cancelled: true });
      });
    });
  }

  /**
   * Create backup modal HTML
   */
  createBackupModal() {
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal">
        <div class="modal-header">
          <h2>Create Backup</h2>
        </div>
        <div class="modal-content">
          <form id="backup-form">
            <div class="form-group">
              <label>
                <input type="checkbox" name="include-settings" checked>
                Include Settings
              </label>
            </div>
            <div class="form-group">
              <label>
                <input type="checkbox" name="include-documents" checked>
                Include Documents
              </label>
            </div>
            <div class="form-group">
              <label for="compression">Compression:</label>
              <select name="compression" id="compression">
                <option value="none">None</option>
                <option value="medium" selected>Medium</option>
                <option value="high">High</option>
              </select>
            </div>
            <div class="backup-info">
              <p>This will create an encrypted backup file that can be used to restore your vault data.</p>
            </div>
            <div class="error-message" style="display: none;"></div>
          </form>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn-secondary cancel-btn">Cancel</button>
          <button type="submit" form="backup-form" class="btn-primary">Create Backup</button>
        </div>
      </div>
    `;
    
    return modal;
  }

  /**
   * Show error in modal
   */
  showError(modal, message) {
    const errorElement = modal.querySelector('.error-message');
    errorElement.textContent = message;
    errorElement.style.display = 'block';
  }

  /**
   * Show restore dialog
   */
  showRestoreDialog() {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.vlt';
      input.style.display = 'none';
      
      input.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) {
          resolve({ success: false, cancelled: true });
          return;
        }
        
        try {
          const result = await this.backupManager.importBackupFromFile(file);
          resolve({ success: true, result });
        } catch (error) {
          resolve({ success: false, error: error.message });
        }
      });
      
      document.body.appendChild(input);
      input.click();
      document.body.removeChild(input);
    });
  }
}