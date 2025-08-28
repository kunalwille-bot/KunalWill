/**
 * Vault - UI Components Module
 * Handles forms, modals, and user interface interactions
 */

import { Card, Bank, Document, Tag } from './models.js';
import { PDFManager, PDFViewer } from './pdf.js';
import { BackupManager, BackupUI } from './backup.js';

/**
 * Modal Manager for handling modal dialogs
 */
export class ModalManager {
  constructor() {
    this.activeModal = null;
    this.modalStack = [];
  }

  /**
   * Show modal with content
   */
  show(content, options = {}) {
    const {
      title = '',
      size = 'medium',
      closable = true,
      backdrop = true
    } = options;

    // Create modal overlay
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    if (!backdrop) overlay.classList.add('no-backdrop');

    // Create modal container
    const modal = document.createElement('div');
    modal.className = `modal ${size}`;

    // Add header if title provided
    if (title) {
      const header = document.createElement('div');
      header.className = 'modal-header';
      header.innerHTML = `
        <h2>${this.escapeHtml(title)}</h2>
        ${closable ? '<button class="modal-close" aria-label="Close">&times;</button>' : ''}
      `;
      modal.appendChild(header);
    }

    // Add content
    const contentDiv = document.createElement('div');
    contentDiv.className = 'modal-content';
    if (typeof content === 'string') {
      contentDiv.innerHTML = content;
    } else {
      contentDiv.appendChild(content);
    }
    modal.appendChild(contentDiv);

    overlay.appendChild(modal);

    // Handle close events
    if (closable) {
      const closeBtn = modal.querySelector('.modal-close');
      if (closeBtn) {
        closeBtn.addEventListener('click', () => this.hide());
      }

      if (backdrop) {
        overlay.addEventListener('click', (e) => {
          if (e.target === overlay) {
            this.hide();
          }
        });
      }

      // ESC key to close
      const escHandler = (e) => {
        if (e.key === 'Escape') {
          this.hide();
          document.removeEventListener('keydown', escHandler);
        }
      };
      document.addEventListener('keydown', escHandler);
    }

    // Show modal
    document.body.appendChild(overlay);
    this.activeModal = overlay;
    this.modalStack.push(overlay);

    // Focus management
    setTimeout(() => {
      const firstInput = modal.querySelector('input, select, textarea, button');
      if (firstInput) firstInput.focus();
    }, 100);

    return overlay;
  }

  /**
   * Hide current modal
   */
  hide() {
    if (this.activeModal) {
      this.activeModal.remove();
      this.modalStack.pop();
      this.activeModal = this.modalStack[this.modalStack.length - 1] || null;
    }
  }

  /**
   * Hide all modals
   */
  hideAll() {
    this.modalStack.forEach(modal => modal.remove());
    this.modalStack = [];
    this.activeModal = null;
  }

  /**
   * Show confirmation dialog
   */
  confirm(message, title = 'Confirm') {
    return new Promise((resolve) => {
      const content = `
        <div class="confirm-dialog">
          <p>${this.escapeHtml(message)}</p>
          <div class="confirm-actions">
            <button class="btn-secondary cancel-btn">Cancel</button>
            <button class="btn-danger confirm-btn">Confirm</button>
          </div>
        </div>
      `;

      const modal = this.show(content, { title, size: 'small' });

      modal.querySelector('.cancel-btn').addEventListener('click', () => {
        this.hide();
        resolve(false);
      });

      modal.querySelector('.confirm-btn').addEventListener('click', () => {
        this.hide();
        resolve(true);
      });
    });
  }

  /**
   * Show alert dialog
   */
  alert(message, title = 'Alert') {
    return new Promise((resolve) => {
      const content = `
        <div class="alert-dialog">
          <p>${this.escapeHtml(message)}</p>
          <div class="alert-actions">
            <button class="btn-primary ok-btn">OK</button>
          </div>
        </div>
      `;

      const modal = this.show(content, { title, size: 'small' });

      modal.querySelector('.ok-btn').addEventListener('click', () => {
        this.hide();
        resolve();
      });
    });
  }

  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }
}

/**
 * Form Builder for creating dynamic forms
 */
export class FormBuilder {
  constructor() {
    this.fields = [];
    this.validators = {};
  }

