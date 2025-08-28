/**
 * Data Models for Vault Application
 * Defines the structure for all data types stored in the vault
 */

/**
 * Card model for storing payment card information
 */
class Card {
  constructor(data = {}) {
    this.id = data.id || this.generateId();
    this.name = data.name || '';
    this.brand = data.brand || 'visa'; // visa, mastercard, amex, discover, other
    this.maskedNumber = data.maskedNumber || '';
    this.fullNumber = data.fullNumber || ''; // Will be encrypted
    this.expiryMonth = data.expiryMonth || '';
    this.expiryYear = data.expiryYear || '';
    this.cvv = data.cvv || ''; // Will be encrypted
    this.holderName = data.holderName || '';
    this.billingAddress = data.billingAddress || {
      street: '',
      city: '',
      state: '',
      zipCode: '',
      country: ''
    }; // Will be encrypted
    this.notes = data.notes || '';
    this.tags = data.tags || [];
    this.createdAt = data.createdAt || new Date().toISOString();
    this.updatedAt = data.updatedAt || new Date().toISOString();
    this.isFavorite = data.isFavorite || false;
  }

  generateId() {
    return 'card_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
  }

  /**
   * Get masked card number for display
   * @returns {string} Masked card number (e.g., "**** **** **** 1234")
   */
  getMaskedNumber() {
    if (this.maskedNumber) {
      return this.maskedNumber;
    }
    
    if (this.fullNumber && this.fullNumber.length >= 4) {
      const lastFour = this.fullNumber.slice(-4);
      return `**** **** **** ${lastFour}`;
    }
    
    return '**** **** **** ****';
  }

  /**
   * Get card brand icon class
   * @returns {string} CSS class for brand icon
   */
  getBrandIcon() {
    const brandIcons = {
      visa: 'visa-icon',
      mastercard: 'mastercard-icon',
      amex: 'amex-icon',
      discover: 'discover-icon',
      other: 'card-icon'
    };
    return brandIcons[this.brand] || brandIcons.other;
  }

  /**
   * Get formatted expiry date
   * @returns {string} Formatted expiry (MM/YY)
   */
  getFormattedExpiry() {
    if (this.expiryMonth && this.expiryYear) {
      const month = this.expiryMonth.toString().padStart(2, '0');
      const year = this.expiryYear.toString().slice(-2);
      return `${month}/${year}`;
    }
    return 'MM/YY';
  }

  /**
   * Check if card is expired
   * @returns {boolean}
   */
  isExpired() {
    if (!this.expiryMonth || !this.expiryYear) return false;
    
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth() + 1;
    
    const expYear = parseInt(this.expiryYear);
    const expMonth = parseInt(this.expiryMonth);
    
    if (expYear < currentYear) return true;
    if (expYear === currentYear && expMonth < currentMonth) return true;
    
    return false;
  }

  /**
   * Validate card number using Luhn algorithm
   * @param {string} cardNumber - Card number to validate
   * @returns {boolean}
   */
  static validateCardNumber(cardNumber) {
    const cleanNumber = cardNumber.replace(/\D/g, '');
    
    if (cleanNumber.length < 13 || cleanNumber.length > 19) {
      return false;
    }
    
    let sum = 0;
    let isEven = false;
    
    for (let i = cleanNumber.length - 1; i >= 0; i--) {
      let digit = parseInt(cleanNumber.charAt(i));
      
      if (isEven) {
        digit *= 2;
        if (digit > 9) {
          digit -= 9;
        }
      }
      
      sum += digit;
      isEven = !isEven;
    }
    
    return sum % 10 === 0;
  }

  /**
   * Detect card brand from number
   * @param {string} cardNumber - Card number
   * @returns {string} Detected brand
   */
  static detectBrand(cardNumber) {
    const cleanNumber = cardNumber.replace(/\D/g, '');
    
    if (/^4/.test(cleanNumber)) return 'visa';
    if (/^5[1-5]/.test(cleanNumber) || /^2[2-7]/.test(cleanNumber)) return 'mastercard';
    if (/^3[47]/.test(cleanNumber)) return 'amex';
    if (/^6(?:011|5)/.test(cleanNumber)) return 'discover';
    
    return 'other';
  }

  /**
   * Update the updatedAt timestamp
   */
  touch() {
    this.updatedAt = new Date().toISOString();
  }

  /**
   * Convert to plain object for storage
   * @returns {Object}
   */
  toJSON() {
    return {
      id: this.id,
      name: this.name,
      brand: this.brand,
      maskedNumber: this.maskedNumber,
      fullNumber: this.fullNumber,
      expiryMonth: this.expiryMonth,
      expiryYear: this.expiryYear,
      cvv: this.cvv,
      holderName: this.holderName,
      billingAddress: this.billingAddress,
      notes: this.notes,
      tags: this.tags,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
      isFavorite: this.isFavorite
    };
  }
}

