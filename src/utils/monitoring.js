export class AppMonitor {
  constructor() {
    this.metrics = {
      pageLoads: 0,
      errors: 0,
      userActions: 0,
      firebaseOperations: 0,
      subscriptionCount: 0,
      startTime: Date.now(),
      lastError: null
    };
    
    this.setupMonitoring();
  }

  setupMonitoring() {
    this.metrics.pageLoads++;
    
    const originalErrorHandler = window.onerror;
    window.onerror = (message, source, lineno, colno, error) => {
      this.metrics.errors++;
      this.logError(error || new Error(message), { source, lineno, colno });
      
      if (originalErrorHandler) {
        return originalErrorHandler(message, source, lineno, colno, error);
      }
    };
    
    window.addEventListener('unhandledrejection', (event) => {
      this.metrics.errors++;
      this.logError(event.reason, { type: 'unhandledrejection' });
    });
    
    document.addEventListener('click', (event) => {
      if (Math.random() < 0.1) {
        this.metrics.userActions++;
        this.logUserAction('click', event.target.tagName);
      }
    }, { passive: true });

    console.log('🔍 Application monitoring started');
  }

  logError(error, context = {}) {
    const errorInfo = {
      message: error.message,
      stack: error.stack,
      timestamp: new Date().toISOString(),
      context,
      userAgent: navigator.userAgent,
      url: window.location.href,
      user: window.appState?.currentUser?.displayName || 'unknown'
    };
    
    this.metrics.lastError = errorInfo;
    console.error('🚨 Application Error:', errorInfo);
    this.saveToErrorLog(errorInfo);
  }

  logUserAction(action, target, metadata = {}) {
    const actionInfo = {
      action,
      target,
      timestamp: new Date().toISOString(),
      user: window.appState?.currentUser?.displayName || 'unknown',
      role: window.appState?.currentUser?.role || 'unknown',
      ...metadata
    };
    
    console.debug('👤 User Action:', actionInfo);
    this.saveToActionLog(actionInfo);
  }

  logFirebaseOperation(operation, duration, success = true, metadata = {}) {
    this.metrics.firebaseOperations++;
    
    const opInfo = {
      operation,
      duration: Math.round(duration),
      success,
      timestamp: new Date().toISOString(),
      user: window.appState?.currentUser?.displayName || 'unknown',
      ...metadata
    };
    
    console.log(`🔥 Firebase ${operation}:`, opInfo);
    
    if (!success) {
      this.metrics.errors++;
    }
  }

  logPerformance(metric, value, context = {}) {
    const perfInfo = {
      metric,
      value: Math.round(value * 100) / 100,
      timestamp: new Date().toISOString(),
      ...context
    };
    
    console.log(`⚡ Performance [${metric}]:`, perfInfo);
  }

  updateSubscriptionMetrics(subscriptionManager) {
    if (subscriptionManager && subscriptionManager.getActiveSubscriptions) {
      this.metrics.subscriptionCount = subscriptionManager.getActiveSubscriptions().length;
    }
  }

  saveToErrorLog(errorInfo) {
    try {
      const errorLog = JSON.parse(localStorage.getItem('app_error_log') || '[]');
      errorLog.push({ ...errorInfo, id: Date.now() });
      
      if (errorLog.length > 50) {
        errorLog.splice(0, errorLog.length - 50);
      }
      
      localStorage.setItem('app_error_log', JSON.stringify(errorLog));
    } catch (e) {
      console.warn('Cannot save error log:', e);
    }
  }

  saveToActionLog(actionInfo) {
    try {
      const actionLog = JSON.parse(localStorage.getItem('app_action_log') || '[]');
      actionLog.push({ ...actionInfo, id: Date.now() });
      
      if (actionLog.length > 100) {
        actionLog.splice(0, actionLog.length - 100);
      }
      
      localStorage.setItem('app_action_log', JSON.stringify(actionLog));
    } catch (e) {
      console.warn('Cannot save action log:', e);
    }
  }

  getMetrics() {
    const uptime = Date.now() - this.metrics.startTime;
    const uptimeMinutes = Math.round(uptime / 60000);
    
    return {
      ...this.metrics,
      uptime: `${uptimeMinutes} minutes`,
      errorRate: this.metrics.pageLoads > 0 ? 
        (this.metrics.errors / this.metrics.pageLoads).toFixed(2) : 0,
      memoryInfo: this.getMemoryInfo()
    };
  }

  getMemoryInfo() {
    if (performance.memory) {
      const memory = performance.memory;
      return {
        usedMB: Math.round(memory.usedJSHeapSize / 1048576),
        totalMB: Math.round(memory.totalJSHeapSize / 1048576),
        limitMB: Math.round(memory.jsHeapSizeLimit / 1048576)
      };
    }
    return { available: false };
  }

  exportLogs() {
    try {
      const errorLog = JSON.parse(localStorage.getItem('app_error_log') || '[]');
      const actionLog = JSON.parse(localStorage.getItem('app_action_log') || '[]');
      const metrics = this.getMetrics();
      
      return {
        metrics,
        recentErrors: errorLog.slice(-10),
        recentActions: actionLog.slice(-20),
        exportTime: new Date().toISOString()
      };
    } catch (e) {
      console.error('Cannot export logs:', e);
      return null;
    }
  }

  clearLogs() {
    try {
      localStorage.removeItem('app_error_log');
      localStorage.removeItem('app_action_log');
      console.log('🧹 Monitoring logs cleared');
    } catch (e) {
      console.warn('Cannot clear logs:', e);
    }
  }
  

}

export const appMonitor = new AppMonitor();
window.appMonitor = appMonitor;