  /**
   * Add form field
   */
  addField(config) {
    this.fields.push(config);
    return this;
  }

  /**
   * Add validator for field
   */
  addValidator(fieldName, validator) {
    this.validators[fieldName] = validator;
    return this;
  }

  /**
   * Build form HTML
   */
  build() {
    const form = document.createElement('form');
    form.className = 'dynamic-form';

    this.fields.forEach(field => {
      const fieldElement = this.createField(field);
      form.appendChild(fieldElement);
    });

    // Add form validation
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (this.validateForm(form)) {
        const data = this.getFormData(form);
        form.dispatchEvent(new CustomEvent('formsubmit', { detail: data }));
      }
    });

    return form;
  }

  /**
   * Create individual form field
   */
  createField(config) {
    const {
      type,
      name,
      label,
      placeholder,
      required = false,
      options = [],
      value = '',
      attributes = {}
    } = config;

    const fieldGroup = document.createElement('div');
    fieldGroup.className = 'form-group';

    // Create label
    if (label) {
      const labelElement = document.createElement('label');
      labelElement.textContent = label;
      labelElement.setAttribute('for', name);
      if (required) labelElement.classList.add('required');
      fieldGroup.appendChild(labelElement);
    }

    // Create input element
    let inputElement;

    switch (type) {
      case 'select':
        inputElement = document.createElement('select');
        options.forEach(option => {
          const optionElement = document.createElement('option');
          optionElement.value = option.value;
          optionElement.textContent = option.label;
          if (option.value === value) optionElement.selected = true;
          inputElement.appendChild(optionElement);
        });
        break;

      case 'textarea':
        inputElement = document.createElement('textarea');
        inputElement.value = value;
        break;

      case 'checkbox':
        inputElement = document.createElement('input');
        inputElement.type = 'checkbox';
        inputElement.checked = value;
        break;

      default:
        inputElement = document.createElement('input');
        inputElement.type = type;
        inputElement.value = value;
    }

    // Set common attributes
    inputElement.name = name;
    inputElement.id = name;
    if (placeholder) inputElement.placeholder = placeholder;
    if (required) inputElement.required = true;

    // Set custom attributes
    Object.entries(attributes).forEach(([key, val]) => {
      inputElement.setAttribute(key, val);
    });

    fieldGroup.appendChild(inputElement);

    // Add error container
    const errorElement = document.createElement('div');
    errorElement.className = 'field-error';
    errorElement.style.display = 'none';
    fieldGroup.appendChild(errorElement);

    return fieldGroup;
  }

  /**
   * Validate form
   */
  validateForm(form) {
    let isValid = true;

    // Clear previous errors
    form.querySelectorAll('.field-error').forEach(error => {
      error.style.display = 'none';
      error.textContent = '';
    });

    // Validate each field
    Object.entries(this.validators).forEach(([fieldName, validator]) => {
      const field = form.querySelector(`[name="${fieldName}"]`);
      if (field) {
        const value = field.type === 'checkbox' ? field.checked : field.value;
        const result = validator(value);
        
        if (!result.valid) {
          this.showFieldError(field, result.message);
          isValid = false;
        }
      }
    });

    return isValid;
  }

  /**
   * Show field error
   */
  showFieldError(field, message) {
    const errorElement = field.parentElement.querySelector('.field-error');
    if (errorElement) {
      errorElement.textContent = message;
      errorElement.style.display = 'block';
      field.classList.add('error');
    }
  }

  /**
   * Get form data
   */
  getFormData(form) {
    const formData = new FormData(form);
    const data = {};

    for (const [key, value] of formData.entries()) {
      data[key] = value;
    }

    // Handle checkboxes
    form.querySelectorAll('input[type="checkbox"]').forEach(checkbox => {
      data[checkbox.name] = checkbox.checked;
    });

    return data;
  }
}

/**
 * Card Form Handler
 */
export class CardFormHandler {
  constructor(modalManager, onSave) {
    this.modal = modalManager;
    this.onSave = onSave;
  }

  /**
   * Show add card form
   */
  showAddForm() {
    this.showForm(null);
  }

  /**
   * Show edit card form
   */
  showEditForm(card) {
    this.showForm(card);
  }