/**
 * Bank account model
 */
class Bank {
  constructor(data = {}) {
    this.id = data.id || this.generateId();
    this.accountName = data.accountName || '';
    this.bankName = data.bankName || '';
    this.accountNumber = data.accountNumber || ''; // Will be encrypted
    this.routingNumber = data.routingNumber || ''; // Will be encrypted
    this.ifscCode = data.ifscCode || ''; // Will be encrypted
    this.swiftCode = data.swiftCode || ''; // Will be encrypted
    this.accountType = data.accountType || 'checking'; // checking, savings, credit, other
    this.branch = data.branch || '';
    this.notes = data.notes || '';
    this.tags = data.tags || [];
    this.createdAt = data.createdAt || new Date().toISOString();
    this.updatedAt = data.updatedAt || new Date().toISOString();
    this.isFavorite = data.isFavorite || false;
  }

  generateId() {
    return 'bank_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
  }

  /**
   * Get masked account number for display
   * @returns {string} Masked account number
   */
  getMaskedAccountNumber() {
    if (!this.accountNumber) return '****';
    
    if (this.accountNumber.length <= 4) {
      return '*'.repeat(this.accountNumber.length);
    }
    
    const lastFour = this.accountNumber.slice(-4);
    const maskLength = Math.max(4, this.accountNumber.length - 4);
    return '*'.repeat(maskLength) + lastFour;
  }

  /**
   * Get account type display name
   * @returns {string}
   */
  getAccountTypeDisplay() {
    const types = {
      checking: 'Checking',
      savings: 'Savings',
      credit: 'Credit',
      other: 'Other'
    };
    return types[this.accountType] || 'Other';
  }

  /**
   * Update the updatedAt timestamp
   */
  touch() {
    this.updatedAt = new Date().toISOString();
  }

  /**
   * Convert to plain object for storage
   * @returns {Object}
   */
  toJSON() {
    return {
      id: this.id,
      accountName: this.accountName,
      bankName: this.bankName,
      accountNumber: this.accountNumber,
      routingNumber: this.routingNumber,
      ifscCode: this.ifscCode,
      swiftCode: this.swiftCode,
      accountType: this.accountType,
      branch: this.branch,
      notes: this.notes,
      tags: this.tags,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
      isFavorite: this.isFavorite
    };
  }
}

/**
 * Document model for PDF storage
 */
class Document {
  constructor(data = {}) {
    this.id = data.id || this.generateId();
    this.title = data.title || '';
    this.originalFileName = data.originalFileName || '';
    this.mimeType = data.mimeType || 'application/pdf';
    this.fileSize = data.fileSize || 0;
    this.encryptedBlob = data.encryptedBlob || null; // Encrypted file data
    this.iv = data.iv || null; // Encryption IV
    this.tags = data.tags || [];
    this.notes = data.notes || '';
    this.createdAt = data.createdAt || new Date().toISOString();
    this.updatedAt = data.updatedAt || new Date().toISOString();
    this.isFavorite = data.isFavorite || false;
    this.thumbnailData = data.thumbnailData || null; // Base64 thumbnail
  }

  generateId() {
    return 'doc_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
  }

  /**
   * Get formatted file size
   * @returns {string} Human-readable file size
   */
  getFormattedSize() {
    if (this.fileSize === 0) return '0 B';
    
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(this.fileSize) / Math.log(1024));
    const size = (this.fileSize / Math.pow(1024, i)).toFixed(1);
    
    return `${size} ${sizes[i]}`;
  }

  /**
   * Get file extension from original filename
   * @returns {string}
   */
  getFileExtension() {
    if (!this.originalFileName) return '';
    
    const lastDot = this.originalFileName.lastIndexOf('.');
    if (lastDot === -1) return '';
    
    return this.originalFileName.substring(lastDot + 1).toLowerCase();
  }

  /**
   * Check if document is a PDF
   * @returns {boolean}
   */
  isPDF() {
    return this.mimeType === 'application/pdf' || this.getFileExtension() === 'pdf';
  }

  /**
   * Update the updatedAt timestamp
   */
  touch() {
    this.updatedAt = new Date().toISOString();
  }

  /**
   * Convert to plain object for storage
   * @returns {Object}
   */
  toJSON() {
    return {
      id: this.id,
      title: this.title,
      originalFileName: this.originalFileName,
      mimeType: this.mimeType,
      fileSize: this.fileSize,
      encryptedBlob: this.encryptedBlob,
      iv: this.iv,
      tags: this.tags,
      notes: this.notes,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
      isFavorite: this.isFavorite,
      thumbnailData: this.thumbnailData
    };
  }
}

/**
 * Tag model for categorizing items
 */
