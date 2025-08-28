/**
 * Vault - Service Worker
 * Handles PWA functionality, caching, and offline support
 */

const CACHE_NAME = 'vault-v1.0.0';
const STATIC_CACHE_NAME = 'vault-static-v1.0.0';
const DYNAMIC_CACHE_NAME = 'vault-dynamic-v1.0.0';

// Files to cache for offline functionality
const STATIC_FILES = [
  '/',
  '/index.html',
  '/app.js',
  '/styles.css',
  '/crypto.js',
  '/db.js',
  '/models.js',
  '/ui.js',
  '/pdf.js',
  '/backup.js',
  '/security.js',
  '/manifest.webmanifest'
];

// Files that should never be cached
const NEVER_CACHE = [
  '/sw.js'
];

/**
 * Install event - cache static files
 */
self.addEventListener('install', (event) => {
  console.log('[SW] Installing service worker...');
  
  event.waitUntil(
    caches.open(STATIC_CACHE_NAME)
      .then((cache) => {
        console.log('[SW] Caching static files');
        return cache.addAll(STATIC_FILES);
      })
      .then(() => {
        console.log('[SW] Static files cached successfully');
        // Force activation of new service worker
        return self.skipWaiting();
      })
      .catch((error) => {
        console.error('[SW] Failed to cache static files:', error);
      })
  );
});

/**
 * Activate event - clean up old caches
 */
self.addEventListener('activate', (event) => {
  console.log('[SW] Activating service worker...');
  
  event.waitUntil(
    caches.keys()
      .then((cacheNames) => {
        return Promise.all(
          cacheNames.map((cacheName) => {
            // Delete old caches that don't match current version
            if (cacheName !== STATIC_CACHE_NAME && 
                cacheName !== DYNAMIC_CACHE_NAME &&
                cacheName.startsWith('vault-')) {
              console.log('[SW] Deleting old cache:', cacheName);
              return caches.delete(cacheName);
            }
          })
        );
      })
      .then(() => {
        console.log('[SW] Service worker activated');
        // Take control of all pages immediately
        return self.clients.claim();
      })
      .catch((error) => {
        console.error('[SW] Failed to activate service worker:', error);
      })
  );
});

/**
 * Fetch event - serve cached files or fetch from network
 */
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  
  // Skip non-GET requests
  if (request.method !== 'GET') {
    return;
  }
  
  // Skip requests to other origins
  if (url.origin !== location.origin) {
    return;
  }
  
  // Skip files that should never be cached
  if (NEVER_CACHE.some(path => url.pathname.endsWith(path))) {
    return;
  }
  
  event.respondWith(
    handleFetchRequest(request)
  );
});

/**
 * Handle fetch requests with cache-first strategy for static files
 * and network-first strategy for dynamic content
 */
async function handleFetchRequest(request) {
  const url = new URL(request.url);
  
  try {
    // For static files, try cache first
    if (isStaticFile(url.pathname)) {
      return await cacheFirstStrategy(request);
    }
    
    // For dynamic content, try network first
    return await networkFirstStrategy(request);
    
  } catch (error) {
    console.error('[SW] Fetch failed:', error);
    
    // Return offline fallback if available
    return await getOfflineFallback(request);
  }
}

/**
 * Cache-first strategy: check cache first, then network
 */
async function cacheFirstStrategy(request) {
  // Try to get from cache first
  const cachedResponse = await caches.match(request);
  if (cachedResponse) {
    console.log('[SW] Serving from cache:', request.url);
    return cachedResponse;
  }
  
  // If not in cache, fetch from network and cache it
  console.log('[SW] Fetching from network:', request.url);
  const networkResponse = await fetch(request);
  
  // Cache successful responses
  if (networkResponse.ok) {
    const cache = await caches.open(STATIC_CACHE_NAME);
    cache.put(request, networkResponse.clone());
  }
  
  return networkResponse;
}

/**
 * Network-first strategy: try network first, then cache
 */
async function networkFirstStrategy(request) {
  try {
    // Try network first
    console.log('[SW] Fetching from network:', request.url);
    const networkResponse = await fetch(request);
    
    // Cache successful responses
    if (networkResponse.ok) {
      const cache = await caches.open(DYNAMIC_CACHE_NAME);
      cache.put(request, networkResponse.clone());
    }
    
    return networkResponse;
    
  } catch (error) {
    // If network fails, try cache
    console.log('[SW] Network failed, trying cache:', request.url);
    const cachedResponse = await caches.match(request);
    
    if (cachedResponse) {
      return cachedResponse;
    }
    
    throw error;
  }
}

/**
 * Get offline fallback for failed requests
 */
