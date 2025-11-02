import { nowISO, safeNum } from "../utils/helpers.js";

export function calculateTotals(floorsCache, irradiatingCache, FLOORS) {
  const totals = {};
  
  // ✅ TÍNH CẢ HÀNG ĐANG CHIẾU
  FLOORS.forEach(floor => {
    const fd = floorsCache[floor] || {};
    for (const p in fd) {
      const it = fd[p];
      if (!it?.customer || !it?.product) continue;
      
      const k = `${it.customer}||${it.product}`;
      if (!totals[k]) totals[k] = { total: 0, stored: 0, irradiating: 0, done: 0 };
      
      const st = String(it.state || "").toLowerCase();
      if (st.includes("chưa")) {
        totals[k].stored += safeNum(it.boxes);
        totals[k].total += safeNum(it.boxes);
      } else if (st.includes("đã")) {
        totals[k].done += safeNum(it.boxes);
        totals[k].total += safeNum(it.boxes);
      }
    }
  });

  // ✅ THÊM HÀNG ĐANG CHIẾU VÀO TỔNG
  for (const key in irradiatingCache) {
    const it = irradiatingCache[key];
    if (!it?.customer || !it?.product) continue;
    
    const k = `${it.customer}||${it.product}`;
    if (!totals[k]) totals[k] = { total: 0, stored: 0, irradiating: 0, done: 0 };
    
    totals[k].irradiating += safeNum(it.boxes);
    totals[k].total += safeNum(it.boxes);
  }
  
  return totals;
}

export function checkInventoryLimit(customer, product, newBoxes, inventoryBaseline, currentTotals, currentUserRole, oldItem = null) {
  const key = `${customer}||${product}`;
  const baseline = inventoryBaseline[key]?.total || 0;
  
  if (baseline === 0 || oldItem) {
    return { 
      valid: true, 
      baselineTotal: baseline,
      currentTotal: 0,
      projectedTotal: newBoxes,
      remaining: 0,
      isNewCustomer: baseline === 0
    };
  }
  
  let current = currentTotals[key]?.total || 0;
  const projected = current + safeNum(newBoxes);
  const remaining = baseline - current;
  
  if (projected > baseline) {
    return { 
      valid: false, 
      message: `❌ Vượt quá tổng số thùng cho phép!\nTổng ban đầu: ${baseline}\nHiện tại: ${current}\nSau thay đổi: ${projected}\nCòn lại: ${remaining}`,
      baselineTotal: baseline,
      currentTotal: current,
      projectedTotal: projected,
      remaining: remaining
    };
  }
  
  return { 
    valid: true, 
    baselineTotal: baseline,
    currentTotal: current,
    projectedTotal: projected,
    remaining: remaining
  };
}

export function updateInventoryBaseline(baseline, customer, product, boxes, isNewCustomer = false) {
  const key = `${customer}||${product}`;
  const safeBoxes = safeNum(boxes);
  
  if (!baseline[key]) {
    baseline[key] = { total: safeBoxes };
  } else if (isNewCustomer) {
    baseline[key].total = Math.max(baseline[key].total, safeBoxes);
  }
  
  return baseline;
}

export function validateNewCustomer(customer, product, boxes, knownData) {
  if (safeNum(boxes) <= 0) {
    return {
      valid: false,
      message: "Số thùng phải lớn hơn 0!"
    };
  }
  
  return { valid: true };
}