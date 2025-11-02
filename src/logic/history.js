import { ref, push } from "../firebase/db.js";
import { db } from "../firebase/db.js";
import { nowISO } from "../utils/helpers.js";

export async function logHistory(user, action, before, after, extra={}){
  await push(ref(db, "history"), { ts: nowISO(), user, action, before, after, extra });
}