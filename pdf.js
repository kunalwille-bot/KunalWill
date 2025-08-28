/**
 * Vault - PDF Handling Module
 * Handles PDF import, storage, preview, and File System Access API
 */

import { CryptoManager, CryptoUtils } from './crypto.js';
import { Document } from './models.js';

/**
 * PDF Manager class for handling PDF operations
 */
export class PDFManager {
  constructor(cryptoManager) {
    this.crypto = cryptoManager;
    this.maxFileSize = 50 * 1024 * 1024; // 50MB limit
    this.supportedTypes = ['application/pdf'];
    this.previewCache = new Map();
  }

  /**
   * Check if File System Access API is supported
   */
  isFileSystemAccessSupported() {
    return 'showOpenFilePicker' in window;
  }

  /**
   * Import PDF using File System Access API
   */
  async importPDFWithFileSystem() {
    if (!this.isFileSystemAccessSupported()) {
      throw new Error('File System Access API not supported');
    }

    try {
      const [fileHandle] = await window.showOpenFilePicker({
        types: [{
          description: 'PDF files',
          accept: {
            'application/pdf': ['.pdf']
          }
        }],
        multiple: false
      });

      const file = await fileHandle.getFile();
      return await this.processFile(file);
    } catch (error) {
      if (error.name === 'AbortError') {
        return null; // User cancelled
      }
      throw error;
    }
  }

  /**
   * Import PDF using traditional file input
   */
  async importPDFWithInput(file) {
    return await this.processFile(file);
  }

  /**
   * Process uploaded file
   */
  async processFile(file) {
    // Validate file type
    if (!this.supportedTypes.includes(file.type)) {
      throw new Error('Only PDF files are supported');
    }

    // Validate file size
    if (file.size > this.maxFileSize) {
      throw new Error(`File size exceeds ${this.formatFileSize(this.maxFileSize)} limit`);
    }

    // Read file as ArrayBuffer
    const arrayBuffer = await file.arrayBuffer();
    
    // Validate PDF header
    if (!this.isPDFFile(arrayBuffer)) {
      throw new Error('Invalid PDF file');
    }

    // Encrypt file content
    const encryptedData = await this.crypto.encryptFile(arrayBuffer);

    // Create document object
    const document = new Document({
      title: this.sanitizeFileName(file.name),
      originalName: file.name,
      fileSize: file.size,
      mimeType: file.type,
      encryptedBlob: CryptoUtils.arrayBufferToBase64(encryptedData.ciphertext),
      iv: CryptoUtils.arrayBufferToBase64(encryptedData.iv),
      tags: [],
      addedAt: new Date().toISOString()
    });

    return document;
  }

  /**
   * Validate PDF file by checking header
   */
  isPDFFile(arrayBuffer) {
    const uint8Array = new Uint8Array(arrayBuffer);
    const header = String.fromCharCode(...uint8Array.slice(0, 4));
    return header === '%PDF';
  }

