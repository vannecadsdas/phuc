import { ref, onValue } from '../firebase/db.js';

export class SubscriptionManager {
  constructor() {
    this.subscriptions = new Map();
    this.cleanupManager = null;
    this.leakDetectionInterval = null;
    this.startLeakDetection();
  }

  // 🆕 THÊM METHOD setCleanupManager
  setCleanupManager(cleanupManager) {
    this.cleanupManager = cleanupManager;
  }

  startLeakDetection() {
    this.leakDetectionInterval = setInterval(() => {
      const subscriptionCount = this.subscriptions.size;
      
      // 🆕 LOG SUBSCRIPTION COUNT
      if (window.appMonitor) {
        window.appMonitor.updateSubscriptionMetrics(this);
      }
      
      if (subscriptionCount > 20) {
        console.warn(`⚠️ Memory leak detected: ${subscriptionCount} active subscriptions`);
        
        // 🆕 LOG LEAK WARNING
        if (window.appMonitor) {
          window.appMonitor.logPerformance('subscription_leak', subscriptionCount, {
            warning: 'high_subscription_count'
          });
        }
      }
    }, 30000);
  }

  subscribe(path, callback, options = {}) {
    const autoCleanup = options.autoCleanup !== false;
    const maxAge = options.maxAge || 3600000;

    this.unsubscribe(path);

    const firebaseRef = ref(window.db, path);
    
    const unsubscribe = onValue(firebaseRef, 
      (snapshot) => {
        try {
          callback(snapshot);
        } catch (error) {
          console.error(`Subscription callback error for ${path}:`, error);
        }
      },
      (error) => {
        console.error(`Subscription error for ${path}:`, error);
      }
    );

    const subscriptionInfo = {
      unsubscribe,
      timestamp: Date.now(),
      path,
      autoCleanup,
      maxAge
    };

    this.subscriptions.set(path, subscriptionInfo);

    if (autoCleanup) {
      const cleanupTimer = setTimeout(() => {
        if (this.subscriptions.has(path)) {
          console.log(`🕒 Auto-cleaning subscription: ${path}`);
          this.unsubscribe(path);
        }
      }, maxAge);
      
      if (this.cleanupManager) {
        this.cleanupManager.add(() => clearTimeout(cleanupTimer));
      }
    }

    if (this.cleanupManager) {
      this.cleanupManager.add(() => this.unsubscribe(path));
    }

    // 🆕 LOG NEW SUBSCRIPTION
    if (window.appMonitor) {
      window.appMonitor.logUserAction('create_subscription', 'subscription_manager', {
        path: path,
        autoCleanup: autoCleanup
      });
    }

    return unsubscribe;
  }

  // 🆕 THÊM: Hủy subscription theo pattern
  unsubscribePattern(pattern) {
    let count = 0;
    this.subscriptions.forEach((info, path) => {
      if (path.includes(pattern)) {
        this.unsubscribe(path);
        count++;
      }
    });
    
    // 🆕 LOG PATTERN UNSUBSCRIBE
    if (window.appMonitor && count > 0) {
      window.appMonitor.logUserAction('unsubscribe_pattern', 'subscription_manager', {
        pattern: pattern,
        count: count
      });
    }
    
    return count;
  }

  // 🆕 THÊM: Cleanup subscriptions cũ
  cleanupStaleSubscriptions(maxAge = 3600000) {
    const now = Date.now();
    let cleaned = 0;
    
    this.subscriptions.forEach((info, path) => {
      if (now - info.timestamp > maxAge) {
        this.unsubscribe(path);
        cleaned++;
      }
    });
    
    console.log(`🧹 Cleaned ${cleaned} stale subscriptions`);
    
    // 🆕 LOG STALE CLEANUP
    if (window.appMonitor && cleaned > 0) {
      window.appMonitor.logUserAction('cleanup_stale_subscriptions', 'subscription_manager', {
        cleaned: cleaned
      });
    }
    
    return cleaned;
  }

  // 🆕 THÊM: Hủy leak detection khi destroy
  destroy() {
    if (this.leakDetectionInterval) {
      clearInterval(this.leakDetectionInterval);
      this.leakDetectionInterval = null;
    }
    this.unsubscribeAll();
  }

  unsubscribe(path) {
    const subscriptionInfo = this.subscriptions.get(path);
    if (subscriptionInfo) {
      subscriptionInfo.unsubscribe();
      this.subscriptions.delete(path);
      
      // 🆕 LOG UNSUBSCRIBE
      if (window.appMonitor) {
        window.appMonitor.logUserAction('unsubscribe', 'subscription_manager', {
          path: path
        });
      }
    }
  }

  unsubscribeAll() {
    const count = this.subscriptions.size;
    this.subscriptions.forEach((info, path) => {
      try {
        info.unsubscribe();
      } catch (error) {
        console.error(`Error unsubscribing from ${path}:`, error);
      }
    });
    this.subscriptions.clear();
    console.log(`🧹 Unsubscribed all ${count} subscriptions`);
    
    // 🆕 LOG UNSUBSCRIBE ALL
    if (window.appMonitor) {
      window.appMonitor.logUserAction('unsubscribe_all', 'subscription_manager', {
        count: count
      });
    }
  }

  getActiveSubscriptions() {
    return Array.from(this.subscriptions.keys());
  }
}

export const subscriptionManager = new SubscriptionManager();