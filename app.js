/**
 * Vault - Main Application Module
 * Handles application initialization, state management, and UI coordination
 */

import { DatabaseManager } from './db.js';
import { CryptoManager } from './crypto.js';
import { Card, Bank, Document, Tag, Settings } from './models.js';
import { PDFManager, PDFViewer } from './pdf.js';
import { BackupManager, BackupUI } from './backup.js';
import {
  ModalManager,
  CardFormHandler,
  BankFormHandler,
  DocumentFormHandler,
  ClipboardHandler,
  ToastManager
} from './ui.js';
import {
  SecurityManager,
  BiometricManager,
  InputValidator,
  SecurityUtils
} from './security.js';

/**
 * Main Vault Application Class
 */
export class VaultApp {
  constructor() {
    // Core managers
    this.db = new DatabaseManager();
    this.crypto = new CryptoManager();
    this.pdfManager = new PDFManager();
    this.backupManager = new BackupManager(this.db, this.crypto);
    
    // Security managers
    this.security = new SecurityManager();
    this.biometric = new BiometricManager();
    
    // UI managers
    this.modal = new ModalManager();
    this.toast = new ToastManager();
    this.clipboard = new ClipboardHandler();
    this.pdfViewer = new PDFViewer();
    this.backupUI = new BackupUI(this.backupManager, this.modal, this.toast);
    
    // Form handlers
    this.cardForm = new CardFormHandler(this.modal, this.saveCard.bind(this));
    this.bankForm = new BankFormHandler(this.modal, this.saveBank.bind(this));
    this.documentForm = new DocumentFormHandler(this.modal, this.pdfManager, this.saveDocument.bind(this));
    
    // Application state
    this.isLocked = true;
    this.isFirstTime = false;
    this.currentSection = 'dashboard';
    this.searchQuery = '';
    this.selectedTags = [];
    this.autoLockTimer = null;
    this.lastActivity = Date.now();
    
    // Data cache
    this.cards = [];
    this.banks = [];
    this.documents = [];
    this.tags = [];
    this.settings = new Settings();
    
    // DOM elements
    this.elements = {};
    
    // Initialize application
    this.init();
  }

  /**
   * Initialize the application
   */
  async init() {
    try {
      // Cache DOM elements
      this.cacheElements();
      
      // Setup event listeners
      this.setupEventListeners();
      
      // Setup security features
      this.setupSecurity();
      
      // Initialize database
      await this.db.init();
      
      // Check if first time setup
      this.isFirstTime = await this.db.isFirstTimeSetup();
      
      // Show security recommendations if needed
      this.showSecurityRecommendations();
      
      // Show appropriate screen
      if (this.isFirstTime) {
        this.showSetupScreen();
      } else {
        this.showUnlockScreen();
      }
      
      // Hide loading screen
      this.hideLoadingScreen();
      
    } catch (error) {
      console.error('Failed to initialize app:', error);
      this.showError('Failed to initialize application');
    }
  }

  /**
   * Cache DOM elements for performance
   */
  cacheElements() {
    this.elements = {
      // Screens
      loadingScreen: document.getElementById('loading-screen'),
      authScreen: document.getElementById('auth-screen'),
      mainApp: document.getElementById('main-app'),
      
      // Auth forms
      setupForm: document.getElementById('setup-form'),
      unlockForm: document.getElementById('unlock-form'),
      setupPassphrase: document.getElementById('setup-passphrase'),
      setupConfirm: document.getElementById('setup-confirm'),
      unlockPassphrase: document.getElementById('unlock-passphrase'),
      
      // Navigation
      navItems: document.querySelectorAll('.nav-item'),
      
      // Sections
      dashboardSection: document.getElementById('dashboard-section'),
      cardsSection: document.getElementById('cards-section'),
      banksSection: document.getElementById('banks-section'),
      documentsSection: document.getElementById('documents-section'),
      tagsSection: document.getElementById('tags-section'),
      
      // Content areas
      dashboardContent: document.getElementById('dashboard-content'),
      cardsContent: document.getElementById('cards-content'),
      banksContent: document.getElementById('banks-content'),
      documentsContent: document.getElementById('documents-content'),
      tagsContent: document.getElementById('tags-content'),
      
      // Controls
      searchInput: document.getElementById('search-input'),
      addButton: document.getElementById('add-button'),
      lockButton: document.getElementById('lock-button'),
      settingsButton: document.getElementById('settings-button'),
      
      // Containers
      toastContainer: document.getElementById('toast-container')
    };
  }

  /**
   * Setup event listeners
   */
  setupEventListeners() {
    // Auth forms
    if (this.elements.setupForm) {
      this.elements.setupForm.addEventListener('submit', this.handleSetup.bind(this));
    }
    
    if (this.elements.unlockForm) {
      this.elements.unlockForm.addEventListener('submit', this.handleUnlock.bind(this));
    }
    
    // Biometric authentication
    const biometricBtn = document.getElementById('biometric-btn');
    if (biometricBtn) {
      biometricBtn.addEventListener('click', this.handleBiometricUnlock.bind(this));
    }
    
    // Navigation
    this.elements.navItems.forEach(item => {
      item.addEventListener('click', (e) => {
        e.preventDefault();
        const section = item.dataset.section;
        this.showSection(section);
      });
    });
    
    // Search
    if (this.elements.searchInput) {
      this.elements.searchInput.addEventListener('input', (e) => {
        this.searchQuery = e.target.value;
        this.refreshCurrentSection();
      });
    }
    
    // Add button
    if (this.elements.addButton) {
      this.elements.addButton.addEventListener('click', this.handleAddClick.bind(this));
    }
    
    // Lock button
    if (this.elements.lockButton) {
      this.elements.lockButton.addEventListener('click', this.lockVault.bind(this));
    }
    
    // Settings button
    if (this.elements.settingsButton) {
      this.elements.settingsButton.addEventListener('click', this.showSettings.bind(this));
    }
    
    // Activity tracking for auto-lock
    document.addEventListener('mousedown', this.updateActivity.bind(this));
    document.addEventListener('keydown', this.updateActivity.bind(this));
    document.addEventListener('touchstart', this.updateActivity.bind(this));
    
    // Keyboard shortcuts
    document.addEventListener('keydown', this.handleKeyboardShortcuts.bind(this));
    
    // Theme detection
    if (window.matchMedia) {
      window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', this.handleThemeChange.bind(this));
    }
  }