  /**
   * Sanitize file name for safe storage
   */
  sanitizeFileName(fileName) {
    // Remove extension and sanitize
    const nameWithoutExt = fileName.replace(/\.[^/.]+$/, '');
    return nameWithoutExt
      .replace(/[^a-zA-Z0-9\s-_]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .substring(0, 100) || 'Untitled Document';
  }

  /**
   * Decrypt and get PDF blob for preview
   */
  async getDecryptedPDFBlob(document) {
    try {
      // Check cache first
      const cacheKey = `${document.id}-${document.updatedAt}`;
      if (this.previewCache.has(cacheKey)) {
        return this.previewCache.get(cacheKey);
      }

      // Decrypt file content
      const ciphertext = CryptoUtils.base64ToArrayBuffer(document.encryptedBlob);
      const iv = CryptoUtils.base64ToArrayBuffer(document.iv);
      
      const decryptedData = await this.crypto.decryptFile({ ciphertext, iv });
      const blob = new Blob([decryptedData], { type: 'application/pdf' });
      
      // Cache the blob (limit cache size)
      if (this.previewCache.size >= 5) {
        const firstKey = this.previewCache.keys().next().value;
        this.previewCache.delete(firstKey);
      }
      this.previewCache.set(cacheKey, blob);
      
      return blob;
    } catch (error) {
      console.error('Failed to decrypt PDF:', error);
      throw new Error('Failed to decrypt PDF file');
    }
  }

  /**
   * Generate PDF preview thumbnail
   */
  async generateThumbnail(document, options = {}) {
    const {
      width = 200,
      height = 280,
      quality = 0.8
    } = options;

    try {
      // For now, return a placeholder SVG
      // In a full implementation, you would use PDF.js to render the first page
      const svgThumbnail = this.createPDFThumbnailSVG(document.title, width, height);
      return svgThumbnail;
    } catch (error) {
      console.error('Failed to generate thumbnail:', error);
      return this.createPDFThumbnailSVG('PDF', width, height);
    }
  }

  /**
   * Create SVG thumbnail placeholder
   */
  createPDFThumbnailSVG(title, width, height) {
    const truncatedTitle = title.length > 20 ? title.substring(0, 17) + '...' : title;
    
    return `data:image/svg+xml;base64,${btoa(`
      <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
        <rect width="100%" height="100%" fill="#f8f9fa" stroke="#dee2e6" stroke-width="2" rx="8"/>
        <rect x="20" y="20" width="${width-40}" height="${height-80}" fill="white" stroke="#dee2e6" rx="4"/>
        <circle cx="${width/2}" cy="${height/2-20}" r="24" fill="#dc3545"/>
        <text x="${width/2}" y="${height/2-15}" text-anchor="middle" fill="white" font-family="Arial, sans-serif" font-size="16" font-weight="bold">PDF</text>
        <text x="${width/2}" y="${height-30}" text-anchor="middle" fill="#6c757d" font-family="Arial, sans-serif" font-size="12">${truncatedTitle}</text>
      </svg>
    `)}`;
  }

  /**
   * Create PDF preview URL for iframe
   */
  async createPreviewURL(document) {
    try {
      const blob = await this.getDecryptedPDFBlob(document);
      return URL.createObjectURL(blob);
    } catch (error) {
      console.error('Failed to create preview URL:', error);
      throw error;
    }
  }

  /**
   * Revoke preview URL to free memory
   */
  revokePreviewURL(url) {
    if (url && url.startsWith('blob:')) {
      URL.revokeObjectURL(url);
    }
  }

  /**
   * Download decrypted PDF
   */
  async downloadPDF(document, customName = null) {
    try {
      const blob = await this.getDecryptedPDFBlob(document);
      const fileName = customName || `${document.title}.pdf`;
      
      // Create download link
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.style.display = 'none';
      
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      
      // Clean up
      setTimeout(() => URL.revokeObjectURL(url), 100);
      
    } catch (error) {
      console.error('Failed to download PDF:', error);
      throw new Error('Failed to download PDF file');
    }
  }

  /**
   * Get PDF metadata (placeholder for PDF.js integration)
   */
  async getPDFMetadata(document) {
    try {
      // In a full implementation, you would use PDF.js to extract metadata
      return {
        title: document.title,
        pages: 'Unknown', // Would be extracted from PDF
        author: 'Unknown',
        subject: 'Unknown',
        creator: 'Unknown',
        producer: 'Unknown',
        creationDate: 'Unknown',
        modificationDate: 'Unknown'
      };
    } catch (error) {
      console.error('Failed to get PDF metadata:', error);
      return null;
    }
  }

  /**
   * Search text in PDF (placeholder for PDF.js integration)
   */
  async searchInPDF(document, query) {
    try {
      // In a full implementation, you would use PDF.js to extract and search text
      console.log('PDF text search not yet implemented');
      return [];
    } catch (error) {
      console.error('Failed to search in PDF:', error);
      return [];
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
   * Clear preview cache
   */
  clearCache() {
    this.previewCache.clear();
  }

  /**
   * Get cache statistics
   */
  getCacheStats() {
    return {
      size: this.previewCache.size,
      maxSize: 5
    };
  }
}

/**
 * PDF Viewer component for displaying PDFs in the app
 */
export class PDFViewer {
  constructor(container, pdfManager) {
    this.container = container;
    this.pdfManager = pdfManager;
    this.currentDocument = null;
    this.currentURL = null;
    this.isFullscreen = false;
    
    this.setupViewer();
  }

  /**
   * Setup PDF viewer UI
   */
  setupViewer() {
    this.container.innerHTML = `
      <div class="pdf-viewer">
        <div class="pdf-viewer-header">
          <div class="pdf-viewer-title">
            <span class="pdf-title">No document selected</span>
            <span class="pdf-meta"></span>
          </div>
          <div class="pdf-viewer-controls">
            <button class="pdf-btn" id="pdf-download" title="Download PDF" disabled>
              <svg viewBox="0 0 24 24" fill="currentColor">
                <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6z"/>
                <path d="M14 2v6h6M12 18v-6M9 15l3 3 3-3"/>
              </svg>
            </button>
            <button class="pdf-btn" id="pdf-fullscreen" title="Fullscreen" disabled>
              <svg viewBox="0 0 24 24" fill="currentColor">
                <path d="M8 3H5a2 2 0 00-2 2v3m18 0V5a2 2 0 00-2-2h-3M8 21h3m0 0h3m-3 0v-3m0 3V10a1 1 0 011-1h3a1 1 0 011 1v8a1 1 0 01-1 1h-3a1 1 0 01-1-1z"/>
              </svg>
            </button>
            <button class="pdf-btn" id="pdf-close" title="Close">
              <svg viewBox="0 0 24 24" fill="currentColor">
                <path d="M6 18L18 6M6 6l12 12"/>
              </svg>
            </button>
          </div>
        </div>
        <div class="pdf-viewer-content">
          <div class="pdf-placeholder">
            <svg viewBox="0 0 24 24" fill="currentColor">
              <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6z"/>
              <path d="M14 2v6h6"/>
            </svg>
            <p>Select a document to preview</p>
          </div>
          <iframe class="pdf-frame" style="display: none;"></iframe>
        </div>
        <div class="pdf-viewer-loading" style="display: none;">
          <div class="loading-spinner"></div>
          <p>Loading PDF...</p>
        </div>
        <div class="pdf-viewer-error" style="display: none;">
          <svg viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.58L19 8l-9 9z"/>
          </svg>
          <p class="error-message">Failed to load PDF</p>
          <button class="btn-secondary" onclick="this.parentElement.style.display='none'">Close</button>
        </div>
      </div>
    `;

    this.setupEventListeners();
  }

  /**
   * Setup event listeners for viewer controls
   */
  setupEventListeners() {
    const downloadBtn = this.container.querySelector('#pdf-download');
    const fullscreenBtn = this.container.querySelector('#pdf-fullscreen');
    const closeBtn = this.container.querySelector('#pdf-close');

    downloadBtn.addEventListener('click', () => this.downloadCurrent());
    fullscreenBtn.addEventListener('click', () => this.toggleFullscreen());
    closeBtn.addEventListener('click', () => this.close());

    // Handle fullscreen change
    document.addEventListener('fullscreenchange', () => {
      this.isFullscreen = !!document.fullscreenElement;
      this.updateFullscreenButton();
    });
  }

  /**
   * Load and display PDF document
   */
  async loadDocument(document) {
    if (!document) {
      this.close();
      return;
    }

    this.currentDocument = document;
    this.showLoading();

    try {
      // Clean up previous URL
      if (this.currentURL) {
        this.pdfManager.revokePreviewURL(this.currentURL);
      }

      // Create new preview URL
      this.currentURL = await this.pdfManager.createPreviewURL(document);
      
      // Update UI
      this.updateHeader();
      this.showPDF();
      
    } catch (error) {
      console.error('Failed to load PDF:', error);
      this.showError('Failed to load PDF document');
    }
  }

  /**
   * Update viewer header with document info
   */
  updateHeader() {
    const titleElement = this.container.querySelector('.pdf-title');
    const metaElement = this.container.querySelector('.pdf-meta');
    const downloadBtn = this.container.querySelector('#pdf-download');
    const fullscreenBtn = this.container.querySelector('#pdf-fullscreen');

    if (this.currentDocument) {
      titleElement.textContent = this.currentDocument.title;
      metaElement.textContent = `${this.pdfManager.formatFileSize(this.currentDocument.fileSize)} • PDF`;
      downloadBtn.disabled = false;
      fullscreenBtn.disabled = false;
    } else {
      titleElement.textContent = 'No document selected';
      metaElement.textContent = '';
      downloadBtn.disabled = true;
      fullscreenBtn.disabled = true;
    }
  }

  /**
   * Show loading state
   */
  showLoading() {
    this.container.querySelector('.pdf-placeholder').style.display = 'none';
    this.container.querySelector('.pdf-frame').style.display = 'none';
    this.container.querySelector('.pdf-viewer-error').style.display = 'none';
    this.container.querySelector('.pdf-viewer-loading').style.display = 'flex';
  }

  /**
   * Show PDF in iframe
   */
  showPDF() {
    const iframe = this.container.querySelector('.pdf-frame');
    
    iframe.onload = () => {
      this.container.querySelector('.pdf-viewer-loading').style.display = 'none';
      iframe.style.display = 'block';
    };
    
    iframe.onerror = () => {
      this.showError('Failed to display PDF');
    };
    
    iframe.src = this.currentURL;
  }

  /**
   * Show error state
   */
  showError(message) {
    this.container.querySelector('.pdf-viewer-loading').style.display = 'none';
    this.container.querySelector('.pdf-frame').style.display = 'none';
    this.container.querySelector('.pdf-placeholder').style.display = 'none';
    
    const errorElement = this.container.querySelector('.pdf-viewer-error');
    errorElement.querySelector('.error-message').textContent = message;
    errorElement.style.display = 'flex';
  }

  /**
   * Download current document
   */
  async downloadCurrent() {
    if (!this.currentDocument) return;
    
    try {
      await this.pdfManager.downloadPDF(this.currentDocument);
    } catch (error) {
      console.error('Download failed:', error);
      // Show error toast
    }
  }

  /**
   * Toggle fullscreen mode
   */
  async toggleFullscreen() {
    try {
      if (!this.isFullscreen) {
        await this.container.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch (error) {
      console.error('Fullscreen toggle failed:', error);
    }
  }

  /**
   * Update fullscreen button icon
   */
  updateFullscreenButton() {
    const btn = this.container.querySelector('#pdf-fullscreen');
    const icon = this.isFullscreen ? 
      `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z"/></svg>` :
      `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 3H5a2 2 0 00-2 2v3m18 0V5a2 2 0 00-2-2h-3M8 21h3m0 0h3m-3 0v-3m0 3V10a1 1 0 011-1h3a1 1 0 011 1v8a1 1 0 01-1 1h-3a1 1 0 01-1-1z"/></svg>`;
    
    btn.innerHTML = icon;
    btn.title = this.isFullscreen ? 'Exit fullscreen' : 'Fullscreen';
  }

  /**
   * Close viewer
   */
  close() {
    // Clean up URL
    if (this.currentURL) {
      this.pdfManager.revokePreviewURL(this.currentURL);
      this.currentURL = null;
    }

    // Reset state
    this.currentDocument = null;
    
    // Show placeholder
    this.container.querySelector('.pdf-viewer-loading').style.display = 'none';
    this.container.querySelector('.pdf-frame').style.display = 'none';
    this.container.querySelector('.pdf-viewer-error').style.display = 'none';
    this.container.querySelector('.pdf-placeholder').style.display = 'flex';
    
    // Update header
    this.updateHeader();
  }

  /**
   * Cleanup resources
   */
  destroy() {
    this.close();
    this.container.innerHTML = '';
  }
}