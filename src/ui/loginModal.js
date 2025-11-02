import { login as loginWithEmail } from "../firebase/auth.js";
import { showToast } from "./toast.js";
import { ErrorHandler } from "../utils/errorHandler.js";
import { appMonitor } from "../utils/monitoring.js";

export function createLoginModal(onLoginSuccess) {
  const modal = document.getElementById("modal");
  const card = modal.querySelector(".modal-card");

  card.innerHTML = `
    <h3 class="text-lg font-bold mb-4 text-emerald-300 flex items-center gap-2">
      <span class="material-icons">login</span>
      Đăng nhập hệ thống
    </h3>
    
    <div class="space-y-3">
      <div>
        <label class="text-xs block mb-1 flex items-center gap-1">
          <span class="material-icons md-18">email</span>
          Email
        </label>
        <input 
          id="loginEmail" 
          type="email" 
          class="input w-full" 
          placeholder="user@example.com"
          value="demo@ict.com"
        >
      </div>
      
      <div>
        <label class="text-xs block mb-1 flex items-center gap-1">
          <span class="material-icons md-18">lock</span>
          Mật khẩu
        </label>
        <input 
          id="loginPassword" 
          type="password" 
          class="input w-full" 
          placeholder="********"
          value="demo123"
        >
      </div>
      
      <div>
        <label class="text-xs block mb-1 flex items-center gap-1">
          <span class="material-icons md-18">badge</span>
          Vai trò
        </label>
        <select id="loginRole" class="input w-full">
          <option value="cap1">Kỹ thuật (cap1)</option>
          <option value="cap2">Bốc xếp (cap2)</option>
          <option value="lead">Lãnh đạo (xem)</option>
        </select>
      </div>
      
      <div>
        <label class="text-xs block mb-1 flex items-center gap-1">
          <span class="material-icons md-18">schedule</span>
          Ca làm việc
        </label>
        <select id="loginShift" class="input w-full">
          <option value="Ca 1 (06:00-14:00)">Ca 1 (06:00-14:00)</option>
          <option value="Ca 2 (14:00-22:00)">Ca 2 (14:00-22:00)</option>
          <option value="Ca 3 (22:00-06:00)">Ca 3 (22:00-06:00)</option>
        </select>
      </div>
    </div>

    <div class="flex justify-end gap-2 mt-6">
      <button id="loginCancel" class="btn bg-slate-700 flex items-center gap-2">
        <span class="material-icons">close</span>
        Hủy
      </button>
      <button id="loginConfirm" class="btn bg-emerald-500 flex items-center gap-2">
        <span class="material-icons">login</span>
        Đăng nhập
      </button>
    </div>
  `;

  const loginEmail = card.querySelector("#loginEmail");
  const loginPassword = card.querySelector("#loginPassword");
  const loginRole = card.querySelector("#loginRole");
  const loginShift = card.querySelector("#loginShift");
  const loginCancel = card.querySelector("#loginCancel");
  const loginConfirm = card.querySelector("#loginConfirm");

  modal.classList.remove("hidden");

  // Focus vào email input
  setTimeout(() => loginEmail.focus(), 100);

  loginCancel.onclick = () => {
    appMonitor.logUserAction('cancel_login', 'login_modal');
    modal.classList.add("hidden");
  };

  loginConfirm.onclick = async () => {
    await handleLogin(
      loginEmail.value,
      loginPassword.value,
      loginRole.value,
      loginShift.value,
      loginConfirm,
      modal,
      onLoginSuccess
    );
  };

  // Enter key to login
  [loginEmail, loginPassword, loginRole, loginShift].forEach(input => {
    input.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') {
        loginConfirm.click();
      }
    });
  });
}

async function handleLogin(email, password, role, shift, loginBtn, modal, onLoginSuccess) {
  if (!email || !password) {
    showToast("Vui lòng nhập email và mật khẩu", "error");
    return;
  }

  const originalText = loginBtn.textContent;
  loginBtn.disabled = true;
  loginBtn.innerHTML = '<span class="material-icons">hourglass_empty</span> Đang đăng nhập...';
  
  const startTime = performance.now();

  try {
    const cred = await ErrorHandler.withRetry(
      () => loginWithEmail(email, password),
      3,
      'user_login'
    );

    const duration = performance.now() - startTime;
    const user = {
      uid: cred.user.uid,
      displayName: `${role}-${(shift.split(" ")[1] || "User")}`,
      email: email,
      role: role,
      shift: shift,
      isLoggedIn: true
    };

    appMonitor.logFirebaseOperation('login', duration, true, { 
      role: role, 
      email: email 
    });
    
    appMonitor.logUserAction('login_success', 'login_modal', { 
      role: role, 
      shift: shift 
    });

    showToast(`✅ Đăng nhập thành công - ${user.displayName}`, "success");
    modal.classList.add("hidden");
    
    if (onLoginSuccess) {
      onLoginSuccess(user);
    }

  } catch (error) {
    const duration = performance.now() - startTime;
    appMonitor.logFirebaseOperation('login', duration, false, { 
      error: error.message, 
      email: email 
    });
    
    appMonitor.logUserAction('login_failed', 'login_modal', { 
      error: error.message 
    });
    
    ErrorHandler.handleUIError(error, "Đăng nhập thất bại");
  } finally {
    loginBtn.disabled = false;
    loginBtn.innerHTML = '<span class="material-icons">login</span> Đăng nhập';
  }
}