  /**
   * Handle first-time setup
   */
  async handleSetup(e) {
    e.preventDefault();
    
    const passphrase = this.elements.setupPassphrase.value;
    const confirm = this.elements.setupConfirm.value;
    
    // Validate passphrase strength
    const validation = InputValidator.validatePassphrase(passphrase);
    if (!validation.valid) {
      this.showError(validation.errors.join('\n'));
      return;
    }
    
    if (passphrase !== confirm) {
      this.showError('Passphrases do not match');
      return;
    }
    
    try {
      // Setup crypto and database
      await this.crypto.setup(passphrase);
      await this.db.setup(this.crypto);
      
      // Initialize default settings
      this.settings = new Settings();
      await this.saveSettings();
      
      this.isLocked = false;
      this.showMainApp();
      
      // Setup security features after unlock
      this.security.unlockVault();
      
      this.toast.show('Vault setup completed successfully!', 'success');
      
    } catch (error) {
      console.error('Setup failed:', error);
      this.showError('Failed to setup vault: ' + error.message);
    }
  }

  /**
   * Handle vault unlock
   */
  async handleUnlock(e) {
    e.preventDefault();
    
    const passphrase = this.elements.unlockPassphrase.value;
    
    try {
      // Unlock crypto and database
      await this.crypto.unlock(passphrase);
      await this.db.unlock(this.crypto);
      
      // Load settings
      await this.loadSettings();
      
      this.isLocked = false;
      this.showMainApp();
      
      // Setup security features after unlock
      this.security.unlockVault();
      
      // Load initial data
      await this.loadAllData();
      
      this.toast.show('Vault unlocked successfully!', 'success');
      
    } catch (error) {
      console.error('Unlock failed:', error);
      this.showError('Invalid passphrase');
      this.elements.unlockPassphrase.value = '';
    }
  }

  /**
   * Handle biometric unlock
   */
  async handleBiometricUnlock() {
    try {
      const success = await this.biometric.authenticate();
      if (success) {
        // Get stored passphrase hash for verification
        const isValid = await this.crypto.verifyBiometric();
        if (isValid) {
          await this.db.unlock(this.crypto);
          await this.loadSettings();
          
          this.isLocked = false;
          this.showMainApp();
          this.security.unlockVault();
          
          // Load initial data
          await this.loadAllData();
          
          this.toast.show('Vault unlocked with biometrics!', 'success');
        } else {
          this.showError('Biometric verification failed');
        }
      }
    } catch (error) {
      console.error('Biometric unlock failed:', error);
      this.showError('Biometric unlock failed: ' + error.message);
    }
  }

  /**
   * Lock the vault
   */
  async lockVault() {
    try {
      // Clear sensitive data from memory
      this.clearData();
      
      // Lock crypto and database
      this.crypto.lock();
      this.db.lock();
      
      this.isLocked = true;
      
      // Lock security manager
      this.security.lockVault();
      
      // Show unlock screen
      this.showUnlockScreen();
      
      this.toast.show('Vault locked', 'info');
      
    } catch (error) {
      console.error('Lock failed:', error);
      this.showError('Failed to lock vault');
    }
  }

  /**
   * Load all data from database
   */
  async loadAllData() {
    try {
      // Load cards
      const cardRecords = await this.db.getRecordsByType('card');
      this.cards = cardRecords.map(record => new Card(record));
      
      // Load banks
      const bankRecords = await this.db.getRecordsByType('bank');
      this.banks = bankRecords.map(record => new Bank(record));
      
      // Load documents
      const documentRecords = await this.db.getRecordsByType('document');
      this.documents = documentRecords.map(record => new Document(record));
      
      // Load tags
      const tagRecords = await this.db.getRecordsByType('tag');
      this.tags = tagRecords.map(record => new Tag(record));
      
      // Refresh current section
      this.refreshCurrentSection();
      
    } catch (error) {
      console.error('Failed to load data:', error);
      this.showError('Failed to load data');
    }
  }

  /**
   * Clear sensitive data from memory
   */
  clearData() {
    this.cards = [];
    this.banks = [];
    this.documents = [];
    this.tags = [];
    
    // Clear content areas
    Object.values(this.elements).forEach(element => {
      if (element && element.classList && element.classList.contains('content')) {
        element.innerHTML = '';
      }
    });
  }

  /**
   * Save card with validation
   */
  async saveCard(cardData) {
    try {
      // Validate card data
      const validation = this.validateCardData(cardData);
      if (!validation.valid) {
        this.showError(validation.errors.join('\n'));
        return;
      }
      
      const card = cardData instanceof Card ? cardData : new Card(cardData);
      await this.db.saveRecord(card);
      
      // Update local cache
      const existingIndex = this.cards.findIndex(c => c.id === card.id);
      if (existingIndex >= 0) {
        this.cards[existingIndex] = card;
      } else {
        this.cards.push(card);
      }
      
      this.refreshCurrentSection();
      this.toast.show('Card saved successfully', 'success');
      
    } catch (error) {
      console.error('Failed to save card:', error);
      throw new Error('Failed to save card');
    }
  }

  /**
   * Validate card data
   */
  validateCardData(cardData) {
    const errors = [];
    
    // Validate card number
    if (!InputValidator.validateCreditCardNumber(cardData.fullNumber)) {
      errors.push('Invalid credit card number');
    }
    
    // Validate CVV
    if (!InputValidator.validateCVV(cardData.cvv, cardData.brand)) {
      errors.push('Invalid CVV');
    }
    
    // Validate expiry
    if (!InputValidator.validateExpiryDate(cardData.expiry)) {
      errors.push('Invalid expiry date');
    }
    
    // Validate required fields
    if (!cardData.name || cardData.name.trim().length === 0) {
      errors.push('Card name is required');
    }
    
    if (!cardData.holderName || cardData.holderName.trim().length === 0) {
      errors.push('Cardholder name is required');
    }
    
    return {
      valid: errors.length === 0,
      errors
    };
  }

