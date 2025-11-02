// src/logic/stateTransition.js
export const normalizeState = (s) => (s || "").trim();

/**
 * Cho phép chuyển trạng thái linh hoạt hơn, đúng thực tế quy trình kho:
 * - "Trống"  → "Chưa chiếu"  (khi nhập hàng mới)
 * - "Trống"  → "Đã chiếu"    (khi bốc xếp hàng chiếu xong về kho)
 * - "Chưa chiếu" → "Đang chiếu"
 * - "Đang chiếu" → "Đã chiếu"
 * - "Đã chiếu"   → "Trống"    (khi xuất kho)
 */
export const isValidStateTransition = (oldState, newState, userRole, context = {}) => {
  const old = normalizeState(oldState);
  const newS = normalizeState(newState);

  if (userRole === "lead") return false;

  const validTransitions = {
    "Trống": ["Chưa chiếu"],
    "Chưa chiếu": ["Đang chiếu"],
    "Đang chiếu": ["Đã chiếu"],
    "Đã chiếu": userRole === "cap1" ? ["Trống"] : []
  };

  // ✅ CHẶN chuyển "Trống" → "Đã chiếu" TRỪ KHI có irradiatingKey
  if (old === "Trống" && newS === "Đã chiếu") {
    return !!context.irradiatingKey; // Chỉ cho phép nếu có key chiếu
  }

  return validTransitions[old]?.includes(newS) || false;
};
export function stateToClass(state) {
  const s = (state || "").trim();
  switch (s) {
    case "Trống": return "bg-Trống";
    case "Chưa chiếu": return "bg-Chưa-chiếu";
    case "Đang chiếu": return "bg-Đang-chiếu";
    case "Đã chiếu": return "bg-Đã-chiếu";
    default: return "bg-Trống";
  }
}
