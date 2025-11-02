import { ref, update, push, remove, get } from "../firebase/db.js";
import { logHistory } from "./history.js";
import { nowISO } from "../utils/helpers.js";
import { showToast } from "../ui/toast.js";
import { processingQueue } from "../core/processingQueue.js";
import { ErrorHandler } from "../utils/errorHandler.js";

export async function startIrradiation(floor, pos, itemData, currentUser) {
  const startTime = performance.now();
  
  return processingQueue.add(`start-irradiation-${floor}-${pos}`, async () => {
    try {
      const updates = {};
      const newKey = push(ref(window.db, "irradiating")).key;

      const irradiationData = {
        customer: itemData.customer,
        product: itemData.product,
        boxes: itemData.boxes,
        fromFloor: floor,
        fromPos: pos,
        startedAt: nowISO(),
        updatedBy: currentUser.displayName,
      };

      updates[`irradiating/${newKey}`] = irradiationData;
      updates[`floors/${floor}/${pos}`] = null;

      await update(ref(window.db), updates);
      await logHistory(currentUser.displayName, "start_irradiation", itemData, irradiationData);

      // 🆕 LOG SUCCESS
      const duration = performance.now() - startTime;
      window.appMonitor?.logFirebaseOperation('start_irradiation', duration, true, {
        fromFloor: floor,
        fromPos: pos,
        customer: itemData.customer,
        boxes: itemData.boxes
      });
      
      window.appMonitor?.logUserAction('start_irradiation', 'grid_cell', {
        location: `${floor}-${pos}`,
        customer: itemData.customer
      });

      showToast(`Đã bắt đầu chiếu pallet từ ${floor}-${pos}`, "info");
      return { success: true, key: newKey };
    } catch (error) {
      const duration = performance.now() - startTime;
      window.appMonitor?.logFirebaseOperation('start_irradiation', duration, false, {
        error: error.message
      });
      throw error;
    }
  }, { timeout: 10000 });
}

export async function completeIrradiation(irradiatingKey, itemData, targetFloor, targetPos, currentUser, floorsCache) {
  const startTime = performance.now();
  
  return processingQueue.add(`complete-irradiation-${irradiatingKey}`, async () => {
    try {
      // Kiểm tra vị trí đích
      if (!isFloorPositionEmpty(floorsCache, targetFloor, targetPos)) {
        throw new Error(`Vị trí ${targetFloor}-${targetPos} đã có hàng!`);
      }

      const updates = {};
      
      updates[`irradiating/${irradiatingKey}`] = null;

      updates[`floors/${targetFloor}/${targetPos}`] = {
        customer: itemData.customer,
        product: itemData.product,
        boxes: itemData.boxes,
        state: "Đã chiếu",
        updatedBy: currentUser.displayName,
        updatedAt: nowISO(),
        fromIrradiating: true,
        originalLocation: `${itemData.fromFloor}-${itemData.fromPos}`,
        irradiatingKey: irradiatingKey
      };

      await update(ref(window.db), updates);
      
      await logHistory(
        currentUser.displayName,
        "complete_irradiation",
        itemData,
        updates[`floors/${targetFloor}/${targetPos}`],
        { 
          newLocation: `${targetFloor}-${targetPos}`,
          irradiatingKey: irradiatingKey,
          boxesMoved: itemData.boxes
        }
      );

      // 🆕 LOG SUCCESS
      const duration = performance.now() - startTime;
      window.appMonitor?.logFirebaseOperation('complete_irradiation', duration, true, {
        irradiatingKey: irradiatingKey,
        fromLocation: `${itemData.fromFloor}-${itemData.fromPos}`,
        toLocation: `${targetFloor}-${targetPos}`,
        customer: itemData.customer,
        boxes: itemData.boxes
      });
      
      window.appMonitor?.logUserAction('complete_irradiation', 'irradiating_panel', {
        key: irradiatingKey,
        customer: itemData.customer
      });

      showToast(`✅ Đã hoàn tất chiếu và chuyển về ${targetFloor}-${targetPos}`, "success");
      return { success: true };
    } catch (error) {
      const duration = performance.now() - startTime;
      window.appMonitor?.logFirebaseOperation('complete_irradiation', duration, false, {
        error: error.message
      });
      throw error;
    }
  }, { timeout: 10000 });
}

export function getIrradiationItem(irradiatingCache, irradiatingKey) {
  return irradiatingCache[irradiatingKey];
}

export function isFloorPositionEmpty(floorsCache, floor, pos) {
  const floorData = floorsCache[floor] || {};
  return !floorData[pos];
}

export function getAllIrradiatingItems(irradiatingCache) {
  return Object.entries(irradiatingCache).map(([key, value]) => ({
    key,
    ...value
  }));
}