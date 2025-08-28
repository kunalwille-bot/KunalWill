/**
 * Vault - Security Module
 * Handles auto-lock, biometric authentication, input validation, and security features
 */

/**
 * Security Manager - handles auto-lock and security features
 */
class SecurityManager {
  constructor() {
    this.lockTimeout = 2 * 60 * 1000; // 2 minutes default
    this.lastActivity = Date.now();
    this.isLocked = false;
    this.lockTimer = null;
    this.activityEvents = ['mousedown', 'mousemove', 'keypress', 'scroll', 'touchstart', 'click'];
    this.onLockCallback = null;
    this.onUnlockCallback = null;
    
    this.init();
  }

  /**
   * Initialize security manager
   */
  init() {
    this.setupActivityListeners();
    this.startLockTimer();
    
    // Listen for visibility changes
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.handleVisibilityHidden();
      } else {
        this.handleVisibilityVisible();
      }
    });
    
    // Listen for page unload
    window.addEventListener('beforeunload', () => {
      this.clearSensitiveData();
    });
  }

  /**
   * Setup activity listeners for auto-lock
   */
  setupActivityListeners() {
    this.activityEvents.forEach(event => {
      document.addEventListener(event, () => {
        this.updateActivity();
      }, { passive: true });
    });
  }

  /**
   * Update last activity timestamp
   */
  updateActivity() {
    this.lastActivity = Date.now();
    
    if (!this.isLocked) {
      this.resetLockTimer();
    }
  }

  /**
   * Start the auto-lock timer
   */
  startLockTimer() {
    this.resetLockTimer();
  }

  /**
   * Reset the auto-lock timer
   */
  resetLockTimer() {
    if (this.lockTimer) {
      clearTimeout(this.lockTimer);
    }
    
    this.lockTimer = setTimeout(() => {
      this.lockVault();
    }, this.lockTimeout);
  }

  /**
   * Stop the auto-lock timer
   */
  stopLockTimer() {
    if (this.lockTimer) {
      clearTimeout(this.lockTimer);
      this.lockTimer = null;
    }
  }

  /**
   * Lock the vault
   */
  lockVault() {
    if (this.isLocked) return;
    
    this.isLocked = true;
    this.stopLockTimer();
    this.clearSensitiveData();
    
    if (this.onLockCallback) {
      this.onLockCallback();
    }
    
    console.log('[Security] Vault locked due to inactivity');
  }

  /**
   * Unlock the vault
   */
  unlockVault() {
    this.isLocked = false;
    this.updateActivity();
    this.startLockTimer();
    
    if (this.onUnlockCallback) {
      this.onUnlockCallback();
    }
    
    console.log('[Security] Vault unlocked');
  }

  /**
   * Set lock timeout in milliseconds
   */
  setLockTimeout(timeout) {
    this.lockTimeout = timeout;
    if (!this.isLocked) {
      this.resetLockTimer();
    }
  }

  /**
   * Set lock callback
   */
  setLockCallback(callback) {
    this.onLockCallback = callback;
  }

  /**
   * Set unlock callback
   */
  setUnlockCallback(callback) {
    this.onUnlockCallback = callback;
  }

  /**
   * Handle visibility hidden (tab switched/minimized)
   */
  handleVisibilityHidden() {
    // Immediately lock when tab is hidden for security
    setTimeout(() => {
      if (document.hidden && !this.isLocked) {
        this.lockVault();
      }
    }, 5000); // 5 second delay
  }

  /**
   * Handle visibility visible (tab focused)
   */
  handleVisibilityVisible() {
    this.updateActivity();
  }

  /**
   * Clear sensitive data from memory
   */
  clearSensitiveData() {
    // Clear any sensitive data from DOM
    const sensitiveElements = document.querySelectorAll('[data-sensitive]');
    sensitiveElements.forEach(element => {
      if (element.tagName === 'INPUT') {
        element.value = '';
      } else {
        element.textContent = '';
      }
    });
    
    // Clear clipboard if it contains sensitive data
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText('').catch(() => {
        // Ignore clipboard clear errors
      });
    }
  }

  /**
   * Get time until auto-lock
   */
  getTimeUntilLock() {
    if (this.isLocked) return 0;
    
    const elapsed = Date.now() - this.lastActivity;
    const remaining = Math.max(0, this.lockTimeout - elapsed);
    return remaining;
  }

  /**
   * Check if vault is locked
   */
  getIsLocked() {
    return this.isLocked;
  }
}

