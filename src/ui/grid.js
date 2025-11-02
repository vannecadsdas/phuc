import { COLS, ROWS as R } from "../utils/constants.js";
import { truncate } from "../utils/helpers.js";
import { stateToClass, normalizeState } from "../logic/stateTransition.js";

export function renderGrid(containerId, currentFloor, floorsCache, currentUserRole, onCellClick, recentlyReleased = new Set()){
  const grid = document.getElementById(containerId);
  if(!grid) return;
  grid.innerHTML = "";
  const frag = document.createDocumentFragment();
  
  for(let r=1;r<=R;r++){
    for(let c=0;c<COLS.length;c++){
      const col = COLS[c], pos = col + r;
      const cell = document.createElement("div");
      cell.className = "cell";
      cell.dataset.pos = pos;
      cell.innerHTML = `<div class="posText">${pos}</div>`;
      
      if(["D","E","F"].includes(col)){
        cell.classList.add("road-cell");
        cell.innerHTML = "<div class='text-[10px] text-slate-400'>Đường xe</div>";
      } else {
        const data = (floorsCache[currentFloor]||{})[pos] || null;
        const s = normalizeState(data?.state);
        cell.classList.add(stateToClass(s));
        let html = `<div>${pos}</div>`;
        
        if(data && (data.customer || data.product)){
          html += `<div class="meta">${truncate(data.customer,6)} ${truncate(data.product,6)} (${data.boxes||0})</div>`;
        }
        
        if(recentlyReleased.has(pos)) html = `<div>${pos}</div><div class="meta text-xs">Vừa xuất</div>`;
        cell.innerHTML = html;
        
        // CHỈ cho phép click nếu user đã đăng nhập và không phải là lead
        if(currentUserRole !== "guest" && currentUserRole !== "lead" && !["D","E","F"].includes(col)) {
          cell.style.cursor = "pointer";
          cell.onclick = ()=> onCellClick(pos);
        } else {
          cell.style.cursor = "default";
        }
      }
      frag.appendChild(cell);
    }
  }
  grid.appendChild(frag);
}

export function computeStats(floorData){
  const s = { "Trống":0, "Chưa chiếu":0, "Đã chiếu":0 };
  for(let r=1;r<=16;r++){
    for(let c=0;c<9;c++){
      const pos = ["A","B","C","D","E","F","G","H","I"][c]+r;
      const st = floorData[pos] ? (String(floorData[pos].state||"").trim()) : "Trống";
      if(/trống/i.test(st)) s["Trống"]++;
      else if(/chưa/i.test(st)) s["Chưa chiếu"]++;
      else if(/đã|da/i.test(st)) s["Đã chiếu"]++;
    }
  }
  return s;
}