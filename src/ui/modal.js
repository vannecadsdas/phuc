import { create } from "../utils/dom.js";
import { validateFields, sanitizeInput } from "../logic/validation.js";
import { isValidStateTransition } from "../logic/stateTransition.js";
import { checkInventoryLimit, updateInventoryBaseline, validateNewCustomer } from "../logic/inventory.js";
import { ref, update, remove, push } from "../firebase/db.js";
import { logHistory } from "../logic/history.js";
import { nowISO } from "../utils/helpers.js";
import { showToast } from "./toast.js";
import { ErrorHandler } from "../utils/errorHandler.js";
import { processingQueue } from "../core/processingQueue.js";
import { startIrradiation } from "../logic/irradiationFlow.js";

const modal = document.getElementById("modal");

// 🆕 KIỂM TRA PROCESSING QUEUE
function ensureProcessingQueue() {
  if (!processingQueue || typeof processingQueue.add !== 'function') {
    console.error('❌ processingQueue not available:', processingQueue);
    throw new Error('Hệ thống xử lý chưa sẵn sàng, vui lòng thử lại sau');
  }
  return processingQueue;
}

function setupCap2UI(card, modalCustomer, modalProduct, knownData, existingData) {
  const selCust = create("select", "input w-full");
  selCust.innerHTML = '<option value="">-- Chọn khách hàng --</option>';
  
  Object.keys(knownData || {})
    .sort()
    .forEach(k => {
      const o = document.createElement("option");
      o.value = k;
      o.textContent = k;
      if (k === modalCustomer.value) o.selected = true;
      selCust.appendChild(o);
    });

  const selProd = create("select", "input w-full mt-1");
  selProd.innerHTML = '<option value="">-- Chọn mã hàng --</option>';

  selCust.onchange = () => {
    selProd.innerHTML = '<option value="">-- Chọn mã hàng --</option>';
    if (selCust.value && knownData[selCust.value]) {
      [...knownData[selCust.value]].sort().forEach(p => {
        const o = document.createElement("option");
        o.value = p;
        o.textContent = p;
        selProd.appendChild(o);
      });
    }
  };

  if (modalCustomer.value && knownData[modalCustomer.value]) {
    [...knownData[modalCustomer.value]].sort().forEach(p => {
      const o = document.createElement("option");
      o.value = p;
      o.textContent = p;
      if (p === modalProduct.value) o.selected = true;
      selProd.appendChild(o);
    });
  }

  card.querySelector("#customerWrapper").replaceChild(selCust, modalCustomer);
  card.querySelector("#productWrapper").replaceChild(selProd, modalProduct);
}

function setupLeadUI(modalCustomer, modalProduct, modalBoxes, modalStatus, modalSave, modalDelete) {
  modalCustomer.readOnly = true;
  modalProduct.readOnly = true;
  modalBoxes.readOnly = true;
  modalStatus.disabled = true;
  modalSave.style.display = "none";
  modalDelete.style.display = "none";
}

function setupRealTimeValidation(modalCustomer, modalProduct, modalBoxes, validationMessage) {
  const validateInputs = () => {
    const customer = modalCustomer.value?.trim();
    const product = modalProduct.value?.trim();
    const boxes = modalBoxes.value;

    const error = validateFields(customer, product, boxes);
    
    if (error) {
      validationMessage.textContent = error;
      validationMessage.className = "mb-2 text-xs text-red-400";
    } else {
      validationMessage.textContent = "✓ Thông tin hợp lệ";
      validationMessage.className = "mb-2 text-xs text-emerald-400";
    }
  };

  [modalCustomer, modalProduct, modalBoxes].forEach(input => {
    input.addEventListener('input', validateInputs);
  });

  setTimeout(validateInputs, 100);
}

