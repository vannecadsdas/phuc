import { db, ref, onValue, update, set, push, get, remove, runTransaction } from "./firebase/db.js";
import { login as loginWithEmail } from "./firebase/auth.js";
import { COLS, ROWS, FLOORS, STATES } from "./utils/constants.js";
import { renderGrid, computeStats } from "./ui/grid.js";
import { openEditModal } from "./ui/modal.js";
import { updateDashboardDOM, renderCustomerSummary } from "./ui/dashboard.js";
// 🆕 SỬA LẠI IMPORT CHO ĐÚNG
import { ensureIrradiatingPanelExists, updateIrradiatingList } from "./ui/irradiatingPanel.js";
import { showToast } from "./ui/toast.js";
import { calculateTotals, checkInventoryLimit, updateInventoryBaseline } from "./logic/inventory.js";
import { normalizeState } from "./logic/stateTransition.js";
import { logHistory } from "./logic/history.js";
import { $ } from "./utils/dom.js";
import { nowISO, truncate, safeNum } from "./utils/helpers.js";
import { ErrorHandler } from "./utils/errorHandler.js";
import { performanceOptimizer } from "./utils/performanceOptimizer.js";
import { subscriptionManager } from "./core/subscriptionManager.js";
import { processingQueue } from "./core/processingQueue.js";
import { appMonitor } from "./utils/monitoring.js";
import { createLoginModal } from "./ui/loginModal.js";

window.showToast = showToast;
window.db = db;
window.processingQueue = processingQueue;
window.appMonitor = appMonitor;

let floorsCache = {};
let irradiatingCache = {};
let historyCache = {};
let knownData = {};
let inventoryBaseline = {};
let currentUser = { 
  displayName: "Khách", 
  role: "guest", 
  isLoggedIn: false 
};
let currentFloor = "Tầng 1";
const recentlyReleased = new Set();
let currentFloorSubscription = null;

const appScreen = $("app");
const floorSelect = $("floorSelect");
const gridEl = $("grid");
const gridInfo = $("gridInfoText");
const profileBtn = $("profileBtn");
const profileMenu = $("profileMenu");
const profileName = $("profileName");
const profileRole = $("profileRole");
const profileInitial = $("profileInitial");
const menuUserName = $("menuUserName");
const menuUserRole = $("menuUserRole");
const menuUserInitial = $("menuUserInitial");
const menuUserShift = $("menuUserShift");
const menuUserEmail = $("menuUserEmail");
const loginMenu = $("loginMenu");
const userMenu = $("userMenu");
const loginMenuBtn = $("loginMenuBtn");
const logoutMenuBtn = $("logoutMenuBtn");
const loadingEl = $("loading");

const cleanupManager = performanceOptimizer.createCleanupManager();
subscriptionManager.setCleanupManager(cleanupManager);

function showLoading(show = true) {
  loadingEl.classList.toggle("hidden", !show);
}

function initUI() {
  FLOORS.forEach(f => {
    const o = document.createElement("option");
    o.value = f;
    o.textContent = f;
    floorSelect.appendChild(o);
  });

  floorSelect.value = currentFloor;

  // Profile dropdown toggle
  profileBtn.onclick = (e) => {
    e.stopPropagation();
    profileMenu.classList.toggle("hidden");
  };

  // Close dropdown when clicking outside
  document.addEventListener('click', () => {
    profileMenu.classList.add("hidden");
  });

  // Login from dropdown
  loginMenuBtn.onclick = () => {
    profileMenu.classList.add("hidden");
    createLoginModal(handleLoginSuccess);
  };

  // Logout from dropdown
  logoutMenuBtn.onclick = () => {
    profileMenu.classList.add("hidden");
    handleLogout();
  };

  floorSelect.onchange = e => {
    const oldFloor = currentFloor;
    currentFloor = e.target.value;
    
    appMonitor.logUserAction('change_floor', 'dropdown', { 
      from: oldFloor, 
      to: currentFloor,
      user: currentUser.displayName 
    });
    
    if (oldFloor !== currentFloor) {
      subscriptionManager.unsubscribe(`floors/${oldFloor}`);
    }
    
    performanceOptimizer.scheduleRender(() => renderAll(true));
    bindFloorRealtime(currentFloor);
  };

  // Monitoring panel for development
  createMonitoringPanel();

  window.addEventListener('beforeunload', () => {
    cleanupManager.cleanup();
    subscriptionManager.unsubscribeAll();
  });

  // Initial render for guest mode
  performanceOptimizer.scheduleRender(() => renderAll(true));
}