/**
 * Biometric Authentication Manager
 */
class BiometricManager {
  constructor() {
    this.isSupported = false;
    this.isEnabled = false;
    this.checkSupport();
  }

  /**
   * Check if biometric authentication is supported
   */
  async checkSupport() {
    try {
      if (window.PublicKeyCredential && 
          typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
        
        this.isSupported = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
        console.log('[Security] Biometric support:', this.isSupported);
      }
    } catch (error) {
      console.log('[Security] Biometric check failed:', error);
      this.isSupported = false;
    }
  }

  /**
   * Setup biometric authentication
   */
  async setupBiometric(userId) {
    if (!this.isSupported) {
      throw new Error('Biometric authentication is not supported on this device');
    }

    try {
      const credential = await navigator.credentials.create({
        publicKey: {
          challenge: crypto.getRandomValues(new Uint8Array(32)),
          rp: {
            name: 'Vault',
            id: window.location.hostname
          },
          user: {
            id: new TextEncoder().encode(userId),
            name: userId,
            displayName: 'Vault User'
          },
          pubKeyCredParams: [
            { alg: -7, type: 'public-key' }, // ES256
            { alg: -257, type: 'public-key' } // RS256
          ],
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            userVerification: 'required'
          },
          timeout: 60000,
          attestation: 'none'
        }
      });

      if (credential) {
        this.isEnabled = true;
        // Store credential ID for future authentication
        localStorage.setItem('vault_biometric_id', credential.id);
        return true;
      }
    } catch (error) {
      console.error('[Security] Biometric setup failed:', error);
      throw new Error('Failed to setup biometric authentication');
    }

    return false;
  }

  /**
   * Authenticate using biometrics
   */
  async authenticateBiometric() {
    if (!this.isSupported || !this.isEnabled) {
      throw new Error('Biometric authentication is not available');
    }

    const credentialId = localStorage.getItem('vault_biometric_id');
    if (!credentialId) {
      throw new Error('No biometric credential found');
    }

    try {
      const assertion = await navigator.credentials.get({
        publicKey: {
          challenge: crypto.getRandomValues(new Uint8Array(32)),
          allowCredentials: [{
            id: Uint8Array.from(atob(credentialId), c => c.charCodeAt(0)),
            type: 'public-key'
          }],
          userVerification: 'required',
          timeout: 60000
        }
      });

      return assertion !== null;
    } catch (error) {
      console.error('[Security] Biometric authentication failed:', error);
      throw new Error('Biometric authentication failed');
    }
  }

  /**
   * Disable biometric authentication
   */
  disableBiometric() {
    this.isEnabled = false;
    localStorage.removeItem('vault_biometric_id');
  }

  /**
   * Check if biometric is supported
   */
  getIsSupported() {
    return this.isSupported;
  }

  /**
   * Check if biometric is enabled
   */
  getIsEnabled() {
    return this.isEnabled && localStorage.getItem('vault_biometric_id') !== null;
  }
}

/**
 * Input Validation Utilities
 */
class InputValidator {
  /**
   * Validate credit card number using Luhn algorithm
   */
  static validateCardNumber(cardNumber) {
    const cleaned = cardNumber.replace(/\D/g, '');
    
    if (cleaned.length < 13 || cleaned.length > 19) {
      return { valid: false, error: 'Card number must be 13-19 digits' };
    }

    // Luhn algorithm
    let sum = 0;
    let isEven = false;
    
    for (let i = cleaned.length - 1; i >= 0; i--) {
      let digit = parseInt(cleaned[i]);
      
      if (isEven) {
        digit *= 2;
        if (digit > 9) {
          digit -= 9;
        }
      }
      
      sum += digit;
      isEven = !isEven;
    }
    
    const valid = sum % 10 === 0;
    return {
      valid,
      error: valid ? null : 'Invalid card number'
    };
  }

