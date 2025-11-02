export function showToast(msg, type = "info") {
  const container = document.getElementById("toasts");
  if (!container) {
    console.warn("Toast container not found, using alert:", msg);
    alert(msg);
    return;
  }
  
  const toast = document.createElement("div");
  toast.className = `toast ${type} flex items-center gap-3`;
  
  const icons = {
    success: "check_circle",
    error: "error",
    info: "info",
    warning: "warning"
  };
  
  toast.innerHTML = `
    <span class="material-icons">${icons[type] || 'info'}</span>
    <span class="flex-1">${msg}</span>
  `;
  
  container.appendChild(toast);
  
  // Auto remove after 5 seconds
  setTimeout(() => {
    toast.style.transition = "all 0.4s ease";
    toast.style.opacity = "0";
    toast.style.transform = "translateX(100%)";
    setTimeout(() => {
      if (toast.parentNode) {
        toast.remove();
      }
    }, 400);
  }, 5000);
}