function createMonitoringPanel() {
  if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
    const monitorBtn = document.createElement('button');
    monitorBtn.textContent = '📊 Monitor';
    monitorBtn.className = 'btn bg-slate-700 fixed bottom-4 left-4 z-50 text-xs';
    monitorBtn.onclick = () => {
      const metrics = appMonitor.getMetrics();
      const logs = appMonitor.exportLogs();
      
      const message = `
📊 APPLICATION METRICS:
• Uptime: ${metrics.uptime}
• Page Loads: ${metrics.pageLoads}
• Errors: ${metrics.errors}
• Error Rate: ${metrics.errorRate}
• User Actions: ${metrics.userActions}
• Firebase Ops: ${metrics.firebaseOperations}
• Subscriptions: ${metrics.subscriptionCount}
• Current User: ${currentUser.displayName} (${currentUser.role})

📝 RECENT ERRORS: ${logs.recentErrors.length}
👤 RECENT ACTIONS: ${logs.recentActions.length}

💡 Check Console for detailed logs (F12)
      `;
      alert(message);
    };
    document.body.appendChild(monitorBtn);
  }
}

function handleLoginSuccess(user) {
  currentUser = user;
  updateUserInterface();
  
  appMonitor.logUserAction('app_enter', 'system', { 
    role: user.role,
    shift: user.shift 
  });

  showLoading(true);
  
  setTimeout(() => {
    bindAllRealtimeSubscriptions();
    initializeInventoryBaseline();
    performanceOptimizer.scheduleRender(() => renderAll(true));
    showLoading(false);
  }, 500);
}

function handleLogout() {
  appMonitor.logUserAction('logout', 'profile_dropdown', {
    user: currentUser.displayName,
    role: currentUser.role
  });
  
  showToast(`👋 Đã đăng xuất - ${currentUser.displayName}`, "info");
  
  // Reset to guest mode
  currentUser = { 
    displayName: "Khách", 
    role: "guest", 
    isLoggedIn: false 
  };
  
  // Cleanup subscriptions
  subscriptionManager.unsubscribeAll();
  cleanupManager.cleanup();
  
  // Update UI
  updateUserInterface();
  
  // Re-bind subscriptions for guest mode (read-only)
  bindAllRealtimeSubscriptions();
  performanceOptimizer.scheduleRender(() => renderAll(true));
}

function updateUserInterface() {
  // Update profile display
  const displayName = currentUser.displayName;
  const roleName = getRoleDisplayName(currentUser.role);
  
  profileName.textContent = displayName;
  profileRole.textContent = roleName;
  menuUserName.textContent = displayName;
  menuUserRole.textContent = roleName;
  menuUserInitial.textContent = displayName.charAt(0).toUpperCase();
  menuUserShift.textContent = currentUser.shift || '-';
  menuUserEmail.textContent = currentUser.email || '-';
  profileInitial.textContent = displayName.charAt(0).toUpperCase();
  
  // Toggle login/user menus
  if (currentUser.isLoggedIn) {
    loginMenu.classList.add("hidden");
    userMenu.classList.remove("hidden");
  } else {
    loginMenu.classList.remove("hidden");
    userMenu.classList.add("hidden");
  }
  
  // Update UI based on permissions
  updateUIPermissions();
}

function getRoleDisplayName(role) {
  const roleNames = {
    'guest': 'Chế độ xem',
    'cap1': 'Kỹ thuật viên',
    'cap2': 'Nhân viên bốc xếp',
    'lead': 'Lãnh đạo'
  };
  return roleNames[role] || role;
}

function updateUIPermissions() {
  // Grid cells are only clickable for logged-in users with appropriate roles
  const canEdit = currentUser.isLoggedIn && currentUser.role !== 'lead';
}

function bindAllRealtimeSubscriptions() {
  bindFloorRealtime(currentFloor);
  bindIrradiatingRealtime();
  bindHistoryRealtime();
}

function initializeInventoryBaseline() {
  inventoryBaseline = calculateTotals(floorsCache, irradiatingCache, FLOORS);
  console.log("Inventory baseline initialized", inventoryBaseline);
}

function bindFloorRealtime(floor) {
  if (currentFloorSubscription) {
    subscriptionManager.unsubscribe(currentFloorSubscription);
  }
  
  const path = `floors/${floor}`;
  currentFloorSubscription = path;
  
  subscriptionManager.subscribe(path, snap => {
    floorsCache[floor] = snap.val() || {};
    updateKnownData();
    performanceOptimizer.scheduleRender(() => renderAll());
  }, { 
    autoCleanup: true, 
    maxAge: 7200000
  });
}

function bindIrradiatingRealtime() {
  subscriptionManager.subscribe("irradiating", snap => {
    irradiatingCache = snap.val() || {};
    updateKnownData();
    performanceOptimizer.scheduleRender(() => renderAll());
  }, {
    autoCleanup: true,
    maxAge: 7200000
  });
}

function bindHistoryRealtime() {
  subscriptionManager.subscribe("history", snap => {
    historyCache = snap.val() || {};
  }, {
    autoCleanup: true,
    maxAge: 7200000
  });
}