async function getOfflineFallback(request) {
  const url = new URL(request.url);
  
  // For HTML requests, return the main app
  if (request.headers.get('accept')?.includes('text/html')) {
    const cachedApp = await caches.match('/index.html');
    if (cachedApp) {
      return cachedApp;
    }
  }
  
  // For other requests, return a generic offline response
  return new Response(
    JSON.stringify({
      error: 'Offline',
      message: 'This content is not available offline'
    }),
    {
      status: 503,
      statusText: 'Service Unavailable',
      headers: {
        'Content-Type': 'application/json'
      }
    }
  );
}

/**
 * Check if a file is considered static
 */
function isStaticFile(pathname) {
  const staticExtensions = ['.html', '.css', '.js', '.json', '.webmanifest'];
  const staticPaths = ['/', '/index.html'];
  
  return staticPaths.includes(pathname) || 
         staticExtensions.some(ext => pathname.endsWith(ext));
}

/**
 * Message handling for communication with main app
 */
self.addEventListener('message', (event) => {
  const { type, data } = event.data;
  
  switch (type) {
    case 'SKIP_WAITING':
      self.skipWaiting();
      break;
      
    case 'GET_VERSION':
      event.ports[0].postMessage({
        version: CACHE_NAME
      });
      break;
      
    case 'CLEAR_CACHE':
      clearAllCaches()
        .then(() => {
          event.ports[0].postMessage({ success: true });
        })
        .catch((error) => {
          event.ports[0].postMessage({ 
            success: false, 
            error: error.message 
          });
        });
      break;
      
    case 'CACHE_STATUS':
      getCacheStatus()
        .then((status) => {
          event.ports[0].postMessage(status);
        })
        .catch((error) => {
          event.ports[0].postMessage({ 
            error: error.message 
          });
        });
      break;
      
    default:
      console.log('[SW] Unknown message type:', type);
  }
});

/**
 * Clear all caches
 */
async function clearAllCaches() {
  const cacheNames = await caches.keys();
  const deletePromises = cacheNames
    .filter(name => name.startsWith('vault-'))
    .map(name => caches.delete(name));
  
  await Promise.all(deletePromises);
  console.log('[SW] All caches cleared');
}

/**
 * Get cache status information
 */
async function getCacheStatus() {
  const cacheNames = await caches.keys();
  const vaultCaches = cacheNames.filter(name => name.startsWith('vault-'));
  
  const status = {
    caches: [],
    totalSize: 0
  };
  
  for (const cacheName of vaultCaches) {
    const cache = await caches.open(cacheName);
    const requests = await cache.keys();
    
    let cacheSize = 0;
    for (const request of requests) {
      const response = await cache.match(request);
      if (response) {
        const blob = await response.blob();
        cacheSize += blob.size;
      }
    }
    
    status.caches.push({
      name: cacheName,
      files: requests.length,
      size: cacheSize
    });
    
    status.totalSize += cacheSize;
  }
  
  return status;
}

/**
 * Background sync for future implementation
 */
self.addEventListener('sync', (event) => {
  console.log('[SW] Background sync:', event.tag);
  
  switch (event.tag) {
    case 'backup-sync':
      event.waitUntil(handleBackupSync());
      break;
      
    default:
      console.log('[SW] Unknown sync tag:', event.tag);
  }
});

/**
 * Handle backup sync (placeholder for future implementation)
 */
async function handleBackupSync() {
  console.log('[SW] Handling backup sync...');
  // TODO: Implement backup sync logic
}

/**
 * Push notification handling (placeholder for future implementation)
 */
self.addEventListener('push', (event) => {
  console.log('[SW] Push notification received:', event);
  
  // TODO: Implement push notification handling
  // Note: For a fully offline app, push notifications may not be needed
});

/**
 * Notification click handling
 */
self.addEventListener('notificationclick', (event) => {
  console.log('[SW] Notification clicked:', event);
  
  event.notification.close();
  
  // Focus or open the app
  event.waitUntil(
    self.clients.matchAll({ type: 'window' })
      .then((clients) => {
        // If app is already open, focus it
        for (const client of clients) {
          if (client.url.includes(self.location.origin)) {
            return client.focus();
          }
        }
        
        // Otherwise, open a new window
        return self.clients.openWindow('/');
      })
  );
});

/**
 * Error handling
 */
self.addEventListener('error', (event) => {
  console.error('[SW] Service worker error:', event.error);
});

self.addEventListener('unhandledrejection', (event) => {
  console.error('[SW] Unhandled promise rejection:', event.reason);
});

console.log('[SW] Service worker script loaded');