import { safeNum } from "../utils/helpers.js";

export function updateDashboardDOM(floorsCache, irradiatingCache, FLOORS, currentUserRole){
  const statEmpty = document.getElementById("statEmpty");
  const statStored = document.getElementById("statStored");
  const statIrr = document.getElementById("statIrr");
  const statDone = document.getElementById("statDone");
  
  if(currentUserRole !== "cap1"){ 
    document.getElementById("dashboard")?.classList.add("hidden"); 
    return; 
  }
  
  document.getElementById("dashboard")?.classList.remove("hidden");

  let t = {Trống:0, Chưa:0, Đã:0, boxStored:0, boxDone:0};
  FLOORS.forEach(f => {
    const fd = floorsCache[f] || {};
    for(const p in fd){
      const d = fd[p];
      const s = String(d?.state || "");
      if(/trống/i.test(s)) t.Trống++;
      if(/chưa/i.test(s)) { 
        t.Chưa++; 
        t.boxStored += safeNum(d?.boxes); 
      }
      if(/đã|da/i.test(s)) { 
        t.Đã++; 
        t.boxDone += safeNum(d?.boxes); 
      }
    }
  });
  
  let lots = 0, boxes = 0;
  for(const k in irradiatingCache){ 
    if (irradiatingCache[k]) {
      lots++; 
      boxes += safeNum(irradiatingCache[k].boxes); 
    }
  }
  
  if (statEmpty) statEmpty.textContent = t.Trống;
  if (statStored) statStored.textContent = `${t.Chưa} (Thùng:${t.boxStored})`;
  if (statDone) statDone.textContent = `${t.Đã} (Thùng:${t.boxDone})`;
  if (statIrr) statIrr.textContent = `${lots} lô (Thùng: ${boxes})`;
}

export function renderCustomerSummary(sum, inventoryBaseline){
  const body = document.getElementById("customerSummaryBody");
  if (!body) {
    console.warn("Customer summary body not found");
    return;
  }
  
  body.innerHTML = "";
  const customers = [...new Set(Object.values(sum).map(x => x.customer))].sort();
  
  customers.forEach(c => {
    const head = document.createElement("tr");
    head.innerHTML = `<td colspan="6" class="text-emerald-400 font-semibold pt-2 pl-4">${c}</td>`;
    body.appendChild(head);
    
    const rows = Object.values(sum).filter(x => x.customer === c);
    rows.forEach(r => {
      const calculatedTotal = r.stored + r.irradiating + r.done;
      const discrepancy = calculatedTotal > (r.baseline || 0);
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td class="pl-4 text-slate-300">${r.product}</td>
        <td class="text-right font-bold ${discrepancy ? 'text-red-400' : ''}">${r.baseline || 0}</td>
        <td class="text-right text-emerald-400">${r.stored}</td>
        <td class="text-right text-yellow-400">${r.irradiating}</td>
        <td class="text-right text-blue-400">${r.done}</td>
        <td class="text-right ${discrepancy ? 'text-red-400' : 'text-slate-400'}">${discrepancy ? 'VƯỢT' : 'OK'}</td>`;
      body.appendChild(tr);
    });
  });
}