  /**
   * Show card form
   */
  showForm(card = null) {
    const isEdit = !!card;
    const title = isEdit ? 'Edit Card' : 'Add Card';

    const formBuilder = new FormBuilder()
      .addField({
        type: 'text',
        name: 'name',
        label: 'Card Name',
        placeholder: 'My Credit Card',
        required: true,
        value: card?.name || ''
      })
      .addField({
        type: 'text',
        name: 'holderName',
        label: 'Cardholder Name',
        placeholder: 'John Doe',
        required: true,
        value: card?.holderName || ''
      })
      .addField({
        type: 'text',
        name: 'fullNumber',
        label: 'Card Number',
        placeholder: '1234 5678 9012 3456',
        required: true,
        value: card?.fullNumber || '',
        attributes: {
          'data-mask': 'card-number',
          maxlength: '19'
        }
      })
      .addField({
        type: 'text',
        name: 'expiry',
        label: 'Expiry Date',
        placeholder: 'MM/YY',
        required: true,
        value: card?.expiry || '',
        attributes: {
          'data-mask': 'expiry',
          maxlength: '5'
        }
      })
      .addField({
        type: 'text',
        name: 'cvv',
        label: 'CVV',
        placeholder: '123',
        required: true,
        value: card?.cvv || '',
        attributes: {
          maxlength: '4'
        }
      })
      .addField({
        type: 'select',
        name: 'brand',
        label: 'Card Brand',
        required: true,
        value: card?.brand || '',
        options: [
          { value: '', label: 'Select Brand' },
          { value: 'visa', label: 'Visa' },
          { value: 'mastercard', label: 'Mastercard' },
          { value: 'amex', label: 'American Express' },
          { value: 'discover', label: 'Discover' },
          { value: 'other', label: 'Other' }
        ]
      })
      .addField({
        type: 'textarea',
        name: 'billingAddress',
        label: 'Billing Address',
        placeholder: 'Enter billing address...',
        value: card?.billingAddress || ''
      })
      .addField({
        type: 'textarea',
        name: 'notes',
        label: 'Notes',
        placeholder: 'Additional notes...',
        value: card?.notes || ''
      })
      .addValidator('name', (value) => {
        if (!value.trim()) return { valid: false, message: 'Card name is required' };
        return { valid: true };
      })
      .addValidator('holderName', (value) => {
        if (!value.trim()) return { valid: false, message: 'Cardholder name is required' };
        return { valid: true };
      })
      .addValidator('fullNumber', (value) => {
        const cleaned = value.replace(/\s/g, '');
        if (!cleaned) return { valid: false, message: 'Card number is required' };
        if (!/^\d{13,19}$/.test(cleaned)) return { valid: false, message: 'Invalid card number format' };
        if (!this.validateLuhn(cleaned)) return { valid: false, message: 'Invalid card number' };
        return { valid: true };
      })
      .addValidator('expiry', (value) => {
        if (!value) return { valid: false, message: 'Expiry date is required' };
        if (!/^\d{2}\/\d{2}$/.test(value)) return { valid: false, message: 'Invalid expiry format (MM/YY)' };
        
        const [month, year] = value.split('/').map(Number);
        if (month < 1 || month > 12) return { valid: false, message: 'Invalid month' };
        
        const currentYear = new Date().getFullYear() % 100;
        const currentMonth = new Date().getMonth() + 1;
        
        if (year < currentYear || (year === currentYear && month < currentMonth)) {
          return { valid: false, message: 'Card has expired' };
        }
        
        return { valid: true };
      })
      .addValidator('cvv', (value) => {
        if (!value) return { valid: false, message: 'CVV is required' };
        if (!/^\d{3,4}$/.test(value)) return { valid: false, message: 'Invalid CVV format' };
        return { valid: true };
      });

    const form = formBuilder.build();
    
    // Add form actions
    const actions = document.createElement('div');
    actions.className = 'form-actions';
    actions.innerHTML = `
      <button type="button" class="btn-secondary cancel-btn">Cancel</button>
      <button type="submit" class="btn-primary save-btn">${isEdit ? 'Update' : 'Save'} Card</button>
    `;
    form.appendChild(actions);

    // Setup input masking
    this.setupInputMasking(form);

    // Show modal
    const modal = this.modal.show(form, { title, size: 'large' });

    // Handle events
    form.addEventListener('formsubmit', async (e) => {
      const data = e.detail;
      
      try {
        const cardData = {
          ...data,
          id: card?.id || undefined
        };
        
        const savedCard = isEdit ? 
          new Card({ ...card.toJSON(), ...cardData }) :
          new Card(cardData);
        
        await this.onSave(savedCard);
        this.modal.hide();
        
      } catch (error) {
        console.error('Failed to save card:', error);
        // Show error in form
      }
    });

    actions.querySelector('.cancel-btn').addEventListener('click', () => {
      this.modal.hide();
    });
  }