function updateKnownData() {
  knownData = {};

  FLOORS.forEach(f => {
    const fd = floorsCache[f] || {};
    for (const p in fd) {
      const it = fd[p];
      if (it?.customer && it.product) {
        knownData[it.customer] = knownData[it.customer] || new Set();
        knownData[it.customer].add(it.product);
      }
    }
  });

  for (const k in irradiatingCache) {
    const it = irradiatingCache[k];
    if (it?.customer && it.product) {
      knownData[it.customer] = knownData[it.customer] || new Set();
      knownData[it.customer].add(it.product);
    }
  }
}

function renderAll(force = false) {
  const startTime = performance.now();
  
  try {
    const floorData = floorsCache[currentFloor] || {};
    const stats = computeStats(floorData);
    
    gridInfo.textContent = 
      `${currentFloor} — 9×16. Trống:${stats["Trống"]} • Chưa chiếu:${stats["Chưa chiếu"]} • Đã chiếu:${stats["Đã chiếu"]} • User: ${currentUser.displayName}`;
    
    renderGrid("grid", currentFloor, floorsCache, currentUser.role, openCellModal, recentlyReleased);
    updateDashboardDOM(floorsCache, irradiatingCache, FLOORS, currentUser.role);
    updateCustomerSummary();
    
    updateIrradiatingPanelUI();

    const duration = performance.now() - startTime;
    if (duration > 50) {
      appMonitor.logPerformance('render_all', duration, { 
        force: force,
        user: currentUser.role 
      });
    }
  } catch (error) {
    const duration = performance.now() - startTime;
    appMonitor.logPerformance('render_all', duration, { 
      error: error.message,
      user: currentUser.role 
    });
    ErrorHandler.handleUIError(error, "Lỗi hiển thị giao diện");
  }
}

function updateCustomerSummary() {
  const sum = {};
  const currentTotals = calculateTotals(floorsCache, irradiatingCache, FLOORS);

  FLOORS.forEach(f => {
    const fd = floorsCache[f] || {};
    for (const p in fd) {
      const d = fd[p];
      if (!d?.customer || !d?.product) continue;
      
      const k = `${d.customer}||${d.product}`;
      if (!sum[k]) {
        sum[k] = {
          customer: d.customer,
          product: d.product,
          stored: 0,
          irradiating: 0,
          done: 0,
          total: currentTotals[k]?.total || 0,
          baseline: inventoryBaseline[k]?.total || 0
        };
      }
      
      const s = normalizeState(d.state);
      if (s === "Chưa chiếu") sum[k].stored += safeNum(d.boxes);
      if (s === "Đã chiếu") sum[k].done += safeNum(d.boxes);
    }
  });

  for (const k in irradiatingCache) {
    const d = irradiatingCache[k];
    if (!d?.customer || !d?.product) continue;
    
    const key = `${d.customer}||${d.product}`;
    if (!sum[key]) {
      sum[key] = {
        customer: d.customer,
        product: d.product,
        stored: 0,
        irradiating: 0,
        done: 0,
        total: currentTotals[key]?.total || 0,
        baseline: inventoryBaseline[key]?.total || 0
      };
    }
    sum[key].irradiating += safeNum(d.boxes);
  }

  renderCustomerSummary(sum, inventoryBaseline);
}

function openCellModal(pos) {
  if (!currentUser.isLoggedIn) {
    showToast("Vui lòng đăng nhập để thực hiện thao tác này", "error");
    return;
  }
  
  appMonitor.logUserAction('open_cell_modal', 'grid_cell', { 
    position: pos, 
    floor: currentFloor,
    user: currentUser.displayName 
  });
  
  const currentTotals = calculateTotals(floorsCache, irradiatingCache, FLOORS);
  
  openEditModal(
    pos,
    currentFloor,
    floorsCache,
    irradiatingCache,
    currentUser,
    knownData,
    inventoryBaseline,
    currentTotals,
    () => {
      performanceOptimizer.scheduleRender(() => renderAll(true));
    }
  );
}

function updateIrradiatingPanelUI() {
  // 🆕 ĐƠN GIẢN HÓA - CHỈ CẦN GỌI updateIrradiatingList
  const success = updateIrradiatingList(
    irradiatingCache, 
    currentUser, 
    () => {
      // Callback khi hoàn tất chiếu
      performanceOptimizer.scheduleRender(() => renderAll(true));
    }
  );
  
  if (!success) {
    console.warn("⚠️ Failed to update irradiating list, will retry on next render");
    
    // 🆕 THỬ LẠI SAU 100ms
    setTimeout(() => {
      updateIrradiatingList(
        irradiatingCache, 
        currentUser, 
        () => performanceOptimizer.scheduleRender(() => renderAll(true))
      );
    }, 100);
  }
}
// Initialize the application
initUI();
bindAllRealtimeSubscriptions();

window.appState = {
  floorsCache,
  irradiatingCache,
  currentUser,
  inventoryBaseline,
  subscriptionManager,
  processingQueue
};

// Log app start
appMonitor.logUserAction('app_start', 'system', { 
  version: '1.0.0',
  mode: 'professional_login' 
});
console.log('🚀 ICT Warehouse started with professional login system');