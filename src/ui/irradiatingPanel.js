import { create } from "../utils/dom.js";
import { ref, update, remove } from "../firebase/db.js";
import { logHistory } from "../logic/history.js";
import { nowISO } from "../utils/helpers.js";
import { showToast } from "./toast.js";
import { processingQueue } from "../core/processingQueue.js";
import { ErrorHandler } from "../utils/errorHandler.js";
import { completeIrradiation } from "../logic/irradiationFlow.js";

export function createIrradiatingPanel() {
  // 🆕 KIỂM TRA XEM PANEL ĐÃ TỒN TẠI CHƯA
  let panel = document.getElementById("irradiatingPanel");
  
  if (!panel) {
    panel = create("div", "bg-slate-800 rounded-lg p-4 mb-4");
    panel.id = "irradiatingPanel";
  }
  
  // 🆕 LUÔN CẬP NHẬT NỘI DUNG PANEL
  panel.innerHTML = `
    <h3 class="text-lg font-bold text-yellow-400 mb-3 flex items-center gap-2">
      <span class="material-icons">radio_button_checked</span>
      Pallet Đang Chiếu
    </h3>
    <div id="irradiatingList" class="space-y-2 max-h-60 overflow-y-auto">
      <div class="text-slate-400 text-sm text-center py-4 flex items-center justify-center gap-2">
        <span class="material-icons">hourglass_empty</span>
        Đang tải...
      </div>
    </div>
  `;
  
  return panel;
}

export function updateIrradiatingList(irradiatingCache, currentUser, onCompleteIrradiation) {
  const container = document.getElementById("irradiatingList");
  
  // 🆕 KIỂM TRA KỸ HƠN VÀ TẠO LẠI NẾU CẦN
  if (!container) {
    console.warn("⚠️ Irradiating list container not found, recreating panel...");
    const panel = createIrradiatingPanel();
    const statsPanel = document.getElementById("statsPanel");
    const dashboard = document.getElementById("dashboard");
    
    if (statsPanel && dashboard) {
      if (dashboard.nextSibling) {
        statsPanel.insertBefore(panel, dashboard.nextSibling);
      } else {
        statsPanel.appendChild(panel);
      }
    }
    
    // THỬ LẠI SAU KHI TẠO
    const newContainer = document.getElementById("irradiatingList");
    if (!newContainer) {
      console.error("❌ Still cannot find irradiating list after recreation");
      return false;
    }
    
    return updateIrradiatingList(irradiatingCache, currentUser, onCompleteIrradiation);
  }

  // XÓA NỘI DUNG CŨ
  while (container.firstChild) {
    container.removeChild(container.firstChild);
  }

  const irradiatingItems = Object.entries(irradiatingCache).filter(([_, item]) => item);
  
  if (irradiatingItems.length === 0) {
    container.innerHTML = `
      <div class="text-slate-400 text-sm text-center py-4 flex items-center justify-center gap-2">
        <span class="material-icons">inventory_2</span>
        Không có pallet nào đang chiếu
      </div>
    `;
    return true;
  }

  let successCount = 0;
  irradiatingItems.forEach(([key, item]) => {
    try {
      const itemEl = create("div", "bg-slate-700 rounded-lg p-3 text-sm border border-slate-600 hover:border-slate-500 transition-colors irradiating-item");
      itemEl.innerHTML = `
        <div class="flex justify-between items-start">
          <div class="flex-1">
            <div class="font-semibold text-emerald-300">${item.customer || 'N/A'} - ${item.product || 'N/A'}</div>
            <div class="text-slate-300 mt-1 flex items-center gap-1">
              <span class="material-icons md-16">inventory</span>
              ${item.boxes || 0} thùng
            </div>
            <div class="text-slate-300 mt-1 flex items-center gap-1">
              <span class="material-icons md-16">location_on</span>
              Từ: ${item.fromFloor || 'N/A'} - ${item.fromPos || 'N/A'}
            </div>
            <div class="text-xs text-slate-400 mt-2 flex items-center gap-1">
              <span class="material-icons md-16">schedule</span>
              Bắt đầu: ${item.startedAt ? new Date(item.startedAt).toLocaleString() : 'N/A'}
            </div>
          </div>
          <button class="complete-irradiation-btn btn bg-emerald-500 hover:bg-emerald-600 text-xs px-3 py-2 ml-2 flex items-center gap-1 transition-colors" data-key="${key}">
            <span class="material-icons md-16">check_circle</span>
            Hoàn tất
          </button>
        </div>
      `;

      const completeBtn = itemEl.querySelector(".complete-irradiation-btn");
      if (completeBtn) {
        completeBtn.onclick = () => {
          window.appMonitor?.logUserAction('open_completion_modal', 'irradiating_item', {
            key: key,
            customer: item.customer
          });
          openCompletionModal(key, item, currentUser, onCompleteIrradiation);
        };
      }

      container.appendChild(itemEl);
      successCount++;
    } catch (error) {
      console.error(`❌ Error creating irradiating item ${key}:`, error);
    }
  });

  console.log(`✅ Successfully rendered ${successCount}/${irradiatingItems.length} irradiating items`);
  return successCount > 0;
}