class Tag {
  constructor(data = {}) {
    this.id = data.id || this.generateId();
    this.label = data.label || '';
    this.color = data.color || '#3b82f6';
    this.description = data.description || '';
    this.createdAt = data.createdAt || new Date().toISOString();
    this.updatedAt = data.updatedAt || new Date().toISOString();
  }

  generateId() {
    return 'tag_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
  }

  /**
   * Get predefined color options
   * @returns {Array} Array of color options
   */
  static getColorOptions() {
    return [
      { name: 'Blue', value: '#3b82f6' },
      { name: 'Green', value: '#10b981' },
      { name: 'Red', value: '#ef4444' },
      { name: 'Yellow', value: '#f59e0b' },
      { name: 'Purple', value: '#8b5cf6' },
      { name: 'Pink', value: '#ec4899' },
      { name: 'Indigo', value: '#6366f1' },
      { name: 'Gray', value: '#6b7280' },
      { name: 'Orange', value: '#f97316' },
      { name: 'Teal', value: '#14b8a6' }
    ];
  }

  /**
   * Update the updatedAt timestamp
   */
  touch() {
    this.updatedAt = new Date().toISOString();
  }

  /**
   * Convert to plain object for storage
   * @returns {Object}
   */
  toJSON() {
    return {
      id: this.id,
      label: this.label,
      color: this.color,
      description: this.description,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt
    };
  }
}

/**
 * Settings model for application configuration
 */
class Settings {
  constructor(data = {}) {
    this.lockTimeout = data.lockTimeout || 120000; // 2 minutes in milliseconds
    this.theme = data.theme || 'dark'; // dark, light, system
    this.biometricEnabled = data.biometricEnabled || false;
    this.autoBackup = data.autoBackup || false;
    this.backupFrequency = data.backupFrequency || 'weekly'; // daily, weekly, monthly
    this.showCardNumbers = data.showCardNumbers || false;
    this.requireAuthForCopy = data.requireAuthForCopy || true;
    this.searchHistory = data.searchHistory || [];
    this.lastBackupDate = data.lastBackupDate || null;
    this.createdAt = data.createdAt || new Date().toISOString();
    this.updatedAt = data.updatedAt || new Date().toISOString();
  }

  /**
   * Get lock timeout options
   * @returns {Array} Array of timeout options
   */
  static getLockTimeoutOptions() {
    return [
      { label: '30 seconds', value: 30000 },
      { label: '1 minute', value: 60000 },
      { label: '2 minutes', value: 120000 },
      { label: '5 minutes', value: 300000 },
      { label: '10 minutes', value: 600000 },
      { label: '30 minutes', value: 1800000 },
      { label: 'Never', value: 0 }
    ];
  }

  /**
   * Get theme options
   * @returns {Array} Array of theme options
   */
  static getThemeOptions() {
    return [
      { label: 'Dark', value: 'dark' },
      { label: 'Light', value: 'light' },
      { label: 'System', value: 'system' }
    ];
  }

  /**
   * Get backup frequency options
   * @returns {Array} Array of backup frequency options
   */
  static getBackupFrequencyOptions() {
    return [
      { label: 'Daily', value: 'daily' },
      { label: 'Weekly', value: 'weekly' },
      { label: 'Monthly', value: 'monthly' }
    ];
  }

  /**
   * Update the updatedAt timestamp
   */
  touch() {
    this.updatedAt = new Date().toISOString();
  }

  /**
   * Convert to plain object for storage
   * @returns {Object}
   */
  toJSON() {
    return {
      lockTimeout: this.lockTimeout,
      theme: this.theme,
      biometricEnabled: this.biometricEnabled,
      autoBackup: this.autoBackup,
      backupFrequency: this.backupFrequency,
      showCardNumbers: this.showCardNumbers,
      requireAuthForCopy: this.requireAuthForCopy,
      searchHistory: this.searchHistory,
      lastBackupDate: this.lastBackupDate,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt
    };
  }
}

/**
 * Encrypted storage record structure
 */
class EncryptedRecord {
  constructor(data = {}) {
    this.id = data.id;
    this.type = data.type; // 'card', 'bank', 'document', 'tag', 'settings'
    this.ciphertext = data.ciphertext; // Base64 encoded encrypted data
    this.iv = data.iv; // Base64 encoded IV
    this.createdAt = data.createdAt || new Date().toISOString();
    this.updatedAt = data.updatedAt || new Date().toISOString();
    this.metadata = data.metadata || {}; // Unencrypted metadata for indexing
  }

  /**
   * Convert to plain object for storage
   * @returns {Object}
   */
  toJSON() {
    return {
      id: this.id,
      type: this.type,
      ciphertext: this.ciphertext,
      iv: this.iv,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
      metadata: this.metadata
    };
  }
}

// Export all models
export {
  Card,
  Bank,
  Document,
  Tag,
  Settings,
  EncryptedRecord
};