  /**
   * Setup input masking for card fields
   */
  setupInputMasking(form) {
    const cardNumberInput = form.querySelector('[data-mask="card-number"]');
    const expiryInput = form.querySelector('[data-mask="expiry"]');

    if (cardNumberInput) {
      cardNumberInput.addEventListener('input', (e) => {
        let value = e.target.value.replace(/\s/g, '');
        value = value.replace(/(.{4})/g, '$1 ').trim();
        e.target.value = value;
      });
    }

    if (expiryInput) {
      expiryInput.addEventListener('input', (e) => {
        let value = e.target.value.replace(/\D/g, '');
        if (value.length >= 2) {
          value = value.substring(0, 2) + '/' + value.substring(2, 4);
        }
        e.target.value = value;
      });
    }
  }

  /**
   * Validate card number using Luhn algorithm
   */
  validateLuhn(number) {
    let sum = 0;
    let isEven = false;
    
    for (let i = number.length - 1; i >= 0; i--) {
      let digit = parseInt(number[i]);
      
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
}

/**
 * Bank Form Handler
 */
export class BankFormHandler {
  constructor(modalManager, onSave) {
    this.modal = modalManager;
    this.onSave = onSave;
  }

  /**
   * Show add bank form
   */
  showAddForm() {
    this.showForm(null);
  }

  /**
   * Show edit bank form
   */
  showEditForm(bank) {
    this.showForm(bank);
  }

  /**
   * Show bank form
   */
  showForm(bank = null) {
    const isEdit = !!bank;
    const title = isEdit ? 'Edit Bank Account' : 'Add Bank Account';

    const formBuilder = new FormBuilder()
      .addField({
        type: 'text',
        name: 'accountName',
        label: 'Account Name',
        placeholder: 'My Checking Account',
        required: true,
        value: bank?.accountName || ''
      })
      .addField({
        type: 'text',
        name: 'bankName',
        label: 'Bank Name',
        placeholder: 'Bank of America',
        required: true,
        value: bank?.bankName || ''
      })
      .addField({
        type: 'select',
        name: 'accountType',
        label: 'Account Type',
        required: true,
        value: bank?.accountType || '',
        options: [
          { value: '', label: 'Select Type' },
          { value: 'checking', label: 'Checking' },
          { value: 'savings', label: 'Savings' },
          { value: 'credit', label: 'Credit' },
          { value: 'investment', label: 'Investment' },
          { value: 'other', label: 'Other' }
        ]
      })
      .addField({
        type: 'text',
        name: 'accountNumber',
        label: 'Account Number',
        placeholder: '1234567890',
        required: true,
        value: bank?.accountNumber || ''
      })
      .addField({
        type: 'text',
        name: 'routingNumber',
        label: 'Routing Number',
        placeholder: '021000021',
        value: bank?.routingNumber || ''
      })
      .addField({
        type: 'text',
        name: 'ifscCode',
        label: 'IFSC Code',
        placeholder: 'SBIN0000123',
        value: bank?.ifscCode || ''
      })
      .addField({
        type: 'text',
        name: 'branch',
        label: 'Branch',
        placeholder: 'Main Street Branch',
        value: bank?.branch || ''
      })
      .addField({
        type: 'textarea',
        name: 'notes',
        label: 'Notes',
        placeholder: 'Additional notes...',
        value: bank?.notes || ''
      })
      .addValidator('accountName', (value) => {
        if (!value.trim()) return { valid: false, message: 'Account name is required' };
        return { valid: true };
      })
      .addValidator('bankName', (value) => {
        if (!value.trim()) return { valid: false, message: 'Bank name is required' };
        return { valid: true };
      })
      .addValidator('accountNumber', (value) => {
        if (!value.trim()) return { valid: false, message: 'Account number is required' };
        if (!/^\d{8,20}$/.test(value.replace(/\s/g, ''))) {
          return { valid: false, message: 'Invalid account number format' };
        }
        return { valid: true };
      })
      .addValidator('routingNumber', (value) => {
        if (value && !/^\d{9}$/.test(value)) {
          return { valid: false, message: 'Routing number must be 9 digits' };
        }
        return { valid: true };
      });

    const form = formBuilder.build();
    
    // Add form actions
    const actions = document.createElement('div');
    actions.className = 'form-actions';
    actions.innerHTML = `
      <button type="button" class="btn-secondary cancel-btn">Cancel</button>
      <button type="submit" class="btn-primary save-btn">${isEdit ? 'Update' : 'Save'} Account</button>
    `;
    form.appendChild(actions);

    // Show modal
    const modal = this.modal.show(form, { title, size: 'large' });

    // Handle events
    form.addEventListener('formsubmit', async (e) => {
      const data = e.detail;
      
      try {
        const bankData = {
          ...data,
          id: bank?.id || undefined
        };
        
        const savedBank = isEdit ? 
          new Bank({ ...bank.toJSON(), ...bankData }) :
          new Bank(bankData);
        
        await this.onSave(savedBank);
        this.modal.hide();
        
      } catch (error) {
        console.error('Failed to save bank:', error);
        // Show error in form
      }
    });

    actions.querySelector('.cancel-btn').addEventListener('click', () => {
      this.modal.hide();
    });
  }
}

/**
 * Document Form Handler
 */
export class DocumentFormHandler {
  constructor(modalManager, pdfManager, onSave) {
    this.modal = modalManager;
    this.pdfManager = pdfManager;
    this.onSave = onSave;
  }

  /**
   * Show add document form
   */
  showAddForm() {
    this.showForm(null);
  }

  /**
   * Show edit document form
   */
  showEditForm(document) {
    this.showForm(document);
  }

  /**
   * Show document form
   */
  showForm(document = null) {
    const isEdit = !!document;
    const title = isEdit ? 'Edit Document' : 'Add Document';

    const content = `
      <form class="document-form">
        <div class="form-group">
          <label for="doc-title">Document Title</label>
          <input type="text" id="doc-title" name="title" placeholder="Enter document title" required value="${document?.title || ''}">
        </div>
        
        ${!isEdit ? `
        <div class="form-group">
          <label>Upload PDF</label>
          <div class="file-upload-area" id="file-upload">
            <div class="upload-placeholder">
              <svg viewBox="0 0 24 24" fill="currentColor">
                <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6z"/>
                <path d="M14 2v6h6M12 18v-6M9 15l3 3 3-3"/>
              </svg>
              <p>Click to select PDF file or drag and drop</p>
              <p class="upload-hint">Maximum file size: 50MB</p>
            </div>
            <input type="file" id="file-input" accept=".pdf" style="display: none;">
          </div>
        </div>
        ` : ''}
        
        <div class="form-group">
          <label for="doc-tags">Tags</label>
          <div class="tag-input-container">
            <input type="text" id="doc-tags" placeholder="Add tags (press Enter)">
            <div class="selected-tags" id="selected-tags"></div>
          </div>
        </div>
        
        <div class="form-actions">
          <button type="button" class="btn-secondary cancel-btn">Cancel</button>
          <button type="submit" class="btn-primary save-btn">${isEdit ? 'Update' : 'Save'} Document</button>
        </div>
      </form>
    `;

    const modal = this.modal.show(content, { title, size: 'large' });
    
    // Setup file upload if not editing
    if (!isEdit) {
      this.setupFileUpload(modal);
    }
    
    // Setup tag input
    this.setupTagInput(modal, document?.tags || []);
    
    // Handle form submission
    const form = modal.querySelector('.document-form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      await this.handleFormSubmit(form, document, isEdit);
    });
    
    // Handle cancel
    modal.querySelector('.cancel-btn').addEventListener('click', () => {
      this.modal.hide();
    });
  }

  /**
   * Setup file upload functionality
   */
  setupFileUpload(modal) {
    const uploadArea = modal.querySelector('#file-upload');
    const fileInput = modal.querySelector('#file-input');
    let selectedFile = null;

    // Click to upload
    uploadArea.addEventListener('click', () => {
      fileInput.click();
    });

    // File selection
    fileInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) {
        this.handleFileSelection(file, uploadArea);
        selectedFile = file;
      }
    });

    // Drag and drop
    uploadArea.addEventListener('dragover', (e) => {
      e.preventDefault();
      uploadArea.classList.add('drag-over');
    });

    uploadArea.addEventListener('dragleave', () => {
      uploadArea.classList.remove('drag-over');
    });

    uploadArea.addEventListener('drop', (e) => {
      e.preventDefault();
      uploadArea.classList.remove('drag-over');
      
      const file = e.dataTransfer.files[0];
      if (file && file.type === 'application/pdf') {
        this.handleFileSelection(file, uploadArea);
        selectedFile = file;
      }
    });

    // Store selected file for form submission
    modal.selectedFile = selectedFile;
  }

  /**
   * Handle file selection
   */
  handleFileSelection(file, uploadArea) {
    if (file.type !== 'application/pdf') {
      this.showError('Only PDF files are supported');
      return;
    }

    if (file.size > 50 * 1024 * 1024) {
      this.showError('File size exceeds 50MB limit');
      return;
    }

    // Update UI to show selected file
    uploadArea.innerHTML = `
      <div class="file-selected">
        <svg viewBox="0 0 24 24" fill="currentColor">
          <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6z"/>
          <path d="M14 2v6h6"/>
        </svg>
        <div class="file-info">
          <div class="file-name">${file.name}</div>
          <div class="file-size">${this.formatFileSize(file.size)}</div>
        </div>
        <button type="button" class="remove-file" title="Remove file">&times;</button>
      </div>
    `;

    // Handle file removal
    uploadArea.querySelector('.remove-file').addEventListener('click', (e) => {
      e.stopPropagation();
      this.resetFileUpload(uploadArea);
    });
  }

  /**
   * Reset file upload area
   */
  resetFileUpload(uploadArea) {
    uploadArea.innerHTML = `
      <div class="upload-placeholder">
        <svg viewBox="0 0 24 24" fill="currentColor">
          <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6z"/>
          <path d="M14 2v6h6M12 18v-6M9 15l3 3 3-3"/>
        </svg>
        <p>Click to select PDF file or drag and drop</p>
        <p class="upload-hint">Maximum file size: 50MB</p>
      </div>
    `;
  }

  /**
   * Setup tag input functionality
   */
  setupTagInput(modal, existingTags = []) {
    const tagInput = modal.querySelector('#doc-tags');
    const selectedTagsContainer = modal.querySelector('#selected-tags');
    const selectedTags = [...existingTags];

    // Render existing tags
    this.renderSelectedTags(selectedTagsContainer, selectedTags);

    // Handle tag input
    tagInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const tagText = tagInput.value.trim();
        
        if (tagText && !selectedTags.includes(tagText)) {
          selectedTags.push(tagText);
          this.renderSelectedTags(selectedTagsContainer, selectedTags);
          tagInput.value = '';
        }
      }
    });

    // Store selected tags for form submission
    modal.selectedTags = selectedTags;
  }

  /**
   * Render selected tags
   */
  renderSelectedTags(container, tags) {
    container.innerHTML = tags.map(tag => `
      <span class="selected-tag">
        ${this.escapeHtml(tag)}
        <button type="button" class="remove-tag" data-tag="${this.escapeHtml(tag)}">&times;</button>
      </span>
    `).join('');

    // Handle tag removal
    container.querySelectorAll('.remove-tag').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const tagToRemove = e.target.dataset.tag;
        const index = tags.indexOf(tagToRemove);
        if (index > -1) {
          tags.splice(index, 1);
          this.renderSelectedTags(container, tags);
        }
      });
    });
  }

  /**
   * Handle form submission
   */
  async handleFormSubmit(form, document, isEdit) {
    const formData = new FormData(form);
    const title = formData.get('title');
    
    if (!title.trim()) {
      this.showError('Document title is required');
      return;
    }

    try {
      let documentData;
      
      if (isEdit) {
        // Update existing document
        documentData = {
          ...document.toJSON(),
          title: title.trim(),
          tags: form.parentElement.selectedTags || []
        };
      } else {
        // Create new document
        const file = form.parentElement.selectedFile;
        if (!file) {
          this.showError('Please select a PDF file');
          return;
        }
        
        const processedDoc = await this.pdfManager.importPDFWithInput(file);
        documentData = {
          ...processedDoc.toJSON(),
          title: title.trim(),
          tags: form.parentElement.selectedTags || []
        };
      }
      
      const savedDocument = new Document(documentData);
      await this.onSave(savedDocument);
      this.modal.hide();
      
    } catch (error) {
      console.error('Failed to save document:', error);
      this.showError(error.message);
    }
  }

  formatFileSize(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  showError(message) {
    // This would integrate with the app's toast system
    console.error(message);
  }
}

