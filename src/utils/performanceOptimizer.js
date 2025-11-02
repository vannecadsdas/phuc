export class PerformanceOptimizer {
  constructor() {
    this.lastRenderTime = 0;
    this.renderDebounce = null;
    this.renderThrottleMs = 50;
    this.cache = new Map();
    this.cacheTimeout = 30000;
    this.renderStats = { 
      total: 0, 
      skipped: 0,
      slowRenders: 0,
      lastRenderDuration: 0
    };
    
    this.startPerformanceMonitoring();
  }

  // 🆕 SỬA: Memory monitoring chính xác hơn
  startPerformanceMonitoring() {
    // Chỉ monitor memory nếu browser hỗ trợ VÀ đang development
    if (performance.memory && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
      setInterval(() => {
        const memory = performance.memory;
        const usedMB = Math.round(memory.usedJSHeapSize / 1048576);
        const totalMB = Math.round(memory.totalJSHeapSize / 1048576);
        const limitMB = Math.round(memory.jsHeapSizeLimit / 1048576);
        
        // 🆕 SỬA: Chỉ cảnh báo khi thực sự nguy hiểm (trên 80% limit)
        const usagePercentage = (usedMB / limitMB) * 100;
        
        if (usagePercentage > 80) {
          console.warn(`🚨 Critical memory usage: ${usedMB}MB / ${limitMB}MB (${usagePercentage.toFixed(1)}%)`);
          
          // Auto cleanup khi memory cực cao
          this.clearCache();
          
          if (window.appMonitor) {
            window.appMonitor.logPerformance('critical_memory_usage', usedMB, {
              totalMB,
              limitMB,
              usagePercentage: Math.round(usagePercentage),
              warning: 'critical_usage'
            });
          }
        } 
        // 🆕 THÊM: Log info thay vì warning cho usage bình thường
        else if (usagePercentage > 50 && window.appMonitor) {
          window.appMonitor.logPerformance('memory_usage', usedMB, {
            totalMB,
            limitMB,
            usagePercentage: Math.round(usagePercentage),
            status: 'normal'
          });
        }
      }, 60000); // 🆕 GIẢM TẦN SUẤT: Kiểm tra mỗi 60 giây thay vì 30 giây
    }
  }

  scheduleRender(renderCallback, key = 'default', priority = 'normal') {
    if (this.renderDebounce) {
      clearTimeout(this.renderDebounce);
      this.renderStats.skipped++;
    }

    const timeout = priority === 'high' ? 16 : 100;

    this.renderDebounce = setTimeout(() => {
      this.executeRender(renderCallback, key);
    }, timeout);
  }

  executeRender(renderCallback, key) {
    const now = Date.now();
    
    if (now - this.lastRenderTime < this.renderThrottleMs) {
      this.scheduleRender(renderCallback, key, 'high');
      return;
    }

    this.lastRenderTime = now;
    this.renderStats.total++;
    
    requestAnimationFrame(() => {
      const startTime = performance.now();
      
      try {
        renderCallback();
      } catch (error) {
        console.error('Render error:', error);
      } finally {
        const duration = performance.now() - startTime;
        this.renderStats.lastRenderDuration = duration;
        
        // 🆕 SỬA: Chỉ cảnh báo cho render rất chậm (> 100ms)
        if (duration > 100) {
          this.renderStats.slowRenders++;
          console.warn(`🐌 Slow render (${duration.toFixed(2)}ms) for:`, key);
          
          if (window.appMonitor) {
            window.appMonitor.logPerformance('slow_render', duration, { 
              key,
              threshold: 100 
            });
          }
        }
      }
    });
  }

  memoize(key, operation, timeout = this.cacheTimeout) {
    const cached = this.cache.get(key);
    const now = Date.now();

    if (cached && now - cached.timestamp < timeout) {
      return cached.value;
    }

    // 🆕 SỬA: Tăng cache limit lên 200 items
    if (this.cache.size > 200) {
      this.clearOldestCache(50);
    }

    const result = operation();
    this.cache.set(key, {
      value: result,
      timestamp: now,
      accessCount: 1
    });

    return result;
  }

  clearOldestCache(count = 10) {
    const entries = Array.from(this.cache.entries());
    const sorted = entries.sort((a, b) => a[1].timestamp - b[1].timestamp);
    
    const cleared = Math.min(count, sorted.length);
    for (let i = 0; i < cleared; i++) {
      this.cache.delete(sorted[i][0]);
    }
    
    console.log(`🧹 Cleared ${cleared} oldest cache entries`);
    
    // 🆕 LOG CACHE CLEANUP
    if (window.appMonitor && cleared > 0) {
      window.appMonitor.logUserAction('clear_cache', 'performance_optimizer', {
        cleared: cleared,
        remaining: this.cache.size
      });
    }
  }

  getPerformanceStats() {
    const stats = {
      ...this.renderStats,
      cacheSize: this.cache.size,
      cacheHitRate: this.calculateCacheHitRate(),
      avgRenderTime: this.renderStats.lastRenderDuration
    };
    
    // 🆕 THÊM: Memory info chi tiết hơn
    if (performance.memory) {
      const memory = performance.memory;
      stats.memoryInfo = {
        usedMB: Math.round(memory.usedJSHeapSize / 1048576),
        totalMB: Math.round(memory.totalJSHeapSize / 1048576),
        limitMB: Math.round(memory.jsHeapSizeLimit / 1048576),
        usagePercentage: Math.round((memory.usedJSHeapSize / memory.jsHeapSizeLimit) * 100)
      };
    }
    
    return stats;
  }

  calculateCacheHitRate() {
    return this.cache.size > 0 ? 'active' : 'inactive';
  }

  clearCache(key = null) {
    if (key) {
      this.cache.delete(key);
    } else {
      const previousSize = this.cache.size;
      this.cache.clear();
      console.log(`🧹 Cleared entire cache (${previousSize} items)`);
      
      // 🆕 LOG FULL CACHE CLEAR
      if (window.appMonitor) {
        window.appMonitor.logUserAction('clear_full_cache', 'performance_optimizer', {
          cleared: previousSize
        });
      }
    }
  }

  createCleanupManager() {
    const cleanups = [];
    
    return {
      add: (cleanupFn) => {
        if (typeof cleanupFn === 'function') {
          cleanups.push(cleanupFn);
        }
      },
      cleanup: () => {
        let cleaned = 0;
        cleanups.forEach(fn => {
          try {
            fn();
            cleaned++;
          } catch (error) {
            console.error('Cleanup error:', error);
          }
        });
        cleanups.length = 0;
        console.log(`🧹 Cleaned up ${cleaned} resources`);
        
        if (window.appMonitor) {
          window.appMonitor.logUserAction('cleanup_resources', 'performance_optimizer', {
            cleaned: cleaned
          });
        }
      }
    };
  }
}
export const performanceOptimizer = new PerformanceOptimizer();