  /**
   * Save bank with validation
   */
  async saveBank(bankData) {
    try {
      // Validate bank data
      const validation = this.validateBankData(bankData);
      if (!validation.valid) {
        this.showError(validation.errors.join('\n'));
        return;
      }
      
      const bank = bankData instanceof Bank ? bankData : new Bank(bankData);
      await this.db.saveRecord(bank);
      
      // Update local cache
      const existingIndex = this.banks.findIndex(b => b.id === bank.id);
      if (existingIndex >= 0) {
        this.banks[existingIndex] = bank;
      } else {
        this.banks.push(bank);
      }
      
      this.refreshCurrentSection();
      this.toast.show('Bank account saved successfully', 'success');
      
    } catch (error) {
      console.error('Failed to save bank:', error);
      throw new Error('Failed to save bank account');
    }
  }

  /**
   * Validate bank data
   */
  validateBankData(bankData) {
    const errors = [];
    
    // Validate account number
    if (!InputValidator.validateBankAccountNumber(bankData.accountNumber)) {
      errors.push('Invalid bank account number');
    }
    
    // Validate routing number if provided
    if (bankData.routingNumber && !InputValidator.validateRoutingNumber(bankData.routingNumber)) {
      errors.push('Invalid routing number');
    }
    
    // Validate IFSC code if provided
    if (bankData.ifscCode && !InputValidator.validateIFSCCode(bankData.ifscCode)) {
      errors.push('Invalid IFSC code');
    }
    
    // Validate required fields
    if (!bankData.accountName || bankData.accountName.trim().length === 0) {
      errors.push('Account name is required');
    }
    
    if (!bankData.bankName || bankData.bankName.trim().length === 0) {
      errors.push('Bank name is required');
    }
    
    if (!bankData.accountType || bankData.accountType.trim().length === 0) {
      errors.push('Account type is required');
    }
    
    return {
      valid: errors.length === 0,
      errors
    };
  }

  /**
   * Save document with validation
   */
  async saveDocument(documentData) {
    try {
      // Validate document data
      const validation = this.validateDocumentData(documentData);
      if (!validation.valid) {
        this.showError(validation.errors.join('\n'));
        return;
      }
      
      const document = documentData instanceof Document ? documentData : new Document(documentData);
      await this.db.saveRecord(document);
      
      // Update local cache
      const existingIndex = this.documents.findIndex(d => d.id === document.id);
      if (existingIndex >= 0) {
        this.documents[existingIndex] = document;
      } else {
        this.documents.push(document);
      }
      
      this.refreshCurrentSection();
      this.toast.show('Document saved successfully', 'success');
      
    } catch (error) {
      console.error('Failed to save document:', error);
      throw new Error('Failed to save document');
    }
  }

  /**
   * Validate document data
   */
  validateDocumentData(documentData) {
    const errors = [];
    
    // Validate required fields
    if (!documentData.title || documentData.title.trim().length === 0) {
      errors.push('Document title is required');
    }
    
    // Validate file data if it's a new document
    if (!documentData.id && (!documentData.fileData || documentData.fileData.length === 0)) {
      errors.push('Document file is required');
    }
    
    // Validate file size (max 10MB)
    if (documentData.fileData && documentData.fileData.length > 10 * 1024 * 1024) {
      errors.push('Document file size must be less than 10MB');
    }
    
    // Validate file type (only PDF for now)
    if (documentData.mimeType && !documentData.mimeType.includes('pdf')) {
      errors.push('Only PDF documents are supported');
    }
    
    return {
      valid: errors.length === 0,
      errors
    };
  }

  /**
   * Delete item
   */
  async deleteItem(type, id) {
    const confirmed = await this.modal.confirm(
      `Are you sure you want to delete this ${type}? This action cannot be undone.`,
      'Confirm Delete'
    );
    
    if (!confirmed) return;
    
    try {
      await this.db.deleteRecord(id);
      
      // Update local cache
      switch (type) {
        case 'card':
          this.cards = this.cards.filter(c => c.id !== id);
          break;
        case 'bank':
          this.banks = this.banks.filter(b => b.id !== id);
          break;
        case 'document':
          this.documents = this.documents.filter(d => d.id !== id);
          break;
        case 'tag':
          this.tags = this.tags.filter(t => t.id !== id);
          break;
      }
      
      this.refreshCurrentSection();
      this.toast.show(`${type.charAt(0).toUpperCase() + type.slice(1)} deleted successfully`, 'success');
      
    } catch (error) {
      console.error(`Failed to delete ${type}:`, error);
      this.showError(`Failed to delete ${type}`);
    }
  }

  /**
   * Load settings
   */
  async loadSettings() {
    try {
      const settingsData = await this.db.getSettings();
      if (settingsData) {
        this.settings = new Settings(settingsData);
      }
      
      // Apply theme
      this.applyTheme();
      
    } catch (error) {
      console.error('Failed to load settings:', error);
    }
  }

  /**
   * Save settings
   */
  async saveSettings() {
    try {
      await this.db.saveSettings(this.settings.toJSON());
      this.applyTheme();
      
    } catch (error) {
      console.error('Failed to save settings:', error);
      throw error;
    }
  }

  /**
   * Show section
   */
  showSection(sectionName) {
    // Update navigation
    this.elements.navItems.forEach(item => {
      item.classList.toggle('active', item.dataset.section === sectionName);
    });
    
    // Hide all sections
    Object.values(this.elements).forEach(element => {
      if (element && element.id && element.id.endsWith('-section')) {
        element.style.display = 'none';
      }
    });
    
    // Show target section
    const targetSection = document.getElementById(`${sectionName}-section`);
    if (targetSection) {
      targetSection.style.display = 'block';
    }
    
    this.currentSection = sectionName;
    this.refreshCurrentSection();
  }