/**
 * Copy to Clipboard Handler
 */
export class ClipboardHandler {
  constructor() {
    this.holdTimeout = null;
    this.isHolding = false;
  }

  /**
   * Copy text with hold-to-copy functionality
   */
  copyWithHold(text, button, holdTime = 1000) {
    return new Promise((resolve) => {
      let startTime = Date.now();
      
      const startHold = () => {
        this.isHolding = true;
        button.classList.add('holding');
        
        this.holdTimeout = setTimeout(async () => {
          try {
            await navigator.clipboard.writeText(text);
            button.classList.remove('holding');
            button.classList.add('copied');
            
            setTimeout(() => {
              button.classList.remove('copied');
            }, 2000);
            
            resolve({ success: true });
          } catch (error) {
            button.classList.remove('holding');
            resolve({ success: false, error: error.message });
          }
        }, holdTime);
      };
      
      const endHold = () => {
        if (this.holdTimeout) {
          clearTimeout(this.holdTimeout);
          this.holdTimeout = null;
        }
        
        if (this.isHolding) {
          button.classList.remove('holding');
          this.isHolding = false;
          
          const elapsed = Date.now() - startTime;
          if (elapsed < holdTime) {
            resolve({ success: false, message: 'Hold longer to copy' });
          }
        }
      };
      
      // Mouse events
      button.addEventListener('mousedown', startHold);
      button.addEventListener('mouseup', endHold);
      button.addEventListener('mouseleave', endHold);
      
      // Touch events
      button.addEventListener('touchstart', startHold);
      button.addEventListener('touchend', endHold);
      button.addEventListener('touchcancel', endHold);
    });
  }