  /**
   * Validate CVV
   */
  static validateCVV(cvv, cardBrand = '') {
    const cleaned = cvv.replace(/\D/g, '');
    const expectedLength = cardBrand.toLowerCase() === 'amex' ? 4 : 3;
    
    if (cleaned.length !== expectedLength) {
      return {
        valid: false,
        error: `CVV must be ${expectedLength} digits`
      };
    }
    
    return { valid: true, error: null };
  }

  /**
   * Validate expiry date
   */
  static validateExpiryDate(month, year) {
    const currentDate = new Date();
    const currentYear = currentDate.getFullYear();
    const currentMonth = currentDate.getMonth() + 1;
    
    const expMonth = parseInt(month);
    const expYear = parseInt(year);
    
    if (expMonth < 1 || expMonth > 12) {
      return { valid: false, error: 'Invalid month' };
    }
    
    if (expYear < currentYear || (expYear === currentYear && expMonth < currentMonth)) {
      return { valid: false, error: 'Card has expired' };
    }
    
    if (expYear > currentYear + 20) {
      return { valid: false, error: 'Invalid expiry year' };
    }
    
    return { valid: true, error: null };
  }

  /**
   * Validate bank account number
   */
  static validateAccountNumber(accountNumber) {
    const cleaned = accountNumber.replace(/\D/g, '');
    
    if (cleaned.length < 8 || cleaned.length > 17) {
      return {
        valid: false,
        error: 'Account number must be 8-17 digits'
      };
    }
    
    return { valid: true, error: null };
  }

  /**
   * Validate routing number (US)
   */
  static validateRoutingNumber(routingNumber) {
    const cleaned = routingNumber.replace(/\D/g, '');
    
    if (cleaned.length !== 9) {
      return {
        valid: false,
        error: 'Routing number must be 9 digits'
      };
    }
    
    // ABA routing number checksum validation
    const digits = cleaned.split('').map(Number);
    const checksum = (
      3 * (digits[0] + digits[3] + digits[6]) +
      7 * (digits[1] + digits[4] + digits[7]) +
      (digits[2] + digits[5] + digits[8])
    ) % 10;
    
    const valid = checksum === 0;
    return {
      valid,
      error: valid ? null : 'Invalid routing number'
    };
  }

  /**
   * Validate IFSC code (India)
   */
  static validateIFSC(ifsc) {
    const ifscRegex = /^[A-Z]{4}0[A-Z0-9]{6}$/;
    const valid = ifscRegex.test(ifsc.toUpperCase());
    
    return {
      valid,
      error: valid ? null : 'Invalid IFSC code format'
    };
  }

  /**
   * Validate SWIFT code
   */
  static validateSWIFT(swift) {
    const swiftRegex = /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/;
    const valid = swiftRegex.test(swift.toUpperCase());
    
    return {
      valid,
      error: valid ? null : 'Invalid SWIFT code format'
    };
  }

  /**
   * Validate passphrase strength
   */
  static validatePassphrase(passphrase) {
    const minLength = 12;
    const errors = [];
    
    if (passphrase.length < minLength) {
      errors.push(`Passphrase must be at least ${minLength} characters`);
    }
    
    if (!/[a-z]/.test(passphrase)) {
      errors.push('Passphrase must contain lowercase letters');
    }
    
    if (!/[A-Z]/.test(passphrase)) {
      errors.push('Passphrase must contain uppercase letters');
    }
    
    if (!/[0-9]/.test(passphrase)) {
      errors.push('Passphrase must contain numbers');
    }
    
    if (!/[^a-zA-Z0-9]/.test(passphrase)) {
      errors.push('Passphrase must contain special characters');
    }
    
    // Check for common patterns
    const commonPatterns = [
      /123456/,
      /password/i,
      /qwerty/i,
      /(.)\1{3,}/ // repeated characters
    ];
    
    for (const pattern of commonPatterns) {
      if (pattern.test(passphrase)) {
        errors.push('Passphrase contains common patterns');
        break;
      }
    }
    
    return {
      valid: errors.length === 0,
      errors,
      strength: this.calculatePassphraseStrength(passphrase)
    };
  }

