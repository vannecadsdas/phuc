import { auth, signInWithEmailAndPassword } from "./db.js";
export async function login(email, password){
  return await signInWithEmailAndPassword(auth, email, password);
}