  /**
   * Refresh current section content
   */
  refreshCurrentSection() {
    switch (this.currentSection) {
      case 'dashboard':
        this.renderDashboard();
        break;
      case 'cards':
        this.renderCards();
        break;
      case 'banks':
        this.renderBanks();
        break;
      case 'documents':
        this.renderDocuments();
        break;
      case 'tags':
        this.renderTags();
        break;
    }
  }

  /**
   * Render dashboard
   */
  renderDashboard() {
    if (!this.elements.dashboardContent) return;
    
    const recentCards = this.cards.slice(0, 3);
    const recentBanks = this.banks.slice(0, 3);
    const recentDocuments = this.documents.slice(0, 3);
    
    this.elements.dashboardContent.innerHTML = `
      <div class="dashboard-stats">
        <div class="stat-card">
          <div class="stat-number">${this.cards.length}</div>
          <div class="stat-label">Cards</div>
        </div>
        <div class="stat-card">
          <div class="stat-number">${this.banks.length}</div>
          <div class="stat-label">Banks</div>
        </div>
        <div class="stat-card">
          <div class="stat-number">${this.documents.length}</div>
          <div class="stat-label">Documents</div>
        </div>
        <div class="stat-card">
          <div class="stat-number">${this.tags.length}</div>
          <div class="stat-label">Tags</div>
        </div>
      </div>
      
      <div class="dashboard-sections">
        <div class="dashboard-section">
          <h3>Recent Cards</h3>
          <div class="recent-items">
            ${recentCards.map(card => this.renderCardTile(card)).join('')}
          </div>
        </div>
        
        <div class="dashboard-section">
          <h3>Recent Banks</h3>
          <div class="recent-items">
            ${recentBanks.map(bank => this.renderBankTile(bank)).join('')}
          </div>
        </div>
        
        <div class="dashboard-section">
          <h3>Recent Documents</h3>
          <div class="recent-items">
            ${recentDocuments.map(doc => this.renderDocumentTile(doc)).join('')}
          </div>
        </div>
      </div>
    `;
  }

  /**
   * Render cards section
   */
  renderCards() {
    if (!this.elements.cardsContent) return;
    
    const filteredCards = this.filterItems(this.cards);
    
    this.elements.cardsContent.innerHTML = `
      <div class="cards-grid">
        ${filteredCards.map(card => this.renderCardTile(card, true)).join('')}
      </div>
    `;
    
    // Setup card interactions
    this.setupCardInteractions();
  }

  /**
   * Render banks section
   */
  renderBanks() {
    if (!this.elements.banksContent) return;
    
    const filteredBanks = this.filterItems(this.banks);
    
    this.elements.banksContent.innerHTML = `
      <div class="banks-list">
        ${filteredBanks.map(bank => this.renderBankTile(bank, true)).join('')}
      </div>
    `;
    
    // Setup bank interactions
    this.setupBankInteractions();
  }

  /**
   * Render documents section
   */
  renderDocuments() {
    if (!this.elements.documentsContent) return;
    
    const filteredDocuments = this.filterItems(this.documents);
    
    this.elements.documentsContent.innerHTML = `
      <div class="documents-grid">
        ${filteredDocuments.map(doc => this.renderDocumentTile(doc, true)).join('')}
      </div>
    `;
    
    // Setup document interactions
    this.setupDocumentInteractions();
  }

  /**
   * Render tags section
   */
  renderTags() {
    if (!this.elements.tagsContent) return;
    
    const filteredTags = this.filterItems(this.tags);
    
    this.elements.tagsContent.innerHTML = `
      <div class="tags-grid">
        ${filteredTags.map(tag => this.renderTagTile(tag)).join('')}
      </div>
    `;
  }

  /**
   * Filter items based on search and tags
   */
  filterItems(items) {
    return items.filter(item => {
      // Search filter
      if (this.searchQuery) {
        const searchLower = this.searchQuery.toLowerCase();
        const searchableText = this.getSearchableText(item).toLowerCase();
        if (!searchableText.includes(searchLower)) {
          return false;
        }
      }
      
      // Tag filter
      if (this.selectedTags.length > 0) {
        if (!item.tags || !this.selectedTags.some(tag => item.tags.includes(tag))) {
          return false;
        }
      }
      
      return true;
    });
  }

  /**
   * Get searchable text from item
   */
  getSearchableText(item) {
    if (item instanceof Card) {
      return `${item.name} ${item.holderName} ${item.brand} ${item.maskedNumber}`;
    } else if (item instanceof Bank) {
      return `${item.accountName} ${item.bankName} ${item.accountType} ${item.maskedAccountNumber}`;
    } else if (item instanceof Document) {
      return `${item.title} ${item.tags.join(' ')}`;
    } else if (item instanceof Tag) {
      return item.label;
    }
    return '';
  }

  /**
   * Render card tile
   */
  renderCardTile(card, showActions = false) {
    return `
      <div class="card-tile" data-id="${card.id}">
        <div class="card-header">
          <div class="card-brand">${this.getCardBrandIcon(card.brand)}</div>
          <div class="card-name">${this.escapeHtml(card.name)}</div>
          ${showActions ? `
            <div class="card-actions">
              <button class="btn-icon edit-card" title="Edit">
                <svg viewBox="0 0 24 24" fill="currentColor">
                  <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/>
                </svg>
              </button>
              <button class="btn-icon delete-card" title="Delete">
                <svg viewBox="0 0 24 24" fill="currentColor">
                  <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/>
                </svg>
              </button>
            </div>
          ` : ''}
        </div>
        <div class="card-number">${card.maskedNumber}</div>
        <div class="card-details">
          <div class="card-holder">${this.escapeHtml(card.holderName)}</div>
          <div class="card-expiry">${card.expiry}</div>
        </div>
        ${showActions ? `
          <div class="card-copy-actions">
            <button class="copy-btn" data-copy="${card.fullNumber}" title="Hold to copy full number">
              Copy Number
            </button>
            <button class="copy-btn" data-copy="${card.cvv}" title="Hold to copy CVV">
              Copy CVV
            </button>
          </div>
        ` : ''}
      </div>
    `;
  }