  /**
   * Calculate passphrase strength score
   */
  static calculatePassphraseStrength(passphrase) {
    let score = 0;
    
    // Length bonus
    score += Math.min(passphrase.length * 2, 50);
    
    // Character variety bonus
    if (/[a-z]/.test(passphrase)) score += 10;
    if (/[A-Z]/.test(passphrase)) score += 10;
    if (/[0-9]/.test(passphrase)) score += 10;
    if (/[^a-zA-Z0-9]/.test(passphrase)) score += 15;
    
    // Entropy bonus
    const uniqueChars = new Set(passphrase).size;
    score += uniqueChars * 2;
    
    // Penalty for common patterns
    if (/(.)\1{2,}/.test(passphrase)) score -= 10;
    if (/123|abc|qwe/i.test(passphrase)) score -= 15;
    
    return Math.max(0, Math.min(100, score));
  }

  /**
   * Sanitize input to prevent XSS
   */
  static sanitizeInput(input) {
    if (typeof input !== 'string') {
      return input;
    }
    
    return input
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#x27;')
      .replace(/\//g, '&#x2F;');
  }

  /**
   * Validate file upload
   */
  static validateFileUpload(file, allowedTypes = ['application/pdf'], maxSize = 10 * 1024 * 1024) {
    const errors = [];
    
    if (!allowedTypes.includes(file.type)) {
      errors.push(`File type ${file.type} is not allowed`);
    }
    
    if (file.size > maxSize) {
      errors.push(`File size exceeds ${Math.round(maxSize / 1024 / 1024)}MB limit`);
    }
    
    return {
      valid: errors.length === 0,
      errors
    };
  }
}

/**
 * Security Utilities
 */
class SecurityUtils {
  /**
   * Generate secure random string
   */
  static generateSecureRandom(length = 32) {
    const array = new Uint8Array(length);
    crypto.getRandomValues(array);
    return Array.from(array, byte => byte.toString(16).padStart(2, '0')).join('');
  }

  /**
   * Check if running in secure context
   */
  static isSecureContext() {
    return window.isSecureContext || location.protocol === 'https:' || location.hostname === 'localhost';
  }

  /**
   * Detect if running in private/incognito mode
   */
  static async detectPrivateMode() {
    try {
      // Try to use storage quota API
      if ('storage' in navigator && 'estimate' in navigator.storage) {
        const estimate = await navigator.storage.estimate();
        return estimate.quota < 120000000; // Less than ~120MB suggests private mode
      }
      
      // Fallback: try to access indexedDB
      return new Promise((resolve) => {
        const db = indexedDB.open('test');
        db.onerror = () => resolve(true);
        db.onsuccess = () => {
          indexedDB.deleteDatabase('test');
          resolve(false);
        };
      });
    } catch (error) {
      return false;
    }
  }

  /**
   * Get security recommendations
   */
  static getSecurityRecommendations() {
    const recommendations = [];
    
    if (!this.isSecureContext()) {
      recommendations.push({
        type: 'warning',
        message: 'Use HTTPS for better security'
      });
    }
    
    if (!navigator.storage || !navigator.storage.persist) {
      recommendations.push({
        type: 'info',
        message: 'Enable persistent storage for better data protection'
      });
    }
    
    recommendations.push({
      type: 'info',
      message: 'Enable device encryption for maximum security'
    });
    
    recommendations.push({
      type: 'info',
      message: 'Use a strong, unique passphrase'
    });
    
    recommendations.push({
      type: 'info',
      message: 'Regularly backup your encrypted data'
    });
    
    return recommendations;
  }
}

// Export classes
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    SecurityManager,
    BiometricManager,
    InputValidator,
    SecurityUtils
  };
} else {
  window.SecurityManager = SecurityManager;
  window.BiometricManager = BiometricManager;
  window.InputValidator = InputValidator;
  window.SecurityUtils = SecurityUtils;
}

console.log('[Security] Security module loaded');