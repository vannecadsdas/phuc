export class ProcessingQueue {
  constructor() {
    this.queue = new Map();
    this.concurrentOperations = new Set();
    this.maxConcurrent = 3;
    this.cleanupInterval = null;
    this.failedOperations = new Map();
    
    this.cleanupInterval = setInterval(() => {
      try {
        this.clearStuckOperations();
        this.cleanupFailedOperations();
      } catch (error) {
        console.error('Cleanup interval error:', error);
      }
    }, 60000);
  }

  // 🆕 ĐẢM BẢO CÓ METHOD destroy
  destroy() {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
    
    this.queue.clear();
    this.concurrentOperations.clear();
    this.failedOperations.clear();
    
    console.log('🧹 ProcessingQueue destroyed');
    
    // 🆕 LOG DESTROY
    if (window.appMonitor) {
      window.appMonitor.logUserAction('destroy_processing_queue', 'processing_queue');
    }
  }

  cleanupFailedOperations(maxAge = 300000) {
    const now = Date.now();
    this.failedOperations.forEach((info, key) => {
      if (now - info.timestamp > maxAge) {
        this.failedOperations.delete(key);
      }
    });
  }

  async add(key, operation, options = {}) {
    const startTime = performance.now();
    const timeout = options.timeout || 30000;
    const maxRetries = options.maxRetries || 1;

    // 🆕 LOG QUEUE ATTEMPT
    if (window.appMonitor) {
      window.appMonitor.logUserAction('queue_operation', 'processing_queue', {
        key: key,
        timeout: timeout,
        maxRetries: maxRetries
      });
    }

    if (this.queue.has(key)) {
      const error = new Error(`Thao tác "${key}" đang được xử lý, vui lòng chờ.`);
      
      // 🆕 LOG QUEUE CONFLICT
      if (window.appMonitor) {
        const duration = performance.now() - startTime;
        window.appMonitor.logFirebaseOperation('queue_conflict', duration, false, {
          key: key,
          error: error.message
        });
      }
      
      throw error;
    }

    if (this.concurrentOperations.size >= this.maxConcurrent) {
      const error = new Error('Hệ thống đang bận, vui lòng thử lại sau.');
      
      // 🆕 LOG QUEUE BUSY
      if (window.appMonitor) {
        const duration = performance.now() - startTime;
        window.appMonitor.logFirebaseOperation('queue_busy', duration, false, {
          key: key,
          concurrent: this.concurrentOperations.size,
          max: this.maxConcurrent
        });
      }
      
      throw error;
    }

    this.queue.set(key, { status: 'pending', timestamp: Date.now() });
    this.concurrentOperations.add(key);

    try {
      const result = await this.executeWithTimeout(operation, timeout, key);
      this.queue.set(key, { ...this.queue.get(key), status: 'completed' });
      
      // 🆕 LOG SUCCESS
      const duration = performance.now() - startTime;
      if (window.appMonitor) {
        window.appMonitor.logFirebaseOperation('queue_success', duration, true, {
          key: key,
          duration: Math.round(duration)
        });
      }
      
      return result;
    } catch (error) {
      this.queue.set(key, { 
        ...this.queue.get(key), 
        status: 'failed', 
        error: error.message 
      });
      
      // 🆕 LOG FAILURE
      const duration = performance.now() - startTime;
      if (window.appMonitor) {
        window.appMonitor.logFirebaseOperation('queue_failed', duration, false, {
          key: key,
          error: error.message,
          retries: maxRetries
        });
      }
      
      if (maxRetries > 1) {
        return this.add(key, operation, { ...options, maxRetries: maxRetries - 1 });
      }
      
      throw error;
    } finally {
      this.concurrentOperations.delete(key);
      
      setTimeout(() => {
        if (this.queue.get(key)?.status === 'completed') {
          this.queue.delete(key);
        }
      }, 5000);
    }
  }

  async executeWithTimeout(operation, timeout, key) {
    return new Promise((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        const error = new Error(`Thao tác "${key}" đã vượt quá thời gian chờ (${timeout}ms)`);
        
        // 🆕 LOG TIMEOUT
        if (window.appMonitor) {
          window.appMonitor.logFirebaseOperation('operation_timeout', timeout, false, {
            key: key,
            timeout: timeout
          });
        }
        
        reject(error);
      }, timeout);

      operation()
        .then(result => {
          clearTimeout(timeoutId);
          resolve(result);
        })
        .catch(error => {
          clearTimeout(timeoutId);
          reject(error);
        });
    });
  }

  getQueueStatus() {
    return {
      total: this.queue.size,
      pending: Array.from(this.queue.entries())
        .filter(([_, info]) => info.status === 'pending')
        .map(([key]) => key),
      concurrent: this.concurrentOperations.size
    };
  }

  clearStuckOperations(maxAge = 60000) {
    const now = Date.now();
    let cleared = 0;

    this.queue.forEach((info, key) => {
      if (now - info.timestamp > maxAge) {
        console.warn(`🕒 Clearing stuck operation: ${key}`);
        this.queue.delete(key);
        this.concurrentOperations.delete(key);
        cleared++;
      }
    });

    if (cleared > 0) {
      console.log(`🧹 Cleared ${cleared} stuck operations`);
      
      // 🆕 LOG STUCK OPERATIONS CLEANUP
      if (window.appMonitor) {
        window.appMonitor.logUserAction('clear_stuck_operations', 'processing_queue', {
          cleared: cleared
        });
      }
    }
    
    return cleared;
  }
}

export const processingQueue = new ProcessingQueue();