  /**
   * Render bank tile
   */
  renderBankTile(bank, showActions = false) {
    return `
      <div class="bank-tile" data-id="${bank.id}">
        <div class="bank-header">
          <div class="bank-icon">
            <svg viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 2L2 7v10c0 5.55 3.84 9.739 9 11 5.16-1.261 9-5.45 9-11V7l-10-5z"/>
            </svg>
          </div>
          <div class="bank-info">
            <div class="bank-name">${this.escapeHtml(bank.accountName)}</div>
            <div class="bank-details">${this.escapeHtml(bank.bankName)} • ${this.escapeHtml(bank.accountType)}</div>
          </div>
          ${showActions ? `
            <div class="bank-actions">
              <button class="btn-icon edit-bank" title="Edit">
                <svg viewBox="0 0 24 24" fill="currentColor">
                  <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/>
                </svg>
              </button>
              <button class="btn-icon delete-bank" title="Delete">
                <svg viewBox="0 0 24 24" fill="currentColor">
                  <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/>
                </svg>
              </button>
            </div>
          ` : ''}
        </div>
        <div class="bank-account">${bank.maskedAccountNumber}</div>
        ${showActions ? `
          <div class="bank-copy-actions">
            <button class="copy-btn" data-copy="${bank.accountNumber}" title="Hold to copy account number">
              Copy Account
            </button>
            ${bank.routingNumber ? `
              <button class="copy-btn" data-copy="${bank.routingNumber}" title="Hold to copy routing number">
                Copy Routing
              </button>
            ` : ''}
            ${bank.ifscCode ? `
              <button class="copy-btn" data-copy="${bank.ifscCode}" title="Hold to copy IFSC code">
                Copy IFSC
              </button>
            ` : ''}
          </div>
        ` : ''}
      </div>
    `;
  }

  /**
   * Render document tile
   */
  renderDocumentTile(document, showActions = false) {
    return `
      <div class="document-tile" data-id="${document.id}">
        <div class="document-preview">
          <svg viewBox="0 0 24 24" fill="currentColor">
            <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6z"/>
            <path d="M14 2v6h6"/>
          </svg>
        </div>
        <div class="document-info">
          <div class="document-title">${this.escapeHtml(document.title)}</div>
          <div class="document-meta">
            <span class="document-size">${document.formatFileSize()}</span>
            <span class="document-date">${new Date(document.addedAt).toLocaleDateString()}</span>
          </div>
          ${document.tags.length > 0 ? `
            <div class="document-tags">
              ${document.tags.map(tag => `<span class="tag">${this.escapeHtml(tag)}</span>`).join('')}
            </div>
          ` : ''}
        </div>
        ${showActions ? `
          <div class="document-actions">
            <button class="btn-icon preview-document" title="Preview">
              <svg viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z"/>
              </svg>
            </button>
            <button class="btn-icon edit-document" title="Edit">
              <svg viewBox="0 0 24 24" fill="currentColor">
                <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/>
              </svg>
            </button>
            <button class="btn-icon delete-document" title="Delete">
              <svg viewBox="0 0 24 24" fill="currentColor">
                <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/>
              </svg>
            </button>
          </div>
        ` : ''}
      </div>
    `;
  }

  /**
   * Render tag tile
   */
  renderTagTile(tag) {
    return `
      <div class="tag-tile" data-id="${tag.id}" style="--tag-color: ${tag.color}">
        <div class="tag-color" style="background-color: ${tag.color}"></div>
        <div class="tag-label">${this.escapeHtml(tag.label)}</div>
        <div class="tag-count">${this.getTagUsageCount(tag.label)} items</div>
      </div>
    `;
  }