function openCompletionModal(irradiatingKey, item, currentUser, onCompleteIrradiation) {
  const modal = document.getElementById("modal");
  const card = modal?.querySelector(".modal-card");
  
  if (!modal || !card) {
    showToast("Lỗi: Không thể mở modal hoàn tất chiếu", "error");
    return;
  }
  
  card.innerHTML = `
    <h3 class="text-lg font-bold mb-3 text-emerald-300 flex items-center gap-2">
      <span class="material-icons">check_circle</span>
      Hoàn Tất Chiếu Xạ
    </h3>
    
    <div class="mb-4 p-3 bg-slate-700 rounded-lg border border-slate-600">
      <div class="grid grid-cols-2 gap-2 text-sm">
        <div class="text-slate-300 font-medium">Khách hàng:</div>
        <div>${item.customer || 'N/A'}</div>
        
        <div class="text-slate-300 font-medium">Mã hàng:</div>
        <div>${item.product || 'N/A'}</div>
        
        <div class="text-slate-300 font-medium">Số thùng:</div>
        <div class="flex items-center gap-1">
          <span class="material-icons md-16">inventory</span>
          ${item.boxes || 0}
        </div>
        
        <div class="text-slate-300 font-medium">Vị trí cũ:</div>
        <div class="flex items-center gap-1">
          <span class="material-icons md-16">location_on</span>
          ${item.fromFloor || 'N/A'} - ${item.fromPos || 'N/A'}
        </div>
      </div>
    </div>
    
    <div class="mb-4">
      <label class="text-xs block mb-2 flex items-center gap-1 text-slate-300">
        <span class="material-icons md-18">location_on</span>
        Chọn vị trí mới trong kho:
      </label>
      <div class="flex gap-2">
        <select id="completionFloor" class="input flex-1">
          <option value="Tầng 1">Tầng 1</option>
          <option value="Tầng 2">Tầng 2</option>
          <option value="Tầng 3">Tầng 3</option>
          <option value="Tầng 4">Tầng 4</option>
          <option value="Tầng 5">Tầng 5</option>
        </select>
        <input id="completionPos" class="input flex-1" placeholder="Vị trí (A1, B2...)" maxlength="3">
      </div>
      <div class="text-xs text-slate-400 mt-1 flex items-center gap-1">
        <span class="material-icons md-16">info</span>
        Ví dụ: A1, B15, C8
      </div>
    </div>
    
    <div class="flex justify-end gap-2 mt-4">
      <button id="completionCancel" class="btn bg-slate-700 hover:bg-slate-600 flex items-center gap-2 transition-colors">
        <span class="material-icons">close</span>
        Hủy
      </button>
      <button id="completionConfirm" class="btn bg-emerald-500 hover:bg-emerald-600 flex items-center gap-2 transition-colors">
        <span class="material-icons">check</span>
        Xác nhận
      </button>
    </div>
  `;

  const completionCancel = card.querySelector("#completionCancel");
  const completionConfirm = card.querySelector("#completionConfirm");
  const completionFloor = card.querySelector("#completionFloor");
  const completionPos = card.querySelector("#completionPos");

  if (!completionCancel || !completionConfirm || !completionFloor || !completionPos) {
    showToast("Lỗi: Không thể tìm thấy các phần tử modal", "error");
    return;
  }

  modal.classList.remove("hidden");

  completionCancel.onclick = () => {
    window.appMonitor?.logUserAction('cancel_completion', 'button', { action: 'cancel' });
    modal.classList.add("hidden");
  };

  completionConfirm.onclick = async () => {
    const floor = completionFloor.value;
    const pos = completionPos.value.trim().toUpperCase();

    if (!pos) {
      showToast("Vui lòng nhập vị trí", "error");
      return;
    }

    if (!/^[A-I][1-9][0-6]?$/.test(pos)) {
      showToast("Vị trí không hợp lệ (VD: A1, B15)", "error");
      return;
    }

    window.appMonitor?.logUserAction('attempt_completion', 'completion_modal', {
      irradiatingKey: irradiatingKey,
      targetLocation: `${floor}-${pos}`,
      customer: item.customer
    });

    completionConfirm.disabled = true;
    completionConfirm.innerHTML = '<span class="material-icons animate-spin">hourglass_empty</span> Đang xử lý...';

    try {
      await completeIrradiation(irradiatingKey, item, floor, pos, currentUser, window.appState?.floorsCache || {});
      modal.classList.add("hidden");
      if (onCompleteIrradiation) {
        onCompleteIrradiation();
      }
    } catch (error) {
      ErrorHandler.handleUIError(error, "Lỗi khi hoàn tất chiếu");
    } finally {
      completionConfirm.disabled = false;
      completionConfirm.innerHTML = '<span class="material-icons">check</span> Xác nhận';
    }
  };

  setTimeout(() => completionPos.focus(), 100);
}

export function ensureIrradiatingPanelExists() {
  let irradiatingPanel = document.getElementById("irradiatingPanel");
  
  if (!irradiatingPanel) {
    const statsPanel = document.getElementById("statsPanel");
    if (!statsPanel) {
      console.error("❌ Stats panel not found - cannot create irradiating panel");
      return null;
    }
    
    irradiatingPanel = createIrradiatingPanel();
    
    // 🆕 TÌM VỊ TRÍ CHÍNH XÁC ĐỂ CHÈN
    const dashboard = document.getElementById("dashboard");
    const customerSummary = document.getElementById("customerSummary");
    
    if (dashboard && dashboard.nextSibling) {
      statsPanel.insertBefore(irradiatingPanel, dashboard.nextSibling);
    } else if (customerSummary) {
      statsPanel.insertBefore(irradiatingPanel, customerSummary);
    } else {
      statsPanel.appendChild(irradiatingPanel);
    }
    
    console.log("✅ Irradiating panel created and inserted into DOM");
  } else {
    // 🆕 NẾU PANEL ĐÃ TỒN TẠI, ĐẢM BẢO NÓ CÓ NỘI DUNG ĐẦY ĐỦ
    createIrradiatingPanel(); // Cập nhật nội dung
  }
  
  return irradiatingPanel;
}