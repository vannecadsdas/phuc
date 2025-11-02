export const nowISO = () => new Date().toISOString();
export const truncate = (s,n) => s ? (s.length>n? s.slice(0,n-1)+"…":s) : "";
export const safeNum = v => Number(v)||0;