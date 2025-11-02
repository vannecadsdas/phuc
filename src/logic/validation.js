export function validateFields(customer, product, boxes) {
  if (!customer || customer.trim().length === 0) {
    return "Vui lòng nhập khách hàng!";
  }
  
  if (customer.length > 100) {
    return "Tên khách hàng quá dài (tối đa 100 ký tự)!";
  }
  
  if (!product || product.trim().length === 0) {
    return "Vui lòng nhập mã hàng!";
  }
  
  if (product.length > 50) {
    return "Mã hàng quá dài (tối đa 50 ký tự)!";
  }
  
  const boxesNum = Number(boxes);
  if (!boxes || boxesNum <= 0 || boxesNum > 10000) {
    return "Số thùng không hợp lệ (1-10000)!";
  }
  
  if (!Number.isInteger(boxesNum)) {
    return "Số thùng phải là số nguyên!";
  }
  
  return null;
}

export function sanitizeInput(input) {
  if (typeof input !== 'string') return input;
  
  return input
    .replace(/[<>"'`]/g, '') // 🆕 THÊM: Chặn更多HTML entities
    .replace(/javascript:/gi, '')
    .replace(/on\w+=/gi, '') // 🆕 THÊM: Chặn event handlers
    .trim()
    .substring(0, 500);
}

// 🆕 THÊM: Validation cho vị trí
export function validatePosition(pos) {
  if (!pos || typeof pos !== 'string') return false;
  
  return /^[A-I][1-9][0-6]?$/.test(pos.trim().toUpperCase());
}

// 🆕 THÊM: Validation cho trạng thái
export function validateStateTransition(oldState, newState, userRole) {
  const validTransitions = {
    "Trống": ["Chưa chiếu"],
    "Chưa chiếu": ["Đang chiếu"],
    "Đang chiếu": ["Đã chiếu"],
    "Đã chiếu": userRole === "cap1" ? ["Trống"] : []
  };

  return validTransitions[oldState]?.includes(newState) || false;
}