  /**
   * Simple copy without hold
   */
  async copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }
}

/**
 * Toast Notification System
 */
export class ToastManager {
  constructor(container) {
    this.container = container || document.getElementById('toast-container');
    this.toasts = [];
  }

  /**
   * Show toast notification
   */
  show(message, type = 'info', duration = 5000) {
    const toast = this.createToast(message, type);
    
    this.container.appendChild(toast);
    this.toasts.push(toast);
    
    // Trigger animation
    setTimeout(() => toast.classList.add('show'), 10);
    
    // Auto remove
    if (duration > 0) {
      setTimeout(() => this.remove(toast), duration);
    }
    
    return toast;
  }

  /**
   * Create toast element
   */
  createToast(message, type) {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    const icons = {
      success: '✓',
      error: '✗',
      warning: '⚠',
      info: 'ℹ'
    };
    
    toast.innerHTML = `
      <div class="toast-icon">${icons[type] || icons.info}</div>
      <div class="toast-message">${this.escapeHtml(message)}</div>
      <button class="toast-close" aria-label="Close">&times;</button>
    `;
    
    // Handle close button
    toast.querySelector('.toast-close').addEventListener('click', () => {
      this.remove(toast);
    });
    
    return toast;
  }

  /**
   * Remove toast
   */
  remove(toast) {
    if (toast.parentNode) {
      toast.classList.add('removing');
      setTimeout(() => {
        if (toast.parentNode) {
          toast.parentNode.removeChild(toast);
        }
        const index = this.toasts.indexOf(toast);
        if (index > -1) {
          this.toasts.splice(index, 1);
        }
      }, 300);
    }
  }

  /**
   * Clear all toasts
   */
  clear() {
    this.toasts.forEach(toast => this.remove(toast));
  }

  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }
}