export function openEditModal(
  pos,
  currentFloor,
  floorsCache,
  irradiatingCache,
  currentUser,
  knownData,
  inventoryBaseline,
  currentTotals,
  onSaved
) {
  const errorBoundary = ErrorHandler.createErrorBoundary('Modal');
  
  try {
    // 🆕 KIỂM TRA PROCESSING QUEUE
    ensureProcessingQueue();

    const card = modal.querySelector(".modal-card");
    card.innerHTML = `
      <h3 class="text-lg font-bold mb-2 text-emerald-300">Chỉnh sửa ô ${pos}</h3>
      <div class="mb-2" id="customerWrapper">
        <label class="text-xs">Khách hàng</label>
        <input id="modalCustomer" class="input w-full" maxlength="100">
      </div>
      <div class="mb-2" id="productWrapper">
        <label class="text-xs">Mã hàng</label>
        <input id="modalProduct" class="input w-full" maxlength="50">
      </div>
      <div class="mb-2">
        <label class="text-xs">Số thùng</label>
        <input id="modalBoxes" type="number" class="input w-full" min="1" max="1000" step="1">
      </div>
      <div class="mb-2">
        <label class="text-xs">Trạng thái</label>
        <select id="modalStatus" class="input w-full">
          <option value="Trống">Trống</option>
          <option value="Chưa chiếu">Chưa chiếu</option>
          <option value="Đang chiếu">Đang chiếu</option>
          <option value="Đã chiếu">Đã chiếu</option>
        </select>
      </div>
      <div class="mb-2 text-xs text-slate-400" id="validationMessage"></div>
      <div class="flex justify-between mt-3">
        <button id="modalDelete" class="btn bg-red-600">Xóa</button>
        <div class="flex gap-2">
          <button id="modalClose" class="btn bg-slate-700">Đóng</button>
          <button id="modalSave" class="btn bg-emerald-500">Lưu</button>
        </div>
      </div>`;

    const modalCustomer = card.querySelector("#modalCustomer");
    const modalProduct = card.querySelector("#modalProduct");
    const modalBoxes = card.querySelector("#modalBoxes");
    const modalStatus = card.querySelector("#modalStatus");
    const modalSave = card.querySelector("#modalSave");
    const modalClose = card.querySelector("#modalClose");
    const modalDelete = card.querySelector("#modalDelete");
    const validationMessage = card.querySelector("#validationMessage");

    let existingData = (floorsCache[currentFloor] || {})[pos] || null;
    if (!existingData) {
      for (const k in irradiatingCache) {
        const it = irradiatingCache[k];
        if (it.floor === currentFloor && it.pos === pos) {
          existingData = it;
          break;
        }
      }
    }

    if (existingData) {
      modalBoxes.value = existingData.boxes || 1;
      modalStatus.value = existingData.state || "Chưa chiếu";
      modalCustomer.value = existingData.customer || "";
      modalProduct.value = existingData.product || "";
    } else {
      modalBoxes.value = 1;
      modalStatus.value = "Chưa chiếu";
      modalCustomer.value = "";
      modalProduct.value = "";
    }

    [modalCustomer, modalProduct].forEach(input => {
      input.addEventListener('blur', () => {
        input.value = sanitizeInput(input.value);
      });
    });

    if (currentUser.role === "cap2") {
      setupCap2UI(card, modalCustomer, modalProduct, knownData, existingData);
    } else if (currentUser.role === "lead") {
      setupLeadUI(modalCustomer, modalProduct, modalBoxes, modalStatus, modalSave, modalDelete);
    }

    modal.classList.remove("hidden");

    modalClose.onclick = () => {
      window.appMonitor?.logUserAction('close_modal', 'button', { action: 'cancel' });
      modal.classList.add("hidden");
    };

    modalDelete.onclick = async () => {
      if (!confirm("Bạn có chắc muốn xóa vị trí này?")) return;

      window.appMonitor?.logUserAction('delete_position', 'button', { position: pos, floor: currentFloor });

      try {
        const queue = ensureProcessingQueue();

        await queue.add(`delete-${currentFloor}-${pos}`, async () => {
          const startTime = performance.now();
          const before = (floorsCache[currentFloor] || {})[pos] || null;
          await remove(ref(db, `floors/${currentFloor}/${pos}`));
          await logHistory(currentUser.displayName, "delete_floor", before, null, {
            pos,
            floor: currentFloor,
          });
          
          const duration = performance.now() - startTime;
          window.appMonitor?.logFirebaseOperation('delete_position', duration, true, {
            floor: currentFloor,
            position: pos
          });
          
          showToast("Đã xóa vị trí", "info");
          modal.classList.add("hidden");
          onSaved && onSaved();
        });
      } catch (error) {
        const duration = performance.now() - startTime;
        window.appMonitor?.logFirebaseOperation('delete_position', duration, false, {
          error: error.message
        });
        ErrorHandler.handleUIError(error, "Lỗi khi xóa");
      }
    };

    modalSave.onclick = async () => {
      await handleSave(
        card, currentFloor, pos, floorsCache, irradiatingCache,
        currentUser, knownData, inventoryBaseline, currentTotals, existingData,
        modal, onSaved
      );
    };

    setupRealTimeValidation(modalCustomer, modalProduct, modalBoxes, validationMessage);

  } catch (error) {
    errorBoundary.catch(error);
  }
}