  /**
   * Setup card interactions
   */
  setupCardInteractions() {
    // Edit buttons
    document.querySelectorAll('.edit-card').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const cardId = btn.closest('.card-tile').dataset.id;
        const card = this.cards.find(c => c.id === cardId);
        if (card) {
          this.cardForm.showEditForm(card);
        }
      });
    });
    
    // Delete buttons
    document.querySelectorAll('.delete-card').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const cardId = btn.closest('.card-tile').dataset.id;
        this.deleteItem('card', cardId);
      });
    });
    
    // Copy buttons
    this.setupCopyButtons();
  }

  /**
   * Setup bank interactions
   */
  setupBankInteractions() {
    // Edit buttons
    document.querySelectorAll('.edit-bank').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const bankId = btn.closest('.bank-tile').dataset.id;
        const bank = this.banks.find(b => b.id === bankId);
        if (bank) {
          this.bankForm.showEditForm(bank);
        }
      });
    });
    
    // Delete buttons
    document.querySelectorAll('.delete-bank').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const bankId = btn.closest('.bank-tile').dataset.id;
        this.deleteItem('bank', bankId);
      });
    });
    
    // Copy buttons
    this.setupCopyButtons();
  }

  /**
   * Setup document interactions
   */
  setupDocumentInteractions() {
    // Preview buttons
    document.querySelectorAll('.preview-document').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const docId = btn.closest('.document-tile').dataset.id;
        const document = this.documents.find(d => d.id === docId);
        if (document) {
          this.previewDocument(document);
        }
      });
    });
    
    // Edit buttons
    document.querySelectorAll('.edit-document').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const docId = btn.closest('.document-tile').dataset.id;
        const document = this.documents.find(d => d.id === docId);
        if (document) {
          this.documentForm.showEditForm(document);
        }
      });
    });
    
    // Delete buttons
    document.querySelectorAll('.delete-document').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const docId = btn.closest('.document-tile').dataset.id;
        this.deleteItem('document', docId);
      });
    });
  }

  /**
   * Setup copy buttons
   */
  setupCopyButtons() {
    document.querySelectorAll('.copy-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const textToCopy = btn.dataset.copy;
        
        const result = await this.clipboard.copyWithHold(textToCopy, btn);
        
        if (result.success) {
          this.toast.show('Copied to clipboard', 'success', 2000);
        } else if (result.message) {
          this.toast.show(result.message, 'warning', 2000);
        } else {
          this.toast.show('Failed to copy', 'error', 2000);
        }
      });
    });
  }

  /**
   * Preview document
   */
  async previewDocument(document) {
    try {
      const blob = await this.pdfManager.decryptDocument(document);
      this.pdfViewer.show(blob, document.title, this.modal);
      
    } catch (error) {
      console.error('Failed to preview document:', error);
      this.showError('Failed to preview document');
    }
  }

  /**
   * Handle add button click
   */
  handleAddClick() {
    switch (this.currentSection) {
      case 'cards':
        this.cardForm.showAddForm();
        break;
      case 'banks':
        this.bankForm.showAddForm();
        break;
      case 'documents':
        this.documentForm.showAddForm();
        break;
      case 'tags':
        this.showAddTagForm();
        break;
      default:
        this.showAddMenu();
    }
  }

  /**
   * Show add menu
   */
  showAddMenu() {
    const content = `
      <div class="add-menu">
        <button class="add-option" data-type="card">
          <svg viewBox="0 0 24 24" fill="currentColor">
            <path d="M20 4H4c-1.11 0-1.99.89-1.99 2L2 18c0 1.11.89 2 2 2h16c1.11 0 2-.89 2-2V6c0-1.11-.89-2-2-2zm0 14H4v-6h16v6zm0-10H4V6h16v2z"/>
          </svg>
          <span>Add Card</span>
        </button>
        <button class="add-option" data-type="bank">
          <svg viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 2L2 7v10c0 5.55 3.84 9.739 9 11 5.16-1.261 9-5.45 9-11V7l-10-5z"/>
          </svg>
          <span>Add Bank</span>
        </button>
        <button class="add-option" data-type="document">
          <svg viewBox="0 0 24 24" fill="currentColor">
            <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6z"/>
            <path d="M14 2v6h6"/>
          </svg>
          <span>Add Document</span>
        </button>
        <button class="add-option" data-type="tag">
          <svg viewBox="0 0 24 24" fill="currentColor">
            <path d="M17.63 5.84C17.27 5.33 16.67 5 16 5L5 5.01C3.9 5.01 3 5.9 3 7v10c0 1.1.9 1.99 2 1.99L16 19c.67 0 1.27-.33 1.63-.84L22 12l-4.37-6.16z"/>
          </svg>
          <span>Add Tag</span>
        </button>
      </div>
    `;
    
    const modal = this.modal.show(content, { title: 'Add New Item', size: 'small' });
    
    modal.querySelectorAll('.add-option').forEach(btn => {
      btn.addEventListener('click', () => {
        const type = btn.dataset.type;
        this.modal.hide();
        
        switch (type) {
          case 'card':
            this.cardForm.showAddForm();
            break;
          case 'bank':
            this.bankForm.showAddForm();
            break;
          case 'document':
            this.documentForm.showAddForm();
            break;
          case 'tag':
            this.showAddTagForm();
            break;
        }
      });
    });
  }

  /**
   * Show add tag form
   */
  showAddTagForm() {
    const content = `
      <form class="tag-form">
        <div class="form-group">
          <label for="tag-label">Tag Label</label>
          <input type="text" id="tag-label" name="label" placeholder="Enter tag label" required>
        </div>
        
        <div class="form-group">
          <label>Tag Color</label>
          <div class="color-options">
            ${Tag.getColorOptions().map(color => `
              <button type="button" class="color-option" data-color="${color}" style="background-color: ${color}" title="${color}"></button>
            `).join('')}
          </div>
          <input type="hidden" name="color" id="tag-color" value="${Tag.getColorOptions()[0]}">
        </div>
        
        <div class="form-actions">
          <button type="button" class="btn-secondary cancel-btn">Cancel</button>
          <button type="submit" class="btn-primary save-btn">Save Tag</button>
        </div>
      </form>
    `;
    
    const modal = this.modal.show(content, { title: 'Add Tag', size: 'medium' });
    
    // Handle color selection
    modal.querySelectorAll('.color-option').forEach(btn => {
      btn.addEventListener('click', () => {
        modal.querySelectorAll('.color-option').forEach(b => b.classList.remove('selected'));
        btn.classList.add('selected');
        modal.querySelector('#tag-color').value = btn.dataset.color;
      });
    });
    
    // Select first color by default
    modal.querySelector('.color-option').classList.add('selected');
    
    // Handle form submission
    modal.querySelector('.tag-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      
      const formData = new FormData(e.target);
      const tagData = {
        label: formData.get('label').trim(),
        color: formData.get('color')
      };
      
      if (!tagData.label) {
        this.showError('Tag label is required');
        return;
      }
      
      try {
        const tag = new Tag(tagData);
        await this.db.saveRecord(tag);
        
        this.tags.push(tag);
        this.refreshCurrentSection();
        this.modal.hide();
        
        this.toast.show('Tag created successfully', 'success');
        
      } catch (error) {
        console.error('Failed to save tag:', error);
        this.showError('Failed to save tag');
      }
    });
    
    // Handle cancel
    modal.querySelector('.cancel-btn').addEventListener('click', () => {
      this.modal.hide();
    });
  }

  /**
   * Show settings
   */
  showSettings() {
    const content = `
      <form class="settings-form">
        <div class="form-group">
          <label for="theme">Theme</label>
          <select id="theme" name="theme">
            <option value="system" ${this.settings.theme === 'system' ? 'selected' : ''}>System</option>
            <option value="light" ${this.settings.theme === 'light' ? 'selected' : ''}>Light</option>
            <option value="dark" ${this.settings.theme === 'dark' ? 'selected' : ''}>Dark</option>
          </select>
        </div>
        
        <div class="form-group">
          <label for="lockTimeout">Auto-lock Timeout</label>
          <select id="lockTimeout" name="lockTimeout">
            <option value="120000" ${this.settings.lockTimeout === 120000 ? 'selected' : ''}>2 minutes</option>
            <option value="300000" ${this.settings.lockTimeout === 300000 ? 'selected' : ''}>5 minutes</option>
            <option value="600000" ${this.settings.lockTimeout === 600000 ? 'selected' : ''}>10 minutes</option>
            <option value="1800000" ${this.settings.lockTimeout === 1800000 ? 'selected' : ''}>30 minutes</option>
            <option value="0" ${this.settings.lockTimeout === 0 ? 'selected' : ''}>Never</option>
          </select>
        </div>
        
        <div class="form-group">
          <label>
            <input type="checkbox" name="autoBackup" ${this.settings.autoBackup ? 'checked' : ''}>
            Enable automatic backups
          </label>
        </div>
        
        <div class="form-group">
          <label>
            <input type="checkbox" name="biometricAuth" ${this.settings.biometricAuth ? 'checked' : ''}>
            Enable biometric authentication (if available)
          </label>
        </div>
        
        <div class="settings-actions">
          <button type="button" class="btn-secondary change-passphrase-btn">Change Passphrase</button>
          <button type="button" class="btn-secondary backup-btn">Create Backup</button>
          <button type="button" class="btn-secondary restore-btn">Restore Backup</button>
        </div>
        
        <div class="form-actions">
          <button type="button" class="btn-secondary cancel-btn">Cancel</button>
          <button type="submit" class="btn-primary save-btn">Save Settings</button>
        </div>
      </form>
    `;
    
    const modal = this.modal.show(content, { title: 'Settings', size: 'large' });
    
    // Handle form submission
    modal.querySelector('.settings-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      
      const formData = new FormData(e.target);
      
      this.settings.theme = formData.get('theme');
      this.settings.lockTimeout = parseInt(formData.get('lockTimeout'));
      this.settings.autoBackup = formData.has('autoBackup');
      this.settings.biometricAuth = formData.has('biometricAuth');
      
      try {
        await this.saveSettings();
        this.modal.hide();
        this.toast.show('Settings saved successfully', 'success');
        
        // Restart auto-lock timer with new timeout
        this.startAutoLockTimer();
        
      } catch (error) {
        console.error('Failed to save settings:', error);
        this.showError('Failed to save settings');
      }
    });
    
    // Handle action buttons
    modal.querySelector('.change-passphrase-btn').addEventListener('click', () => {
      this.showChangePassphraseForm();
    });
    
    modal.querySelector('.backup-btn').addEventListener('click', () => {
      this.backupUI.showCreateBackupDialog();
    });
    
    modal.querySelector('.restore-btn').addEventListener('click', () => {
      this.backupUI.showRestoreBackupDialog();
    });
    
    modal.querySelector('.cancel-btn').addEventListener('click', () => {
      this.modal.hide();
    });
  }

  /**
   * Show change passphrase form
   */
  showChangePassphraseForm() {
    const content = `
      <form class="change-passphrase-form">
        <div class="form-group">
          <label for="current-passphrase">Current Passphrase</label>
          <input type="password" id="current-passphrase" name="currentPassphrase" required>
        </div>
        
        <div class="form-group">
          <label for="new-passphrase">New Passphrase</label>
          <input type="password" id="new-passphrase" name="newPassphrase" required minlength="8">
        </div>
        
        <div class="form-group">
          <label for="confirm-passphrase">Confirm New Passphrase</label>
          <input type="password" id="confirm-passphrase" name="confirmPassphrase" required>
        </div>
        
        <div class="form-actions">
          <button type="button" class="btn-secondary cancel-btn">Cancel</button>
          <button type="submit" class="btn-primary save-btn">Change Passphrase</button>
        </div>
      </form>
    `;
    
    const modal = this.modal.show(content, { title: 'Change Passphrase', size: 'medium' });
    
    modal.querySelector('.change-passphrase-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      
      const formData = new FormData(e.target);
      const currentPassphrase = formData.get('currentPassphrase');
      const newPassphrase = formData.get('newPassphrase');
      const confirmPassphrase = formData.get('confirmPassphrase');
      
      if (newPassphrase !== confirmPassphrase) {
        this.showError('New passphrases do not match');
        return;
      }
      
      if (newPassphrase.length < 8) {
        this.showError('New passphrase must be at least 8 characters long');
        return;
      }
      
      try {
        // Verify current passphrase
        const isValid = await this.crypto.verifyPassphrase(currentPassphrase);
        if (!isValid) {
          this.showError('Current passphrase is incorrect');
          return;
        }
        
        // Change passphrase
        await this.crypto.changePassphrase(currentPassphrase, newPassphrase);
        
        // Re-encrypt all data with new passphrase
        await this.reencryptAllData();
        
        this.modal.hide();
        this.toast.show('Passphrase changed successfully', 'success');
        
      } catch (error) {
        console.error('Failed to change passphrase:', error);
        this.showError('Failed to change passphrase');
      }
    });
    
    modal.querySelector('.cancel-btn').addEventListener('click', () => {
      this.modal.hide();
    });
  }

  /**
   * Re-encrypt all data with new passphrase
   */
  async reencryptAllData() {
    try {
      // Get all records
      const allRecords = [
        ...this.cards,
        ...this.banks,
        ...this.documents,
        ...this.tags
      ];
      
      // Re-save all records (will use new encryption key)
      for (const record of allRecords) {
        await this.db.saveRecord(record);
      }
      
      // Re-save settings
      await this.saveSettings();
      
    } catch (error) {
      console.error('Failed to re-encrypt data:', error);
      throw error;
    }
  }

  /**
   * Security setup and management
   */
  setupSecurity() {
    // Setup security manager with auto-lock callback
    this.security.setup({
      lockTimeout: this.settings?.lockTimeout || 120000, // 2 minutes default
      onAutoLock: () => this.lockVault(),
      onVisibilityChange: (hidden) => {
        if (hidden && !this.isLocked) {
          // Blur sensitive content when tab is hidden
          this.blurSensitiveContent();
        } else if (!hidden && !this.isLocked) {
          // Restore content when tab is visible
          this.restoreSensitiveContent();
        }
      }
    });

    // Setup biometric manager if available
    if (this.biometric.isAvailable()) {
      this.setupBiometricAuth();
    }
  }

  async setupBiometricAuth() {
    try {
      // Check if biometric is already setup
      const isSetup = await this.biometric.isSetup();
      if (!isSetup && this.settings?.biometricEnabled) {
        // Show setup prompt
        const setup = await this.modal.confirm(
          'Biometric Authentication',
          'Would you like to setup biometric authentication for faster unlocking?'
        );
        
        if (setup) {
          await this.biometric.setup();
          this.toast.show('Biometric authentication setup successfully!', 'success');
        }
      }
    } catch (error) {
      console.error('Biometric setup failed:', error);
      this.toast.show('Biometric setup failed: ' + error.message, 'error');
    }
  }

  showSecurityRecommendations() {
    const recommendations = SecurityUtils.getSecurityRecommendations();
    if (recommendations.length > 0) {
      // Show security recommendations in a non-blocking way
      setTimeout(() => {
        const message = 'Security Recommendations:\n' + recommendations.join('\n');
        this.toast.show(message, 'info', 10000); // Show for 10 seconds
      }, 2000);
    }
  }

  blurSensitiveContent() {
    // Add blur class to sensitive elements
    const sensitiveElements = document.querySelectorAll('.card-number, .account-number, .cvv');
    sensitiveElements.forEach(el => el.classList.add('blurred'));
  }

  restoreSensitiveContent() {
    // Remove blur class from sensitive elements
    const sensitiveElements = document.querySelectorAll('.blurred');
    sensitiveElements.forEach(el => el.classList.remove('blurred'));
  }

  /**
   * Auto-lock functionality (now integrated with SecurityManager)
   */
  startAutoLockTimer() {
    // Delegate to security manager
    this.security.startAutoLock();
  }

  stopAutoLockTimer() {
    // Delegate to security manager
    this.security.stopAutoLock();
  }

  updateActivity() {
    // Delegate to security manager
    this.security.updateActivity();
  }

  /**
   * Keyboard shortcuts
   */
  handleKeyboardShortcuts(e) {
    // Ctrl/Cmd + L to lock
    if ((e.ctrlKey || e.metaKey) && e.key === 'l') {
      e.preventDefault();
      if (!this.isLocked) {
        this.lockVault();
      }
    }
    
    // Ctrl/Cmd + F to focus search
    if ((e.ctrlKey || e.metaKey) && e.key === 'f') {
      e.preventDefault();
      if (this.elements.searchInput) {
        this.elements.searchInput.focus();
      }
    }
    
    // Ctrl/Cmd + N to add new item
    if ((e.ctrlKey || e.metaKey) && e.key === 'n') {
      e.preventDefault();
      if (!this.isLocked) {
        this.handleAddClick();
      }
    }
    
    // ESC to close modals
    if (e.key === 'Escape') {
      this.modal.hide();
    }
  }

  /**
   * Theme management
   */
  applyTheme() {
    const theme = this.settings.theme;
    const root = document.documentElement;
    
    if (theme === 'system') {
      // Use system preference
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      root.setAttribute('data-theme', prefersDark ? 'dark' : 'light');
    } else {
      root.setAttribute('data-theme', theme);
    }
  }

  handleThemeChange() {
    if (this.settings.theme === 'system') {
      this.applyTheme();
    }
  }

  /**
   * Screen management
   */
  hideLoadingScreen() {
    if (this.elements.loadingScreen) {
      this.elements.loadingScreen.style.display = 'none';
    }
  }

  showSetupScreen() {
    if (this.elements.authScreen) {
      this.elements.authScreen.style.display = 'flex';
      this.elements.authScreen.querySelector('.setup-form').style.display = 'block';
      this.elements.authScreen.querySelector('.unlock-form').style.display = 'none';
    }
    
    if (this.elements.mainApp) {
      this.elements.mainApp.style.display = 'none';
    }
  }

  showUnlockScreen() {
    if (this.elements.authScreen) {
      this.elements.authScreen.style.display = 'flex';
      this.elements.authScreen.querySelector('.setup-form').style.display = 'none';
      this.elements.authScreen.querySelector('.unlock-form').style.display = 'block';
      
      // Show biometric button if available
      this.updateBiometricButton();
    }
    
    if (this.elements.mainApp) {
      this.elements.mainApp.style.display = 'none';
    }
  }

  /**
   * Update biometric button visibility
   */
  async updateBiometricButton() {
    const biometricBtn = document.getElementById('biometric-btn');
    if (biometricBtn && this.biometric.isAvailable()) {
      try {
        const isSetup = await this.biometric.isSetup();
        if (isSetup) {
          biometricBtn.classList.remove('hidden');
          biometricBtn.innerHTML = `
            <svg viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4z"/>
            </svg>
            Use Biometric
          `;
        } else {
          biometricBtn.classList.add('hidden');
        }
      } catch (error) {
        console.error('Error checking biometric setup:', error);
        biometricBtn.classList.add('hidden');
      }
    } else if (biometricBtn) {
      biometricBtn.classList.add('hidden');
    }
  }

  showMainApp() {
    if (this.elements.authScreen) {
      this.elements.authScreen.style.display = 'none';
    }
    
    if (this.elements.mainApp) {
      this.elements.mainApp.style.display = 'flex';
    }
    
    // Show dashboard by default
    this.showSection('dashboard');
  }

  /**
   * Utility methods
   */
  getCardBrandIcon(brand) {
    const icons = {
      visa: '💳',
      mastercard: '💳',
      amex: '💳',
      discover: '💳',
      other: '💳'
    };
    return icons[brand] || icons.other;
  }

  getTagUsageCount(tagLabel) {
    let count = 0;
    
    this.cards.forEach(card => {
      if (card.tags && card.tags.includes(tagLabel)) count++;
    });
    
    this.banks.forEach(bank => {
      if (bank.tags && bank.tags.includes(tagLabel)) count++;
    });
    
    this.documents.forEach(doc => {
      if (doc.tags && doc.tags.includes(tagLabel)) count++;
    });
    
    return count;
  }

  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  showError(message) {
    this.toast.show(message, 'error');
  }
}

// Initialize app when DOM is loaded
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    new VaultApp();
  });
} else {
  new VaultApp();
}