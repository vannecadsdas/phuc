export class ErrorHandler {
  static async withRetry(operation, maxRetries = 3, context = 'operation') {
    let lastError;
    
    for (let attempt = 0; attempt < maxRetries; attempt++) {
      try {
        console.log(`Attempt ${attempt + 1} for ${context}`);
        const result = await operation();
        
        // Reset failed count on success
        this.clearFailedOperation(context);
        
        return result;
      } catch (error) {
        lastError = error;
        console.warn(`Attempt ${attempt + 1} failed:`, error.message);
        
        // Log chi tiết hơn
        this.logRetryAttempt(context, attempt, error);
        
        if (this.isNetworkError(error) && attempt < maxRetries - 1) {
          const delayMs = 1000 * Math.pow(2, attempt); // Exponential backoff
          console.log(`Retrying in ${delayMs}ms...`);
          await this.delay(delayMs);
          continue;
        }
        
        if (attempt < maxRetries - 1) {
          const delayMs = 1000 * Math.pow(2, attempt);
          await this.delay(delayMs);
        }
      }
    }
    
    // Track persistent failures
    this.trackFailedOperation(context, lastError);
    
    throw new Error(`${context} failed after ${maxRetries} attempts: ${lastError?.message}`);
  }

  // 🆕 THÊM: Phát hiện lỗi mạng
  static isNetworkError(error) {
    return error?.code === 'NETWORK_ERROR' || 
           error?.message?.includes('network') ||
           error?.message?.includes('offline') ||
           navigator.onLine === false;
  }

  // 🆕 THÊM: Theo dõi lỗi persistent
  static trackFailedOperation(context, error) {
    try {
      const failures = JSON.parse(localStorage.getItem('operation_failures') || '{}');
      failures[context] = {
        count: (failures[context]?.count || 0) + 1,
        lastFailed: new Date().toISOString(),
        error: error.message,
        stack: error.stack
      };
      localStorage.setItem('operation_failures', JSON.stringify(failures));
    } catch (e) {
      console.warn('Cannot track failures:', e);
    }
  }

  static clearFailedOperation(context) {
    try {
      const failures = JSON.parse(localStorage.getItem('operation_failures') || '{}');
      delete failures[context];
      localStorage.setItem('operation_failures', JSON.stringify(failures));
    } catch (e) {
      console.warn('Cannot clear failures:', e);
    }
  }

  // 🆕 THÊM: Recovery strategies
  static getRecoverySuggestion(error) {
    if (this.isNetworkError(error)) {
      return "Kiểm tra kết nối mạng và thử lại";
    }
    
    if (error?.message?.includes('permission')) {
      return "Bạn không có quyền thực hiện thao tác này";
    }
    
    if (error?.message?.includes('quota')) {
      return "Hệ thống đang quá tải, vui lòng thử lại sau";
    }
    
    return "Vui lòng thử lại hoặc liên hệ quản trị viên";
  }

  static handleUIError(error, userMessage = "Có lỗi xảy ra", showToast = true) {
    console.error('UI Error:', {
      message: error.message,
      stack: error.stack,
      timestamp: new Date().toISOString(),
      recovery: this.getRecoverySuggestion(error)
    });

    const fullMessage = `${userMessage}\n\n💡 ${this.getRecoverySuggestion(error)}`;

    if (showToast && typeof window.showToast === 'function') {
      window.showToast(fullMessage, "error");
    } else if (showToast) {
      alert(fullMessage);
    }

    return { success: false, error: error.message, recovery: this.getRecoverySuggestion(error) };
  }

  static delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  static createErrorBoundary(componentName) {
    return {
      component: componentName,
      timestamp: new Date().toISOString(),
      catch: (error) => this.handleUIError(error, `Lỗi trong ${componentName}`)
    };
  }
}