async function handleSave(
  card, currentFloor, pos, floorsCache, irradiatingCache,
  currentUser, knownData, inventoryBaseline, currentTotals, existingData,
  modal, onSaved
) {
  const modalSave = card.querySelector("#modalSave");
  modalSave.disabled = true;
  const startTime = performance.now();

  try {
    const queue = ensureProcessingQueue();

    await queue.add(`save-${currentFloor}-${pos}`, async () => {
      let customerEl = card.querySelector("#modalCustomer") || card.querySelector("#customerWrapper select");
      let productEl = card.querySelector("#modalProduct") || card.querySelector("#productWrapper select");

      const customer = sanitizeInput((customerEl?.value || "").trim());
      const product = sanitizeInput((productEl?.value || "").trim());
      const boxes = Math.max(1, Number(card.querySelector("#modalBoxes").value) || 1);
      const status = card.querySelector("#modalStatus").value || "Chưa chiếu";

      const validationError = validateFields(customer, product, boxes);
      if (validationError) {
        showToast(validationError, "error");
        return;
      }

      // 🆕 LOG VALIDATION
      window.appMonitor?.logUserAction('validate_data', 'modal', {
        customer: customer,
        product: product,
        boxes: boxes,
        status: status
      });

      if (status === "Đã chiếu" && (!existingData || existingData.state === "Trống")) {
        const irradiatingItem = Object.values(irradiatingCache).find(item =>
          item.customer === customer && item.product === product
        );
        
        if (!irradiatingItem) {
          showToast("❌ Chỉ được nhập hàng từ danh sách đang chiếu!", "error");
          return;
        }

        if (boxes > irradiatingItem.boxes) {
          showToast(`❌ Số lượng vượt quá hàng đang chiếu (${irradiatingItem.boxes} thùng)`, "error");
          return;
        }

        // Xử lý chuyển hàng từ irradiating về kho
        const updates = {};
        const remainingBoxes = irradiatingItem.boxes - boxes;

        updates[`floors/${currentFloor}/${pos}`] = {
          customer,
          product,
          boxes,
          state: status,
          updatedBy: currentUser.displayName,
          updatedAt: nowISO(),
          fromIrradiation: true,
          originalIrradiatingKey: Object.keys(irradiatingCache).find(key => 
            irradiatingCache[key].customer === customer && irradiatingCache[key].product === product
          )
        };

        if (remainingBoxes > 0) {
          updates[`irradiating/${updates[`floors/${currentFloor}/${pos}`].originalIrradiatingKey}/boxes`] = remainingBoxes;
          showToast(`✅ Đã nhập ${boxes} thùng, còn ${remainingBoxes} thùng đang chiếu`, "info");
        } else {
          updates[`irradiating/${updates[`floors/${currentFloor}/${pos}`].originalIrradiatingKey}`] = null;
          showToast(`✅ Đã hoàn tất chiếu và nhập kho ${boxes} thùng`, "info");
        }

        await update(ref(db), updates);
        await logHistory(currentUser.displayName, "complete_irradiation_to_floor", irradiatingItem, updates[`floors/${currentFloor}/${pos}`]);

        // 🆕 LOG SUCCESS
        const duration = performance.now() - startTime;
        window.appMonitor?.logFirebaseOperation('complete_irradiation', duration, true, {
          floor: currentFloor,
          position: pos,
          customer: customer,
          boxes: boxes,
          remaining: remainingBoxes
        });

        modal.classList.add("hidden");
        onSaved && onSaved();
        return;
      }

      if (currentUser.role === "lead") {
        showToast("Lãnh đạo không được phép thực hiện thao tác này", "error");
        return;
      }

      const oldData = (floorsCache[currentFloor] || {})[pos] || null;
      const oldState = oldData?.state || "Trống";

      if (!isValidStateTransition(oldState, status, currentUser.role)) {
        showToast(`Không thể chuyển từ "${oldState}" sang "${status}"`, "error");
        return;
      }

      if (status === "Đang chiếu") {
        try {
          await startIrradiation(currentFloor, pos, {
            customer,
            product,
            boxes,
            state: oldState
          }, currentUser);
          
          showToast("Đã bắt đầu chiếu xạ", "info");
          modal.classList.add("hidden");
          onSaved && onSaved();
          return;
        } catch (error) {
          ErrorHandler.handleUIError(error, "Lỗi khi bắt đầu chiếu xạ");
          return;
        }
      }

      const shouldCheckInventory = !existingData || (existingData && existingData.boxes !== boxes);
      if (shouldCheckInventory) {
        const checkRes = checkInventoryLimit(
          customer, product, boxes,
          inventoryBaseline, currentTotals,
          currentUser.role, existingData
        );

        if (!checkRes.valid) {
          showToast(checkRes.message, "error");
          return;
        }

        const isNewCustomerItem = !existingData && checkRes.isNewCustomer;
        updateInventoryBaseline(inventoryBaseline, customer, product, boxes, isNewCustomerItem);
      }

      const updates = {};
      updates[`floors/${currentFloor}/${pos}`] = {
        customer,
        product,
        boxes,
        state: status,
        updatedBy: currentUser.displayName,
        updatedAt: nowISO()
      };

      await update(ref(db), updates);
      await logHistory(currentUser.displayName, "set_floor", existingData, updates[`floors/${currentFloor}/${pos}`]);

      // 🆕 LOG SUCCESS
      const duration = performance.now() - startTime;
      window.appMonitor?.logFirebaseOperation('save_position', duration, true, {
        floor: currentFloor,
        position: pos,
        customer: customer,
        boxes: boxes,
        status: status,
        action: existingData ? 'update' : 'create'
      });

      showToast("Lưu thành công", "info");
      modal.classList.add("hidden");
      onSaved && onSaved();
    }, { timeout: 10000 });

  } catch (error) {
    const duration = performance.now() - startTime;
    window.appMonitor?.logFirebaseOperation('save_position', duration, false, {
      error: error.message,
      floor: currentFloor,
      position: pos
    });
    ErrorHandler.handleUIError(error, "Lỗi khi lưu dữ liệu");
  } finally {
    modalSave.disabled = false;
  }
}