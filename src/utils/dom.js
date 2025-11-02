export const $ = id => document.getElementById(id);
export function create(tag, cls="", attrs={}){
  const e = document.createElement(tag);
  if(cls) e.className = cls;
  for(const k in attrs) e[k]=attrs[k];
  return e;
}